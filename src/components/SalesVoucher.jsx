import React, { useEffect, useState, useRef } from "react";
import { api, postSales } from "../services/api";
import BarcodeSuggest from "./BarcodeSuggest";

const LOCATIONS = ["Jaipur", "Kolkata", "Ahmedabad"];

// editSalesId: open a saved bill for editing (from View Sales); onDone(saved) goes back
export default function SalesVoucher({ editSalesId = null, onDone = null }) {
  const editing = !!editSalesId;

  const user = JSON.parse(localStorage.getItem("kf_user"));

  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);

  const [location, setLocation] = useState(LOCATIONS[0]);
  const [customer, setCustomer] = useState("");
  const [voucherNo, setVoucherNo] = useState("");

  const [item, setItem] = useState("");
  const [qty, setQty] = useState("");
  const [selectedProduct, setSelectedProduct] = useState(null);

  const [rows, setRows] = useState([]);

  const [itemSuggestions, setItemSuggestions] = useState([]);
  const [showItemSug, setShowItemSug] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(-1);

  const [isOnlineEnabled, setIsOnlineEnabled] = useState(false);
  const [enabledSizes, setEnabledSizes] = useState([]);
  const [sizeQty, setSizeQty] = useState({});
  // true once the user types a size by hand (then auto-fill stops)
  const [sizesTouched, setSizesTouched] = useState(false);
