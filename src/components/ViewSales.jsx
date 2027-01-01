import React, { useEffect, useState } from "react";
import axios from "axios";
import { api, BASE } from "../services/api";
import SalesVoucher from "./SalesVoucher";

export default function ViewSales({ onExit }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [openId, setOpenId] = useState(null);
  const [details, setDetails] = useState({});
  const [editId, setEditId] = useState(null);   // bill open in the voucher for editing
  const [pdfFor, setPdfFor] = useState(null);   // bill whose design PDF is being made
  const [pdfBusy, setPdfBusy] = useState(false);

  // PDF of the designs in a bill (photos, fabric, rate from the chosen rate list)
  const makePdf = async (bill, rate) => {
    setPdfBusy(true);
    try {
      const r = await axios.get(`${BASE}/sales/${bill.ID}/pdf`, { params: { rate }, responseType: "blob", timeout: 180000 });
      const url = URL.createObjectURL(new Blob([r.data], { type: "application/pdf" }));
      const safe = String(bill.Customer || "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Sale-${bill.ID}${safe ? "-" + safe : ""}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setPdfFor(null);
    } catch (e) {
      let msg = "Could not make the PDF";
      try { msg = JSON.parse(await e.response.data.text()).error || msg; } catch { /* keep */ }
      alert(msg);
    } finally {
      setPdfBusy(false);
    }
  };
  const [reload, setReload] = useState(0);

  // ---------------- EXPORT TO TALLY ----------------
  const [picked, setPicked] = useState({});        // salesid → true
  const [tallyDone, setTallyDone] = useState({});  // salesid → true (already exported)
  const [tally, setTally] = useState(null);        // { bills, rate, discount, busy, error }
  const pickedIds = Object.keys(picked).filter(k => picked[k]).map(Number);

  useEffect(() => {
    api.get("/tally/status")
      .then(r => setTallyDone(Object.fromEntries((r.data?.exported || []).map(id => [id, true]))))
      .catch(() => {});
  }, [reload]);

  // Tally firm the file is for: party names are remembered per firm
  const TALLY_FIRMS = ["RCPL", "KFJ", "KFA", "KT", "APF"];
  const loadTallyBills = async (firm) => {
    setTally(t => t && { ...t, firm, bills: null, parties: [], error: "" });
    try {
      const r = await api.post("/tally/sales-prep", { ids: pickedIds, firm });
      setTally(t => t && t.firm === firm ? { ...t, bills: r.data?.bills || [], parties: r.data?.parties || [] } : t);
    } catch (e) {
      setTally(t => t && { ...t, bills: [], error: e?.response?.data?.error || "Could not load the bills" });
    }
  };
  const openTally = () => {
    if (!pickedIds.length) { alert("Tick the bills to export first"); return; }
    let firm = "";
    try { firm = localStorage.getItem("kf_tally_firm") || ""; } catch { /* not available */ }
    setTally({ firm: TALLY_FIRMS.includes(firm) ? firm : "", bills: null, parties: [], rate: "RSP", discount: "", busy: false, error: "" });
    if (TALLY_FIRMS.includes(firm)) loadTallyBills(firm);
  };
  const pickFirm = firm => {
    try { localStorage.setItem("kf_tally_firm", firm); } catch { /* not available */ }
    loadTallyBills(firm);
  };

  const setBillTax = (id, tax) =>
    setTally(t => ({ ...t, bills: t.bills.map(b => (b.salesid === id ? { ...b, tax } : b)) }));
  // Tally party name typed for a bill: also filled in for the other bills of the same customer that are still empty
  const setBillParty = (id, party) =>
    setTally(t => {
      const cust = t.bills.find(b => b.salesid === id)?.customer;
      return { ...t, bills: t.bills.map(b => (b.salesid === id || (b.customer === cust && !b.party) ? { ...b, party } : b)) };
    });
  const missingParty = tally?.bills ? tally.bills.filter(b => !String(b.party || "").trim()).length : 0;

  const doTallyExport = async () => {
    const t = tally;
    setTally({ ...t, busy: true, error: "" });
    try {
      const r = await axios.post(`${BASE}/tally/sales-export`, {
        ids: t.bills.map(b => b.salesid),
        firm: t.firm,
        rate: t.rate,
        discount: Number(t.discount) || 0,
        tax: Object.fromEntries(t.bills.map(b => [b.salesid, b.tax])),
        party: Object.fromEntries(t.bills.map(b => [b.salesid, String(b.party || "").trim()]))
      }, { responseType: "blob", timeout: 120000 });
      const name = (/filename="([^"]+)"/.exec(r.headers["content-disposition"] || "") || [])[1] || "Tally-Sales.xml";
      const url = URL.createObjectURL(new Blob([r.data], { type: "application/xml" }));
      const a = document.createElement("a");
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      alert(`${r.headers["x-bills"] || t.bills.length} bill(s) exported · total Rs ${r.headers["x-total"] || ""}\n\nIn Tally: Import → Transactions → choose this file.`);
      setTally(null);
      setPicked({});
      setReload(x => x + 1);
    } catch (e) {
      let msg = "Export failed";
      try { msg = JSON.parse(await e.response.data.text()).error || msg; } catch { /* keep */ }
      setTally(x => x && { ...x, busy: false, error: msg });
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get("/sales/list");
        setRows(res.data || []);
      } catch (e) {
        console.error(e);
        setError("Failed to load sales list");
      } finally {
        setLoading(false);
      }
    })();
  }, [reload]);

  const loadDetails = async (id) => {
    if (details[id]) return details[id];

    const res = await api.get(`/sales/${id}`);
    const data = res.data;

    setDetails(prev => ({
      ...prev,
      [id]: data
    }));

    return data;
  };

  const toggleRow = async (id) => {
    if (openId === id) {
      setOpenId(null);
      return;
    }

    setOpenId(id);

    if (!details[id]) {
      try {
        await loadDetails(id);
      } catch (e) {
        console.error(e);
        alert("Failed to load sales details");
      }
    }
  };

  // Handles common casing/naming variations without changing the API.
  const getField = (obj, names, fallback = "") => {
    for (const name of names) {
      if (obj?.[name] !== undefined && obj?.[name] !== null) {
        return obj[name];
      }
    }
    return fallback;
  };

  const getDesign = (d) =>
    getField(d, ["item", "design", "Design", "ITEM"], "");

  const getSeries = (d) =>
    getField(d, ["series", "Series", "SERIES"], "");

  const getCategory = (d) =>
    getField(d, ["category", "Category", "CATEGORY"], "");

  const getSize = (d) => {
    const value = getField(
      d,
      ["size_code", "sizeCode", "size", "Size", "SIZE"],
      ""
    );
    return String(value).trim().toUpperCase();
  };

  const getQuantity = (d) => {
    const value = Number(
      getField(d, ["quantity", "qty", "Qty", "QTY"], 0)
    );
    return Number.isFinite(value) ? value : 0;
  };

  const escapeHtml = (value) =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");

  const buildPrintRows = (detailRows = []) => {
    const grouped = new Map();
    const sizeSet = new Set();

    // Collect only sizes actually present in this sale.
    detailRows.forEach(d => {
      const sizeRows = Array.isArray(d.sizeRows)
        ? d.sizeRows
        : Array.isArray(d.size_rows)
          ? d.size_rows
          : [];

      sizeRows.forEach(sz => {
        const size = getSize(sz);
        if (size) sizeSet.add(size);
      });
    });

    const sizeOrder = [
      "M", "L", "XL", "XXL", "3XL", "4XL", "5XL", "6XL", "7XL"
    ];

    const sizes = Array.from(sizeSet).sort((a, b) => {
      const ai = sizeOrder.indexOf(a);
      const bi = sizeOrder.indexOf(b);

      if (ai !== -1 && bi !== -1) return ai - bi;
      if (ai !== -1) return -1;
      if (bi !== -1) return 1;
      return a.localeCompare(b);
    });

    detailRows.forEach(d => {
      const category = getCategory(d);
      const series = getSeries(d);
      const design = getDesign(d);
      const baseQuantity = getQuantity(d);

      const key = `${category}|||${series}|||${design}`;

      if (!grouped.has(key)) {
        grouped.set(key, {
          category,
          series,
          design,
          total: 0,
          sizes: {}
        });
      }

      const row = grouped.get(key);

      const sizeRows = Array.isArray(d.sizeRows)
        ? d.sizeRows
        : Array.isArray(d.size_rows)
          ? d.size_rows
          : [];

      sizeRows.forEach(sz => {
        const size = getSize(sz);
        const quantity = getQuantity(sz);

        if (size) {
          row.sizes[size] = (row.sizes[size] || 0) + quantity;
        }
      });

      row.total += baseQuantity;
    });

    return {
      rows: Array.from(grouped.values()),
      sizes
    };
  };

  const printSale = async (sale) => {
    // Open immediately from the button click so the browser does not block it
    // while the sale details are being fetched.
    const printWindow = window.open("", "_blank", "width=1100,height=800");

    if (!printWindow) {
      alert("Please allow pop-ups for this site to print the sale.");
      return;
    }

    printWindow.document.write(`
      <html>
        <head>
          <title>Sale ${escapeHtml(sale.ID)}</title>
          <style>
            @page { size: A4 portrait; margin: 10mm; }
            * { box-sizing: border-box; }
            body {
              font-family: Arial, Helvetica, sans-serif;
              margin: 0;
              color: #000;
              font-size: 12px;
            }
            h2 {
              text-align: center;
              margin: 0 0 10px;
              font-size: 20px;
            }
            .info {
              display: grid;
              grid-template-columns: 100px 1fr 100px 1fr;
              border: 1px solid #000;
              margin-bottom: 12px;
            }
            .info div {
              padding: 5px 7px;
              border-right: 1px solid #000;
              border-bottom: 1px solid #000;
            }
            .info div:nth-child(4n) { border-right: 0; }
            .label { font-weight: bold; background: #f2f2f2; }
            table {
              width: 100%;
              border-collapse: collapse;
            }
            th, td {
              border: 1px solid #000;
              padding: 4px 4px;
              height: 25px;
            }
            th:nth-child(n+5),
            td:nth-child(n+5) {
              width: 28px;
              min-width: 28px;
              text-align: center;
            }
            th {
              background: #e9e9e9;
              text-align: center;
              font-weight: bold;
            }
            td.num { text-align: right; }
            td.category {
              font-weight: bold;
              vertical-align: top;
              background: #f7f7f7;
            }
            td.series {
              font-weight: bold;
              vertical-align: top;
            }
            .total-row td {
              font-weight: bold;
              background: #f2f2f2;
            }
            .footer {
              margin-top: 12px;
              text-align: right;
              font-weight: bold;
            }
          </style>
        </head>
        <body>
          <h2>SALE DETAILS</h2>
          <div id="content">Loading...</div>
        </body>
      </html>
    `);
    printWindow.document.close();

    try {
      const detail = await loadDetails(sale.ID);
      const printData = buildPrintRows(detail?.rows || []);
      const printRows = printData.rows;
      const sizes = printData.sizes;

      const categories = [];
      const categoryMap = new Map();

      printRows.forEach(row => {
        if (!categoryMap.has(row.category)) {
          const category = { name: row.category, series: [] };
          categoryMap.set(row.category, category);
          categories.push(category);
        }

        const category = categoryMap.get(row.category);
        let series = category.series.find(s => s.name === row.series);
        if (!series) {
          series = { name: row.series, rows: [] };
          category.series.push(series);
        }
        series.rows.push(row);
      });

      const grandTotals = Object.fromEntries(sizes.map(s => [s, 0]));
      let grandTotal = 0;

      printRows.forEach(row => {
        grandTotal += row.total;
        sizes.forEach(size => {
          grandTotals[size] += row.sizes[size] || 0;
        });
      });

      const bodyRows = [];
      categories.forEach(category => {
        let categoryRowCount = category.series.reduce(
          (sum, series) => sum + series.rows.length,
          0
        );
        let categoryFirstRow = true;

        category.series.forEach(series => {
          series.rows.forEach((row, index) => {
            bodyRows.push(`
              <tr>
                ${categoryFirstRow ? `<td class="category" rowspan="${categoryRowCount}">${escapeHtml(category.name)}</td>` : ""}
                ${index === 0 ? `<td class="series" rowspan="${series.rows.length}">${escapeHtml(series.name)}</td>` : ""}
                <td>${escapeHtml(row.design)}</td>
                <td class="num">${row.total || ""}</td>
                ${sizes.map(size => `<td class="num">${row.sizes[size] || ""}</td>`).join("")}
              </tr>
            `);
            categoryFirstRow = false;
          });
        });
      });

      if (!bodyRows.length) {
        bodyRows.push(`<tr><td colspan="${4 + sizes.length}" style="text-align:center">No sale details found</td></tr>`);
      }

      const header = detail?.header || {};

      const printDate = header.date || sale.Date;
      const printCustomer = header.customer ?? sale.Customer ?? "";
      const printLocation = header.locationname ?? header.Location ?? "";
      const printInvoiceNo =
        header.voucherno ??
        header.VoucherNo ??
        header.invoice_no ??
        "";

      const info = `
        <div class="info">
          <div class="label">Sale ID</div>
          <div></div>
          <div class="label">Date</div>
          <div>${escapeHtml(new Date(printDate).toLocaleDateString())}</div>

          <div class="label">Customer</div>
          <div>${escapeHtml(printCustomer)}</div>
          <div class="label">Location</div>
          <div>${escapeHtml(printLocation)}</div>

          <div class="label">Invoice No.</div>
          <div>${escapeHtml(printInvoiceNo)}</div>
          <div class="label">Total Qty</div>
          <div>${escapeHtml(sale.TotalQty)}</div>
        </div>
      `;

      printWindow.document.getElementById("content").innerHTML = `
        ${info}
        <table>
          <thead>
            <tr>
              <th>CATEGORY</th>
              <th>SERIES</th>
              <th>DESIGN</th>
              <th>TOTAL</th>
              ${sizes.map(size => `<th>${size}</th>`).join("")}
            </tr>
          </thead>
          <tbody>
            ${bodyRows.join("")}
            <tr class="total-row">
              <td colspan="3">GRAND TOTAL</td>
              <td class="num">${grandTotal || ""}</td>
              ${sizes.map(size => `<td class="num">${grandTotals[size] || ""}</td>`).join("")}
            </tr>
          </tbody>
        </table>
        <div class="footer">Total Quantity: ${escapeHtml(grandTotal)}</div>
      `;

      printWindow.focus();
      setTimeout(() => printWindow.print(), 100);
    } catch (e) {
      console.error(e);
      printWindow.document.getElementById("content").innerHTML =
        `<p style="color:red">Failed to load sale details for printing.</p>`;
    }
  };

  // a bill opened for editing: the sales voucher with that bill in it
  if (editId) {
    return (
      <SalesVoucher
        editSalesId={editId}
        onDone={saved => {
          setEditId(null);
          if (saved) {
            setDetails(prev => { const n = { ...prev }; delete n[editId]; return n; });
            setReload(x => x + 1);
          }
        }}
      />
    );
  }

  return (
    <div style={{ padding: 18 }}>
      <h2>View Sales</h2>

      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 12 }}>
        <button onClick={onExit}>Back</button>
        <button type="button" onClick={openTally} disabled={!pickedIds.length}
          style={{ background: pickedIds.length ? "#3157d5" : undefined, color: pickedIds.length ? "#fff" : undefined, border: 0, borderRadius: 4, padding: "6px 14px", fontWeight: 600 }}>
          ⇪ Export to Tally{pickedIds.length ? ` (${pickedIds.length})` : ""}
        </button>
        {pickedIds.length > 0 && <button type="button" onClick={() => setPicked({})}>Untick all</button>}
        <span style={{ color: "#777", fontSize: 12 }}>Tick bills ☐, then Export to Tally. ✓T = already exported.</span>
      </div>

      {loading && <div>Loading...</div>}
      {error && <div style={{ color: "red" }}>{error}</div>}

      {!loading && !error && (
        <table border="1" width="100%">
          <thead>
            <tr>
              <th title="Tick to export to Tally">☐</th>
              <th>ID</th>
              <th>Date</th>
              <th>Customer</th>
              <th>Location</th>
              <th>Total Qty</th>
              <th>Print</th>
              <th>PDF</th>
              <th>Edit</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan="9" align="center">
                  No records found
                </td>
              </tr>
            )}

            {rows.map(r => (
              <React.Fragment key={r.ID}>
                <tr
                  style={{ cursor: "pointer", background: "#fafafa" }}
                  onClick={() => toggleRow(r.ID)}
                >
                  <td align="center" onClick={e => e.stopPropagation()}>
                    <input type="checkbox" checked={!!picked[r.ID]}
                      onChange={e => setPicked(p => ({ ...p, [r.ID]: e.target.checked }))} />
                  </td>
                  <td>
                    {r.ID}
                    {tallyDone[r.ID] && <span title="Already exported to Tally" style={{ marginLeft: 6, fontSize: 11, color: "#2e7d32", fontWeight: 700 }}>✓T</span>}
                  </td>
                  <td>{new Date(r.Date).toLocaleDateString()}</td>
                  <td>{r.Customer}</td>
                  <td>{r.Location}</td>
                  <td align="right">{r.TotalQty}</td>
                  <td align="center">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        printSale(r);
                      }}
                    >
                      Print
                    </button>
                  </td>
                  <td align="center">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPdfFor(r);
                      }}
                    >
                      📄 PDF
                    </button>
                  </td>
                  <td align="center">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditId(r.ID);
                      }}
                    >
                      ✏ Edit
                    </button>
                  </td>
                </tr>

                {openId === r.ID && (
                  <tr>
                    <td colSpan="9">
                      {!details[r.ID] ? (
                        <div>Loading details...</div>
                      ) : (
                        <table
                          border="1"
                          width="100%"
                          style={{ background: "#fff" }}
                        >
                          <thead>
                            <tr>
                              <th>Item</th>
                              <th>Series</th>
                              <th>Category</th>
                              <th>Qty</th>
                            </tr>
                          </thead>
                          <tbody>
                            {details[r.ID].rows.map((d, i) => (
                              <tr key={i}>
                                <td>{d.item}</td>
                                <td>{d.series}</td>
                                <td>{d.category}</td>
                                <td align="right">{d.quantity}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      )}

      {tally && (
        <div onClick={() => !tally.busy && setTally(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
          <div onClick={e => e.stopPropagation()}
            style={{ background: "#fff", borderRadius: 10, padding: 20, width: 860, maxWidth: "96vw", maxHeight: "88vh", overflow: "auto", boxShadow: "0 8px 30px rgba(0,0,0,0.2)" }}>
            <h3 style={{ marginTop: 0 }}>⇪ Export {pickedIds.length} bill(s) to Tally</h3>

            <div style={{ display: "flex", gap: 18, alignItems: "flex-end", flexWrap: "wrap", marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Tally firm *</div>
                <div style={{ display: "flex", gap: 6 }}>
                  {TALLY_FIRMS.map(f => (
                    <button key={f} type="button" onClick={() => pickFirm(f)}
                      style={{ padding: "6px 12px", borderRadius: 4, border: "1px solid #2e7d32", background: tally.firm === f ? "#2e7d32" : "#fff", color: tally.firm === f ? "#fff" : "#2e7d32", fontWeight: 600 }}>
                      {f}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Rate list</div>
                <div style={{ display: "flex", gap: 6 }}>
                  {["RSP", "WSP", "KF"].map(k => (
                    <button key={k} type="button" onClick={() => setTally({ ...tally, rate: k })}
                      style={{ padding: "6px 14px", borderRadius: 4, border: "1px solid #3157d5", background: tally.rate === k ? "#3157d5" : "#fff", color: tally.rate === k ? "#fff" : "#3157d5", fontWeight: 600 }}>
                      {k}
                    </button>
                  ))}
                </div>
              </div>
              <label>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Discount %</div>
                <input type="number" min="0" max="90" value={tally.discount} placeholder="0"
                  onChange={e => setTally({ ...tally, discount: e.target.value })} style={{ width: 80, padding: "5px 6px" }} />
              </label>
            </div>

            {!tally.firm && <div style={{ color: "#c25e00", fontWeight: 600 }}>Choose the Tally firm first.</div>}
            {tally.firm && tally.bills === null && <div>Loading bills…</div>}
            {tally.bills && tally.bills.length > 0 && (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ background: "#f3f6fb" }}>
                    <th style={{ textAlign: "left", padding: 6 }}>Bill</th>
                    <th style={{ textAlign: "left", padding: 6 }}>ERP customer</th>
                    <th style={{ textAlign: "left", padding: 6 }}>Party name in Tally *</th>
                    <th style={{ textAlign: "right", padding: 6 }}>Pcs</th>
                    <th style={{ padding: 6 }}>GST</th>
                  </tr>
                </thead>
                <tbody>
                  {tally.bills.map(b => (
                    <tr key={b.salesid} style={{ borderTop: "1px solid #eee" }}>
                      <td style={{ padding: 6 }}>
                        #{b.salesid} · {b.locationname}
                        {b.tally_exported_at && <div style={{ color: "#c25e00", fontSize: 11, fontWeight: 600 }}>⚠ already exported once</div>}
                      </td>
                      <td style={{ padding: 6 }}>{b.customer}</td>
                      <td style={{ padding: 6 }}>
                        <input list="tallyParties" value={b.party || ""} placeholder={`Party name in ${tally.firm}`}
                          onChange={e => setBillParty(b.salesid, e.target.value)}
                          style={{ width: 210, padding: "4px 6px", border: `1px solid ${String(b.party || "").trim() ? "#cfd5e2" : "#e57373"}`, borderRadius: 4 }} />
                      </td>
                      <td style={{ padding: 6, textAlign: "right" }}>{b.pcs}</td>
                      <td style={{ padding: 6, whiteSpace: "nowrap" }}>
                        <label style={{ marginRight: 10 }}>
                          <input type="radio" checked={b.tax === "IGST"} onChange={() => setBillTax(b.salesid, "IGST")} /> IGST
                        </label>
                        <label>
                          <input type="radio" checked={b.tax === "LOCAL"} onChange={() => setBillTax(b.salesid, "LOCAL")} /> CGST+SGST
                        </label>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <datalist id="tallyParties">
              {(tally.parties || []).map(n => <option key={n} value={n} />)}
            </datalist>
            <div style={{ fontSize: 12, color: "#667", marginTop: 8 }}>
              Type the party name exactly as in {tally.firm || "Tally"}; next time it is filled in by itself, and names typed
              before for this firm are offered. IGST = customer in another state than the firm · CGST+SGST = same state.
            </div>

            {tally.error && <div style={{ color: "#c62828", fontWeight: 600, marginTop: 10 }}>⚠ {tally.error}</div>}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button type="button" onClick={() => setTally(null)} disabled={tally.busy}>Cancel</button>
              {missingParty > 0 && <span style={{ color: "#c62828", fontSize: 12, alignSelf: "center" }}>Enter the Tally party for {missingParty} bill(s)</span>}
              <button type="button" onClick={doTallyExport} disabled={tally.busy || !tally.firm || !tally.bills || !tally.bills.length || missingParty > 0}
                style={{ background: "#3157d5", color: "#fff", border: 0, borderRadius: 4, padding: "7px 16px", fontWeight: 700,
                  opacity: tally.busy || !tally.firm || !tally.bills || !tally.bills.length || missingParty > 0 ? 0.45 : 1 }}>
                {tally.busy ? "Making file…" : "Download Tally file"}
              </button>
            </div>
          </div>
        </div>
      )}

      {pdfFor && (
        <div
          onClick={() => !pdfBusy && setPdfFor(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}
        >
          <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 10, padding: 20, minWidth: 300, boxShadow: "0 8px 30px rgba(0,0,0,0.2)" }}>
            <h3 style={{ marginTop: 0 }}>📄 PDF of Sale #{pdfFor.ID}</h3>
            <div style={{ color: "#555", marginBottom: 12 }}>{pdfFor.Customer} · {pdfFor.TotalQty} pcs</div>
            {pdfBusy ? (
              <div style={{ padding: "10px 0" }}>Making the PDF… (photos take a few seconds)</div>
            ) : (
              <>
                <div style={{ fontWeight: 600, marginBottom: 8 }}>Which rate list?</div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {[["WSP", "WSP"], ["RSP", "RSP"], ["KF", "KF"], ["VITRINO", "Vitrino"], ["NONE", "No rate"]].map(([k, label]) => (
                    <button key={k} type="button" onClick={() => makePdf(pdfFor, k)} style={{ padding: "8px 14px" }}>{label}</button>
                  ))}
                </div>
                <div style={{ marginTop: 14, textAlign: "right" }}>
                  <button type="button" onClick={() => setPdfFor(null)}>Cancel</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
