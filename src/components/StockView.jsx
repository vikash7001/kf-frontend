import React, { useEffect, useState } from "react";
import { api } from "../services/api";
import ShareOnWhatsApp from "./ShareOnWhatsApp";
import ReelMaker, { loadReelJob } from "./ReelMaker";
import FabricPicker from "./FabricPicker";
import VitrinoPhotos from "./VitrinoPhotos";

/* ------------------------------
   localStorage helpers
-------------------------------- */
const LS_KEY = "stockFilters";

function loadSavedFilters() {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY)) || {};
  } catch {
    return {};
  }
}

function saveFilters(filters) {
  localStorage.setItem(LS_KEY, JSON.stringify(filters));
}

/* ------------------------------
   Excel-like filter section
-------------------------------- */
function FilterSection({ title, open, onToggle, activeCount, children }) {
  return (
    <div style={{ border: "1px solid #ccc", width: 220 }}>
      <div
        onClick={onToggle}
        style={{
          cursor: "pointer",
          padding: "6px 8px",
          background: "#f2f2f2",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontWeight: "bold"
        }}
      >
        <span>
          {title}
          {activeCount > 0 && (
            <span style={{ color: "green", marginLeft: 6 }}>
              ({activeCount})
            </span>
          )}
        </span>
        <span>{open ? "▲" : "▼"}</span>
      </div>

      {open && (
        <div style={{ maxHeight: 260, overflowY: "auto", padding: 6 }}>
          {children}
        </div>
      )}
    </div>
  );
}