const [availableSizeStock, setAvailableSizeStock] =
  useState({});
  const [loading, setLoading] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const itemRef = useRef(null);
  const itemInputRef = useRef(null);

  // ---------------- BARCODE SCAN ----------------
  const [scanCode, setScanCode] = useState("");
  const [scanMsg, setScanMsg] = useState(null);     // { ok, text }
  const [scanning, setScanning] = useState(false);
  const scanRef = useRef(null);
  const hasBarcodes = rows.some(r => (r.Barcodes || []).length > 0);

  // ---------------- EDITING A SAVED BILL ----------------
  const [editLoaded, setEditLoaded] = useState(!editing);
  const [editBlocked, setEditBlocked] = useState("");
  const [billSizes, setBillSizes] = useState([]);   // this bill's own pieces per design+size
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!editSalesId) return;
    let stale = false;
    api.get(`/sales/${editSalesId}/edit`)
      .then(r => {
        if (stale) return;
        const h = r.data.header || {};
        setLocation(h.Location || LOCATIONS[0]);
        setCustomer(h.Customer || "");
        setVoucherNo(h.VoucherNo || "");
        setRows(r.data.rows || []);
        setBillSizes(r.data.billSizes || []);
        setEditBlocked(r.data.blocked || "");
        setEditLoaded(true);
      })
      .catch(e => {
        if (stale) return;
        alert(e?.response?.data?.error || "Could not open this bill");
        onDoneRef.current && onDoneRef.current(false);
      });
    return () => { stale = true; };
  }, [editSalesId]);

  // ---------------- LOAD DATA ----------------

  useEffect(() => {
    async function load() {
      const p = await api.get("/products");
console.log(p.data[0]);
      const cu = await api.get("/customers");

      setProducts(
  (p.data || []).map(r => ({
  productid: r.ProductID,

  item: r.Item,

  seriesname:
    r.SeriesName,

  categoryname:
    r.CategoryName,

  isonline:
    r.IsOnline
}))
);

      setCustomers(cu.data || []);
    }

    load().catch(() => alert("Failed to load data"));
  }, []);

  // ---------------- HIDE DROPDOWN ----------------

  useEffect(() => {
    const handler = e => {
      if (itemRef.current && !itemRef.current.contains(e.target)) {
        setShowItemSug(false);
      }
    };
    document.addEventListener("click", handler);
    return () => document.removeEventListener("click", handler);
  }, []);

  // ---------------- ITEM CHANGE ----------------

  const onItemChange = (val) => {
    setItem(val);
    setSelectedProduct(null);
    setHighlightIndex(-1);
    setIsOnlineEnabled(false);
    setEnabledSizes([]);
    setSizeQty({});
    setSizesTouched(false);
    setAvailableSizeStock({});

    if (!val) {
      setShowItemSug(false);
      return;
    }

    const q = val.toLowerCase();
    const matches = products
      .filter(p => p.item.toLowerCase().includes(q))
      .slice(0, 10);

    setItemSuggestions(matches);
    setShowItemSug(matches.length > 0);
  };

  const selectProduct = async (p) => {
    setSelectedProduct(p);
    setItem(p.item);
    setShowItemSug(false);
    setHighlightIndex(-1);

    try {
      const res = await api.get(`/online/status-by-item/${p.item}`);
            if (res.data?.is_online) {

        setIsOnlineEnabled(true);

        setEnabledSizes(
          res.data.sizes || []
        );

        setSizeQty({});
        setSizesTouched(false);

        // ------------------------------
        // LOAD LIVE SIZE STOCK
        // ------------------------------

        const locationMap = {
          Jaipur: 1,
          Kolkata: 2,
          Ahmedabad: 3
        };

        const locationid =
          locationMap[location];

        if (locationid) {

          const stockRes =
            await api.get(
              `/online/location-size-stock/${p.productid}/${locationid}`
            );

          const stockMap = {};

          (stockRes.data || [])
            .forEach(r => {

            stockMap[r.size_code] =
              Number(r.qty || 0);

          });

          // editing: this bill's own pieces are available again
          billSizes
            .filter(b => Number(b.productid) === Number(p.productid))
            .forEach(b => {
              stockMap[b.size_code] = (stockMap[b.size_code] || 0) + Number(b.qty || 0);
            });

          setAvailableSizeStock(
            stockMap
          );
        }
      }
    } catch {}
  };

  // ---------------- AUTO-FILL SIZES ----------------
  // Spreads the quantity over the sizes (N/A left out): 5 pcs over
  // 5 sizes = 1 each, 7 pcs = 2,2,1,1,1. Sizes without stock at this
  // location are skipped. Stops as soon as a size is typed by hand.
  useEffect(() => {
    if (!isOnlineEnabled || sizesTouched) return;
    const total = Number(qty) || 0;
    const sizes = enabledSizes.filter(sz => !/^n\s*\/?\s*a$/i.test(String(sz).trim()));
    if (!total || !sizes.length) { setSizeQty({}); return; }

    const hasStockInfo = Object.keys(availableSizeStock).length > 0;
    const room = sz => hasStockInfo ? Number(availableSizeStock[sz] || 0) : Infinity;

    const filled = {};
    let left = total;
    while (left > 0) {
      let placed = false;
      for (const sz of sizes) {
        if (left <= 0) break;
        if ((filled[sz] || 0) < room(sz)) {
          filled[sz] = (filled[sz] || 0) + 1;
          left--;
          placed = true;
        }
      }
      if (!placed) break;   // not enough stock in these sizes
    }
    setSizeQty(filled);
  }, [qty, isOnlineEnabled, enabledSizes, availableSizeStock, sizesTouched]);

  const totalSizeQty = Object.values(sizeQty)
    .map(Number)
    .reduce((a, b) => a + b, 0);

  const totalQty = rows.reduce(
    (sum, r) => sum + Number(r.Quantity || 0),
    0
  );

  // ---------------- SCAN A BUNDLE ----------------
  // The USB scanner types the code and presses Enter. The bundle's design
  // and sizes are filled in by themselves – no typing, no wrong design.
  // ADM-3401 / adm3401 / 3401 → "3401"; older KF-A7K92M → "A7K92M"
  const codeKey = v => {
    const s = String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const m = s.match(/^[A-Z]{0,3}(\d+)$/);
    return m ? m[1] : s.slice(-6);
  };

  const onScan = async picked => {
    const v = String(picked ?? scanCode).trim();
    setScanCode("");
    if (!v) return;

    if (rows.some(r => (r.Barcodes || []).some(b => codeKey(b.barcode) === codeKey(v)))) {
      setScanMsg({ ok: false, text: `${v.toUpperCase()} is already in this voucher` });
      return;
    }

    try {
      setScanning(true);
      const res = await api.get(`/barcode/scan/${encodeURIComponent(v)}`,
        editing ? { location, editSale: editSalesId } : { location });
      const b = res.data;
      const bundle = { barcode: b.barcode, sizes: b.sizes };

      setRows(prev => {
        const i = prev.findIndex(r =>
          (r.Barcodes || []).length > 0 &&
          r.Item === b.item && r.SeriesName === b.seriesname && r.CategoryName === b.categoryname);

        if (i < 0) {
          return [...prev, {
            Item: b.item,
            SeriesName: b.seriesname,
            CategoryName: b.categoryname,
            Quantity: b.total,
            SizeRows: b.sizes.map(s => ({ size_code: s.size_code, qty: Number(s.qty) })),
            Barcodes: [bundle]
          }];
        }

        // same design scanned again: add this bundle's pieces to that line
        const r = prev[i];
        const sizes = r.SizeRows.map(s => ({ ...s }));
        for (const s of b.sizes) {
          const ex = sizes.find(x => x.size_code === s.size_code);
          if (ex) ex.qty += Number(s.qty); else sizes.push({ size_code: s.size_code, qty: Number(s.qty) });
        }
        const next = [...prev];
        next[i] = {
          ...r,
          SizeRows: sizes,
          Quantity: sizes.reduce((a, s) => a + Number(s.qty || 0), 0),
          Barcodes: [...r.Barcodes, bundle]
        };
        return next;
      });

      setScanMsg({
        ok: true,
        text: `✓ ${b.barcode} – ${b.item} (${b.seriesname}): ` +
          b.sizes.map(s => `${s.size_code}${s.qty > 1 ? "×" + s.qty : ""}`).join(" ") + ` = ${b.total} pcs`
      });
    } catch (e) {
      setScanMsg({ ok: false, text: e?.response?.data?.error || "Could not check this barcode" });
    } finally {
      setScanning(false);
      setTimeout(() => scanRef.current?.focus(), 0);
    }
  };

  // change a size on a scanned line (e.g. customer doesn't want M):
  // the pieces not sold simply stay in their bundle
  const setRowSize = (rowIndex, size, value) => {
    setRows(prev => prev.map((r, i) => {
      if (i !== rowIndex) return r;
      const sizes = r.SizeRows.map(s => s.size_code === size ? { ...s, qty: Math.max(0, Number(value) || 0) } : s);
      return { ...r, SizeRows: sizes, Quantity: sizes.reduce((a, s) => a + Number(s.qty || 0), 0) };
    }));
  };

  // ---------------- ADD ROW ----------------

  const onAddRow = () => {
    if (!selectedProduct || !qty) {
      alert("Select item and quantity");
      return;
    }
    if (isOnlineEnabled) {

      if (
        totalSizeQty !== Number(qty)
      ) {

        alert(
          "Size total must equal quantity"
        );

        return;
      }

      // --------------------------------
      // VALIDATE AVAILABLE STOCK
      // --------------------------------

      for (const [sz, q] of Object.entries(sizeQty)) {

        const enteredQty =
          Number(q || 0);

        const availableQty =
          Number(
            availableSizeStock[sz] || 0
          );

        if (enteredQty > availableQty) {

          alert(
            `${sz} exceeds available stock`
          );

          return;
        }
      }
    }

        setRows(r => [
      ...r,
      {
        Item: selectedProduct.item,

        SeriesName:
          selectedProduct.seriesname,

        CategoryName:
          selectedProduct.categoryname,

        Quantity:
          Number(qty),

        // --------------------------------
        // BACKEND EXPECTS SizeRows
        // --------------------------------

        SizeRows:
          isOnlineEnabled
            ? Object.entries(sizeQty)
                .filter(
                  ([, q]) => Number(q || 0) > 0
                )
                .map(
                  ([size_code, q]) => ({
                    size_code,
                    qty: Number(q)
                  })
                )
            : []
      }
    ]);

    setItem("");
    setQty("");
    setSelectedProduct(null);
    setIsOnlineEnabled(false);
    setEnabledSizes([]);
    setSizeQty({});
    setSizesTouched(false);
    setHighlightIndex(-1);

    setTimeout(() => {
      itemInputRef.current?.focus();
    }, 0);
  };

  const removeRow = (i) =>
    setRows(rows.filter((_, x) => x !== i));

  // ---------------- SUBMIT ----------------

  // Customer must come from the customer list, so the sale is
  // linked to the right customer (timeline, follow-ups, suggestions)
  const normName = s => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();

  const findCustomer = name =>
    customers.find(c => normName(c.CustomerName) === normName(name));

  const onSubmit = async () => {
    if (!rows.length) {
      alert("No items added");
      return;
    }

    if (!customer.trim()) {
      alert("Please choose a customer");
      return;
    }

    if (!findCustomer(customer)) {
      const ok = window.confirm(
        `"${customer.trim()}" is not in the customer list.\n\n` +
        "Press OK to add it as a NEW customer,\n" +
        "or Cancel to go back and pick from the list."
      );
      if (!ok) return;

      try {
        const r = await api.post("/customers", { CustomerName: customer.trim() });
        const added = { CustomerID: r.data.CustomerID, CustomerName: r.data.CustomerName };
        setCustomers(prev => [...prev, added]);
        setCustomer(added.CustomerName);
      } catch (err) {
        alert(err.response?.data?.error || "Could not add customer");
        return;
      }
    }

    setShowConfirm(true);
  };

  const confirmSubmit = async () => {
    const picked = findCustomer(customer);

    const payload = {
      UserName: user.username,
      Location: location,
      Customer: picked ? picked.CustomerName : customer,
      CustomerID: picked ? picked.CustomerID : null,
      VoucherNo: voucherNo || null,
      Rows: rows
        .filter(r => Number(r.Quantity || 0) > 0)
        .map(r => (r.Barcodes || []).length
          ? { ...r, SizeRows: r.SizeRows.filter(s => Number(s.qty) > 0) }
          : r)
    };

    try {
      setShowConfirm(false);
      setLoading(true);

      if (editing) {
        const res = await api.put(`/sales/${editSalesId}`, payload);
        if (res.data?.success) {
          alert(`Bill #${editSalesId} updated`);
          onDone && onDone(true);
        }
        return;
      }

      const res = await postSales(payload);

      if (res.data?.success) {
        alert("Sales saved");
        setRows([]);
        setScanMsg(null);
        setCustomer("");
        setVoucherNo("");
      }
    } catch (err) {
      alert((editing ? "Edit not saved: " : "Sales failed: ") + (err?.response?.data?.error || "please try again"));
    } finally {
      setLoading(false);
    }
  };

  // ---------------- CLEAR / KEYS ----------------
  const clearAll = () => {
    if (editing || loading) return;
    if (rows.length && !window.confirm("Clear this voucher?")) return;
    setRows([]);
    setScanMsg(null);
    setCustomer("");
    setVoucherNo("");
    setItem("");
    setQty("");
    setSelectedProduct(null);
    setIsOnlineEnabled(false);
    setEnabledSizes([]);
    setSizeQty({});
    setSizesTouched(false);
    setTimeout(() => scanRef.current?.focus(), 0);
  };

  // F2 = save, Esc = clear (like the Ramdev screen)
  const keyRef = useRef({});
  keyRef.current = { onSubmit, clearAll, showConfirm, confirmSubmit };
  useEffect(() => {
    const h = e => {
      const k = keyRef.current;
      if (e.key === "F2") {
        e.preventDefault();
        if (k.showConfirm) k.confirmSubmit(); else k.onSubmit();
      } else if (e.key === "Escape") {
        if (k.showConfirm) { setShowConfirm(false); return; }
        if (document.activeElement && document.activeElement.tagName === "INPUT" && document.activeElement.value) return;
        k.clearAll();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // ---------------- UI ----------------
  const seriesTotals = rows.reduce((acc, r) => {
    const series = r.SeriesName || "Unknown";
    acc[series] = (acc[series] || 0) + Number(r.Quantity || 0);
    return acc;
  }, {});
  const seriesList = Object.entries(seriesTotals).sort((a, b) => b[1] - a[1]);
  const designCount = new Set(rows.filter(r => Number(r.Quantity || 0) > 0).map(r => r.Item)).size;
  const saveDisabled = loading || (editing && (!editLoaded || !!editBlocked));

  return (
    <div style={S.page}>

      {/* ============ LEFT: scan + lines ============ */}
      <div style={S.main}>

        {editing && (
          <div style={S.editBar}>
            <b>✏ Edit Sale #{editSalesId}</b>
            <button type="button" onClick={() => onDone && onDone(false)} style={S.linkBtn}>← Back without saving</button>
          </div>
        )}
        {editing && !editLoaded && <div style={{ padding: 10 }}>Loading bill…</div>}
        {editing && editBlocked && (
          <div style={{ ...S.banner, background: "#fdecea", borderColor: "#f5b5b0", color: "#c62828", fontWeight: 600 }}>⚠ {editBlocked}</div>
        )}
        {editing && editLoaded && !editBlocked && (
          <div style={{ ...S.banner, background: "#fff8e1", borderColor: "#f0d58a" }}>
            Editing a saved bill: change sizes, remove lines (×) or add designs, then <b>Save changes</b>.
            Removed labels go back to stock with the same label. The owners get a WhatsApp message with what changed.
          </div>
        )}

        {/* scan */}
        <div style={S.scanRow}>
          <BarcodeSuggest
            inputRef={scanRef}
            value={scanCode}
            onChange={setScanCode}
            onSubmit={onScan}
            location={location}
            exclude={rows.flatMap(r => (r.Barcodes || []).map(b => b.barcode))}
            placeholder="Scan barcode (or type code + Enter)"
            disabled={loading || scanning}
            style={S.scanInput}
            wrapStyle={{ flex: 1, display: "block" }}
          />
          {scanMsg && (
            <span style={{ ...S.chip, ...(scanMsg.ok ? S.chipOk : S.chipBad) }} title={scanMsg.text}>
              {scanMsg.ok ? "" : "⚠ "}{scanMsg.text}
            </span>
          )}
        </div>

        {/* type a design (goods without a label) */}
        <div style={S.typeRow}>
          <div ref={itemRef} style={{ position: "relative" }}>
            <input
              ref={itemInputRef}
              value={item}
              onChange={e => onItemChange(e.target.value)}
              placeholder="Or type design no…"
              disabled={loading}
              style={{ ...S.input, width: 190 }}
              onKeyDown={e => {
                if (!showItemSug) return;
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setHighlightIndex(prev => (prev < itemSuggestions.length - 1 ? prev + 1 : prev));
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setHighlightIndex(prev => (prev > 0 ? prev - 1 : 0));
                }
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (highlightIndex >= 0) selectProduct(itemSuggestions[highlightIndex]);
                }
              }}
            />
            {showItemSug && (
              <div style={S.sugBox}>
                {itemSuggestions.map((p, i) => (
                  <div
                    key={i}
                    onClick={() => selectProduct(p)}
                    style={{ ...S.sugItem, background: i === highlightIndex ? "#e8f0fe" : "#fff" }}
                  >
                    <b>{p.item}</b>
                    {p.seriesname && <span style={{ marginLeft: 8, color: "#667" }}>· {p.seriesname}</span>}
                    {p.isonline && <span style={{ marginLeft: 8, color: "#2e7d32", fontWeight: 700, fontSize: 11 }}>ONLINE</span>}
                  </div>
                ))}
              </div>
            )}
          </div>

          {selectedProduct && (
            <span style={S.seriesPill} title="Series · Category of the selected design">
              {selectedProduct.seriesname || "No series"}
              {selectedProduct.categoryname && <span style={{ fontWeight: 400, color: "#667" }}> · {selectedProduct.categoryname}</span>}
            </span>
          )}

          <input
            type="number"
            value={qty}
            onChange={e => setQty(e.target.value)}
            placeholder="Qty"
            disabled={loading}
            style={{ ...S.input, width: 70 }}
            onKeyDown={e => { if (e.key === "Enter") onAddRow(); }}
          />

          {isOnlineEnabled && enabledSizes.map(sz => (
            <label key={sz} style={S.sizeBox} title={`Available: ${availableSizeStock[sz] || 0}`}>
              <span style={S.sizeLbl}>{sz} <span style={{ color: "#99a" }}>({availableSizeStock[sz] || 0})</span></span>
              <input
                type="number"
                value={sizeQty[sz] || ""}
                onChange={e => {
                  setSizesTouched(true);
                  setSizeQty({ ...sizeQty, [sz]: Number(e.target.value) });
                }}
                style={{ ...S.input, width: 52, padding: "3px 5px" }}
              />
            </label>
          ))}
          {isOnlineEnabled && (
            <span style={{ fontSize: 12, color: totalSizeQty === Number(qty || 0) ? "#2e7d32" : "#c25e00", fontWeight: 600 }}>
              {totalSizeQty}/{qty || 0}{!sizesTouched && qty ? " auto" : ""}
            </span>
          )}

          <button type="button" onClick={onAddRow} disabled={loading} style={S.addBtn}>Add</button>
        </div>

        {/* lines */}
        <div style={{ flex: 1, overflow: "auto" }}>
          <table style={S.table}>
            <thead>
              <tr>
                <th style={{ ...S.th, width: 34, textAlign: "right" }}>#</th>
                <th style={S.th}>Design</th>
                <th style={S.th}>Series</th>
                <th style={S.th}>Category</th>
                <th style={S.th}>Sizes</th>
                <th style={{ ...S.th, textAlign: "right" }}>Pcs</th>
                <th style={{ ...S.th, width: 30 }}></th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan={7} style={{ padding: 30, textAlign: "center", color: "#99a" }}>Scan a barcode or type a design to start</td></tr>
              )}
              {rows.map((r, i) => {
                const scanned = (r.Barcodes || []).length > 0;
                return (
                  <tr key={i} style={{ background: scanned ? "#e9f8ee" : i % 2 ? "#fafbfd" : "#fff" }}>
                    <td style={{ ...S.td, textAlign: "right", color: "#889" }}>{i + 1}</td>
                    <td style={S.td}>
                      <b>{r.Item}</b>
                      {scanned && (
                        <div style={{ fontSize: 11, color: "#1a3d8f", marginTop: 2 }}>📦 {r.Barcodes.map(b => b.barcode).join(", ")}</div>
                      )}
                    </td>
                    <td style={{ ...S.td, fontWeight: 600 }}>{r.SeriesName}</td>
                    <td style={{ ...S.td, color: "#556" }}>{r.CategoryName}</td>
                    <td style={S.td}>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                        {scanned
                          ? r.SizeRows.map(s => (
                            <label key={s.size_code} style={{ fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" }}>
                              {s.size_code}{" "}
                              <input
                                type="number"
                                min="0"
                                value={s.qty}
                                onChange={e => setRowSize(i, s.size_code, e.target.value)}
                                style={{ ...S.input, width: 42, padding: "2px 4px" }}
                              />
                            </label>
                          ))
                          : (r.SizeRows || []).map(s => (
                            <span key={s.size_code} style={{ fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" }}>
                              {s.size_code}{s.qty}
                            </span>
                          ))}
                      </div>
                    </td>
                    <td style={{ ...S.td, textAlign: "right", fontWeight: 800 }}>{r.Quantity}</td>
                    <td style={{ ...S.td, textAlign: "center" }}>
                      <button type="button" onClick={() => removeRow(i)} style={S.xBtn} title="Remove this line">×</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ============ RIGHT: customer + totals ============ */}
      <div style={S.side}>
        <div style={S.field}>
          <div style={S.lbl}>Office</div>
          <select
            value={location}
            onChange={e => setLocation(e.target.value)}
            disabled={loading || hasBarcodes || editing}
            title={editing ? "The office of a saved bill can't be changed" : hasBarcodes ? "Scanned bundles belong to this location – remove them to change it" : undefined}
            style={S.input}
          >
            {LOCATIONS.map(l => <option key={l}>{l}</option>)}
          </select>
        </div>

        <div style={S.field}>
          <div style={S.lbl}>Customer name *</div>
          <input
            list="customerList"
            placeholder="Type to search"
            value={customer}
            onChange={e => setCustomer(e.target.value)}
            disabled={loading}
            style={S.input}
          />
          <datalist id="customerList">
            {customers.map(c => <option key={c.CustomerID} value={c.CustomerName} />)}
          </datalist>
        </div>

        <div style={S.field}>
          <div style={S.lbl}>Voucher no</div>
          <input placeholder="Optional" value={voucherNo} onChange={e => setVoucherNo(e.target.value)} disabled={loading} style={S.input} />
        </div>

        <div style={S.totalBox}>
          <div style={{ fontSize: 34, fontWeight: 800, lineHeight: 1.1 }}>{totalQty}</div>
          <div style={{ color: "#667", fontSize: 12 }}>pieces · {designCount} design{designCount === 1 ? "" : "s"}</div>
        </div>

        <div style={{ flex: 1, overflow: "auto" }}>
          {seriesList.length > 0 && <div style={{ ...S.lbl, marginBottom: 4 }}>Series</div>}
          {seriesList.map(([name, q]) => (
            <div key={name} style={S.seriesRow}>
              <span>{name}</span>
              <b>{q}</b>
            </div>
          ))}
        </div>

        <button type="button" onClick={onSubmit} disabled={saveDisabled} style={{ ...S.saveBtn, opacity: saveDisabled ? 0.5 : 1 }}>
          {editing ? "Save changes (F2)" : "Save sale (F2)"}
        </button>
        {!editing && (
          <button type="button" onClick={clearAll} disabled={loading} style={S.clearBtn}>Clear (Esc)</button>
        )}
      </div>

      {/* CONFIRM MODAL */}
      {showConfirm && (
        <div className="confirm-overlay">
          <div className="confirm-box">
            <h3>{editing ? `Save changes to Bill #${editSalesId}?` : "Confirm Sales Posting"}</h3>
            <div><strong>Location:</strong> {location}</div>
            <div><strong>Customer:</strong> {customer || "-"}</div>
            {seriesList.map(([series, q]) => (
              <div key={series}><strong>{series}</strong> - {q} pcs</div>
            ))}
            <div><strong>Total Pieces:</strong> {totalQty}</div>
            <div className="confirm-actions">
              <button onClick={() => setShowConfirm(false)}>Back</button>
              <button onClick={confirmSubmit}>Confirm (F2)</button>
            </div>
          </div>
        </div>
      )}

      {loading && (
        <div className="loading-overlay">
          Posting... Please wait
        </div>
      )}
    </div>
  );
}

// ---------------- LOOK (same style as the Ramdev sales screen) ----------------
const S = {
  page: { display: "flex", gap: 0, height: "calc(100vh - 90px)", minHeight: 480, background: "#fff", border: "1px solid #e3e7ef", borderRadius: 6, overflow: "hidden", fontSize: 13 },
  main: { flex: 1, display: "flex", flexDirection: "column", minWidth: 0, padding: 8 },
  side: { width: 290, borderLeft: "1px solid #e3e7ef", background: "#fbfcfe", padding: 10, display: "flex", flexDirection: "column", gap: 8 },
  editBar: { display: "flex", alignItems: "center", gap: 12, padding: "4px 2px 8px", fontSize: 15 },
  linkBtn: { border: "1px solid #ccd", background: "#fff", borderRadius: 4, padding: "3px 10px", cursor: "pointer" },
  banner: { margin: "0 0 8px", padding: "8px 12px", border: "1px solid", borderRadius: 6, fontSize: 12 },
  scanRow: { display: "flex", gap: 8, alignItems: "center" },
  scanInput: { flex: 1, width: "100%", fontSize: 14, padding: "8px 10px", border: "2px solid #3157d5", borderRadius: 5, outline: "none", boxSizing: "border-box" },
  chip: { padding: "6px 10px", borderRadius: 5, fontSize: 12, fontWeight: 600, maxWidth: "45%", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  chipOk: { background: "#e6f6ea", color: "#1e7a34", border: "1px solid #bfe5c8" },
  chipBad: { background: "#fdecea", color: "#c62828", border: "1px solid #f5b5b0" },
  typeRow: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "8px 0", borderBottom: "1px solid #eef0f5" },
  input: { border: "1px solid #cfd5e2", borderRadius: 4, padding: "5px 7px", fontSize: 13, width: "100%", boxSizing: "border-box", background: "#fff" },
  sugBox: { position: "absolute", top: "100%", left: 0, zIndex: 20, background: "#fff", border: "1px solid #cfd5e2", borderRadius: 4, boxShadow: "0 6px 18px rgba(0,0,0,.12)", minWidth: 260, maxHeight: 300, overflow: "auto" },
  sugItem: { padding: "6px 10px", cursor: "pointer", borderBottom: "1px solid #f2f3f7" },
  seriesPill: { padding: "3px 10px", borderRadius: 12, background: "#e8f0fe", color: "#1a3d8f", fontWeight: 600, whiteSpace: "nowrap", fontSize: 12 },
  sizeBox: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 1 },
  sizeLbl: { fontSize: 11, fontWeight: 600 },
  addBtn: { background: "#3157d5", color: "#fff", border: 0, borderRadius: 4, padding: "6px 16px", fontWeight: 600, cursor: "pointer" },
  table: { width: "100%", borderCollapse: "collapse" },
  th: { textAlign: "left", fontSize: 11, fontWeight: 700, color: "#667", textTransform: "uppercase", padding: "7px 8px", borderBottom: "1px solid #e3e7ef", position: "sticky", top: 0, background: "#fff" },
  td: { padding: "6px 8px", borderBottom: "1px solid #f0f2f6", verticalAlign: "middle" },
  xBtn: { border: 0, background: "transparent", color: "#c62828", fontSize: 16, cursor: "pointer", lineHeight: 1 },
  field: { display: "flex", flexDirection: "column", gap: 3 },
  lbl: { fontSize: 11, fontWeight: 700, color: "#445" },
  totalBox: { textAlign: "center", borderTop: "1px solid #e3e7ef", borderBottom: "1px solid #e3e7ef", padding: "10px 0", marginTop: 4 },
  seriesRow: { display: "flex", justifyContent: "space-between", padding: "4px 2px", borderBottom: "1px dashed #e6e9f0", fontSize: 12 },
  saveBtn: { background: "#3157d5", color: "#fff", border: 0, borderRadius: 5, padding: "10px 0", fontWeight: 700, cursor: "pointer", fontSize: 13 },
  clearBtn: { background: "#fff", color: "#222", border: "1px solid #cfd5e2", borderRadius: 5, padding: "8px 0", fontWeight: 600, cursor: "pointer" },
};
