import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../../lib/api";
import "./AdminProducts.css";

const STOCK_LABELS = { in_stock: "In stock", low_stock: "Low stock", out_of_stock: "Out of stock" };
const FILTERS = [
  { key: "all",          label: "All products" },
  { key: "in_stock",     label: "In stock"     },
  { key: "low_stock",    label: "Low stock"    },
  { key: "out_of_stock", label: "Out of stock" },
];

function AdminProducts() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [state,    setState]    = useState("loading");

  useEffect(() => {
    api.adminProducts()
      .then(list => { setProducts(list); setState("ready"); })
      .catch(() => setState("error"));
  }, []);

  const filter  = STOCK_LABELS[searchParams.get("stock")] ? searchParams.get("stock") : "all";
  const count   = (key) => (key === "all" ? products : products.filter(p => p.stockStatus === key)).length;
  const visible = filter === "all" ? products : products.filter(p => p.stockStatus === filter);
  const setFilter = (key) => setSearchParams(key === "all" ? {} : { stock: key });

  return (
    <div className="inv-page">
      <div className="inv-topbar">
        <h2 className="inv-page-title">Products</h2>
        <button type="button" className="inv-add-btn" onClick={() => navigate("/admin/products/new")}>
          <span className="material-symbols-outlined">add</span>
          Add new product
        </button>
      </div>

      <div className="inv-filter-row">
        <span className="inv-filter-label">Stock:</span>
        {FILTERS.map(f => (
          <button
            key={f.key}
            type="button"
            className={`inv-filter-pill${filter === f.key ? " inv-filter-pill-active" : ""}`}
            onClick={() => setFilter(f.key)}
          >{f.label} ({count(f.key)})</button>
        ))}
      </div>

      <div className="inv-table-card">
        <div className="inv-table-scroll">
          <table className="inv-table">
            <thead>
              <tr>
                <th>Product ID</th>
                <th>Product name</th>
                <th>Category</th>
                <th>Price</th>
                <th>Shop</th>
                <th>Stock</th>
                <th className="inv-th-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", padding: "2rem" }}>
                    {state === "loading" ? "Loading…" : state === "error" ? "Could not load products. Please refresh the page." : "No products here"}
                  </td>
                </tr>
              )}
              {visible.map(p => (
                <tr key={p.id} className="inv-row">
                  <td className="inv-td-id">{p.id}</td>
                  <td>
                    <div className="inv-product-cell">
                      <div className="inv-thumb-box" style={{ background: "#F5DFC8" }}>{p.image}</div>
                      <div>
                        <p className="inv-product-name">{p.name}</p>
                        <p className="inv-product-desc">{p.unit}</p>
                      </div>
                    </div>
                  </td>
                  <td>{p.category}</td>
                  <td className="inv-td-rate">₹{p.price}</td>
                  <td>{p.status === "active" ? "Visible" : p.status === "archived" ? "Archived" : "Hidden"}</td>
                  <td>
                    <span className={`inv-stock-qty inv-qty-${p.stockStatus}`}>{p.stockQty}</span>{" "}
                    <span className={`inv-stock-lbl inv-lbl-${p.stockStatus}`}>{STOCK_LABELS[p.stockStatus]}</span>
                  </td>
                  <td className="inv-td-actions">
                    <button type="button" className="inv-act-btn inv-act-edit" title="Edit" aria-label={`Edit ${p.name}`} onClick={() => navigate(`/admin/products/${p.id}/edit`)}>
                      <span className="material-symbols-outlined">edit</span>
                    </button>
                    <button type="button" className="inv-act-btn inv-act-view" title="View" aria-label={`View ${p.name}`} onClick={() => navigate(`/admin/products/${p.id}`)}>
                      <span className="material-symbols-outlined">visibility</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export { AdminProducts };
