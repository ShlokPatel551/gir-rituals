import { formatDate } from "../../lib/format";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import { whatsappLink } from "../../lib/adminTools";
import { orderStatus } from "./AdminOrders";
import "./AdminOrderDetail.css";

function AdminOrderDetail() {
  const { id } = useParams();
  const { showToast } = useToast();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let current = true;
    api.adminOrder(id)
      .then(o => { if (current) { setOrder(o); setError(""); } })
      .catch(err => { if (current) setError(err.message || "Could not load this order."); });
    return () => { current = false; };
  }, [id]);

  async function changeStatus(status) {
    const question = status === "cancelled"
      ? "Cancel this order? The customer will be told. This does not refund the payment; you need to refund it yourself."
      : "Mark this order as delivered? The customer will be told.";
    if (!window.confirm(question)) return;
    setSaving(true);
    try {
      await api.adminSetOrderStatus(order.id, status);
      setOrder(prev => ({ ...prev, status }));
      showToast(status === "cancelled" ? "Order cancelled." : "Order marked as delivered.");
    } catch (err) {
      showToast(err.message || "Could not update the order.", "error");
    } finally {
      setSaving(false);
    }
  }

  if (!order || error) {
    return (
      <div className="od-page">
        <p>{error || "Loading…"}</p>
        <Link to="/admin/orders">← Back to orders</Link>
      </div>
    );
  }

  const st       = orderStatus(order.status);
  const name     = `${order.first_name} ${order.last_name}`.trim();
  const isOpen   = !["delivered", "completed", "cancelled"].includes(order.status);
  const chatLink = whatsappLink(order.phone, `Hello ${order.first_name}, this is Gir Rituals about your order ${order.id} (${order.product_name}).`);
  const rows = [
    ["Order ID", order.id],
    ["Product", order.product_name],
    ["Quantity", order.qty],
    ["Order date", formatDate(order.start_date)],
    ["Amount", `₹${Number(order.total ?? 0).toLocaleString("en-IN")}`],
    ["Delivery address", [order.street, order.city, order.state, order.pin_code].filter(Boolean).join(", ") || "—"],
    ["Status", st.label],
  ];

  return (
    <div className="od-page">
      <nav style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.8125rem", marginBottom: 4 }}>
        <Link to="/admin/orders" style={{ color: "#414844", fontWeight: 600, textDecoration: "none" }}>Orders</Link>
        <span className="material-symbols-outlined" style={{ fontSize: "1rem" }}>chevron_right</span>
        <span>{order.id}</span>
      </nav>

      <div className="od-page-header">
        <h2 className="od-page-title">{order.product_name} — {st.label}</h2>
        <div className="od-header-actions">
          {chatLink && (
            <a href={chatLink} target="_blank" rel="noreferrer" className="od-action-btn" style={{ textDecoration: "none" }}>
              <span className="material-symbols-outlined">chat</span>
              Send WhatsApp
            </a>
          )}
          {isOpen && <>
            <button type="button" className="od-action-btn od-action-danger" disabled={saving} onClick={() => changeStatus("cancelled")}>
              <span className="material-symbols-outlined">cancel</span>
              Cancel order
            </button>
            <button type="button" className="od-action-btn od-action-primary" disabled={saving} onClick={() => changeStatus("delivered")}>
              <span className="material-symbols-outlined">check</span>
              Mark delivered
            </button>
          </>}
        </div>
      </div>

      <div className="od-content-grid">
        <div className="od-left">
          <section className="od-card">
            <div className="od-card-head">
              <span className="material-symbols-outlined">receipt_long</span>
              <h3 className="od-card-title">Order details</h3>
            </div>
            <div className="od-table">
              {rows.map(([key, value]) => (
                <div key={key} className="od-row">
                  <span className="od-row-key">{key}</span>
                  <div className="od-row-val"><p className="od-val-text">{value}</p></div>
                </div>
              ))}
            </div>
          </section>
        </div>
        <div className="od-right">
          <section className="od-card">
            <div className="od-card-head">
              <span className="material-symbols-outlined">person</span>
              <h3 className="od-card-title">Customer details</h3>
            </div>
            <div className="od-cust-body">
              <h4 className="od-cust-name">{name}</h4>
              <p className="od-cust-meta">{order.client_id} • {order.email}{order.phone ? ` • ${order.phone}` : ""}</p>
              <p style={{ marginTop: "1rem" }}><Link to={`/admin/customers/${order.client_id}`}>View customer profile →</Link></p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export { AdminOrderDetail };
