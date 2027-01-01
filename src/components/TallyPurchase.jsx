import React, { useState } from "react";
import { decodeTallyFile, readSalesFile, makePurchaseFile } from "../utils/tallyConvert";

// ==========================================================
// TALLY: SALES → PURCHASE (between our own firms)
//  1. the selling firm exports its sales voucher(s) from Tally (Alt+E → XML)
//  2. choose that file + the buying firm, check the supplier (party) name
//  3. download the purchase file and import it into the buying firm
// ==========================================================
const FIRMS = ["RCPL", "KFJ", "KFA", "KT", "APF"];
const d8 = s => (/^\d{8}$/.test(s) ? `${s.slice(6)}-${s.slice(4, 6)}-${s.slice(0, 4)}` : s);
const rs = v => (v === "" || v == null ? "" : Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const memKey = (buyer, seller) => `kf_tally_supplier_${buyer}_${String(seller).toLowerCase()}`;
const recall = k => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const remember = (k, v) => { try { localStorage.setItem(k, v); } catch { /* not available */ } };

export default function TallyPurchase() {
  const [buyer, setBuyer] = useState(recall("kf_tally_buyer"));
  const [file, setFile] = useState(null);          // { name, seller, vouchers }
  const [picked, setPicked] = useState({});        // voucher index → true
  const [supplier, setSupplier] = useState("");
  const [err, setErr] = useState("");

  const onFile = async e => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setErr("");
    try {
      const data = readSalesFile(decodeTallyFile(await f.arrayBuffer()));
      if (!data.vouchers.length) throw new Error("No sales invoices with items in this file");
      setFile({ name: f.name, ...data });
      setPicked(Object.fromEntries(data.vouchers.map((_, i) => [i, true])));
      setSupplier((buyer && recall(memKey(buyer, data.seller))) || data.seller);
    } catch (x) {
      setFile(null);
      setErr(x.message || "Could not read this file");
    }
  };

  const pickBuyer = b => {
    setBuyer(b);
    remember("kf_tally_buyer", b);
    if (file) setSupplier(recall(memKey(b, file.seller)) || file.seller);
  };

  const chosen = file ? file.vouchers.filter((_, i) => picked[i]) : [];
  const others = [...new Set(chosen.flatMap(v => v.others))];
  const ready = buyer && chosen.length && supplier.trim();

  const download = () => {
    const name = supplier.trim().replace(/\s+/g, " ");
    remember(memKey(buyer, file.seller), name);
    const xml = makePurchaseFile(chosen, name);
    const url = URL.createObjectURL(new Blob([xml], { type: "application/xml" }));
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `Tally-${buyer}-Purchase-from-${name.replace(/[^A-Za-z0-9]+/g, "-").slice(0, 30)}-${stamp}.xml`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    alert(`${chosen.length} purchase voucher(s) made for ${buyer}.\n\nIn ${buyer}'s Tally: Import → Transactions → choose this file.`);
  };

  const btn = on => ({ padding: "6px 12px", borderRadius: 4, border: "1px solid #2e7d32", background: on ? "#2e7d32" : "#fff", color: on ? "#fff" : "#2e7d32", fontWeight: 600, cursor: "pointer" });

  return (
    <div style={{ padding: 18, maxWidth: 1000 }}>
      <h2 style={{ marginTop: 0 }}>Tally: Sales → Purchase</h2>
      <div style={{ color: "#555", marginBottom: 14, fontSize: 14 }}>
        For goods sold by one of our firms to another. In the <b>selling</b> firm's Tally, export the sales invoice(s) as XML
        (Alt+E → Export, format XML). Choose that file here, pick the <b>buying</b> firm, and import the file you get into it.
        Invoice no., items, batches, rates, discount and GST are copied exactly from the seller's Tally.
      </div>

      <div style={{ display: "flex", gap: 24, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>1. Seller's Tally sales file (XML)</div>
          <input type="file" accept=".xml,text/xml,application/xml" onChange={onFile} />
        </div>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>2. Buying firm *</div>
          <div style={{ display: "flex", gap: 6 }}>
            {FIRMS.map(f => <button key={f} type="button" onClick={() => pickBuyer(f)} style={btn(buyer === f)}>{f}</button>)}
          </div>
        </div>
      </div>

      {err && <div style={{ color: "#c62828", fontWeight: 600, marginBottom: 10 }}>⚠ {err}</div>}

      {file && (
        <>
          <div style={{ marginBottom: 10, fontSize: 14 }}>
            File <b>{file.name}</b> · seller company in the file: <b>{file.seller || "?"}</b> · {file.vouchers.length} invoice(s)
          </div>
          <label style={{ display: "block", marginBottom: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>3. Supplier name in {buyer || "the buying firm"}'s Tally *</div>
            <input value={supplier} onChange={e => setSupplier(e.target.value)} placeholder="Party name exactly as in the buying firm"
              style={{ width: 340, padding: "5px 7px", border: `1px solid ${supplier.trim() ? "#cfd5e2" : "#e57373"}`, borderRadius: 4 }} />
            <span style={{ marginLeft: 8, color: "#777", fontSize: 12 }}>remembered for this seller → buyer</span>
          </label>

          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13, background: "#fff" }}>
            <thead>
              <tr style={{ background: "#f3f6fb" }}>
                <th style={{ padding: 6 }}>
                  <input type="checkbox" checked={chosen.length === file.vouchers.length}
                    onChange={e => setPicked(Object.fromEntries(file.vouchers.map((_, i) => [i, e.target.checked])))} />
                </th>
                <th style={{ padding: 6, textAlign: "left" }}>Seller's invoice no.</th>
                <th style={{ padding: 6, textAlign: "left" }}>Date</th>
                <th style={{ padding: 6, textAlign: "left" }}>Billed to (in seller's books)</th>
                <th style={{ padding: 6, textAlign: "right" }}>Items</th>
                <th style={{ padding: 6, textAlign: "right" }}>Total ₹</th>
              </tr>
            </thead>
            <tbody>
              {file.vouchers.map((v, i) => (
                <tr key={i} style={{ borderTop: "1px solid #eee" }}>
                  <td style={{ padding: 6, textAlign: "center" }}>
                    <input type="checkbox" checked={!!picked[i]} onChange={e => setPicked(p => ({ ...p, [i]: e.target.checked }))} />
                  </td>
                  <td style={{ padding: 6, fontWeight: 600 }}>{v.number}</td>
                  <td style={{ padding: 6 }}>{d8(v.date)}</td>
                  <td style={{ padding: 6 }}>{v.party}</td>
                  <td style={{ padding: 6, textAlign: "right" }}>{v.pieces}</td>
                  <td style={{ padding: 6, textAlign: "right", fontWeight: 700 }}>{rs(v.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {others.length > 0 && (
            <div style={{ marginTop: 10, padding: "8px 12px", background: "#fff8e1", border: "1px solid #f0d58a", borderRadius: 6, fontSize: 13 }}>
              ⚠ These invoices also have <b>{others.join(", ")}</b>. They are copied with the same ledger name —
              check that the ledger exists in {buyer || "the buying firm"} after importing.
            </div>
          )}

          <div style={{ marginTop: 14, display: "flex", gap: 10, alignItems: "center" }}>
            <button type="button" onClick={download} disabled={!ready}
              style={{ background: "#3157d5", color: "#fff", border: 0, borderRadius: 4, padding: "8px 18px", fontWeight: 700, opacity: ready ? 1 : 0.45 }}>
              Download purchase file for {buyer || "…"}
            </button>
            {!buyer && <span style={{ color: "#c25e00", fontSize: 13 }}>Pick the buying firm</span>}
          </div>
        </>
      )}
    </div>
  );
}
