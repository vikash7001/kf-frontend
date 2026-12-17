import React, { useEffect, useMemo, useState } from "react";
import { api } from "../services/api";

// Same size list as Online Enablement
const ALL_SIZES = ["S", "M", "L", "XL", "XXL", "3XL", "4XL", "5XL", "6XL", "7XL", "N/A"];
const LAST_SIZES_KEY = "kf_last_online_sizes";

function lastSizes() {
  try {
    const value = JSON.parse(localStorage.getItem(LAST_SIZES_KEY));
    return Array.isArray(value) && value.length
      ? value
      : ["M", "L", "XL", "XXL", "3XL"];
  } catch {
    return ["M", "L", "XL", "XXL", "3XL"];
  }
}

export default function ProductMaster({ onExit }) {
  const [item, setItem] = useState("");
  const [seriesName, setSeriesName] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [origin, setOrigin] = useState("");
  const [totalPcs, setTotalPcs] = useState("");

  const [seriesList, setSeriesList] = useState([]);
  const [list, setList] = useState([]);
  const [lastCreated, setLastCreated] = useState("");
  const [editingId, setEditingId] = useState(null);

  // Search existing products from the top of Product Master.
  const [productSearch, setProductSearch] = useState("");
  const [showProductDropdown, setShowProductDropdown] = useState(false);

  // "Sell online?" box shown right after a new design is created.
  const [onlineBox, setOnlineBox] = useState(null); // { productid, item, series }
  const [onlineOn, setOnlineOn] = useState(true);
  const [onlineSizes, setOnlineSizes] = useState([]);
  const [onlineSaving, setOnlineSaving] = useState(false);

  useEffect(() => {
    load();
  }, []);

  const load = async () => {
    try {
      const [seriesResponse, productsResponse] = await Promise.all([
        api.get("/series"),
        api.get("/products")
      ]);

      setSeriesList(seriesResponse.data || []);
      setList(productsResponse.data || []);
    } catch (error) {
      console.error("Could not load Product Master data:", error);
      alert(error.response?.data?.error || "Could not load products. Please try again.");
    }
  };

  const filteredProducts = useMemo(() => {
    const query = productSearch.trim().toLowerCase();
    if (!query) return list;

    return list.filter(product => {
      const searchableText = [
        product.Item,
        product.SeriesName,
        product.CategoryName,
        product.Origin
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return searchableText.includes(query);
    });
  }, [list, productSearch]);

  const onSeriesChange = value => {
    setSeriesName(value);
    const selectedSeries = seriesList.find(series => series.SeriesName === value);
    setCategoryName(selectedSeries?.CategoryName || "");
  };

  const selectProduct = product => {
    setEditingId(product.ProductID);
    setItem(product.Item || "");
    setSeriesName(product.SeriesName || "");
    setCategoryName(product.CategoryName || "");
    setOrigin(product.Origin || "");
    setTotalPcs(product.TotalPcs ?? "");

    setProductSearch(
      [product.Item, product.SeriesName, product.Origin].filter(Boolean).join(" - ")
    );
    setShowProductDropdown(false);
  };

  const newProduct = () => {
    setEditingId(null);
    setItem("");
    setSeriesName("");
    setCategoryName("");
    setOrigin("");
    setTotalPcs("");
    setProductSearch("");
    setShowProductDropdown(false);
  };

  const save = async () => {
    if (!item || !seriesName || !categoryName || !origin) {
      alert("Item, Series, Category and Origin required");
      return;
    }

    const payload = {
      Item: item,
      SeriesName: seriesName,
      CategoryName: categoryName,
      Origin: origin,
      TotalPcs: totalPcs
    };

    try {
      if (editingId) {
        await api.put("/products", {
          ProductID: editingId,
          ...payload
        });
      } else {
        const response = await api.post("/products", payload);
        setLastCreated(item);

        if (response.data?.ProductID) {
          setOnlineBox({
            productid: response.data.ProductID,
            item,
            series: seriesName
          });
          setOnlineOn(true);
          setOnlineSizes(lastSizes());
        }
      }

      newProduct();
      await load();
    } catch (error) {
      console.error("Could not save product:", error);
      alert(error.response?.data?.error || "Could not save product. Please try again.");
    }
  };

  const toggleSize = size => {
    setOnlineSizes(previous =>
      previous.includes(size)
        ? previous.filter(value => value !== size)
        : [...previous, size]
    );
  };

  const saveOnline = async () => {
    if (!onlineBox) return;

    if (onlineOn && onlineSizes.length === 0) {
      alert("Select at least one size, or switch off online selling");
      return;
    }

    setOnlineSaving(true);
    try {
      const sizes = ALL_SIZES.filter(size => onlineSizes.includes(size));
      await api.post("/online/allocation/save", {
        productid: onlineBox.productid,
        is_online: onlineOn,
        enabledSizes: onlineOn ? sizes : [],
        allocations: [] // Quantities per location are set once stock arrives.
      });

      if (onlineOn) {
        try {
          localStorage.setItem(LAST_SIZES_KEY, JSON.stringify(sizes));
        } catch {
          // Continue even if browser storage is unavailable.
        }
      }

      setOnlineBox(null);
    } catch (error) {
      alert(error.response?.data?.error || "Could not save online settings");
    } finally {
      setOnlineSaving(false);
    }
  };

  return (
    <div style={{ padding: 16 }}>
      <h3>Product Master</h3>

      {/* Search existing product - shown at the top of the page. */}
      <div style={{ position: "relative", width: "min(100%, 460px)", marginBottom: 16 }}>
        <label
          htmlFor="product-master-search"
          style={{ display: "block", fontWeight: 600, marginBottom: 5 }}
        >
          Search Product to Edit
        </label>
        <input
          id="product-master-search"
          type="text"
          placeholder="Search by design number, series, category or origin..."
          value={productSearch}
          autoComplete="off"
          onChange={event => {
            setProductSearch(event.target.value);
            setShowProductDropdown(true);
          }}
          onFocus={() => setShowProductDropdown(true)}
          onKeyDown={event => {
            if (event.key === "Escape") setShowProductDropdown(false);
            if (event.key === "Enter" && filteredProducts.length === 1) {
              event.preventDefault();
              selectProduct(filteredProducts[0]);
            }
          }}
          style={{ boxSizing: "border-box", width: "100%", padding: "8px 10px" }}
        />

        {showProductDropdown && (
          <div
            style={{
              position: "absolute",
              top: "100%",
              left: 0,
              right: 0,
              maxHeight: 260,
              overflowY: "auto",
              background: "#fff",
              border: "1px solid #bbb",
              borderRadius: 4,
              zIndex: 100,
              boxShadow: "0 4px 12px rgba(0,0,0,0.15)"
            }}
          >
            {filteredProducts.length > 0 ? (
              filteredProducts.map(product => (
                <button
                  type="button"
                  key={product.ProductID}
                  onClick={() => selectProduct(product)}
                  style={{
                    display: "block",
                    width: "100%",
                    padding: "9px 10px",
                    textAlign: "left",
                    background: "#fff",
                    border: 0,
                    borderBottom: "1px solid #eee",
                    cursor: "pointer",
                    color: "#222"
                  }}
                >
                  <strong>{product.Item}</strong>
                  {" - "}{product.SeriesName || "No series"}
                  {" - "}{product.Origin || "No origin"}
                  <span style={{ display: "block", color: "#777", fontSize: 12 }}>
                    {product.CategoryName || "No category"} · PCS: {product.TotalPcs || 0}
                  </span>
                </button>
              ))
            ) : (
              <div style={{ padding: 10, color: "#777" }}>
                No matching products found.
              </div>
            )}
          </div>
        )}

        {editingId && (
          <div style={{ marginTop: 6, color: "#1a5fd0", fontSize: 13 }}>
            Editing selected product. Change the details below and click Update.
          </div>
        )}
      </div>

      {onlineBox && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.4)",
            zIndex: 1000,
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "center",
            paddingTop: 80
          }}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: 10,
              padding: 20,
              width: 460,
              maxWidth: "calc(100% - 32px)",
              boxShadow: "0 10px 30px rgba(0,0,0,0.2)"
            }}
          >
            <h3 style={{ marginTop: 0 }}>
              {onlineBox.item} · {onlineBox.series}
            </h3>
            <div style={{ color: "#555", marginBottom: 12 }}>
              Design created. Sell it online?
            </div>

            <label style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={onlineOn}
                onChange={event => setOnlineOn(event.target.checked)}
              />
              Enable for online
            </label>

            {onlineOn && (
              <>
                <div style={{ marginTop: 14, fontWeight: 600 }}>Sizes</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
                  {ALL_SIZES.map(size => (
                    <label
                      key={size}
                      style={{
                        border: "1px solid " + (onlineSizes.includes(size) ? "#1a5fd0" : "#ccd"),
                        background: onlineSizes.includes(size) ? "#e8f0fe" : "#fff",
                        borderRadius: 6,
                        padding: "4px 10px",
                        cursor: "pointer"
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={onlineSizes.includes(size)}
                        onChange={() => toggleSize(size)}
                        style={{ marginRight: 4 }}
                      />
                      {size}
                    </label>
                  ))}
                </div>
                <div style={{ fontSize: 12, color: "#777", marginTop: 10 }}>
                  Quantities per location (Jaipur / Kolkata / Ahmedabad) can only be set once stock
                  arrives – do that later in Online Enablement. Your size choice is remembered for
                  the next design.
                </div>
              </>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
              <button onClick={() => setOnlineBox(null)} disabled={onlineSaving}>
                Skip
              </button>
              <button
                onClick={saveOnline}
                disabled={onlineSaving}
                style={{
                  background: "#1a5fd0",
                  color: "#fff",
                  border: "none",
                  borderRadius: 6,
                  padding: "6px 16px"
                }}
              >
                {onlineSaving ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Product details form. */}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        <input
          placeholder="Item"
          value={item}
          onChange={event => setItem(event.target.value)}
        />

        <select value={seriesName} onChange={event => onSeriesChange(event.target.value)}>
          <option value="">Select Series</option>
          {seriesList.map(series => (
            <option key={series.SeriesName} value={series.SeriesName}>
              {series.SeriesName}
            </option>
          ))}
        </select>

        <input
          value={categoryName}
          readOnly
          placeholder="Category"
          style={{ background: "#f0f0f0" }}
        />

        <select value={origin} onChange={event => setOrigin(event.target.value)}>
          <option value="">Select Origin</option>
          <option value="Jaipur">Jaipur</option>
          <option value="Kolkata">Kolkata</option>
          <option value="Ahmedabad">Ahmedabad</option>
        </select>

        <input
          type="number"
          placeholder="Total PCS"
          value={totalPcs}
          onChange={event => setTotalPcs(event.target.value)}
          style={{ width: 120 }}
        />
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
        <button onClick={save}>{editingId ? "Update" : "Save"}</button>
        <button onClick={newProduct}>New Product</button>
        <button onClick={onExit}>Back</button>

        {lastCreated && (
          <span style={{ marginLeft: 8, fontWeight: "bold", alignSelf: "center" }}>
            Last Created: {lastCreated}
          </span>
        )}
      </div>

      <hr />

      {/* Existing list and Edit buttons are retained as an alternative to search. */}
      <ul>
        {list.map(product => (
          <li key={product.ProductID}>
            {product.Item} ({product.SeriesName}) - {product.Origin} - PCS: {product.TotalPcs || 0}
            <button
              style={{ marginLeft: 8 }}
              onClick={() => selectProduct(product)}
            >
              Edit
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
