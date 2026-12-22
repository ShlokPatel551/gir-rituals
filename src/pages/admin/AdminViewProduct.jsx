import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import "./AdminViewProduct.css";

const STATUS_LABEL = { active: "Active", draft: "Hidden", archived: "Archived" };
const STOCK_LABEL  = { in_stock: "In stock", low_stock: "Low stock", out_of_stock: "Out of stock" };

function AdminViewProduct() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [product, setProduct] = useState(null);
  const [error,   setError]   = useState("");
  const [saving,  setSaving]  = useState(false);

  useEffect(() => {
    let current = true;
    api.adminProducts()
      .then(list => {
        if (!current) return;
        const found = list.find(p => p.id === id);
        setProduct(found ?? null);
        setError(found ? "" : "Product not found.");
      })
      .catch(err => { if (current) setError(err.message || "Could not load this product."); });
    return () => { current = false; };
  }, [id]);

  async function toggleActive() {
    const status = product.status === "active" ? "draft" : "active";
    setSaving(true);
    try {
      setProduct(await api.adminUpdateProduct(product.id, { status }));
      showToast(status === "active" ? "Product is now in the shop." : "Product is hidden from the shop.");
    } catch (err) {
      showToast(err.message || "Could not update the product.", "error");
    } finally {
      setSaving(false);
    }
  }

  if (!product || error) {
    return (
      <div className="pv-page">
        <p>{error || "Loading…"}</p>
        <Link to="/admin/products">← Back to products</Link>
      </div>
    );
  }

  const isActive = product.status === "active";
  const rows = [
    ["Product ID", product.id],
    ["Category", product.category],
    ["Unit", product.unit],
    ["Price", `₹${product.price}`],
    ["Status", STATUS_LABEL[product.status] ?? product.status],
    ["Stock", `${product.stockQty} — ${STOCK_LABEL[product.stockStatus]}`],
    ["Low stock at", product.lowStockThreshold],
    ["Shelf life", `${product.shelfLifeDays} day(s)`],
    ["Description", product.description || "—"],
    ["Benefits", product.benefits.join(", ") || "—"],
  ];

  return (
    <div className="pv-page">
      <div className="pv-header">
        <div className="pv-header-left">
          <button type="button" className="pv-back-btn" onClick={() => navigate("/admin/products")}>
            <span className="material-symbols-outlined">arrow_back</span>
            Back to products
          </button>
          <h2 className="pv-product-name">{product.image} {product.name}</h2>
        </div>
        <div className="pv-header-actions">
          <button type="button" className="pv-edit-btn" onClick={() => navigate(`/admin/products/${product.id}/edit`)}>
            <span className="material-symbols-outlined">edit</span>
            Edit this product
          </button>
          <button type="button" className="pv-deactivate-btn" disabled={saving} onClick={toggleActive}>
            <span className="material-symbols-outlined">{isActive ? "visibility_off" : "visibility"}</span>
            {isActive ? "Deactivate" : "Activate"}
          </button>
        </div>
      </div>

      <div className="pv-card pv-spec-card">
        <div className="pv-spec-body">
          {rows.map(([label, value]) => (
            <div key={label} className="pv-spec-row">
              <span className="pv-spec-label">{label}</span>
              <span className="pv-spec-value">{value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export { AdminViewProduct };
