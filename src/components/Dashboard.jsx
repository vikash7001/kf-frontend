import React, { useCallback, useEffect, useState } from "react";
import { api } from "../services/api";
import ShareOnWhatsApp from "./ShareOnWhatsApp";

// ==========================================================
// HOME DASHBOARD
//  • Festival calendar: this month + next month, with how the same
//    selling time (45 days before) went last year – top categories
//    and customers, and who has not ordered yet this season
//  • Customers due: bought in the coming 45 days last year, nothing
//    bought in the last 45 days
//  • Latest sales (5 at a time, "Show more")
//  • Things to fix: no fabric / no photo / not on Vitrino
//  • Designs in stock by category and office
//  • Newest designs (8 at a time, "Show more"; tick photos → Send on WhatsApp)
// No sales totals – only pieces, designs and customers.
// ==========================================================

const OFFICES = ["Jaipur", "Kolkata", "Ahmedabad"];
const LS_OFFICE = "kf_dash_office";

const C = {
  bg: "#f4f6fb", card: "#fff", line: "#e3e8f2", ink: "#1d2433", soft: "#5d6880",
  blue: "#3157d5", blueSoft: "#eaf0ff", green: "#1f8a4c", greenSoft: "#e6f6ec",
  orange: "#c76a00", orangeSoft: "#fff3e0", red: "#c62828", redSoft: "#fdecea", purple: "#6b3fc7", purpleSoft: "#f1ebff"
};

const fmtDate = (v, opt = { day: "2-digit", month: "short" }) => {
  if (!v) return "";
  const d = new Date(v);
  return isNaN(d) ? "" : d.toLocaleDateString("en-IN", opt);
};
const n = v => Number(v || 0).toLocaleString("en-IN");
const readOffice = () => { try { return localStorage.getItem(LS_OFFICE) || ""; } catch { return ""; } };

function Card({ title, icon, right, children, style }) {
  return (
    <div style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 14, padding: 16,
                  boxShadow: "0 2px 10px rgba(30,45,90,0.05)", minWidth: 0, ...style }}>
      {(title || right) && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          {icon && <span style={{ fontSize: 18 }}>{icon}</span>}
          <b style={{ fontSize: 16, color: C.ink }}>{title}</b>
          <span style={{ marginLeft: "auto" }}>{right}</span>
        </div>
      )}
      {children}
    </div>
  );
}

const Pill = ({ bg, fg, children, title }) => (
  <span title={title} style={{ background: bg, color: fg, borderRadius: 999, padding: "2px 9px", fontSize: 12, fontWeight: 700, whiteSpace: "nowrap" }}>
    {children}
  </span>
);

