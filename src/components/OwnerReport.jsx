import React, { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../services/api";

// ==========================================================
// OWNER REPORT (only Vikash): pieces sold per category, month by month
//  • rows = categories, columns = months, pieces after returns
//  • click a number        → customers for that category in that month
//  • click a category name → customers for that category, all months shown
//  • click a month heading → customers for that month, all categories
//  Customers are listed most pieces first. No amounts.
//  by="series" → the same report with series as rows (Series × Month)
// ==========================================================

const OFFICES = ["Jaipur", "Kolkata", "Ahmedabad"];
const n = v => Number(v || 0).toLocaleString("en-IN");
const monthLabel = m => {
  const d = new Date(`${m}-01T00:00:00Z`);
  return d.toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });
};
const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const monthsBack = (m, k) => {
  const d = new Date(`${m}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - k);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

const cellBtn = { border: 0, background: "transparent", cursor: "pointer", padding: "6px 8px", width: "100%", textAlign: "right", font: "inherit" };

export default function OwnerReport({ by = "category" }) {
  const isSeries = by === "series";
  const word = isSeries ? "series" : "category";
  const [to, setTo] = useState(thisMonth());
  const [from, setFrom] = useState(monthsBack(thisMonth(), 11));
  const [loc, setLoc] = useState("");
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(null);       // { category?, month?, key }
  const [custs, setCusts] = useState(null);
  const [shown, setShown] = useState(15);

  const params = useMemo(() => ({ from, to, ...(loc ? { location: loc } : {}), ...(isSeries ? { by: "series" } : {}) }), [from, to, loc, isSeries]);

  useEffect(() => {
    let stale = false;
    setData(null); setErr(""); setOpen(null);
    api.get("/owner/category-month", params)
      .then(r => { if (!stale) setData(r.data); })
      .catch(e => { if (!stale) setErr(e?.response?.data?.error || "Could not load the report"); });
    return () => { stale = true; };
  }, [params]);

  const table = useMemo(() => {
    if (!data) return null;
    const cats = new Map();
    const monthTot = {};
    const monthIn = {};
    const get = k => {
      if (!cats.has(k)) cats.set(k, { category: k, total: 0, inTotal: 0, tIn: 0, tOut: 0, stock: 0, byMonth: {}, inMonth: {}, tInM: {}, tOutM: {} });
      return cats.get(k);
    };
    for (const r of data.rows) {
      const c = get(r.category);
      c.byMonth[r.month] = r.pcs;
      c.total += r.pcs;
      monthTot[r.month] = (monthTot[r.month] || 0) + r.pcs;
    }
    for (const r of data.incoming || []) {
      const c = get(r.category);
      c.inMonth[r.month] = (c.inMonth[r.month] || 0) + r.pcs;
      c.inTotal += r.pcs;
      monthIn[r.month] = (monthIn[r.month] || 0) + r.pcs;
    }
    const monthTIn = {}, monthTOut = {};
    for (const r of data.transfers || []) {
      const c = get(r.category);
      c.tInM[r.month] = (c.tInM[r.month] || 0) + r.tin;
      c.tOutM[r.month] = (c.tOutM[r.month] || 0) + r.tout;
      c.tIn += r.tin; c.tOut += r.tout;
      monthTIn[r.month] = (monthTIn[r.month] || 0) + r.tin;
      monthTOut[r.month] = (monthTOut[r.month] || 0) + r.tout;
    }
    for (const r of data.stock || []) get(r.category).stock = r.pcs;
    // stock before the period, worked out backwards from today's stock
    // (only when the period runs up to this month; it also takes in any manual stock corrections)
    const toNow = data.to >= thisMonth();
    for (const c of cats.values()) c.before = toNow ? c.stock - c.inTotal - c.tIn + c.tOut + c.total : null;
    const list = [...cats.values()].sort((a, b) => b.total - a.total || b.inTotal - a.inTotal || b.tIn - a.tIn || b.stock - a.stock);
    const grand = list.reduce((a, c) => a + c.total, 0);
    const inGrand = list.reduce((a, c) => a + c.inTotal, 0);
    const stockGrand = list.reduce((a, c) => a + c.stock, 0);
    const sum = k => list.reduce((a, c) => a + (c[k] || 0), 0);
    const g = { tIn: sum("tIn"), tOut: sum("tOut"), before: toNow ? sum("before") : null };
    const max = Math.max(1, ...data.rows.map(r => r.pcs));
    return { list, monthTot, monthIn, monthTIn, monthTOut, grand, inGrand, stockGrand, g, toNow, max };
  }, [data]);

  const expand = useCallback(async sel => {
    const key = `${sel.category || "*"}|${sel.month || "*"}`;
    if (open?.key === key) { setOpen(null); return; }
    setOpen({ ...sel, key });
    setCusts(null);
    setShown(15);
    try {
      const r = await api.get("/owner/category-month/customers", { ...params, ...(sel.month ? { month: sel.month } : {}), ...(sel.category ? { category: sel.category } : {}) });
      setCusts(r.data || []);
    } catch (e) {
      setCusts({ error: e?.response?.data?.error || "Could not load customers" });
    }
  }, [open, params]);

  const heat = v => {
    if (!v || !table) return "transparent";
    const a = Math.min(1, Math.max(0, v) / table.max);
    return `rgba(49, 87, 213, ${0.06 + a * 0.32})`;
  };

  const panel = (
    <CustomerPanel allLabel={isSeries ? "All series" : "All categories"} sel={open} custs={custs} shown={shown} onMore={() => setShown(shown + 15)} onClose={() => setOpen(null)} />
  );
  const cols = (data?.months.length || 0) + 7;

  return (
    <div style={{ padding: 16 }}>
      <h3 style={{ marginTop: 0 }}>{isSeries ? "Series × Month" : "Category × Month"} · sold, purchased &amp; stock</h3>

      <div style={{ display: "flex", gap: 14, alignItems: "flex-end", flexWrap: "wrap", marginBottom: 12 }}>
        <label>
          <div style={{ fontSize: 12, color: "#555" }}>From month</div>
          <input type="month" value={from} onChange={e => e.target.value && setFrom(e.target.value)} />
        </label>
        <label>
          <div style={{ fontSize: 12, color: "#555" }}>To month</div>
          <input type="month" value={to} onChange={e => e.target.value && setTo(e.target.value)} />
        </label>
        <div>
          <div style={{ fontSize: 12, color: "#555" }}>Office</div>
          <select value={loc} onChange={e => setLoc(e.target.value)}>
            <option value="">All offices</option>
            {OFFICES.map(o => <option key={o}>{o}</option>)}
          </select>
        </div>
        <span style={{ display: "flex", gap: 6 }}>
          <button type="button" onClick={() => { setTo(thisMonth()); setFrom(monthsBack(thisMonth(), 11)); }}>Last 12 months</button>
          <button type="button" onClick={() => { const y = new Date().getFullYear(); setFrom(`${y}-01`); setTo(`${y}-12`); }}>This year</button>
          <button type="button" onClick={() => { const y = new Date().getFullYear() - 1; setFrom(`${y}-01`); setTo(`${y}-12`); }}>Last year</button>
        </span>
        <span style={{ color: "#777", fontSize: 12 }}>Big number = sold (after returns) · <span style={{ color: IN_CLR }}>+N = purchased</span> · <span style={{ color: TIN_CLR }}>⇢N = transfer in</span> · <span style={{ color: TOUT_CLR }}>⇠N = transfer out</span> · click any number, {word} or month to see customers</span>
      </div>

      {err && <div style={{ color: "#c62828", fontWeight: 600 }}>⚠ {err}</div>}
      {!data && !err && <div>Loading…</div>}
      {data && table && table.list.length === 0 && <div style={{ color: "#777" }}>No sales or purchases in these months.</div>}

      {data && table && table.list.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", background: "#fff", fontSize: 14, minWidth: "100%" }}>
            <thead>
              <tr style={{ background: "#f3f6fb" }}>
                <th style={th}>{isSeries ? "Series" : "Category"}</th>
                {data.months.map(m => (
                  <th key={m} style={{ ...th, padding: 0 }}>
                    <button type="button" style={{ ...cellBtn, fontWeight: 700, textAlign: "center", background: open?.key === `*|${m}` ? "#dbe5ff" : "transparent" }}
                      onClick={() => expand({ month: m })} title="Customers this month">
                      {monthLabel(m)}
                    </button>
                  </th>
                ))}
                <th style={{ ...th, color: "#555" }} title="Worked out: stock now − purchased − transfer in + transfer out + sold. Includes any manual stock corrections.">Stock before*</th>
                <th style={{ ...th, color: IN_CLR }}>+ Purchased</th>
                <th style={{ ...th, color: TIN_CLR }}>+ Transfer in</th>
                <th style={{ ...th, color: TOUT_CLR }}>− Transfer out</th>
                <th style={th}>− Sold</th>
                <th style={{ ...th, background: "#eef7ee" }}>= Stock now{loc ? ` (${loc})` : ""}</th>
              </tr>
            </thead>
            <tbody>
              {open && !open.category && (
                <tr><td colSpan={cols} style={{ padding: 0 }}>{panel}</td></tr>
              )}
              {table.list.map(c => (
                <React.Fragment key={c.category}>
                  <tr style={{ borderTop: "1px solid #e3e8f2" }}>
                    <td style={{ ...td, padding: 0 }}>
                      <button type="button" style={{ ...cellBtn, textAlign: "left", fontWeight: 700, background: open?.key === `${c.category}|*` ? "#dbe5ff" : "transparent" }}
                        onClick={() => expand({ category: c.category })} title={`Customers for this ${word}`}>
                        {open?.category === c.category ? "▾ " : "▸ "}{c.category}
                      </button>
                    </td>
                    {data.months.map(m => {
                      const v = c.byMonth[m] || 0;
                      const inc = c.inMonth[m] || 0;
                      const ti = c.tInM[m] || 0, to_ = c.tOutM[m] || 0;
                      const active = open?.key === `${c.category}|${m}`;
                      return (
                        <td key={m} style={{ ...td, padding: 0, background: active ? "#ffe9b3" : heat(v) }}>
                          {v ? (
                            <button type="button" style={{ ...cellBtn, fontWeight: active ? 800 : 400, color: v < 0 ? "#c62828" : "#1d2433" }}
                              onClick={() => expand({ category: c.category, month: m })} title={`${c.category} · ${monthLabel(m)}`}>
                              {n(v)}
                            </button>
                          ) : <div style={{ ...cellBtn, color: "#bbb", cursor: "default" }}>–</div>}
                          {inc ? <div style={inStyle} title="Pieces purchased this month">+{n(inc)}</div> : null}
                          {ti ? <div style={{ ...inStyle, color: TIN_CLR }} title="Pieces transferred in this month">⇢{n(ti)}</div> : null}
                          {to_ ? <div style={{ ...inStyle, color: TOUT_CLR }} title="Pieces transferred out this month">⇠{n(to_)}</div> : null}
                        </td>
                      );
                    })}
                    <td style={{ ...td, textAlign: "right", color: "#555" }}>{c.before == null ? "–" : n(c.before)}</td>
                    <td style={{ ...td, textAlign: "right", fontWeight: 700, color: IN_CLR }}>{c.inTotal ? n(c.inTotal) : "–"}</td>
                    <td style={{ ...td, textAlign: "right", fontWeight: 700, color: TIN_CLR }}>{c.tIn ? n(c.tIn) : "–"}</td>
                    <td style={{ ...td, textAlign: "right", fontWeight: 700, color: TOUT_CLR }}>{c.tOut ? n(c.tOut) : "–"}</td>
                    <td style={{ ...td, textAlign: "right", fontWeight: 800 }}>{n(c.total)}</td>
                    <td style={{ ...td, textAlign: "right", fontWeight: 800, background: "#f4fbf4" }}>{c.stock ? n(c.stock) : "–"}</td>
                  </tr>
                  {open?.category === c.category && (
                    <tr><td colSpan={cols} style={{ padding: 0 }}>{panel}</td></tr>
                  )}
                </React.Fragment>
              ))}
              <tr style={{ borderTop: "2px solid #9bb3e0", background: "#f8faff" }}>
                <td style={{ ...td, fontWeight: 800 }}>Total</td>
                {data.months.map(m => (
                  <td key={m} style={{ ...td, textAlign: "right", fontWeight: 700 }}>
                    {table.monthTot[m] ? n(table.monthTot[m]) : "–"}
                    {table.monthIn[m] ? <div style={{ ...inStyle, padding: 0 }}>+{n(table.monthIn[m])}</div> : null}
                    {table.monthTIn[m] ? <div style={{ ...inStyle, padding: 0, color: TIN_CLR }}>⇢{n(table.monthTIn[m])}</div> : null}
                    {table.monthTOut[m] ? <div style={{ ...inStyle, padding: 0, color: TOUT_CLR }}>⇠{n(table.monthTOut[m])}</div> : null}
                  </td>
                ))}
                <td style={{ ...td, textAlign: "right", fontWeight: 800, color: "#555" }}>{table.g.before == null ? "–" : n(table.g.before)}</td>
                <td style={{ ...td, textAlign: "right", fontWeight: 800, color: IN_CLR }}>{n(table.inGrand)}</td>
                <td style={{ ...td, textAlign: "right", fontWeight: 800, color: TIN_CLR }}>{n(table.g.tIn)}</td>
                <td style={{ ...td, textAlign: "right", fontWeight: 800, color: TOUT_CLR }}>{n(table.g.tOut)}</td>
                <td style={{ ...td, textAlign: "right", fontWeight: 800 }}>{n(table.grand)}</td>
                <td style={{ ...td, textAlign: "right", fontWeight: 800, background: "#eef7ee" }}>{n(table.stockGrand)}</td>
              </tr>
            </tbody>
          </table>
          <div style={{ fontSize: 12, color: "#777", marginTop: 6 }}>
            * Stock before = stock now − purchased − transfer in + transfer out + sold (worked out backwards, so it also includes any manual stock corrections).
            {!table.toNow && " Shown only when the period runs up to this month."}
            {!loc && " With All offices, transfer in and out are the same pieces moving between offices."}
          </div>
        </div>
      )}
    </div>
  );
}

const th = { padding: "6px 8px", textAlign: "center", whiteSpace: "nowrap", borderBottom: "1px solid #d6deeb" };
const td = { padding: "6px 8px", whiteSpace: "nowrap" };
const IN_CLR = "#2e7d32";
const TIN_CLR = "#1565c0";
const TOUT_CLR = "#c25e00";
const inStyle = { fontSize: 11, color: IN_CLR, textAlign: "right", padding: "0 8px 4px", fontWeight: 600 };

function CustomerPanel({ allLabel, sel, custs, shown, onMore, onClose }) {
  if (!sel) return null;
  const title = [sel.category || allLabel, sel.month ? monthLabel(sel.month) : "all months shown"].join(" · ");
  const list = Array.isArray(custs) ? custs : [];
  const total = list.reduce((a, c) => a + c.pcs, 0);
  return (
    <div style={{ background: "#fffaf0", borderLeft: "4px solid #f0b429", padding: "10px 14px", margin: "4px 0 8px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <b>{title}</b>
        {Array.isArray(custs) && <span style={{ color: "#555" }}>{list.length} customers · {n(total)} pcs</span>}
        <button type="button" onClick={onClose} style={{ marginLeft: "auto" }}>Close</button>
      </div>
      {custs === null && <div>Loading…</div>}
      {custs?.error && <div style={{ color: "#c62828" }}>⚠ {custs.error}</div>}
      {Array.isArray(custs) && list.length === 0 && <div style={{ color: "#777" }}>No customers.</div>}
      {list.length > 0 && (
        <table style={{ borderCollapse: "collapse", fontSize: 14, minWidth: 420 }}>
          <thead>
            <tr style={{ color: "#555", fontSize: 12 }}>
              <th style={{ textAlign: "left", padding: "2px 8px" }}>#</th>
              <th style={{ textAlign: "left", padding: "2px 8px" }}>Customer</th>
              <th style={{ textAlign: "right", padding: "2px 8px" }}>Pcs</th>
              <th style={{ textAlign: "right", padding: "2px 8px" }}>Bills</th>
              <th style={{ padding: "2px 8px" }}></th>
            </tr>
          </thead>
          <tbody>
            {list.slice(0, shown).map((c, i) => (
              <tr key={`${c.customer}-${i}`} style={{ borderTop: "1px solid #f0e2c0" }}>
                <td style={{ padding: "4px 8px", color: "#888" }}>{i + 1}</td>
                <td style={{ padding: "4px 8px", fontWeight: 600 }}>{c.customer}</td>
                <td style={{ padding: "4px 8px", textAlign: "right", fontWeight: 700, color: c.pcs < 0 ? "#c62828" : undefined }}>{n(c.pcs)}</td>
                <td style={{ padding: "4px 8px", textAlign: "right", color: "#555" }}>{c.bills}</td>
                <td style={{ padding: "4px 8px", width: 140 }}>
                  <div style={{ height: 7, background: "#f3e6c4", borderRadius: 9, overflow: "hidden" }}>
                    <div style={{ width: `${Math.max(2, Math.round((Math.max(0, c.pcs) / Math.max(1, list[0].pcs)) * 100))}%`, height: "100%", background: "#f0b429" }} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {list.length > shown && (
        <button type="button" onClick={onMore} style={{ marginTop: 8 }}>Show more ({list.length - shown} more)</button>
      )}
    </div>
  );
}
