import React, { useEffect, useState } from "react";
import axios from "axios";
import { api, BASE } from "../services/api";

// ==========================================================
// VITRINO PHOTOS of one design (from the website vitrino.in)
// Thumbnails → click to open full size · "Download all" → one .zip
// props: design { productid, item, seriesname }, onClose
// ==========================================================
export default function VitrinoPhotos({ design, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [zipping, setZipping] = useState(false);

  useEffect(() => {
    let stale = false;
    api.get(`/stock/vitrino-photos/${design.productid}`)
      .then(r => { if (!stale) setData(r.data); })
      .catch(e => { if (!stale) setError(e?.response?.data?.error || "Could not load the photos"); });
    return () => { stale = true; };
  }, [design.productid]);

  useEffect(() => {
    const esc = e => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  async function downloadAll() {
    setZipping(true);
    setError("");
    try {
      const r = await axios.get(`${BASE}/stock/vitrino-photos/${design.productid}/zip`, { responseType: "blob", timeout: 180000 });
      const url = URL.createObjectURL(r.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${design.item}-${design.seriesname || "photos"}.zip`.replace(/\s+/g, "-");
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      let msg = "Could not download";
      try { msg = JSON.parse(await e.response.data.text()).error || msg; } catch { /* keep default */ }
      setError(msg);
    } finally {
      setZipping(false);
    }
  }

  const images = data?.images || [];

  return (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 2000, background: "rgba(0,0,0,0.5)",
               display: "flex", alignItems: "center", justifyContent: "center" }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{ background: "#fff", borderRadius: 10, width: "min(900px, 94vw)", maxHeight: "90vh",
                 display: "flex", flexDirection: "column", boxShadow: "0 10px 40px #0005" }}
      >
        <div style={{ padding: "12px 16px", borderBottom: "1px solid #ddd", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <b style={{ fontSize: 17 }}>{design.item} {design.seriesname}</b>
          <span style={{ color: "#555" }}>
            {data ? (data.onWebsite ? `${images.length} photo${images.length === 1 ? "" : "s"} on Vitrino` : "Not on Vitrino") : "Loading…"}
          </span>
          {data?.link && (
            <a href={data.link} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13 }}>open on vitrino.in ↗</a>
          )}
          <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            {images.length > 0 && (
              <button type="button" onClick={downloadAll} disabled={zipping} style={{ fontWeight: 700 }}>
                {zipping ? "Preparing zip…" : `⬇ Download all (${images.length})`}
              </button>
            )}
            <button type="button" onClick={onClose}>Close</button>
          </span>
        </div>

        <div style={{ padding: 14, overflowY: "auto" }}>
          {error && <div style={{ color: "#c62828", fontWeight: 600, marginBottom: 10 }}>⚠ {error}</div>}
          {data && !images.length && !error && <div style={{ color: "#777" }}>No photos uploaded on Vitrino for this design yet.</div>}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 12 }}>
            {images.map((img, i) => (
              <a key={i} href={img.url} target="_blank" rel="noopener noreferrer"
                 style={{ textDecoration: "none", color: "#333", textAlign: "center" }} title="Open full size">
                <img src={img.thumb || img.url} alt={img.type} loading="lazy"
                     style={{ width: "100%", aspectRatio: "3 / 4", objectFit: "cover", borderRadius: 6, border: "1px solid #ddd", background: "#f5f5f5" }} />
                <div style={{ fontSize: 12, marginTop: 4, textTransform: "capitalize" }}>{img.type}</div>
              </a>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