// ==========================================================
export default function Dashboard({ user, onOpen }) {
  const [loc, setLoc] = useState(readOffice);
  const [sales, setSales] = useState([]);
  const [salesMore, setSalesMore] = useState(false);
  const [salesBusy, setSalesBusy] = useState(false);
  const [overview, setOverview] = useState(null);
  const [fest, setFest] = useState(null);
  const [festErr, setFestErr] = useState("");
  const [openFest, setOpenFest] = useState(0);
  const [attention, setAttention] = useState(null);   // { kind, title, rows }
  const [editFest, setEditFest] = useState(false);
  const [latest, setLatest] = useState([]);
  const [latestMore, setLatestMore] = useState(false);
  const [latestBusy, setLatestBusy] = useState(false);
  const [picking, setPicking] = useState(false);      // "Send on WhatsApp" tick mode
  const [picked, setPicked] = useState([]);           // productids ticked
  const [share, setShare] = useState(false);
  const isAdmin = String(user?.Role || "").toUpperCase() === "ADMIN";

  const pickOffice = v => { setLoc(v); try { localStorage.setItem(LS_OFFICE, v); } catch { /* ignore */ } };
  const params = useCallback(extra => ({ ...(loc ? { location: loc } : {}), ...extra }), [loc]);

  const loadSales = useCallback(async (offset = 0) => {
    setSalesBusy(true);
    try {
      const r = await api.get("/dashboard/sales", params({ offset, limit: 5 }));
      setSales(prev => (offset ? [...prev, ...(r.data.rows || [])] : r.data.rows || []));
      setSalesMore(!!r.data.more);
    } catch { if (!offset) setSales([]); }
    finally { setSalesBusy(false); }
  }, [params]);

  const loadFestivals = useCallback(() => {
    setFestErr("");
    return api.get("/dashboard/festivals", params())
      .then(r => setFest(r.data))
      .catch(e => { setFest(null); setFestErr(e?.response?.data?.error || "Could not load festivals"); });
  }, [params]);

  useEffect(() => {
    let stale = false;
    setOverview(null);
    setFest(null);
    loadSales(0);
    loadFestivals();
    setPicking(false);
    setPicked([]);
    api.get("/dashboard/overview", params())
      .then(r => {
        if (stale) return;
        setOverview(r.data);
        setLatest(r.data.latest || []);
        setLatestMore(!!r.data.latestMore);
      })
      .catch(() => { if (!stale) setOverview({ error: true }); });
    return () => { stale = true; };
  }, [params, loadSales, loadFestivals]);

  const moreLatest = async () => {
    setLatestBusy(true);
    try {
      const r = await api.get("/dashboard/latest", params({ offset: latest.length, limit: 8 }));
      setLatest(prev => [...prev, ...(r.data.rows || [])]);
      setLatestMore(!!r.data.more);
    } catch { /* keep what is shown */ }
    finally { setLatestBusy(false); }
  };
  const togglePick = id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));

  const openAttention = async (kind, title) => {
    setAttention({ kind, title, rows: null });
    try {
      const r = await api.get(`/dashboard/attention/${kind}`, params());
      setAttention({ kind, title, rows: r.data || [] });
    } catch (e) {
      setAttention({ kind, title, rows: [], error: e?.response?.data?.error || "Could not load" });
    }
  };

  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const a = overview?.attention;

  return (
    <div style={{ background: C.bg, padding: 18, borderRadius: 12, color: C.ink }}>
      {/* header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 800 }}>{hello}{user?.FullName || user?.fullname ? `, ${user.FullName || user.fullname}` : ""} 👋</div>
          <div style={{ color: C.soft }}>{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
        </div>
        <div style={{ marginLeft: "auto", display: "flex", background: "#fff", border: `1px solid ${C.line}`, borderRadius: 999, padding: 3 }}>
          {["", ...OFFICES].map(o => (
            <button key={o || "all"} type="button" onClick={() => pickOffice(o)}
              style={{ border: 0, borderRadius: 999, padding: "6px 14px", cursor: "pointer", fontWeight: 700,
                       background: loc === o ? C.blue : "transparent", color: loc === o ? "#fff" : C.soft }}>
              {o || "All offices"}
            </button>
          ))}
        </div>
      </div>

      {/* festivals */}
      <Card icon="🪔" title="Festival calendar"
        right={
          <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span style={{ color: C.soft, fontSize: 12 }}>Selling time = {fest?.sellingDays || 45} days before</span>
            {isAdmin && <button type="button" onClick={() => setEditFest(true)} style={btnLight}>✏ Festivals</button>}
          </span>
        }
        style={{ marginBottom: 16 }}>
        {festErr && <div style={{ color: C.red, fontWeight: 600 }}>⚠ {festErr}</div>}
        {!fest && !festErr && <div style={{ color: C.soft }}>Loading…</div>}
        {fest && fest.festivals.length === 0 && <div style={{ color: C.soft }}>No festivals this month or next.{isAdmin ? " Add them with ✏ Festivals." : ""}</div>}
        <div style={{ display: "grid", gap: 10 }}>
          {fest?.festivals.map((f, i) => (
            <Festival key={f.id} f={f} open={openFest === i} onToggle={() => setOpenFest(openFest === i ? -1 : i)} />
          ))}
        </div>
      </Card>

      <DueCustomers params={params} />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16, marginBottom: 16 }}>
        {/* latest sales */}
        <Card icon="🧾" title="Latest sales" right={onOpen && <button type="button" style={btnLight} onClick={() => onOpen("viewSales")}>View all</button>}>
          {sales.length === 0 && !salesBusy && <div style={{ color: C.soft }}>No sales yet.</div>}
          <div style={{ display: "grid", gap: 8 }}>
            {sales.map(s => (
              <div key={s.SalesID} style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 10px", borderRadius: 10, background: "#f8faff", border: `1px solid ${C.line}` }}>
                <div style={{ width: 46, textAlign: "center", lineHeight: 1.1 }}>
                  <div style={{ fontSize: 17, fontWeight: 800, color: C.blue }}>{fmtDate(s.Date, { day: "2-digit" })}</div>
                  <div style={{ fontSize: 11, color: C.soft }}>{fmtDate(s.Date, { month: "short" })}</div>
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.Customer || "-"}</div>
                  <div style={{ fontSize: 12, color: C.soft, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={s.Items}>
                    {s.Location} · {s.Designs} design{s.Designs === 1 ? "" : "s"}{s.Items ? ` · ${s.Items}` : ""}
                  </div>
                </div>
                <Pill bg={C.blueSoft} fg={C.blue}>{n(s.Pcs)} pcs</Pill>
              </div>
            ))}
          </div>
          {salesMore && (
            <button type="button" disabled={salesBusy} onClick={() => loadSales(sales.length)} style={{ ...btnLight, marginTop: 10, width: "100%" }}>
              {salesBusy ? "Loading…" : "Show 5 more"}
            </button>
          )}
        </Card>

        {/* things to fix */}
        <Card icon="🛠" title="Needs attention" right={<span style={{ color: C.soft, fontSize: 12 }}>designs in stock{loc ? ` at ${loc}` : ""}</span>}>
          {!overview && <div style={{ color: C.soft }}>Loading…</div>}
          {a && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
              <FixTile label="Fabric missing" value={a.no_fabric} color={C.orange} bg={C.orangeSoft} onClick={() => openAttention("no_fabric", "Fabric missing")} />
              <FixTile label="No photo" value={a.no_photo} color={C.red} bg={C.redSoft} onClick={() => openAttention("no_photo", "No photo")} />
              <FixTile label="Not on Vitrino" value={a.no_vitrino} color={C.purple} bg={C.purpleSoft} onClick={() => openAttention("no_vitrino", "No photos on Vitrino")} />
            </div>
          )}
          {a && <div style={{ marginTop: 12, color: C.soft, fontSize: 13 }}>{n(a.in_stock)} designs in stock · click a box to see the list</div>}
        </Card>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16 }}>
        {/* designs by category */}
        <Card icon="📦" title="Designs in stock" right={<span style={{ color: C.soft, fontSize: 12 }}>by category & office</span>}>
          {!overview ? <div style={{ color: C.soft }}>Loading…</div> : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ color: C.soft, fontSize: 12, textAlign: "right" }}>
                  <th style={{ textAlign: "left", padding: "4px 6px" }}>Category</th>
                  {OFFICES.map(o => <th key={o} style={{ padding: "4px 6px", color: loc === o ? C.blue : C.soft }}>{o}</th>)}
                  <th style={{ padding: "4px 6px" }}>Total</th>
                  <th style={{ padding: "4px 6px" }}>Pcs{loc ? ` (${loc})` : ""}</th>
                </tr>
              </thead>
              <tbody>
                {(overview.categories || []).map(c => (
                  <tr key={c.category} style={{ borderTop: `1px solid ${C.line}`, textAlign: "right" }}>
                    <td style={{ textAlign: "left", padding: "6px", fontWeight: 600 }}>{c.category}</td>
                    {OFFICES.map(o => (
                      <td key={o} style={{ padding: 6, fontWeight: loc === o ? 800 : 400, color: loc === o ? C.blue : C.ink }}>{n(c[o.toLowerCase()])}</td>
                    ))}
                    <td style={{ padding: 6, fontWeight: 700 }}>{n(c.total)}</td>
                    <td style={{ padding: 6, color: C.soft }}>{n(c.pcs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        {/* newest designs */}
        <Card icon="✨" title="Newest designs"
          right={!picking ? (
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span style={{ color: C.soft, fontSize: 12 }}>first purchase{loc ? ` at ${loc}` : ""}</span>
              {latest.some(d => d.imageurl) && (
                <button type="button" onClick={() => { setPicking(true); setPicked([]); }} style={{ ...btnLight, background: "#25a244", color: "#fff", borderColor: "#1e8a39" }}>
                  Send on WhatsApp
                </button>
              )}
            </span>
          ) : (
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span style={{ color: C.soft, fontSize: 12 }}>tick the photos to send</span>
              <button type="button" onClick={() => setPicked(latest.filter(d => d.imageurl).map(d => d.productid))} style={btnLight}>All</button>
              <button type="button" disabled={!picked.length} onClick={() => setShare(true)}
                style={{ ...btnLight, background: picked.length ? "#25a244" : "#ccc", color: "#fff", borderColor: picked.length ? "#1e8a39" : "#ccc" }}>
                Send ({picked.length})
              </button>
              <button type="button" onClick={() => { setPicking(false); setPicked([]); }} style={{ ...btnLight, color: C.soft }}>Cancel</button>
            </span>
          )}>
          {!overview ? <div style={{ color: C.soft }}>Loading…</div> : (
            <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))", gap: 10 }}>
              {latest.map(d => {
                const can = picking && !!d.imageurl;
                const on = picked.includes(d.productid);
                return (
                <div key={d.productid} onClick={can ? () => togglePick(d.productid) : undefined}
                     style={{ border: `${on ? 3 : 1}px solid ${on ? "#25a244" : C.line}`, borderRadius: 10, overflow: "hidden", background: "#fff",
                              cursor: can ? "pointer" : "default", opacity: picking && !d.imageurl ? 0.45 : 1, position: "relative" }}>
                  {picking && (
                    <input type="checkbox" checked={on} disabled={!d.imageurl} readOnly
                           title={d.imageurl ? "Send this photo" : "No photo"}
                           style={{ position: "absolute", top: 6, left: 6, zIndex: 2, width: 18, height: 18, accentColor: "#25a244" }} />
                  )}
                  <div style={{ width: "100%", aspectRatio: "3 / 4", background: "#f1f3f8", display: "flex", alignItems: "center", justifyContent: "center", color: "#aab", fontSize: 12, position: "relative" }}>
                    no photo
                    {d.imageurl && (
                      <img src={d.imageurl} alt="" loading="lazy" onError={e => { e.currentTarget.style.display = "none"; }}
                           style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                    )}
                  </div>
                  <div style={{ padding: "6px 8px" }}>
                    <div style={{ fontWeight: 800 }}>{d.item}</div>
                    <div style={{ fontSize: 11, color: C.soft, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d.seriesname}</div>
                    <div style={{ fontSize: 11, color: C.soft }}>{fmtDate(d.first_date)} · {n(d.pcs_in)} pcs</div>
                    {!d.fabric && <div style={{ fontSize: 11, color: C.orange, fontWeight: 700 }}>fabric missing</div>}
                  </div>
                </div>
                );
              })}
            </div>
            {latestMore && (
              <button type="button" disabled={latestBusy} onClick={moreLatest} style={{ ...btnLight, marginTop: 10, width: "100%" }}>
                {latestBusy ? "Loading…" : "Show 8 more"}
              </button>
            )}
            </>
          )}
        </Card>
      </div>

      {attention && <AttentionList data={attention} onClose={() => setAttention(null)} />}
      {share && (
        <ShareOnWhatsApp
          designs={latest.filter(d => picked.includes(d.productid)).map(d => ({ productid: d.productid, item: d.item, imageURL: d.imageurl }))}
          onClose={() => { setShare(false); setPicking(false); setPicked([]); }}
        />
      )}
      {editFest && <FestivalEditor onClose={() => { setEditFest(false); loadFestivals(); }} />}
    </div>
  );
}

// ---------------- customers due to buy ----------------
function DueCustomers({ params }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [onlyDue, setOnlyDue] = useState(true);
  const [shown, setShown] = useState(10);

  useEffect(() => {
    let stale = false;
    setData(null); setErr(""); setShown(10);
    api.get("/dashboard/due-customers", params())
      .then(r => { if (!stale) setData(r.data); })
      .catch(e => { if (!stale) setErr(e?.response?.data?.error || "Could not load"); });
    return () => { stale = true; };
  }, [params]);

  const rows = (data?.rows || []).filter(r => !onlyDue || r.due);
  const dueCount = (data?.rows || []).filter(r => r.due).length;
  const when = d => (d < 0 ? `${-d} days ago` : d === 0 ? "today" : `in ${d} days`);

  return (
    <Card icon="📞" title="Customers due to buy"
      right={data && (
        <span style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 12, color: C.soft }}>
          <span>bought {fmtDate(data.from)} – {fmtDate(data.to, { day: "2-digit", month: "short", year: "numeric" })} last year</span>
          <label style={{ display: "flex", gap: 4, alignItems: "center", cursor: "pointer" }}>
            <input type="checkbox" checked={onlyDue} onChange={e => { setOnlyDue(e.target.checked); setShown(10); }} />
            only not bought in last {data.days} days
          </label>
        </span>
      )}
      style={{ marginBottom: 16 }}>
      {err && <div style={{ color: C.red, fontWeight: 600 }}>⚠ {err}</div>}
      {!data && !err && <div style={{ color: C.soft }}>Loading…</div>}
      {data && (
        <div style={{ fontSize: 13, color: C.soft, marginBottom: 10 }}>
          <b style={{ color: C.red }}>{dueCount}</b> of {data.rows.length} customers who bought in these 45 days last year have not bought in the last {data.days} days.
        </div>
      )}
      {data && rows.length === 0 && <div style={{ color: C.green, fontWeight: 700 }}>✓ Nobody due right now</div>}
      {rows.length > 0 && (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ color: C.soft, fontSize: 11, textAlign: "left" }}>
              <th style={{ padding: "2px 6px" }}>Customer</th>
              <th style={{ padding: "2px 6px" }}>Last year bought</th>
              <th style={{ padding: "2px 6px", textAlign: "right" }}>Pcs</th>
              <th style={{ padding: "2px 6px" }}>Categories</th>
              <th style={{ padding: "2px 6px" }}>Last order</th>
              <th style={{ padding: "2px 6px" }}></th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, shown).map(r => (
              <tr key={`${r.customerid}-${r.customer}`} style={{ borderTop: `1px solid ${C.line}` }}>
                <td style={{ padding: 6, fontWeight: 700 }}>{r.customer}</td>
                <td style={{ padding: 6 }}>
                  {fmtDate(r.lyFirst, { day: "2-digit", month: "short", year: "numeric" })}
                  <span style={{ color: r.inDays <= 7 ? C.orange : C.soft, fontSize: 12 }}> · due {when(r.inDays)}</span>
                  {r.lyBills > 1 && <span style={{ color: C.soft, fontSize: 12 }}> · {r.lyBills} bills</span>}
                </td>
                <td style={{ padding: 6, textAlign: "right" }}>{n(r.lyPcs)}</td>
                <td style={{ padding: 6, color: C.soft }}>{(r.lyCategories || []).join(", ")}</td>
                <td style={{ padding: 6 }}>{r.lastDate ? fmtDate(r.lastDate, { day: "2-digit", month: "short", year: "numeric" }) : <span style={{ color: C.soft }}>–</span>}</td>
                <td style={{ padding: 6, textAlign: "right" }}>
                  {r.due ? <Pill bg={C.redSoft} fg={C.red}>not yet ☎</Pill> : <Pill bg={C.greenSoft} fg={C.green}>{n(r.recentPcs)} pcs ✓</Pill>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rows.length > shown && (
        <button type="button" onClick={() => setShown(shown + 10)} style={{ ...btnLight, marginTop: 8, width: "100%" }}>
          Show more ({rows.length - shown} more customers)
        </button>
      )}
    </Card>
  );
}

const btnLight = { border: `1px solid ${C.line}`, background: "#fff", color: C.blue, borderRadius: 8, padding: "4px 10px", cursor: "pointer", fontWeight: 700 };

function FixTile({ label, value, color, bg, onClick }) {
  const ok = value === 0;
  return (
    <button type="button" onClick={onClick} disabled={value == null}
      style={{ border: 0, borderRadius: 12, padding: "14px 8px", background: ok ? C.greenSoft : bg, cursor: value == null ? "default" : "pointer", textAlign: "center" }}>
      <div style={{ fontSize: 26, fontWeight: 800, color: ok ? C.green : color }}>{value == null ? "–" : ok ? "✓" : n(value)}</div>
      <div style={{ fontSize: 12, fontWeight: 700, color: ok ? C.green : color }}>{label}</div>
    </button>
  );
}

// ---------------- one festival ----------------
function Festival({ f, open, onToggle }) {
  const ly = f.lastYear;
  const days = f.daysLeft;
  const when = days === 0 ? "Today" : days === 1 ? "Tomorrow" : `in ${days} days`;
  const notYet = ly ? ly.customers.filter(c => !c.nowPcs) : [];
  const [shown, setShown] = useState(10);   // customers listed
  return (
    <div style={{ border: `1px solid ${f.selling ? "#b9cbff" : C.line}`, borderRadius: 12, background: f.selling ? "#f7f9ff" : "#fff" }}>
      <div onClick={onToggle} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", cursor: "pointer", flexWrap: "wrap" }}>
        <div style={{ width: 54, textAlign: "center", borderRadius: 10, background: C.orangeSoft, padding: "4px 0", lineHeight: 1.1 }}>
          <div style={{ fontSize: 20, fontWeight: 800, color: C.orange }}>{fmtDate(f.date, { day: "2-digit" })}</div>
          <div style={{ fontSize: 11, color: C.orange, fontWeight: 700 }}>{fmtDate(f.date, { month: "short" }).toUpperCase()}</div>
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>{f.name}</div>
          <div style={{ fontSize: 12, color: C.soft }}>
            {when}{f.offices ? ` · ${f.offices.split(",").join(", ")}` : ""}{f.note ? ` · ${f.note}` : ""}
          </div>
        </div>
        <span style={{ marginLeft: "auto", display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          {f.selling
            ? <Pill bg={C.greenSoft} fg={C.green}>● Selling time now</Pill>
            : <Pill bg={C.blueSoft} fg={C.blue}>Selling starts {fmtDate(f.sellingFrom)}</Pill>}
          {ly && ly.pcs > 0 && <Pill bg="#f1f3f8" fg={C.soft}>Last year {n(ly.pcs)} pcs</Pill>}
          {notYet.length > 0 && f.selling && <Pill bg={C.redSoft} fg={C.red}>{notYet.length} to call</Pill>}
          <span style={{ color: C.soft }}>{open ? "▲" : "▼"}</span>
        </span>
      </div>

      {open && (
        <div style={{ padding: "0 12px 12px" }}>
          {!ly ? (
            <div style={{ color: C.soft, fontSize: 13 }}>No record of this festival last year – nothing to compare yet.</div>
          ) : ly.pcs <= 0 ? (
            <div style={{ color: C.soft, fontSize: 13 }}>No sales in the {fmtDate(ly.from)} – {fmtDate(ly.date)} selling time last year.</div>
          ) : (
            <>
              <div style={{ fontSize: 13, color: C.soft, marginBottom: 10 }}>
                Last year {fmtDate(ly.from)} – {fmtDate(ly.date, { day: "2-digit", month: "short", year: "numeric" })}: <b style={{ color: C.ink }}>{n(ly.pcs)} pcs</b> to <b style={{ color: C.ink }}>{ly.customersCount} customers</b>
                {f.selling && <> · this season so far: <b style={{ color: C.blue }}>{n(ly.nowPcs)} pcs</b></>}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
                <div>
                  <div style={subHead}>Categories to focus</div>
                  {ly.categories.map(c => {
                    const pct = Math.round((c.pcs / ly.categories[0].pcs) * 100);
                    return (
                      <div key={c.category} style={{ marginBottom: 7 }}>
                        <div style={{ display: "flex", fontSize: 13 }}>
                          <b>{c.category}</b>
                          <span style={{ marginLeft: "auto", color: C.soft }}>
                            {n(c.pcs)} pcs{f.selling ? <> · now <b style={{ color: C.blue }}>{n(c.nowPcs)}</b></> : ""}
                          </span>
                        </div>
                        <div style={{ height: 7, background: "#eef1f7", borderRadius: 9, overflow: "hidden" }}>
                          <div style={{ width: `${pct}%`, height: "100%", background: C.orange, borderRadius: 9 }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div>
                  <div style={subHead}>Customers to focus</div>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                    <thead>
                      <tr style={{ color: C.soft, fontSize: 11, textAlign: "right" }}>
                        <th style={{ textAlign: "left", padding: "2px 4px" }}>Customer</th>
                        <th style={{ padding: "2px 4px" }}>Last year</th>
                        <th style={{ padding: "2px 4px" }}>This season</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ly.customers.slice(0, shown).map(c => (
                        <tr key={`${c.customerid}-${c.customer}`} style={{ borderTop: `1px solid ${C.line}`, textAlign: "right" }}>
                          <td style={{ textAlign: "left", padding: "4px", fontWeight: 600 }}>{c.customer}</td>
                          <td style={{ padding: 4 }}>{n(c.pcs)}</td>
                          <td style={{ padding: 4 }}>
                            {c.nowPcs > 0
                              ? <b style={{ color: C.green }}>{n(c.nowPcs)} ✓</b>
                              : f.selling ? <Pill bg={C.redSoft} fg={C.red}>not yet ☎</Pill> : <span style={{ color: C.soft }}>–</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {ly.customers.length > shown && (
                    <button type="button" onClick={() => setShown(shown + 10)} style={{ ...btnLight, marginTop: 8, width: "100%" }}>
                      Show more ({ly.customers.length - shown} more customers)
                    </button>
                  )}
                  {shown > 10 && ly.customers.length <= shown && (
                    <button type="button" onClick={() => setShown(10)} style={{ ...btnLight, marginTop: 8, width: "100%", color: C.soft }}>
                      Show less
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
const subHead = { fontSize: 12, fontWeight: 800, color: C.soft, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 };

// ---------------- list behind a "needs attention" box ----------------
function Modal({ title, onClose, children, width = 640 }) {
  useEffect(() => {
    const esc = e => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 2000, background: "rgba(20,30,60,0.45)", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 14, width: `min(${width}px, 94vw)`, maxHeight: "88vh", display: "flex", flexDirection: "column", boxShadow: "0 10px 40px #0005" }}>
        <div style={{ display: "flex", alignItems: "center", padding: "12px 16px", borderBottom: `1px solid ${C.line}` }}>
          <b style={{ fontSize: 17 }}>{title}</b>
          <button type="button" onClick={onClose} style={{ ...btnLight, marginLeft: "auto" }}>Close</button>
        </div>
        <div style={{ padding: 14, overflowY: "auto" }}>{children}</div>
      </div>
    </div>
  );
}

function AttentionList({ data, onClose }) {
  return (
    <Modal title={`${data.title}${data.rows ? ` (${data.rows.length})` : ""}`} onClose={onClose}>
      {!data.rows && <div style={{ color: C.soft }}>Loading…</div>}
      {data.error && <div style={{ color: C.red }}>⚠ {data.error}</div>}
      {data.rows && data.rows.length === 0 && !data.error && <div style={{ color: C.green, fontWeight: 700 }}>✓ Nothing to fix</div>}
      {data.rows && data.rows.length > 0 && (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <thead>
            <tr style={{ color: C.soft, fontSize: 12 }}>
              <th style={{ textAlign: "left", padding: 4 }}>Design</th><th style={{ textAlign: "left", padding: 4 }}>Series</th>
              <th style={{ textAlign: "left", padding: 4 }}>Category</th><th style={{ textAlign: "right", padding: 4 }}>Pcs</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map(r => (
              <tr key={r.productid} style={{ borderTop: `1px solid ${C.line}` }}>
                <td style={{ padding: 4, fontWeight: 700 }}>{r.item}</td>
                <td style={{ padding: 4 }}>{r.seriesname}</td>
                <td style={{ padding: 4 }}>{r.categoryname}</td>
                <td style={{ padding: 4, textAlign: "right" }}>{n(r.qty)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {data.rows && data.rows.length > 0 && (
        <div style={{ marginTop: 10, color: C.soft, fontSize: 12 }}>
          {data.kind === "no_fabric" ? "Set fabric on the Stock page (Fabric column)." :
           data.kind === "no_photo" ? "Upload photos in Images → Manage Images." :
           "Add these designs' photos on vitrino.in."}
        </div>
      )}
    </Modal>
  );
}

// ---------------- festival list editor (admin) ----------------
function FestivalEditor({ onClose }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const [draft, setDraft] = useState({ name: "", date: "", offices: [], note: "" });
  const [showPast, setShowPast] = useState(false);

  const load = useCallback(() => {
    api.get("/festivals").then(r => setRows(r.data || [])).catch(e => setErr(e?.response?.data?.error || "Could not load"));
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async row => {
    setErr("");
    try {
      await api.post("/festivals", { ...row, offices: (row.offices || []).join(",") });
      load();
      return true;
    } catch (e) { setErr(e?.response?.data?.error || "Not saved"); return false; }
  };
  const remove = async row => {
    if (!window.confirm(`Remove ${row.name} (${fmtDate(row.date, { day: "2-digit", month: "short", year: "numeric" })})?`)) return;
    try { await api.post(`/festivals/${row.id}/delete`, {}); load(); } catch (e) { setErr(e?.response?.data?.error || "Not removed"); }
  };

  const today = new Date().toISOString().slice(0, 10);
  const list = (rows || []).filter(r => showPast || r.date >= today);

  return (
    <Modal title="Festivals" onClose={onClose} width={820}>
      <div style={{ fontSize: 13, color: C.soft, marginBottom: 10 }}>
        Keep the <b>same name every year</b> – that is how last year's numbers are found. Leave offices empty for all offices.
      </div>
      {err && <div style={{ color: C.red, fontWeight: 600, marginBottom: 8 }}>⚠ {err}</div>}

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: 10, background: "#f8faff", border: `1px solid ${C.line}`, borderRadius: 10, marginBottom: 12 }}>
        <b>Add:</b>
        <input placeholder="Festival name" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} style={{ width: 200 }} />
        <input type="date" value={draft.date} onChange={e => setDraft({ ...draft, date: e.target.value })} />
        <OfficePicker value={draft.offices} onChange={v => setDraft({ ...draft, offices: v })} />
        <input placeholder="Note (optional)" value={draft.note} onChange={e => setDraft({ ...draft, note: e.target.value })} style={{ width: 150 }} />
        <button type="button" style={btnLight} onClick={async () => { if (await save(draft)) setDraft({ name: "", date: "", offices: [], note: "" }); }}>+ Add</button>
      </div>

      <label style={{ fontSize: 13, color: C.soft }}>
        <input type="checkbox" checked={showPast} onChange={e => setShowPast(e.target.checked)} /> Show past festivals too
      </label>
      {!rows ? <div style={{ color: C.soft }}>Loading…</div> : (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, marginTop: 6 }}>
          <tbody>
            {list.map(r => <FestivalRow key={r.id} row={r} onSave={save} onRemove={remove} />)}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

function FestivalRow({ row, onSave, onRemove }) {
  const [x, setX] = useState({ ...row, offices: row.offices ? row.offices.split(",") : [] });
  const changed = x.name !== row.name || x.date !== row.date || x.note !== row.note || x.offices.join(",") !== row.offices;
  return (
    <tr style={{ borderTop: `1px solid ${C.line}` }}>
      <td style={{ padding: 4 }}><input value={x.name} onChange={e => setX({ ...x, name: e.target.value })} style={{ width: 210 }} /></td>
      <td style={{ padding: 4 }}><input type="date" value={x.date} onChange={e => setX({ ...x, date: e.target.value })} /></td>
      <td style={{ padding: 4 }}><OfficePicker value={x.offices} onChange={v => setX({ ...x, offices: v })} /></td>
      <td style={{ padding: 4 }}><input value={x.note} placeholder="note" onChange={e => setX({ ...x, note: e.target.value })} style={{ width: 120 }} /></td>
      <td style={{ padding: 4, whiteSpace: "nowrap" }}>
        {changed && <button type="button" style={btnLight} onClick={() => onSave(x)}>Save</button>}{" "}
        <button type="button" style={{ ...btnLight, color: C.red }} onClick={() => onRemove(row)} title="Remove">✕</button>
      </td>
    </tr>
  );
}

function OfficePicker({ value, onChange }) {
  return (
    <span style={{ display: "inline-flex", gap: 4 }}>
      {OFFICES.map(o => {
        const on = value.includes(o);
        return (
          <button key={o} type="button" onClick={() => onChange(on ? value.filter(v => v !== o) : [...value, o])}
            style={{ border: `1px solid ${on ? C.blue : C.line}`, background: on ? C.blueSoft : "#fff", color: on ? C.blue : C.soft,
                     borderRadius: 999, padding: "2px 8px", fontSize: 12, cursor: "pointer", fontWeight: 700 }}>
            {o.slice(0, 3)}
          </button>
        );
      })}
    </span>
  );
}
