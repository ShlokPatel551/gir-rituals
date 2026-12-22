import { formatDate } from "../../lib/format";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../../lib/api";
import "./AdminOrders.css";

const TABS = [
  { id: "all",       label: "All orders", color: { bg: "rgba(27,67,50,0.07)", text: "#5A3B22", border: "rgba(27,67,50,0.25)" } },
  { id: "active",    label: "To deliver", color: { bg: "#fffbeb",             text: "#d97706", border: "#fcd34d"              } },
  { id: "delivered", label: "Delivered",  color: { bg: "#F9F3E9",             text: "#5A3B22", border: "#F5DFC8"              } },
  { id: "cancelled", label: "Cancelled",  color: { bg: "#fef2f2",             text: "#b91c1c", border: "#fca5a5"              } },
];

const PAGE_SIZE = 10;

function orderStatus(status) {
  if (status === "cancelled") return { label: "Cancelled", cls: "om-status-cancelled" };
  if (status === "delivered" || status === "completed") return { label: "Delivered", cls: "om-status-delivered" };
  return { label: "To deliver", cls: "om-status-pending" };
}

function AdminOrders() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("all");
  const [page,  setPage]  = useState(1);
  const [data,  setData]  = useState({ rows: [], total: 0, counts: {} });
  const [state, setState] = useState("loading");

  useEffect(() => {
    let current = true;
    api.adminOrders(page, PAGE_SIZE, activeTab === "all" ? "" : activeTab)
      .then(d => { if (current) { setData(d); setState("ready"); } })
      .catch(() => { if (current) setState("error"); });
    return () => { current = false; };
  }, [page, activeTab]);

  const totalPages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  const showFrom   = data.total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const showTo     = Math.min(page * PAGE_SIZE, data.total);

  function changeTab(id) { setActiveTab(id); setPage(1); }

  return (
    <div className="om-page">
      <section className="om-title-section">
        <div>
          <h2 className="om-title">Orders management</h2>
          <p className="om-results-text">One-time orders. Daily rituals are under Deliveries.</p>
        </div>
      </section>

      <section className="om-kpi-grid">
        {TABS.map(t => (
          <button
            key={t.id}
            type="button"
            className="om-kpi-card"
            style={{ textAlign: "left", cursor: "pointer", ...(activeTab === t.id ? { border: `2px solid ${t.color.border}` } : {}) }}
            onClick={() => changeTab(t.id)}
          >
            <p className="om-kpi-label">{t.label}</p>
            <p className="om-kpi-value" style={{ color: t.color.text }}>{data.counts?.[t.id] ?? "—"}</p>
          </button>
        ))}
      </section>

      <div className="om-tab-row">
        <div className="om-tabs-list">
          {TABS.map(t => (
            <button
              key={t.id}
              type="button"
              className={`om-tab${activeTab === t.id ? " om-tab-active" : ""}`}
              style={activeTab === t.id ? { background: t.color.bg, color: t.color.text } : {}}
              onClick={() => changeTab(t.id)}
            >{t.label}</button>
          ))}
        </div>
        <div className="om-filter-right">
          <span className="om-results-text">Showing {showFrom}–{showTo} of {data.total}</span>
        </div>
      </div>

      <section className="om-table-section">
        <div className="om-table-scroll">
          <table className="om-table">
            <thead>
              <tr className="om-thead-row">
                <th className="om-th">Order ID</th>
                <th className="om-th">Customer</th>
                <th className="om-th">Client ID</th>
                <th className="om-th">Product</th>
                <th className="om-th om-th-center">Qty</th>
                <th className="om-th">Order Date</th>
                <th className="om-th">Amount</th>
                <th className="om-th om-th-center">Status</th>
                <th className="om-th">Actions</th>
              </tr>
            </thead>
            <tbody className="om-tbody">
              {data.rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="om-empty">
                    {state === "loading" ? "Loading…" : state === "error" ? "Could not load orders. Please refresh the page." : "No orders found"}
                  </td>
                </tr>
              )}
              {data.rows.map(o => {
                const st = orderStatus(o.status);
                return (
                  <tr key={o.id} className="om-row om-row-border-ind">
                    <td className="om-td om-td-id">{o.id}</td>
                    <td className="om-td"><span className="om-customer-name">{o.first_name} {o.last_name}</span></td>
                    <td className="om-td om-td-muted">{o.client_id}</td>
                    <td className="om-td om-td-product">{o.product_name}</td>
                    <td className="om-td om-td-center">{o.qty}</td>
                    <td className="om-td">{formatDate(o.start_date)}</td>
                    <td className="om-td"><div className="om-amount">₹{Number(o.total ?? 0).toLocaleString("en-IN")}</div></td>
                    <td className="om-td om-td-center">
                      <span className={`om-status-badge ${st.cls}`}><span className="om-status-dot" />{st.label}</span>
                    </td>
                    <td className="om-td">
                      <button type="button" className="om-action-btn" onClick={() => navigate(`/admin/orders/${o.id}`)}>
                        <span className="material-symbols-outlined om-action-icon">visibility</span>
                        View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="om-bottom-row">
        <div className="om-pg-controls">
          <button type="button" className="om-pg-btn" onClick={() => setPage(p => p - 1)} disabled={page === 1}>Previous</button>
          <span className="om-results-text">Page {page} of {totalPages}</span>
          <button type="button" className="om-pg-btn" onClick={() => setPage(p => p + 1)} disabled={page >= totalPages}>Next</button>
        </div>
      </div>
    </div>
  );
}

export { AdminOrders, orderStatus };
