import React, { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../services/api";
import BarcodeSuggest from "./BarcodeSuggest";
import BusyOverlay from "./BusyOverlay";

// ==========================================================
// SALES RETURN – goods coming back from a customer
//
// 1. Choose the office (goods come back to the office they were sold from)
// 2. Scan the old label → design, sizes and customer fill in by themselves.
//    Lower a size if only part came back.
// 3. Loose pieces (no label): type the design and qty – sizes auto-fill
//    like the Sales Voucher (change any size by hand).
// 4. Save → stock comes back; scanned bundles come back to life with the
//    SAME label, so they can be scanned and sold again.
//    Loose pieces come back without a barcode (they show in Create Barcode).
// ==========================================================

const LOCATIONS = ["Jaipur", "Kolkata", "Ahmedabad"];
const SIZE_ORDER = ["XS", "S", "M", "L", "XL", "XXL", "2XL", "3XL", "4XL", "5XL", "6XL", "7XL", "FREE"];
const bySize = (a, b) => {
  const i = SIZE_ORDER.indexOf(a.size_code), j = SIZE_ORDER.indexOf(b.size_code);
  return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || String(a.size_code).localeCompare(String(b.size_code));
};
const codeKey = v => {
  const s = String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const m = s.match(/^[A-Z]{0,3}(\d+)$/);
  return m ? m[1] : s;
};
const fmtDate = v => {
  if (!v) return "";
  const d = new Date(v);
  return isNaN(d) ? "" : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};
const sum = sizes => sizes.reduce((a, s) => a + Number(s.qty || 0), 0);

export default function SalesReturn() {
  const user = JSON.parse(localStorage.getItem("kf_user") || "null");

  const [location, setLocation] = useState(LOCATIONS[0]);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [customer, setCustomer] = useState(null);        // { CustomerID, CustomerName }
  const [custText, setCustText] = useState("");
  const [custOpen, setCustOpen] = useState(false);
  const [note, setNote] = useState("");

  // rows: { Item, SeriesName, CategoryName, Barcodes:[{barcode}], SizeRows:[{size_code, qty, max}], Quantity, loose }
  const [rows, setRows] = useState([]);

  const [scanCode, setScanCode] = useState("");
  const [scanMsg, setScanMsg] = useState(null);           // { ok, text }
  const [scanning, setScanning] = useState(false);
  const scanRef = useRef(null);

  // loose pieces
  const [item, setItem] = useState("");
  const [itemOpen, setItemOpen] = useState(false);
  const [picked, setPicked] = useState(null);             // product
  const [looseSizes, setLooseSizes] = useState(null);     // null = not online → plain qty
  const [looseQty, setLooseQty] = useState("");
  const [looseTouched, setLooseTouched] = useState(false);  // a size typed by hand → no more auto-fill
  const [itemHi, setItemHi] = useState(0);                 // highlighted design in the list
  const qtyRef = useRef(null);

  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState(null);                 // { returnId, pcs }
  const [error, setError] = useState("");
  const [recent, setRecent] = useState([]);

  const custBox = useRef(null);
  const itemBox = useRef(null);

  useEffect(() => {
    api.get("/customers").then(r => setCustomers(r.data || [])).catch(() => setCustomers([]));
    api.get("/products").then(r => setProducts((r.data || []).map(p => ({
      productid: p.ProductID, item: p.Item, seriesname: p.SeriesName, categoryname: p.CategoryName
    })))).catch(() => setProducts([]));
  }, []);

  useEffect(() => {
    let stale = false;
    api.get("/returns/list", { location })
      .then(r => { if (!stale) setRecent(r.data || []); })
      .catch(() => { if (!stale) setRecent([]); });
    return () => { stale = true; };
  }, [location, done]);

  useEffect(() => {
    const off = e => {
      if (custBox.current && !custBox.current.contains(e.target)) setCustOpen(false);
      if (itemBox.current && !itemBox.current.contains(e.target)) setItemOpen(false);
    };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, []);

  const custMatches = useMemo(() => {
    const q = custText.trim().toLowerCase();
    return (q ? customers.filter(c => String(c.CustomerName || "").toLowerCase().includes(q)) : customers).slice(0, 30);
  }, [customers, custText]);

  const itemMatches = useMemo(() => {
    const q = item.trim().toLowerCase();
    if (!q) return [];
    return products.filter(p => String(p.item).toLowerCase().includes(q)).slice(0, 12);
  }, [products, item]);

  const pickCustomer = c => {
    setCustomer(c);
    setCustText(c ? c.CustomerName : "");
    setCustOpen(false);
  };

  const changeLocation = v => {
    if (rows.some(r => r.Barcodes.length) && !window.confirm("Changing the office clears the scanned labels. Continue?")) return;
    setLocation(v);
    setRows(prev => prev.filter(r => !r.Barcodes.length));
    setScanMsg(null);
  };

  // ---------------- SCAN AN OLD LABEL ----------------
  const onScan = async chosen => {
    const v = String(chosen ?? scanCode).trim();
    setScanCode("");
    setDone(null);
    if (!v) return;
    if (rows.some(r => r.Barcodes.some(b => codeKey(b.barcode) === codeKey(v)))) {
      setScanMsg({ ok: false, text: `${v.toUpperCase()} is already in this return` });
      return;
    }
    try {
      setScanning(true);
      // with a customer chosen, the server only allows what was sold to them
      const params = { location };
      if (customer) params.customer = customer.CustomerID;
      const res = await api.get(`/barcode/return-check/${encodeURIComponent(v)}`, params);
      const b = res.data;
      const sale = b.sale || {};

      // no customer yet: take it from the bill
      if (!customer && sale.customerid) {
        const c = customers.find(x => Number(x.CustomerID) === Number(sale.customerid));
        pickCustomer(c || { CustomerID: sale.customerid, CustomerName: sale.customer });
      }

      const sizes = b.sizes.map(s => ({ size_code: s.size_code, qty: Number(s.qty), max: Number(s.qty) }));
      setRows(prev => {
        const i = prev.findIndex(r => r.Barcodes.length && r.Item === b.item && r.SeriesName === b.seriesname && r.CategoryName === b.categoryname);
        if (i < 0) {
          return [...prev, {
            Item: b.item, SeriesName: b.seriesname, CategoryName: b.categoryname,
            Barcodes: [{ barcode: b.barcode }], SizeRows: sizes.sort(bySize), Quantity: sum(sizes)
          }];
        }
        const r = prev[i];
        const merged = r.SizeRows.map(s => ({ ...s }));
        for (const s of sizes) {
          const ex = merged.find(x => x.size_code === s.size_code);
          if (ex) { ex.qty += s.qty; ex.max += s.max; } else merged.push({ ...s });
        }
        merged.sort(bySize);
        const next = [...prev];
        next[i] = { ...r, Barcodes: [...r.Barcodes, { barcode: b.barcode }], SizeRows: merged, Quantity: sum(merged) };
        return next;
      });
      setScanMsg({
        ok: true,
        text: `✓ ${b.barcode} – ${b.item} (${b.seriesname}): ` +
          b.sizes.map(s => `${s.size_code}${s.qty > 1 ? "×" + s.qty : ""}`).join(" ") +
          ` = ${b.total} pcs · sold ${fmtDate(sale.date)} to ${sale.customer || "?"} (bill ${sale.voucherno || "#" + sale.salesid})`
      });
    } catch (e) {
      setScanMsg({ ok: false, text: e?.response?.data?.error || "Could not check this barcode" });
    } finally {
      setScanning(false);
      setTimeout(() => scanRef.current?.focus(), 0);
    }
  };

  const setRowSize = (ri, size, value) => {
    setRows(prev => prev.map((r, i) => {
      if (i !== ri) return r;
      const sizes = r.SizeRows.map(s => {
        if (s.size_code !== size) return s;
        let q = Math.max(0, Math.floor(Number(value) || 0));
        if (s.max != null) q = Math.min(q, s.max);
        return { ...s, qty: q };
      });
      return { ...r, SizeRows: sizes, Quantity: sum(sizes) };
    }));
  };
  const removeRow = ri => setRows(prev => prev.filter((_, i) => i !== ri));

  // ---------------- LOOSE PIECES (no label) ----------------
  const pickItem = async p => {
    setPicked(p);
    setItem(p.item);
    setItemOpen(false);
    setLooseSizes(null);
    setLooseQty("");
    setLooseTouched(false);
    setTimeout(() => qtyRef.current?.focus(), 0);
    try {
      const r = await api.get(`/online/status-by-item/${encodeURIComponent(p.item)}`);
      if (r.data?.is_online) {
        const list = (r.data.sizes || []).map(s => ({ size_code: String(s).toUpperCase(), qty: 0 })).sort(bySize);
        setLooseSizes(list.length ? list : null);
      }
    } catch { /* plain pieces */ }
  };

  // same as the Sales Voucher: type the total pieces and they are spread over
  // the sizes (7 pcs over 5 sizes = 2,2,1,1,1; N/A left out). Change any size
  // by hand and the total follows the sizes.
  const spread = (list, total) => {
    const use = list.filter(s => !/^n\s*\/?\s*a$/i.test(s.size_code));
    const out = list.map(s => ({ ...s, qty: 0 }));
    let left = Math.max(0, Math.floor(Number(total) || 0));
    while (left > 0 && use.length) {
      for (const u of use) {
        if (left <= 0) break;
        out.find(x => x.size_code === u.size_code).qty++;
        left--;
      }
    }
    return out;
  };
  const onLooseQty = v => {
    setLooseQty(v);
    if (looseSizes && !looseTouched) setLooseSizes(prev => spread(prev, v));
  };
  const onLooseSize = (i, v) => {
    setLooseTouched(true);
    setLooseSizes(prev => {
      const next = prev.map((x, j) => j === i ? { ...x, qty: Math.max(0, Math.floor(Number(v) || 0)) } : x);
      setLooseQty(String(sum(next) || ""));
      return next;
    });
  };

  const addLoose = () => {
    if (!picked) { alert("Choose the design from the list"); return; }
    const sizes = looseSizes ? looseSizes.filter(s => s.qty > 0) : [];
    const qty = looseSizes ? sum(sizes) : Math.floor(Number(looseQty) || 0);
    if (qty <= 0) { alert("Enter the pieces"); return; }
    setRows(prev => [...prev, {
      Item: picked.item, SeriesName: picked.seriesname, CategoryName: picked.categoryname,
      Barcodes: [], SizeRows: sizes.map(s => ({ ...s, max: null })), Quantity: qty, loose: true
    }]);
    setPicked(null); setItem(""); setLooseSizes(null); setLooseQty(""); setLooseTouched(false);
    setDone(null);
  };

  // ---------------- SAVE ----------------
  const totalPcs = rows.reduce((a, r) => a + Number(r.Quantity || 0), 0);
  const canSave = customer && rows.length > 0 && rows.every(r => r.Quantity > 0);

  const save = async () => {
    setConfirm(false);
    setSaving(true);
    setError("");
    try {
      const r = await api.post("/returns", {
        UserName: user?.username,
        Location: location,
        CustomerID: customer.CustomerID,
        Note: note,
        Rows: rows.map(r => ({
          Item: r.Item, SeriesName: r.SeriesName, CategoryName: r.CategoryName,
          Quantity: r.Quantity,
          SizeRows: r.SizeRows.filter(s => s.qty > 0).map(s => ({ size_code: s.size_code, qty: s.qty })),
          Barcodes: r.Barcodes.map(b => b.barcode)
        }))
      });
      setDone({ returnId: r.data.returnId, pcs: r.data.pcs, customer: customer.CustomerName });
      setRows([]); setNote(""); setScanMsg(null);
      pickCustomer(null);
    } catch (e) {
      setError(e?.response?.data?.error || "Could not save the return");
    } finally {
      setSaving(false);
    }
  };

  const box = { background: "#fff", border: "1px solid #d6deeb", borderRadius: 8, padding: 12, marginBottom: 12 };
  const lbl = { fontSize: 12, color: "#555" };

  return (
    <div style={{ padding: 16, maxWidth: 1100 }}>
      {saving && <BusyOverlay title="Saving the return…" />}
      <h3 style={{ marginTop: 0 }}>↩ Sales Return</h3>

      {/* office + customer */}
      <div style={{ ...box, display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label>
          <div style={lbl}>Office (where it was sold from)</div>
          <select value={location} onChange={e => changeLocation(e.target.value)} style={{ fontSize: 15, padding: "4px 6px" }}>
            {LOCATIONS.map(l => <option key={l}>{l}</option>)}
          </select>
        </label>

        <div ref={custBox} style={{ position: "relative" }}>
          <div style={lbl}>Customer (fills in when you scan)</div>
          <input
            value={custText}
            placeholder="Type customer name"
            onChange={e => { setCustText(e.target.value); setCustomer(null); setCustOpen(true); }}
            onFocus={() => setCustOpen(true)}
            onKeyDown={e => { if (e.key === "Enter" && custMatches[0]) pickCustomer(custMatches[0]); }}
            style={{ width: 280, padding: "5px 8px", fontSize: 15, borderColor: customer ? "#2e7d32" : undefined }}
          />
          {customer && <span style={{ color: "#2e7d32", marginLeft: 6 }}>✓</span>}
          {custOpen && (
            <div style={{ position: "absolute", top: "100%", left: 0, zIndex: 20, width: 320, maxHeight: 280, overflowY: "auto",
                          background: "#fff", border: "1px solid #9bb3e0", borderRadius: 6, boxShadow: "0 4px 14px #0002" }}>
              {custMatches.length === 0
                ? <div style={{ padding: 8, color: "#777" }}>No customer found</div>
                : custMatches.map(c => (
                  <div key={c.CustomerID} onMouseDown={e => { e.preventDefault(); pickCustomer(c); }}
                       style={{ padding: "6px 10px", cursor: "pointer", borderBottom: "1px solid #eee" }}>
                    {c.CustomerName}
                  </div>
                ))}
            </div>
          )}
        </div>

        <label style={{ flex: 1, minWidth: 200 }}>
          <div style={lbl}>Note (optional)</div>
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. damaged, wrong size" style={{ width: "100%", padding: "5px 8px" }} />
        </label>
      </div>

      {/* scan */}
      <div style={box}>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <b>📷 Scan the old label</b>
          <BarcodeSuggest
            value={scanCode}
            onChange={setScanCode}
            onSubmit={onScan}
            location={location}
            all
            exclude={rows.flatMap(r => r.Barcodes.map(b => b.barcode))}
            inputRef={scanRef}
            placeholder="Scan or type barcode"
            disabled={scanning}
            style={{ width: 230, fontSize: 16, padding: "6px 8px" }}
          />
          {scanning && <span style={{ color: "#777" }}>Checking…</span>}
        </div>
        {scanMsg && (
          <div style={{ marginTop: 8, fontWeight: 600, color: scanMsg.ok ? "#2e7d32" : "#c62828" }}>
            {scanMsg.ok ? "" : "⚠ "}{scanMsg.text}
          </div>
        )}

        {/* loose pieces */}
        <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px dashed #ccd", display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div style={{ color: "#555", alignSelf: "center" }}>No label? Add loose pieces:</div>
          <div ref={itemBox} style={{ position: "relative" }}>
            <div style={lbl}>Design</div>
            <input
              value={item}
              placeholder="Design no."
              onChange={e => { setItem(e.target.value); setPicked(null); setLooseSizes(null); setItemOpen(true); setItemHi(0); }}
              onFocus={() => setItemOpen(true)}
              onKeyDown={e => {
                if (e.key === "ArrowDown") { e.preventDefault(); setItemHi(h => Math.min(itemMatches.length - 1, h + 1)); }
                else if (e.key === "ArrowUp") { e.preventDefault(); setItemHi(h => Math.max(0, h - 1)); }
                else if (e.key === "Enter" && itemMatches[itemHi]) pickItem(itemMatches[itemHi]);
              }}
              style={{ width: 130, padding: "5px 8px" }}
            />
            {itemOpen && itemMatches.length > 0 && (
              <div style={{ position: "absolute", top: "100%", left: 0, zIndex: 20, width: 300, maxHeight: 260, overflowY: "auto",
                            background: "#fff", border: "1px solid #9bb3e0", borderRadius: 6, boxShadow: "0 4px 14px #0002" }}>
                {itemMatches.map((p, i) => (
                  <div key={p.productid} onMouseDown={e => { e.preventDefault(); pickItem(p); }}
                       onMouseEnter={() => setItemHi(i)}
                       style={{ padding: "6px 10px", cursor: "pointer", borderBottom: "1px solid #eee", background: i === itemHi ? "#eef3ff" : "#fff" }}>
                    <b>{p.item}</b> <span style={{ color: "#555" }}>{p.seriesname} · {p.categoryname}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          {picked && (
            <div style={{ alignSelf: "center", padding: "4px 10px", borderRadius: 12, background: "#e8f0fe", color: "#1a3d8f", fontWeight: 600, whiteSpace: "nowrap" }}>
              {picked.seriesname || "No series"}
              <span style={{ fontWeight: 400, color: "#555" }}> · {picked.categoryname}</span>
              {looseSizes && <span style={{ marginLeft: 6, color: "green", fontWeight: 700 }}>ONLINE</span>}
            </div>
          )}
          {picked && (
            <label>
              <div style={lbl}>Qty</div>
              <input ref={qtyRef} type="number" min="1" value={looseQty} onChange={e => onLooseQty(e.target.value)} style={{ width: 70 }}
                     onKeyDown={e => { if (e.key === "Enter") addLoose(); }} />
            </label>
          )}
          {picked && <button type="button" onClick={addLoose}>+ Add</button>}
        </div>
        {picked && looseSizes && (
          <div style={{ marginTop: 10, padding: 10, border: "1px solid #ddd", borderRadius: 6, background: "#fafafa" }}>
            <b>Size Qty</b>
            <span style={{ marginLeft: 8, color: "#666", fontSize: 12 }}>
              {looseTouched ? "(edited by hand)" : "(auto-filled from quantity – change any size if needed)"}
            </span>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
              {looseSizes.map((s, i) => (
                <label key={s.size_code} style={{ textAlign: "center" }}>
                  <div style={lbl}>{s.size_code}</div>
                  <input type="number" min="0" value={s.qty || ""} style={{ width: 60 }}
                         onChange={e => onLooseSize(i, e.target.value)}
                         onKeyDown={e => { if (e.key === "Enter") addLoose(); }} />
                </label>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* lines */}
      {rows.length > 0 && (
        <table border="1" cellPadding="6" style={{ borderCollapse: "collapse", width: "100%", background: "#fff", marginBottom: 12 }}>
          <thead>
            <tr style={{ background: "#f3f6fb" }}>
              <th>Design</th><th>Series</th><th>Category</th><th>Sizes coming back</th><th>Pcs</th><th>Label</th><th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={ri}>
                <td><b>{r.Item}</b></td>
                <td>{r.SeriesName}</td>
                <td>{r.CategoryName}</td>
                <td>
                  {r.SizeRows.length === 0 ? <span style={{ color: "#777" }}>—</span> : (
                    <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                      {r.SizeRows.map(s => (
                        <label key={s.size_code} style={{ textAlign: "center", fontSize: 12 }}>
                          <div>{s.size_code}{s.max != null && <span style={{ color: "#999" }}> /{s.max}</span>}</div>
                          <input type="number" min="0" max={s.max ?? undefined} value={s.qty}
                                 onChange={e => setRowSize(ri, s.size_code, e.target.value)} style={{ width: 46 }} />
                        </label>
                      ))}
                    </span>
                  )}
                </td>
                <td align="right"><b>{r.Quantity}</b></td>
                <td style={{ fontSize: 13 }}>
                  {r.Barcodes.length
                    ? r.Barcodes.map(b => b.barcode).join(", ")
                    : <span style={{ color: "#8a6d00" }}>no label – will show in Create Barcode</span>}
                </td>
                <td><button type="button" onClick={() => removeRow(ri)} title="Remove">✕</button></td>
              </tr>
            ))}
            <tr style={{ background: "#f9fafc" }}>
              <td colSpan={4} align="right"><b>Total</b></td>
              <td align="right"><b>{totalPcs}</b></td>
              <td colSpan={2}></td>
            </tr>
          </tbody>
        </table>
      )}

      {error && <div style={{ color: "#c62828", fontWeight: 700, marginBottom: 10 }}>⚠ {error}</div>}
      {done && (
        <div style={{ background: "#e8f5e9", border: "1px solid #a5d6a7", borderRadius: 8, padding: 10, marginBottom: 10, fontWeight: 600 }}>
          ✓ Return #{done.returnId} saved – {done.pcs} pcs back in {location} stock from {done.customer}. Scanned labels can be sold again.
        </div>
      )}

      {rows.length > 0 && (
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <button type="button" disabled={!canSave || saving} onClick={() => setConfirm(true)}
                  style={{ fontSize: 16, fontWeight: 700, padding: "8px 18px", background: canSave ? "#2e7d32" : "#aaa", color: "#fff", border: 0, borderRadius: 6, cursor: canSave ? "pointer" : "default" }}>
            Save Return ({totalPcs} pcs)
          </button>
          {!customer && <span style={{ color: "#c62828" }}>Choose the customer first</span>}
          <button type="button" onClick={() => { if (window.confirm("Clear this return?")) { setRows([]); setScanMsg(null); } }}>Clear</button>
        </div>
      )}

      {confirm && (
        <div onClick={() => setConfirm(false)}
             style={{ position: "fixed", inset: 0, zIndex: 2000, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 10, padding: 20, width: 420, maxWidth: "92vw" }}>
            <h3 style={{ marginTop: 0 }}>Save this return?</h3>
            <div><b>{customer?.CustomerName}</b> → <b>{location}</b></div>
            <div style={{ margin: "8px 0", maxHeight: 220, overflowY: "auto" }}>
              {rows.map((r, i) => (
                <div key={i}>• {r.Item} {r.SeriesName}: <b>{r.Quantity}</b> pcs{r.Barcodes.length ? ` (${r.Barcodes.length} label${r.Barcodes.length > 1 ? "s" : ""})` : " (loose)"}</div>
              ))}
            </div>
            <div style={{ fontWeight: 700 }}>Total {totalPcs} pcs</div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 14 }}>
              <button type="button" onClick={() => setConfirm(false)}>Cancel</button>
              <button type="button" onClick={save} style={{ fontWeight: 700, background: "#2e7d32", color: "#fff", border: 0, borderRadius: 6, padding: "6px 14px" }}>Yes, save</button>
            </div>
          </div>
        </div>
      )}

      {/* recent */}
      <h4 style={{ marginTop: 26 }}>Recent returns – {location}</h4>
      {recent.length === 0
        ? <div style={{ color: "#777" }}>No returns yet.</div>
        : (
          <table border="1" cellPadding="5" style={{ borderCollapse: "collapse", width: "100%", background: "#fff", fontSize: 14 }}>
            <thead>
              <tr style={{ background: "#f3f6fb" }}><th>#</th><th>Date</th><th>Customer</th><th>Designs</th><th>Pcs</th><th>By</th><th>Note</th></tr>
            </thead>
            <tbody>
              {recent.map(r => (
                <tr key={r.ReturnID}>
                  <td>{r.ReturnID}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{fmtDate(r.Date)}</td>
                  <td>{r.Customer}</td>
                  <td>{r.Designs}</td>
                  <td align="right"><b>{r.Pcs}</b></td>
                  <td>{r.UserName}</td>
                  <td>{r.Note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
    </div>
  );
}
