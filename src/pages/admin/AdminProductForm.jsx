import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import "./AdminAddProduct.css";

const EMPTY_FORM = {
  name: "", category: "Milk", unit: "", price: "", image: "🥛", status: "active",
  stockQty: "0", lowStockThreshold: "10", shelfLifeDays: "1", description: "", benefits: "",
};
const CATEGORIES = ["Milk", "Ghee", "Paneer", "Curd", "Butter", "Sweet", "Other"];

function toForm(p) {
  return {
    name: p.name, category: p.category ?? "", unit: p.unit, price: String(p.price), image: p.image, status: p.status,
    stockQty: String(p.stockQty), lowStockThreshold: String(p.lowStockThreshold), shelfLifeDays: String(p.shelfLifeDays),
    description: p.description, benefits: p.benefits.join("\n"),
  };
}

// Used for both adding (/products/new) and editing (/products/:id/edit)
function AdminProductForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [form,   setForm]   = useState(id ? null : EMPTY_FORM);
  const [saved,  setSaved]  = useState(EMPTY_FORM);
  const [error,  setError]  = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id) return;
    api.adminProducts()
      .then(list => {
        const product = list.find(p => p.id === id);
        if (!product) { setError("Product not found."); return; }
        setSaved(toForm(product));
        setForm(toForm(product));
      })
      .catch(err => setError(err.message || "Could not load this product."));
  }, [id]);

  const set = (e) => setForm(prev => ({ ...prev, [e.target.name]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const { stockQty, ...rest } = form;
      const data = {
        ...rest,
        price: Number(form.price),
        lowStockThreshold: Number(form.lowStockThreshold),
        shelfLifeDays: Number(form.shelfLifeDays),
        benefits: form.benefits.split("\n").map(b => b.trim()).filter(Boolean),
      };
      const product = id
        ? await api.adminUpdateProduct(id, { ...data, stockQty: Number(stockQty) })
        : await api.adminCreateProduct({ ...data, openingStock: Number(stockQty) });
      showToast(id ? "Changes saved." : `${product.name} added.`);
      navigate(`/admin/products/${product.id}`);
    } catch (err) {
      showToast(err.message || "Could not save the product.", "error");
      setSaving(false);
    }
  }

  if (!form) return <div className="ap-page"><p>{error || "Loading…"}</p></div>;

  const categories = CATEGORIES.includes(form.category) ? CATEGORIES : [form.category, ...CATEGORIES];
  const field = (name, label, props = {}, hint) => (
    <div className="ap-field">
      <label className="ap-label" htmlFor={`ap-${name}`}>{label}</label>
      <input id={`ap-${name}`} className="ap-input" type="text" name={name} value={form[name]} onChange={set} {...props} />
      {hint && <p className="ap-hint">{hint}</p>}
    </div>
  );

  return (
    <div className="ap-page">
      <div className="ap-header">
        <div>
          <h2 className="ap-title">{id ? `Edit ${saved.name}` : "Add New Product"}</h2>
          <p className="ap-subtitle">{id ? `Product ID ${id}` : "It appears in the shop as soon as you save it as Active."}</p>
        </div>
        <button type="button" className="ap-cancel-btn" onClick={() => navigate("/admin/products")}>
          <span className="material-symbols-outlined">close</span>
          Cancel
        </button>
      </div>

      <form className="ap-form" onSubmit={handleSubmit}>
        <div className="ap-card">
          <h3 className="ap-card-title">Basic Information</h3>
          <div className="ap-field-grid">
            {field("name", "Product name *", { required: true, maxLength: 100, placeholder: "e.g. A2 Buffalo Milk" })}
            <div className="ap-field">
              <label className="ap-label" htmlFor="ap-category">Category</label>
              <select id="ap-category" className="ap-input ap-select" name="category" value={form.category} onChange={set}>
                {categories.map(c => <option key={c}>{c}</option>)}
              </select>
            </div>
            {field("unit", "Unit *", { required: true, maxLength: 30, placeholder: "e.g. Litre, 500g" })}
            {field("price", "Price (₹) *", { required: true, type: "number", min: "0.01", step: "0.01" }, "Before GST. Used for one-time orders and daily rituals.")}
            {field("image", "Icon (emoji)", { maxLength: 8 })}
            <div className="ap-field">
              <label className="ap-label" htmlFor="ap-status">Status</label>
              <select id="ap-status" className="ap-input ap-select" name="status" value={form.status} onChange={set}>
                <option value="active">Active — customers can order it</option>
                <option value="draft">Hidden — not shown in the shop</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>
        </div>

        <div className="ap-card">
          <h3 className="ap-card-title">Stock</h3>
          <p className="ap-hint">For your own tracking. Orders do not change these numbers. To stop orders, set the status to Hidden.</p>
          <div className="ap-field-grid">
            {field("stockQty", "Stock quantity", { required: true, type: "number", min: "0", step: "any" })}
            {field("lowStockThreshold", "Show as low stock at", { required: true, type: "number", min: "0", step: "any" })}
            {field("shelfLifeDays", "Shelf life (days)", { required: true, type: "number", min: "0", step: "1" })}
          </div>
        </div>

        <div className="ap-card ap-card-full">
          <h3 className="ap-card-title">Product Content</h3>
          <div className="ap-content-fields">
            <div className="ap-field">
              <label className="ap-label" htmlFor="ap-description">Description</label>
              <textarea id="ap-description" className="ap-input ap-textarea" name="description" rows={4} value={form.description} onChange={set} />
            </div>
            <div className="ap-field">
              <label className="ap-label" htmlFor="ap-benefits">Benefits (one per line)</label>
              <textarea id="ap-benefits" className="ap-input ap-textarea" name="benefits" rows={4} value={form.benefits} onChange={set} />
            </div>
          </div>
        </div>

        <div className="ap-footer">
          <div className="ap-footer-actions">
            <button type="button" className="ap-footer-btn-ghost" onClick={() => setForm(saved)}>
              {id ? "Discard changes" : "Clear form"}
            </button>
            <button type="submit" className="ap-footer-btn-primary" disabled={saving}>
              <span className="material-symbols-outlined ap-save-icon">check</span>
              {saving ? "Saving…" : id ? "Save changes" : "Save new product"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

export { AdminProductForm };
