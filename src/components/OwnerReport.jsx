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
    for (const r of data.rows) {
      const c = cats.get(r.category) || { category: r.category, total: 0, byMonth: {} };
      c.byMonth[r.month] = r.pcs;
      c.total += r.pcs;
      cats.set(r.category, c);
      monthTot[r.month] = (monthTot[r.month] || 0) + r.pcs;
    }
    const list = [...cats.values()].sort((a, b) => b.total - a.total);
    const grand = list.reduce((a, c) => a + c.total, 0);
    const max = Math.max(1, ...data.rows.map(r => r.pcs));
    return { list, monthTot, grand, max };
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
  const cols = (data?.months.length || 0) + 2;

  return (
    <div style={{ padding: 16 }}>
      <h3 style={{ marginTop: 0 }}>{isSeries ? "Series × Month" : "Category × Month"} (pieces sold)</h3>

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
        <span style={{ color: "#777", fontSize: 12 }}>Pieces after returns · click any number, {word} or month to see customers</span>
      </div>

      {err && <div style={{ color: "#c62828", fontWeight: 600 }}>⚠ {err}</div>}
      {!data && !err && <div>Loading…</div>}
      {data && table && table.list.length === 0 && <div style={{ color: "#777" }}>No sales in these months.</div>}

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
                <th style={th}>Total</th>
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
                      const active = open?.key === `${c.category}|${m}`;
                      return (
                        <td key={m} style={{ ...td, padding: 0, background: active ? "#ffe9b3" : heat(v) }}>
                          {v ? (
                            <button type="button" style={{ ...cellBtn, fontWeight: active ? 800 : 400, color: v < 0 ? "#c62828" : "#1d2433" }}
                              onClick={() => expand({ category: c.category, month: m })} title={`${c.category} · ${monthLabel(m)}`}>
                              {n(v)}
                            </button>
                          ) : <div style={{ ...cellBtn, color: "#bbb", cursor: "default" }}>–</div>}
                        </td>
                      );
                    })}
                    <td style={{ ...td, textAlign: "right", fontWeight: 800 }}>{n(c.total)}</td>
                  </tr>
                  {open?.category === c.category && (
                    <tr><td colSpan={cols} style={{ padding: 0 }}>{panel}</td></tr>
                  )}
                </React.Fragment>
              ))}
              <tr style={{ borderTop: "2px solid #9bb3e0", background: "#f8faff" }}>
                <td style={{ ...td, fontWeight: 800 }}>Total</td>
                {data.months.map(m => (
                  <td key={m} style={{ ...td, textAlign: "right", fontWeight: 700 }}>{table.monthTot[m] ? n(table.monthTot[m]) : "–"}</td>
                ))}
                <td style={{ ...td, textAlign: "right", fontWeight: 800 }}>{n(table.grand)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const th = { padding: "6px 8px", textAlign: "center", whiteSpace: "nowrap", borderBottom: "1px solid #d6deeb" };
const td = { padding: "6px 8px", whiteSpace: "nowrap" };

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