export default function StockView({ user }) {
  const [stock, setStock] = useState([]);
  const [loading, setLoading] = useState(true);
  const [imageByItem, setImageByItem] = useState({});
  // photos on the website (vitrino.in): productid → number of photos
  const [vitrinoCount, setVitrinoCount] = useState({});
  const [vitrinoDesign, setVitrinoDesign] = useState(null);   // design whose photos are open

  useEffect(() => {
    api.get("/stock/vitrino-photos")
      .then(r => setVitrinoCount(r.data?.counts || {}))
      .catch(() => setVitrinoCount({}));
  }, []);

  const saved = loadSavedFilters();

  const [productFilter, setProductFilter] = useState(saved.product || []);
  const [seriesFilter, setSeriesFilter] = useState(saved.series || []);
  const [categoryFilter, setCategoryFilter] = useState(saved.category || []);
  const [originFilter, setOriginFilter] = useState(saved.origin || []);
  const [fabricFilter, setFabricFilter] = useState(saved.fabric || []);

  const [showProduct, setShowProduct] = useState(false);
  const [showSeries, setShowSeries] = useState(false);
  const [showCategory, setShowCategory] = useState(false);
  const [showOrigin, setShowOrigin] = useState(false);
  const [showFabric, setShowFabric] = useState(false);

  // staff can change the fabric right here
  const roleKey = String(user?.Role || "ADMIN").toUpperCase();
  const canEditFabric = roleKey === "ADMIN" || roleKey === "USER";

  // Stock view / order selection
  const [removeZeroStock, setRemoveZeroStock] = useState(false);
  const [orderMode, setOrderMode] = useState(false);
  const [orderApplied, setOrderApplied] = useState(false);
  const [selectedItems, setSelectedItems] = useState([]);
  const [showShare, setShowShare] = useState(false);
  const [showReel, setShowReel] = useState(false);

  const [printLoc, setPrintLoc] = useState("Jaipur");     // location for "Print stock"
  const [printSort, setPrintSort] = useState("series");   // order of the printed list
  const [sortBy, setSortBy] = useState(null);
  const [sortDir, setSortDir] = useState("asc");

  useEffect(() => {
    loadStock();
    loadImages();
    // eslint-disable-next-line
  }, []);

  useEffect(() => {
    saveFilters({
      product: productFilter,
      series: seriesFilter,
      category: categoryFilter,
      origin: originFilter,
      fabric: fabricFilter
    });
  }, [productFilter, seriesFilter, categoryFilter, originFilter, fabricFilter]);

  function toggleFilter(setter, value) {
    setter(prev =>
      prev.includes(value)
        ? prev.filter(v => v !== value)
        : [...prev, value]
    );
  }

  function getRowKey(s) {
    return [
      s.productid,
      s.item,
      s.seriesname,
      s.categoryname,
      s.origin || ""
    ].join("|");
  }

  function toggleOrderItem(s) {
    const key = getRowKey(s);

    setSelectedItems(prev =>
      prev.includes(key)
        ? prev.filter(v => v !== key)
        : [...prev, key]
    );

    // Changing a selection after applying the order means it needs
    // to be applied again.
    setOrderApplied(false);
  }

  function applyOrderSelection() {
    if (selectedItems.length === 0) {
      setOrderApplied(false);
      return;
    }

    setOrderApplied(true);
  }

  function handleOrderModeChange(checked) {
    setOrderMode(checked);
    setOrderApplied(false);

    if (!checked) {
      setSelectedItems([]);
    }
  }

  function resetAll() {
    setProductFilter([]);
    setSeriesFilter([]);
    setCategoryFilter([]);
    setOriginFilter([]);
    setFabricFilter([]);
    setRemoveZeroStock(false);
    setOrderMode(false);
    setOrderApplied(false);
    setSelectedItems([]);
    localStorage.removeItem(LS_KEY);
  }

  function handleSort(column) {
    if (sortBy === column) {
      setSortDir(prev => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(column);
      setSortDir("asc");
    }
  }

  function sortArrow(column) {
    if (sortBy !== column) return "";
    return sortDir === "asc" ? " ▲" : " ▼";
  }

  async function loadImages() {
    try {
      const res = await api.get("/images/list");

      const imageMap = {};
      (res.data || []).forEach(row => {
        const item = String(row.Item ?? "").trim();
        const imageURL = String(row.ImageURL ?? "").trim();

        if (item && imageURL && imageURL.toLowerCase() !== "n/a") {
          imageMap[item] = imageURL;
        }
      });

      setImageByItem(imageMap);
    } catch (err) {
      console.error("IMAGE LOAD ERROR:", err);
      setImageByItem({});
    }
  }

  function openProductImage(item) {
    const imageURL = imageByItem[String(item ?? "").trim()];

    if (!imageURL) {
      alert("No image available for this design.");
      return;
    }

    window.open(imageURL, "_blank", "noopener,noreferrer");
  }

  function createSelectedImagesPDF() {
    if (!orderMode || selectedItems.length === 0) {
      alert("Please select at least one item in Order View.");
      return;
    }

    const selectedRows = stock.filter(s =>
      selectedItems.includes(getRowKey(s))
    );

    const imageURLs = selectedRows
      .map(s => imageByItem[String(s.item ?? "").trim()])
      .filter(Boolean);

    if (imageURLs.length === 0) {
      alert("None of the selected items have an uploaded image.");
      return;
    }

    const missingCount = selectedRows.length - imageURLs.length;

    const printWindow = window.open("", "_blank");

    if (!printWindow) {
      alert("Please allow pop-ups to create the PDF.");
      return;
    }

    const imageMarkup = imageURLs
      .map(url => `
        <div class="image-card">
          <img src="${url.replace(/"/g, "&quot;")}" alt="" />
        </div>
      `)
      .join("");

    printWindow.document.open();
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Selected Items</title>
          <style>
            @page {
              size: A4;
              margin: 10mm;
            }

            * {
              box-sizing: border-box;
            }

            html, body {
              margin: 0;
              padding: 0;
              background: white;
            }

            body {
              font-family: Arial, sans-serif;
            }

            .grid {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 8mm;
              width: 100%;
            }

            .image-card {
              width: 100%;
              height: 130mm;
              display: flex;
              align-items: center;
              justify-content: center;
              break-inside: avoid;
              page-break-inside: avoid;
            }

            .image-card img {
              display: block;
              max-width: 100%;
              max-height: 100%;
              width: auto;
              height: auto;
              object-fit: contain;
            }

            @media print {
              .grid {
                gap: 8mm;
              }
            }
          </style>
        </head>
        <body>
          <div class="grid">
            ${imageMarkup}
          </div>

          <script>
            const images = Array.from(document.images);

            Promise.all(
              images.map(img =>
                img.complete
                  ? Promise.resolve()
                  : new Promise(resolve => {
                      img.onload = resolve;
                      img.onerror = resolve;
                    })
              )
            ).then(() => {
              setTimeout(() => {
                window.focus();
                window.print();
              }, 300);
            });
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();

    if (missingCount > 0) {
      setTimeout(() => {
        alert(
          `${missingCount} selected item(s) have no uploaded image and were not included in the PDF.`
        );
      }, 500);
    }
  }

  // ---------- PRINT LOCATION-WISE STOCK ----------
  // Prints what is on screen now (same filters), in the order chosen next
  // to the button (stock / design / series / category / as on screen). One office:
  // only designs that have stock there. "All offices": a column per office.
  function printStock() {
    const LOCS = { Jaipur: "jaipurqty", Kolkata: "kolkataqty", Ahmedabad: "ahmedabadqty" };
    const all = printLoc === "All";
    const key = LOCS[printLoc];
    let rows = filteredAndSortedStock.filter(r => (all ? r.totalqty !== 0 : r[key] !== 0));
    const txt = (a, b) => String(a || "").localeCompare(String(b || ""), undefined, { numeric: true });
    const byDesign = (a, b) => txt(a.item, b.item);
    const qtyOf = r => Number(all ? r.totalqty : r[key]) || 0;
    const ORDER = {
      stock: (a, b) => qtyOf(b) - qtyOf(a) || byDesign(a, b),
      item: byDesign,
      series: (a, b) => txt(a.seriesname, b.seriesname) || byDesign(a, b),
      category: (a, b) => txt(a.categoryname, b.categoryname) || txt(a.seriesname, b.seriesname) || byDesign(a, b)
    };
    if (ORDER[printSort]) rows = [...rows].sort(ORDER[printSort]);
    if (!rows.length) { alert(`No stock${all ? "" : " in " + printLoc} for the designs shown.`); return; }

    const esc = v => String(v ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    const sum = k => rows.reduce((a, r) => a + Number(r[k] || 0), 0);
    const filters = [
      productFilter.length && `Design: ${productFilter.join(", ")}`,
      seriesFilter.length && `Series: ${seriesFilter.join(", ")}`,
      categoryFilter.length && `Category: ${categoryFilter.join(", ")}`,
      fabricFilter.length && `Fabric: ${fabricFilter.join(", ")}`,
      originFilter.length && `Origin: ${originFilter.join(", ")}`
    ].filter(Boolean).join(" · ");

    const head = all
      ? "<th>#</th><th>Design</th><th>Series</th><th>Category</th><th>Fabric</th><th>Jaipur</th><th>Kolkata</th><th>Ahmedabad</th><th>Total</th>"
      : "<th>#</th><th>Design</th><th>Series</th><th>Category</th><th>Fabric</th><th>Qty</th><th>Checked</th>";
    const body = rows.map((r, i) => all
      ? `<tr><td>${i + 1}</td><td><b>${esc(r.item)}</b></td><td>${esc(r.seriesname)}</td><td>${esc(r.categoryname)}</td><td>${esc(r.fabric)}</td>` +
        `<td class="n">${r.jaipurqty || ""}</td><td class="n">${r.kolkataqty || ""}</td><td class="n">${r.ahmedabadqty || ""}</td><td class="n"><b>${r.totalqty}</b></td></tr>`
      : `<tr><td>${i + 1}</td><td><b>${esc(r.item)}</b></td><td>${esc(r.seriesname)}</td><td>${esc(r.categoryname)}</td><td>${esc(r.fabric)}</td>` +
        `<td class="n"><b>${r[key]}</b></td><td></td></tr>`).join("");
    const foot = all
      ? `<tr><td colspan="5" class="n"><b>Total</b></td><td class="n"><b>${sum("jaipurqty")}</b></td><td class="n"><b>${sum("kolkataqty")}</b></td><td class="n"><b>${sum("ahmedabadqty")}</b></td><td class="n"><b>${sum("totalqty")}</b></td></tr>`
      : `<tr><td colspan="5" class="n"><b>Total</b></td><td class="n"><b>${sum(key)}</b></td><td></td></tr>`;
    const title = `Stock – ${all ? "All offices" : printLoc}`;
    const when = new Date().toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

    const w = window.open("", "_blank");
    if (!w) { alert("Please allow pop-ups to print."); return; }
    w.document.open();
    w.document.write(`<!DOCTYPE html><html><head><title>${esc(title)}</title><style>
      @page { size: A4; margin: 10mm; }
      body { font-family: Arial, sans-serif; font-size: 12px; margin: 0; }
      h2 { margin: 0 0 2px; font-size: 18px; }
      .sub { color: #444; margin-bottom: 8px; }
      table { border-collapse: collapse; width: 100%; }
      th, td { border: 1px solid #999; padding: 3px 6px; }
      th { background: #eee; text-align: left; }
      td.n, th.n { text-align: right; }
      thead { display: table-header-group; }
      tr { page-break-inside: avoid; }
      tfoot td { background: #f5f5f5; }
    </style></head><body>
      <h2>Karni Fashions – ${esc(title)}</h2>
      <div class="sub">${esc(when)} · ${rows.length} designs · ${all ? sum("totalqty") : sum(key)} pcs${filters ? " · " + esc(filters) : ""}</div>
      <table><thead><tr>${head}</tr></thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table>
      <script>window.onload = () => setTimeout(() => { window.focus(); window.print(); }, 200);</script>
    </body></html>`);
    w.document.close();
  }

  async function loadStock() {
    try {
      setLoading(true);

      const role = user?.Role
        ? String(user.Role).toUpperCase()
        : "ADMIN";

      const res = await api.post("/stock", { role });

      const normalized = (res.data || []).map(r => ({
        productid: r.ProductID,
        item: r.Item,
        seriesname: r.SeriesName,
        categoryname: r.CategoryName,
        origin: r.Origin,
        jaipurqty: Number(r.JaipurQty || 0),
        kolkataqty: Number(r.KolkataQty || 0),
        ahmedabadqty: Number(r.AhmedabadQty || 0),
        totalqty: Number(r.TotalQty || 0),
totalpcs: Number(r.TotalPcs || 0),
lastmovementdate: r.LastMovementDate,
        fabric: String(r.Fabric || "").toUpperCase().replace(/\s+/g, " ").trim()
      }));

      setStock(normalized);
    } catch (err) {
      console.error("STOCK LOAD ERROR:", err);
      setStock([]);
    } finally {
      setLoading(false);
    }
  }

  const filteredAndSortedStock = [...stock]
    .filter(s =>
      (productFilter.length === 0 || productFilter.includes(s.item)) &&
      (seriesFilter.length === 0 || seriesFilter.includes(s.seriesname)) &&
      (categoryFilter.length === 0 || categoryFilter.includes(s.categoryname)) &&
      (originFilter.length === 0 || originFilter.includes(s.origin)) &&
      (fabricFilter.length === 0 || fabricFilter.includes(s.fabric)) &&
      (!removeZeroStock || s.totalqty !== 0) &&
      (!orderApplied || selectedItems.includes(getRowKey(s)))
    )
    .sort((a, b) => {
      if (!sortBy) return 0;

      // Vitrino: number of photos (designs not on the website count as -1)
      const val = r => (sortBy === "vitrino" ? (vitrinoCount[r.productid] ?? -1) : r[sortBy]);
      const x = val(a);
      const y = val(b);

      if (typeof x === "number")
        return sortDir === "asc" ? x - y : y - x;

      return sortDir === "asc"
        ? String(x).localeCompare(String(y))
        : String(y).localeCompare(String(x));
    });

  const seriesList = [...new Set(stock.map(s => s.seriesname))].sort();
  const originList = [...new Set(stock.map(s => s.origin))].sort();
  // "" = designs with no fabric yet (listed last)
  const fabricList = [...new Set(stock.map(s => s.fabric))]
    .sort((a, b) => (a === "") - (b === "") || a.localeCompare(b));

  // fabric saved from a row → update every row of that design
  function setRowFabric(productid, fabric) {
    setStock(prev => prev.map(r => (r.productid === productid ? { ...r, fabric } : r)));
  }

  return (
    <div style={{ padding: 16 }}>
      <h3>Stock Summary</h3>

      {loading && <div>Loading...</div>}
      {!loading && stock.length === 0 && <div>No stock available</div>}

      {!loading && stock.length > 0 && (
        <>
          <div style={{ display: "flex", gap: 12, marginBottom: 10, flexWrap: "wrap", alignItems: "flex-start" }}>
            <FilterSection
              title="Products"
              open={showProduct}
              onToggle={() => setShowProduct(v => !v)}
              activeCount={productFilter.length}
            >
              {[...new Set(stock.map(s => s.item))].map(p => (
                <label key={p} style={{ display: "block" }}>
                  <input
                    type="checkbox"
                    checked={productFilter.includes(p)}
                    onChange={() => toggleFilter(setProductFilter, p)}
                  /> {p}
                </label>
              ))}
            </FilterSection>

            <FilterSection
              title="Series"
              open={showSeries}
              onToggle={() => setShowSeries(v => !v)}
              activeCount={seriesFilter.length}
            >
              {seriesList.map(s => (
                <label key={s} style={{ display: "block" }}>
                  <input
                    type="checkbox"
                    checked={seriesFilter.includes(s)}
                    onChange={() => toggleFilter(setSeriesFilter, s)}
                  /> {s}
                </label>
              ))}
            </FilterSection>

            <FilterSection
              title="Category"
              open={showCategory}
              onToggle={() => setShowCategory(v => !v)}
              activeCount={categoryFilter.length}
            >
              {[...new Set(stock.map(s => s.categoryname))].map(c => (
                <label key={c} style={{ display: "block" }}>
                  <input
                    type="checkbox"
                    checked={categoryFilter.includes(c)}
                    onChange={() => toggleFilter(setCategoryFilter, c)}
                  /> {c}
                </label>
              ))}
            </FilterSection>

            <FilterSection
              title="Fabric"
              open={showFabric}
              onToggle={() => setShowFabric(v => !v)}
              activeCount={fabricFilter.length}
            >
              {fabricList.map(f => (
                <label key={f || "(none)"} style={{ display: "block" }}>
                  <input
                    type="checkbox"
                    checked={fabricFilter.includes(f)}
                    onChange={() => toggleFilter(setFabricFilter, f)}
                  /> {f || <i style={{ color: "#888" }}>No fabric yet</i>}
                </label>
              ))}
            </FilterSection>

            <FilterSection
              title="Origin"
              open={showOrigin}
              onToggle={() => setShowOrigin(v => !v)}
              activeCount={originFilter.length}
            >
              {originList.map(o => (
                <label key={o} style={{ display: "block" }}>
                  <input
                    type="checkbox"
                    checked={originFilter.includes(o)}
                    onChange={() => toggleFilter(setOriginFilter, o)}
                  /> {o}
                </label>
              ))}
            </FilterSection>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 18,
              marginTop: 10,
              flexWrap: "wrap"
            }}
          >
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input
                type="checkbox"
                checked={removeZeroStock}
                onChange={e => setRemoveZeroStock(e.target.checked)}
              />
              Remove Zero Quantity Stock
            </label>

            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input
                type="checkbox"
                checked={orderMode}
                onChange={e => handleOrderModeChange(e.target.checked)}
              />
              Order View
            </label>

            {orderMode && (
              <>
                <strong>
                  Selected Items: {selectedItems.length}
                </strong>

                <button
                  type="button"
                  onClick={applyOrderSelection}
                  disabled={selectedItems.length === 0}
                >
                  Show Selected
                </button>

                <button
                  type="button"
                  onClick={createSelectedImagesPDF}
                  disabled={selectedItems.length === 0}
                >
                  Create PDF
                </button>

                <button
                  type="button"
                  onClick={() => setShowShare(true)}
                  disabled={selectedItems.length === 0}
                  style={{ background: "#25a244", color: "#fff", border: "1px solid #1e8a39", borderRadius: 3, padding: "2px 10px", cursor: "pointer" }}
                >
                  Send on WhatsApp
                </button>

                <button
                  type="button"
                  onClick={() => setShowReel(true)}
                  disabled={selectedItems.length === 0 && !loadReelJob()}
                  style={{ background: "#7a2fd0", color: "#fff", border: "1px solid #5f22a6", borderRadius: 3, padding: "2px 10px", cursor: "pointer" }}
                >
                  🎬 Make Reel
                </button>
              </>
            )}

            <span style={{ display: "inline-flex", gap: 4, alignItems: "center", border: "1px solid #9bb3e0", borderRadius: 4, padding: "2px 6px", background: "#f3f6fb" }}>
              <select value={printLoc} onChange={e => setPrintLoc(e.target.value)} title="Which office to print">
                <option>Jaipur</option>
                <option>Kolkata</option>
                <option>Ahmedabad</option>
                <option value="All">All offices</option>
              </select>
              <select value={printSort} onChange={e => setPrintSort(e.target.value)} title="Order of the printed list">
                <option value="stock">Sort: Stock (most first)</option>
                <option value="item">Sort: Design</option>
                <option value="series">Sort: Series</option>
                <option value="category">Sort: Category</option>
                <option value="screen">Sort: As on screen</option>
              </select>
              <button type="button" onClick={printStock} title="Print the stock shown on screen for this office">
                🖨 Print Stock
              </button>
            </span>

            <button type="button" onClick={resetAll}>
              Reset
            </button>
          </div>

          <table
            border="1"
            cellPadding="6"
            style={{
              borderCollapse: "collapse",
              width: "100%",
              marginTop: 10
            }}
          >
            
              <thead>
  <tr>
    {orderMode && (
      <th align="center">
        <input
          type="checkbox"
          checked={
            filteredAndSortedStock.length > 0 &&
            filteredAndSortedStock.every(s =>
              selectedItems.includes(getRowKey(s))
            )
          }
          onChange={e => {
            const visibleKeys = filteredAndSortedStock.map(getRowKey);

            if (e.target.checked) {
              setSelectedItems(prev =>
                [...new Set([...prev, ...visibleKeys])]
              );
            } else {
              setSelectedItems(prev =>
                prev.filter(key => !visibleKeys.includes(key))
              );
            }

            setOrderApplied(false);
          }}
        />
      </th>
    )}
    <th onClick={() => handleSort("item")}>
      Product{sortArrow("item")}
    </th>

    <th onClick={() => handleSort("seriesname")}>
      Series{sortArrow("seriesname")}
    </th>

    <th onClick={() => handleSort("categoryname")}>
      Category{sortArrow("categoryname")}
    </th>

    <th onClick={() => handleSort("fabric")}>
      Fabric{sortArrow("fabric")}
    </th>

    <th onClick={() => handleSort("origin")}>
      Origin{sortArrow("origin")}
    </th>

    <th onClick={() => handleSort("jaipurqty")}>
      Jaipur{sortArrow("jaipurqty")}
    </th>

    <th onClick={() => handleSort("kolkataqty")}>
      Kolkata{sortArrow("kolkataqty")}
    </th>

    <th onClick={() => handleSort("ahmedabadqty")}>
      Ahmedabad{sortArrow("ahmedabadqty")}
    </th>

    <th onClick={() => handleSort("totalqty")}>
      Total{sortArrow("totalqty")}
    </th>

    <th onClick={() => handleSort("totalpcs")}>
      Total PCS{sortArrow("totalpcs")}
    </th>

    <th onClick={() => handleSort("lastmovementdate")}>
      Last Movement{sortArrow("lastmovementdate")}
    </th>
    <th>View Image</th>
    <th onClick={() => handleSort("vitrino")} title="Photos on vitrino.in">
      Vitrino{sortArrow("vitrino")}
    </th>
  </tr>
</thead>
            <tbody>
              {filteredAndSortedStock.map(s => (
                <tr key={getRowKey(s)}>
                  {orderMode && (
                    <td align="center">
                      <input
                        type="checkbox"
                        checked={selectedItems.includes(getRowKey(s))}
                        onChange={() => toggleOrderItem(s)}
                      />
                    </td>
                  )}
                  <td>{s.item}</td>
                  <td>{s.seriesname}</td>
                  <td>{s.categoryname}</td>
                  <td>
                    {canEditFabric ? (
                      <FabricPicker
                        productId={s.productid}
                        value={s.fabric}
                        onSaved={f => setRowFabric(s.productid, f)}
                      />
                    ) : (s.fabric || "")}
                  </td>
                  <td>{s.origin}</td>
                  <td align="right">{s.jaipurqty}</td>
                  <td align="right">{s.kolkataqty}</td>
                  <td align="right">{s.ahmedabadqty}</td>
                  <td align="right">{s.totalqty}</td>
<td align="right">{s.totalpcs}</td>

<td>
  {s.lastmovementdate
    ? new Date(s.lastmovementdate).toLocaleDateString()
    : "-"}
</td>
<td align="center">
  {imageByItem[String(s.item ?? "").trim()] ? (
    <button
      type="button"
      onClick={() => openProductImage(s.item)}
    >
      View Image
    </button>
  ) : (
    <span>Not Image Uploaded</span>
  )}
</td>
<td align="center">
  {vitrinoCount[s.productid] > 0 ? (
    <button
      type="button"
      title="See / download the Vitrino photos"
      onClick={() => setVitrinoDesign({ productid: s.productid, item: s.item, seriesname: s.seriesname })}
    >
      📷 {vitrinoCount[s.productid]}
    </button>
  ) : vitrinoCount[s.productid] === 0 ? (
    <span style={{ color: "#c62828" }} title="On Vitrino, but no photos yet">0</span>
  ) : (
    <span style={{ color: "#aaa" }} title="Not on Vitrino">—</span>
  )}
</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {vitrinoDesign && (
        <VitrinoPhotos design={vitrinoDesign} onClose={() => setVitrinoDesign(null)} />
      )}

      {showReel && (
        <ReelMaker
          designs={(() => {
            const seen = new Set();
            return stock
              .filter(s => selectedItems.includes(getRowKey(s)))
              .filter(s => !seen.has(s.productid) && seen.add(s.productid))
              .map(s => ({
                productid: s.productid,
                item: s.item,
                imageURL: imageByItem[String(s.item ?? "").trim()] || ""
              }));
          })()}
          onClose={() => setShowReel(false)}
        />
      )}

      {showShare && (
        <ShareOnWhatsApp
          designs={(() => {
            const seen = new Set();
            return stock
              .filter(s => selectedItems.includes(getRowKey(s)))
              .filter(s => !seen.has(s.productid) && seen.add(s.productid))
              .map(s => ({
                productid: s.productid,
                item: s.item,
                imageURL: imageByItem[String(s.item ?? "").trim()] || ""
              }));
          })()}
          onClose={() => setShowShare(false)}
        />
      )}
    </div>
  );
}
