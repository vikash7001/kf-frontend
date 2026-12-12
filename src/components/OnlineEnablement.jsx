import React, {
  useEffect,
  useState,
  useRef
} from "react";

import { api } from "../services/api";
const ALL_SIZES = [
  "S","M","L","XL","XXL",
  "3XL","4XL","5XL","6XL","7XL","N/A"
];

const LOCATIONS = [
  {
    locationid: 1,
    locationname: "Jaipur",
    stockField: "jaipurqty"
  },
  {
    locationid: 2,
    locationname: "Kolkata",
    stockField: "kolkataqty"
  },
  {
    locationid: 3,
    locationname: "Ahmedabad",
    stockField: "ahmedabadqty"
  }
];

export default function OnlineEnablement({ onExit }) {
const searchRef = useRef(null);
  const [products, setProducts] = useState([]);
  const [selected, setSelected] = useState(null);

  const [onlineEnabled, setOnlineEnabled] =
    useState(false);

  const [enabledSizes, setEnabledSizes] =
    useState([]);

  const [sizeQty, setSizeQty] =
    useState({});

  const [availableStock, setAvailableStock] =
    useState({});

  const [enabledLocations, setEnabledLocations] =
    useState([]);
const [saving, setSaving] =
  useState(false);

const [searchText, setSearchText] =
  useState("");

const [showSearch, setShowSearch] =
  useState(false);
const [highlightedIndex, setHighlightedIndex] =
  useState(-1);

  // offices changed on screen – only these are saved (others keep the
  // stock that sales / purchases / transfers have moved since)
  const [dirtyLocs, setDirtyLocs] = useState([]);
  const markDirty = loc => setDirtyLocs(prev => (prev.includes(loc) ? prev : [...prev, loc]));

  // stock per office from barcoded bundles + loose pieces
  const [suggestion, setSuggestion] = useState(null);
  const [fillNote, setFillNote] = useState("");

  // fill size quantities from stock: barcoded bundles give exact sizes,
  // loose pieces are spread over the enabled sizes (change if needed)
  const fillFromStock = (sugg, baseSizes, auto = false) => {
    if (!sugg) return;
    const sizes = [...baseSizes];
    sugg.forEach(o => Object.keys(o.sizes || {}).forEach(sz => { if (!sizes.includes(sz)) sizes.push(sz); }));
    const order = sz => { const i = ALL_SIZES.indexOf(sz); return i < 0 ? 99 : i; };
    sizes.sort((a, b) => order(a) - order(b));
    const spreadOver = sizes.filter(sz => !/^N\s*\/?\s*A$/i.test(sz));

    const qty = {};
    const locs = [];
    const notes = [];
    sugg.forEach(o => {
      if (o.total <= 0) return;
      const m = {};
      Object.entries(o.sizes || {}).forEach(([sz, q]) => { m[sz] = (m[sz] || 0) + q; });
      let left = Math.min(o.loose, o.total);
      let unplaced = 0;
      if (left > 0 && spreadOver.length) {
        while (left > 0) {
          for (const sz of spreadOver) {
            if (left <= 0) break;
            m[sz] = (m[sz] || 0) + 1;
            left--;
          }
        }
      } else unplaced = left;
      qty[o.locationname] = m;
      locs.push(o.locationname);
      notes.push(
        `${o.locationname}: ${o.total} pcs` +
        (o.barcoded ? ` (${o.barcoded} from barcode labels` + (o.loose ? `, ${o.loose} loose spread over sizes)` : ")") : o.loose ? " (no barcodes – spread over sizes)" : "") +
        (unplaced ? ` – ${unplaced} pcs need sizes: tick the sizes first` : "")
      );
    });

    setEnabledSizes(sizes);
    setSizeQty(qty);
    setEnabledLocations(locs);
    setDirtyLocs(LOCATIONS.map(l => l.locationname));   // every office is rewritten from this fill
    setFillNote(
      locs.length
        ? `${auto ? "Filled from stock automatically" : "Filled from stock"} – check the sizes and press Save.\n${notes.join("\n")}`
        : "No stock in any office for this design."
    );
  };
  // ------------------------------------------------
  // LOAD PRODUCTS
  // ------------------------------------------------

  useEffect(() => {

    async function load() {

      const res =
        await api.get("/online/products");

      const rows = res.data || [];

      const map = {};

      rows.forEach(r => {

        map[r.productid] = {
          productid: r.productid,
          item: r.item,
          seriesname: r.seriesname,
          categoryname: r.categoryname,
          is_online: r.is_online === true
        };

      });

      setProducts(Object.values(map));

    }

    load().catch(() => {
      alert("Failed to load products");
    });

  }, []);

  // ------------------------------------------------
  // SELECT PRODUCT
  // ------------------------------------------------

  const selectProduct = async (p) => {

    try {

      setSelected(p);

      setOnlineEnabled(p.is_online);

      setDirtyLocs([]);
      setFillNote("");
      setSuggestion(null);

      // --------------------------------------------
      // LOAD ALLOCATIONS
      // --------------------------------------------

      const allocRes =
        await api.get(
          `/online/allocation/${p.productid}`
        );

      const allocRows =
        allocRes.data || [];

      const sizes = [];

      const qtyMap = {};

      const locationList = [];

      allocRows.forEach(r => {

        // ----------------------------------------
        // ENABLED SIZE
        // ----------------------------------------

        if (!sizes.includes(r.size_code)) {
          sizes.push(r.size_code);
        }

        // ----------------------------------------
        // ENABLED LOCATION
        // ----------------------------------------

        if (
          !locationList.includes(r.locationname)
        ) {
          locationList.push(r.locationname);
        }

        // ----------------------------------------
        // LOCATION GROUP
        // ----------------------------------------

        if (!qtyMap[r.locationname]) {
          qtyMap[r.locationname] = {};
        }

        // ----------------------------------------
        // SIZE QTY
        // ----------------------------------------

        qtyMap[r.locationname][r.size_code] =
          Number(r.qty);

      });

      setEnabledSizes(sizes);

      setSizeQty(qtyMap);

      setEnabledLocations(locationList);

      // --------------------------------------------
      // LOAD AVAILABLE STOCK
      // --------------------------------------------

      const stockRes =
  await api.get(
    `/online/product-stock/${p.productid}`
  );

const stock =
  stockRes.data || {};

      setAvailableStock({
        Jaipur:
          Number(stock.jaipurqty || 0),

        Kolkata:
          Number(stock.kolkataqty || 0),

        Ahmedabad:
          Number(stock.ahmedabadqty || 0)
      });

      // sizes from stock (barcoded bundles + loose pieces)
      try {
        const sg = (await api.get(`/online/size-suggest/${p.productid}`)).data || [];
        setSuggestion(sg);
        // a design not online yet, with nothing saved: fill every office
        // that has stock, so no office is left out
        if (!p.is_online && allocRows.length === 0) {
          fillFromStock(sg, sizes, true);
        }
      } catch { /* the button stays available */ }

    } catch (e) {

      console.error(e);

      alert("Failed to load product");

    }
  };

  // ------------------------------------------------
  // TOGGLE SIZE
  // ------------------------------------------------

  const toggleSize = (sz) => {

    setEnabledSizes(prev =>
      prev.includes(sz)
        ? prev.filter(x => x !== sz)
        : [...prev, sz]
    );
  };

  // ------------------------------------------------
  // TOGGLE LOCATION
  // ------------------------------------------------

  const toggleLocation = (loc) => {

    markDirty(loc);

    setEnabledLocations(prev =>
      prev.includes(loc)
        ? prev.filter(x => x !== loc)
        : [...prev, loc]
    );
  };

  // ------------------------------------------------
  // UPDATE QTY
  // ------------------------------------------------

  const updateQty = (
    location,
    size,
    value
  ) => {

    markDirty(location);

    setSizeQty(prev => ({
      ...prev,

      [location]: {
        ...(prev[location] || {}),
        [size]: Number(value)
      }
    }));
  };
const filteredProducts =
  searchText.trim() === ""
    ? []
    : products
        .filter(p =>
          String(p.item)
            .toLowerCase()
            .includes(
              searchText.toLowerCase()
            )
        )
        .slice(0, 25);
  // ------------------------------------------------
  // SAVE
  // ------------------------------------------------

  const onSave = async () => {

  if (saving) return;

  if (!selected) return;

  

    const allocations = [];

    LOCATIONS.forEach(loc => {

      const locationname =
        loc.locationname;

      // offices not changed on screen are not sent (they keep their stock)
      if (!dirtyLocs.includes(locationname)) {
        return;
      }

      if (
        !enabledLocations.includes(
          locationname
        )
      ) {
        return;
      }

      const sizes =
        sizeQty[locationname] || {};

      // all sizes together may not be more than the office has
      const officeTotal = Object.entries(sizes)
        .filter(([size]) => enabledSizes.includes(size))
        .reduce((a, [, q]) => a + Number(q || 0), 0);
      if (officeTotal > Number(availableStock[locationname] || 0)) {
        alert(`${locationname}: sizes add up to ${officeTotal} pcs, but the office has only ${availableStock[locationname] || 0}`);
        throw new Error("Allocation exceeds stock");
      }

      Object.entries(sizes)
        .forEach(([size, qty]) => {

        if (
          !enabledSizes.includes(size)
        ) {
          return;
        }

        const q =
          Number(qty || 0);

        // ----------------------------------------
        // VALIDATION
        // ----------------------------------------

        if (
          q >
          Number(
            availableStock[
              locationname
            ] || 0
          )
        ) {

          alert(
            `${locationname} allocation exceeds available stock`
          );

          throw new Error(
            "Allocation exceeds stock"
          );
        }

        if (q <= 0) return;

        allocations.push({
          locationid: loc.locationid,
          size_code: size,
          qty: q
        });

      });

    });

try {

  setSaving(true);

  await api.post(
    "/online/allocation/save",
    {
      productid:
        selected.productid,

      is_online:
        onlineEnabled,

      enabledSizes,

      allocations,

      // only the offices changed on screen are replaced
      locations: LOCATIONS
        .filter(l => dirtyLocs.includes(l.locationname))
        .map(l => l.locationid)
    }
  );

  alert("Saved");

  // show what is saved now, and mark the design online in the list
  setProducts(prev => prev.map(x => (x.productid === selected.productid ? { ...x, is_online: onlineEnabled } : x)));
  selectProduct({ ...selected, is_online: onlineEnabled });
searchRef.current?.focus();
searchRef.current?.select();
}
finally {

  setSaving(false);

}

  };

  // ------------------------------------------------
  // RENDER
  // ------------------------------------------------

  return (

    <div
      style={{
        padding: 20,
        display: "flex",
        gap: 20
      }}
    >

      {/* -------------------------------- */}
      {/* LEFT PANEL */}
      {/* -------------------------------- */}

      <div style={{ width: 300 }}>

        <h3>Online Products</h3>

        {products.map(p => (

          <div
            key={p.productid}
            onClick={() =>
              selectProduct(p)
            }

            style={{
              padding: 6,
              cursor: "pointer",

              background:
                selected?.productid ===
                p.productid
                  ? "#eef"
                  : "#fff"
            }}
          >

            {p.item}

            {p.is_online && (
              <span
                style={{
                  color: "green"
                }}
              >
                {" "}●
              </span>
            )}

          </div>

        ))}

      </div>

      {/* -------------------------------- */}
      {/* RIGHT PANEL */}
      {/* -------------------------------- */}

      {selected && (

        <div style={{ flex: 1 }}>

<h3>
  {selected.item}
</h3>

<div
  style={{
    marginBottom: 20,
    position: "relative"
  }}
>

<input
  ref={searchRef}
  type="text"
  placeholder="Search Design..."
  value={searchText}
  disabled={saving}

  onChange={(e) => {

    setSearchText(
      e.target.value
    );

    setHighlightedIndex(-1);

    setShowSearch(true);

  }}

  onKeyDown={(e) => {

    if (!filteredProducts.length) return;

    if (e.key === "ArrowDown") {

      e.preventDefault();

      setHighlightedIndex(prev =>
        Math.min(
          prev + 1,
          filteredProducts.length - 1
        )
      );
    }

    if (e.key === "ArrowUp") {

      e.preventDefault();

      setHighlightedIndex(prev =>
        Math.max(prev - 1, 0)
      );
    }

    if (
      e.key === "Enter" &&
      highlightedIndex >= 0
    ) {

      e.preventDefault();

      const p =
        filteredProducts[highlightedIndex];

      setSearchText(
        String(p.item)
      );

      setShowSearch(false);

      selectProduct(p);
    }

  }}

  style={{
    width: 250,
    padding: 6
  }}
/>

  {showSearch &&
   filteredProducts.length > 0 && (

    <div
      style={{
        position: "absolute",
        top: "100%",
        left: 0,
        width: 250,
        border: "1px solid #ccc",
        background: "#fff",
        maxHeight: 250,
        overflowY: "auto",
        zIndex: 1000
      }}
    >

      {filteredProducts.map((p, index) => (

        <div
          key={p.productid}

          style={{
  padding: 6,
  cursor: "pointer",

  background:
    highlightedIndex === index
      ? "#dbeafe"
      : "#fff"
}}

          onClick={() => {

            setSearchText(
              p.item
            );

            setShowSearch(false);

            selectProduct(p);

          }}
        >
          {p.item}
        </div>

      ))}

    </div>

  )}

</div>

          <label>

            <input
              type="checkbox"

              checked={onlineEnabled}

              onChange={e =>
                setOnlineEnabled(
                  e.target.checked
                )
              }
            />

            Enable Online

          </label>

          {/* -------------------------------- */}
          {/* SIZES */}
          {/* -------------------------------- */}

          <div style={{ marginTop: 14, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              disabled={!suggestion}
              onClick={() => fillFromStock(suggestion, enabledSizes)}
              title="Tick every office that has stock and fill sizes from barcoded bundles (loose pieces are spread over the sizes)"
            >
              📦 Fill sizes from stock (all offices)
            </button>
            {dirtyLocs.length > 0 && (
              <span style={{ color: "#a15c00", fontSize: 13 }}>
                Will save: {dirtyLocs.join(", ")} – other offices are not touched
              </span>
            )}
          </div>
          {fillNote && (
            <div style={{ marginTop: 8, padding: 8, background: "#fff8e1", border: "1px solid #f0d58a", borderRadius: 6, whiteSpace: "pre-line", fontSize: 13 }}>
              {fillNote}
            </div>
          )}

          <h4 style={{ marginTop: 20 }}>
            Enabled Sizes
          </h4>

          {ALL_SIZES.map(sz => (

            <label
              key={sz}
              style={{
                marginRight: 10
              }}
            >

              <input
                type="checkbox"

                checked={
                  enabledSizes.includes(sz)
                }

                onChange={() =>
                  toggleSize(sz)
                }
              />

              {sz}

            </label>

          ))}

          {/* -------------------------------- */}
          {/* LOCATIONS */}
          {/* -------------------------------- */}

          <div style={{ marginTop: 25 }}>

            {LOCATIONS.map(loc => {

              const locationname =
                loc.locationname;

              const enabled =
                enabledLocations.includes(
                  locationname
                );

              return (

                <div
                  key={locationname}

                  style={{
                    border: "1px solid #ddd",
                    padding: 12,
                    marginBottom: 20
                  }}
                >

                  {/* ------------------------ */}
                  {/* LOCATION HEADER */}
                  {/* ------------------------ */}

                  <div
                    style={{
                      marginBottom: 12
                    }}
                  >

                    <label>

                      <input
                        type="checkbox"

                        checked={enabled}

                        onChange={() =>
                          toggleLocation(
                            locationname
                          )
                        }
                      />

                      <b>
                        {" "}
                        {locationname}
                      </b>

                    </label>

                    <span
                      style={{
                        marginLeft: 12,
                        color: "#555"
                      }}
                    >
                      Available:
                      {" "}
                      {
                        availableStock[
                          locationname
                        ] || 0
                      }
                    </span>

                  </div>

                  {/* ------------------------ */}
                  {/* SIZE INPUTS */}
                  {/* ------------------------ */}

                  {enabled && (

                    <div>

                      {enabledSizes.map(sz => (

                        <div
                          key={`${locationname}-${sz}`}

                          style={{
                            marginBottom: 8
                          }}
                        >

                          {sz}

                          <input
                            type="number"

                            value={
                              sizeQty?.[
                                locationname
                              ]?.[sz] || ""
                            }

                            onChange={e =>
                              updateQty(
                                locationname,
                                sz,
                                e.target.value
                              )
                            }

                            style={{
                              marginLeft: 8
                            }}
                          />

                        </div>

                      ))}

                    </div>

                  )}

                </div>

              );

            })}

          </div>

          {/* -------------------------------- */}
          {/* ACTIONS */}
          {/* -------------------------------- */}

          <button onClick={onSave}>
            Save
          </button>

          <button
            onClick={onExit}
            style={{
              marginLeft: 8
            }}
          >
            Back
          </button>

        </div>

      )}

{saving && (

  <div
    style={{
      position: "fixed",
      inset: 0,
      background:
        "rgba(0,0,0,0.35)",

      zIndex: 999999,

      display: "flex",

      alignItems: "center",

      justifyContent: "center",

      color: "#fff",

      fontSize: 24,

      fontWeight: "bold"
    }}
  >
    Saving...
  </div>

)}
    </div>
  );
}