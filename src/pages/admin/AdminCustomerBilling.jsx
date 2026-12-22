import { Fragment, useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../lib/api";
import { useToast } from "../../context/ToastContext";
import { downloadCsv, whatsappLink } from "../../lib/adminTools";
import { formatDate, indiaDate, rupees } from "../../lib/format";
import "./AdminCustomerBilling.css";

const BILL_STATUS = {
  paid:            { label: "Paid",         cls: "cb-status-paid"    },
  unpaid:          { label: "Unpaid",       cls: "cb-status-unpaid"  },
  overdue:         { label: "Overdue",      cls: "cb-status-overdue" },
  "added-to-bill": { label: "Added to bill", cls: "cb-status-bill"  },
};

const NAV_TABS = [
  { key: "schedule",      label: "Schedule"      },
  { key: "bills",         label: "Bills"         },
  { key: "orders",        label: "Orders"        },
  { key: "transactions",  label: "Transactions"  },
];

const fmt = rupees;

const ORDER_STATUS = { active: "To deliver", processing: "To deliver", completed: "Delivered", delivered: "Delivered", cancelled: "Cancelled" };

function billStatus(bill) {
  if (bill.status === "paid") return "paid";
  return bill.due_date && bill.due_date < indiaDate() ? "overdue" : "unpaid";
}

function AdminCustomerBilling() {
  const { id }   = useParams();
  const navigate = useNavigate();
  const [data,     setData]    = useState(null);
  const [openBill, setOpenBill] = useState(null);
  const { showToast } = useToast();

  const load = useCallback(() => api.adminCustomer(id).then(setData), [id]);
  useEffect(() => { load().catch(() => {}); }, [load]);

  async function markPaid(bill) {
    if (!window.confirm(`Have you received ${fmt(bill.amount)} for ${bill.period}? This marks the bill as paid.`)) return;
    try {
      await api.adminMarkBillPaid(bill.id);
      await load();
      showToast(`${bill.period} bill marked as paid.`);
    } catch (err) {
      showToast(err.message || "Could not mark the bill as paid.", "error");
    }
  }
  const remindLink = (bill) => whatsappLink(data?.phone,
    `Hello ${data?.firstName}, your Gir Rituals bill for ${bill.period} is ${fmt(bill.amount)}${bill.due_date ? `, due ${formatDate(bill.due_date)}` : ""}. Please pay it in the app under My Bills. Thank you!`);

  const customerName = data ? `${data.firstName} ${data.lastName}`.trim() : id;
  const rawBills     = data?.bills ?? [];
  const rawOrders    = data?.orders ?? [];

  // Enrich bills with variant + status
  const bills = rawBills.map(b => ({
    ...b,
    variant: { paid: "normal", overdue: "overdue", unpaid: "current" }[billStatus(b)],
    billStatus: billStatus(b),
    paidAmt: b.status === "paid" ? b.amount : 0,
  }));

  // KPI values
  const currentBill = bills[0]; // newest first
  const totalMonthAmt  = currentBill ? currentBill.amount : 0;
  const totalPaidMonth = currentBill?.status === "paid" ? currentBill.amount : 0;
  const remaining      = totalMonthAmt - totalPaidMonth;
  const totalPending   = bills.filter(b => b.status !== "paid").reduce((s, b) => s + b.amount, 0);

  // Totals row
  const grandTotal   = bills.reduce((s, b) => s + b.amount, 0);
  const grandPaid    = bills.reduce((s, b) => s + b.paidAmt, 0);
  const grandPending = grandTotal - grandPaid;

  const overdueCount = bills.filter(b => b.billStatus === "overdue").length;
  const paidCount    = bills.filter(b => b.billStatus === "paid").length;

  // Individual items from orders
  const items = rawOrders.map(o => ({
    date:    formatDate(o.start_date),
    product: o.product_name,
    qty:     o.qty != null ? String(o.qty) : "—",
    amount:  fmt(o.total),
    id:      o.id,
    status:  ORDER_STATUS[o.status] ?? "To deliver",
  }));

  function handleTabClick(key) {
    if (key === "bills") return;
    navigate(`/admin/customers/${id}?tab=${key}`);
  }

  return (
    <div className="cb-page">

      {/* ── Breadcrumb + actions ── */}
      <div className="cb-topbar">
        <nav className="cb-breadcrumb">
          <Link to="/admin/customers" className="cb-crumb-link">Customers</Link>
          <span className="material-symbols-outlined cb-crumb-sep">chevron_right</span>
          <Link to={`/admin/customers/${id}`} className="cb-crumb-link">{customerName}</Link>
          <span className="material-symbols-outlined cb-crumb-sep">chevron_right</span>
          <span className="cb-crumb-current">Billing</span>
        </nav>
        {currentBill && currentBill.status !== "paid" && remindLink(currentBill) && (
          <a href={remindLink(currentBill)} target="_blank" rel="noreferrer" className="cb-btn-whatsapp" style={{ textDecoration: "none" }}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>chat</span>
            Send bill on WhatsApp
          </a>
        )}
      </div>

      {/* ── Sub-nav tabs ── */}
      <div className="cb-tabs-row">
        {NAV_TABS.map(t => (
          <button
            key={t.key}
            type="button"
            className={`cb-tab${t.key === "bills" ? " cb-tab-active" : ""}`}
            onClick={() => handleTabClick(t.key)}
          >{t.label}</button>
        ))}
      </div>

      {/* ── KPI grid ── */}
      <div className="cb-kpi-grid">
        <div className="cb-kpi-card">
          <p className="cb-kpi-label">Latest bill</p>
          <h3 className="cb-kpi-value">{fmt(totalMonthAmt)}</h3>
          <p className="cb-kpi-note">{currentBill ? `For ${currentBill.period}` : "No bills yet"}</p>
        </div>
        <div className="cb-kpi-card">
          <p className="cb-kpi-label">Paid on latest bill</p>
          <h3 className="cb-kpi-value cb-kpi-paid">{fmt(totalPaidMonth)}</h3>
          <p className="cb-kpi-note">{currentBill?.paid_date ? `On ${formatDate(currentBill.paid_date)}` : "Nothing paid yet"}</p>
        </div>
        <div className="cb-kpi-card">
          <p className="cb-kpi-label">Left on latest bill</p>
          <h3 className="cb-kpi-value">{fmt(remaining)}</h3>
          <p className="cb-kpi-note">{currentBill?.due_date ? `Due by ${formatDate(currentBill.due_date)}` : "—"}</p>
        </div>
        <div className="cb-kpi-card cb-kpi-card-overdue">
          <p className="cb-kpi-label cb-kpi-label-error">Total left to pay</p>
          <h3 className="cb-kpi-value cb-kpi-overdue">{fmt(totalPending)}</h3>
          <p className="cb-kpi-note cb-kpi-note-error">{overdueCount > 0 ? `Includes ${overdueCount} overdue` : "All unpaid bills"}</p>
        </div>
      </div>

      {/* ── Monthly Bills History ── */}
      <section className="cb-section">
        <div className="cb-section-header">
          <div className="cb-section-title-row">
            <span className="material-symbols-outlined cb-section-icon">receipt_long</span>
            <h3 className="cb-section-title">Monthly Bills History</h3>
          </div>
          <div className="cb-section-badges">
            {overdueCount > 0 && <span className="cb-tag cb-tag-error">{overdueCount} Overdue</span>}
            {paidCount   > 0 && <span className="cb-tag cb-tag-paid">{paidCount} Paid</span>}
          </div>
        </div>

        <div className="cb-table-card">
          <div className="cb-table-scroll">
            <table className="cb-table cb-bills-table">
              <thead>
                <tr>
                  <th>Month / Year</th>
                  <th>Amount</th>
                  <th>Paid</th>
                  <th>Status</th>
                  <th>Due Date</th>
                  <th className="cb-th-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {bills.length === 0 && (
                  <tr><td colSpan={6} style={{ textAlign: "center", padding: "2rem", color: "#6b7280" }}>No bills yet</td></tr>
                )}
                {bills.map(b => {
                  const st = b.billStatus;
                  return (
                    <Fragment key={b.id}>
                    <tr className={`cb-bill-row cb-bill-${b.variant}`}>
                      <td>
                        <div className={`cb-month-name${st === "overdue" ? " cb-month-error" : ""}`}>{b.period}</div>
                        {st === "overdue" && <div className="cb-month-note cb-month-note-error">Overdue since {formatDate(b.due_date)}</div>}
                        {st === "paid"    && <div className="cb-month-note">Paid on {formatDate(b.paid_date)}</div>}
                        {st === "unpaid"  && <div className="cb-month-note">Due {formatDate(b.due_date)}</div>}
                      </td>
                      <td className={`cb-total-cell${st === "overdue" ? " cb-total-error" : ""}`}>{fmt(b.amount)}</td>
                      <td className={b.status === "paid" ? "cb-paid-cell" : ""}>{fmt(b.paidAmt)}</td>
                      <td>
                        <span className={`cb-status-badge ${BILL_STATUS[st]?.cls}`}>
                          {BILL_STATUS[st]?.label}
                        </span>
                      </td>
                      <td style={{ fontSize: "0.8125rem", color: "var(--admin-on-surface-variant)" }}>
                        {formatDate(b.due_date)}
                      </td>
                      <td className="cb-action-cell">
                        <div className="cb-action-btns">
                          {st !== "paid" && (
                            <button type="button" className="cb-act-primary" onClick={() => markPaid(b)}>Mark paid</button>
                          )}
                          {st === "overdue" && remindLink(b) && (
                            <a href={remindLink(b)} target="_blank" rel="noreferrer" className="cb-act-error" style={{ textDecoration: "none" }}>Remind</a>
                          )}
                          <button type="button" className="cb-act-outline" onClick={() => setOpenBill(openBill === b.id ? null : b.id)}>
                            {openBill === b.id ? "Hide" : "View"}
                          </button>
                        </div>
                      </td>
                    </tr>
                    {openBill === b.id && (
                      <tr>
                        <td colSpan={6}>
                          {(b.items ?? []).length === 0 ? "No item details for this bill." : b.items.map((it, n) => (
                            <div key={n} style={{ display: "flex", justifyContent: "space-between", gap: "1rem", padding: "0.25rem 0" }}>
                              <span>{it.description} — {it.qty} × {fmt(it.rate)}</span>
                              <strong>{fmt(it.amount)}</strong>
                            </div>
                          ))}
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                })}
              </tbody>
              {bills.length > 0 && (
                <tfoot>
                  <tr className="cb-tfoot-row">
                    <td className="cb-tfoot-label">Total across all months</td>
                    <td className="cb-tfoot-total">{fmt(grandTotal)}</td>
                    <td className="cb-tfoot-paid">{fmt(grandPaid)} paid</td>
                    <td colSpan={3} className="cb-tfoot-pending">{fmt(grandPending)} pending</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        <div className="cb-info-bar">
          <span className="material-symbols-outlined cb-info-icon">info</span>
          <p className="cb-info-text">
            A monthly bill is every day that was not paused × rate, plus GST. One-time orders are paid at checkout and
            are <strong>not</strong> added to the monthly bill.
          </p>
        </div>
      </section>

      {/* ── Individual Items ── */}
      <section className="cb-section">
        <div className="cb-section-header">
          <div className="cb-section-title-row">
            <span className="material-symbols-outlined cb-section-icon cb-section-icon-secondary">shopping_basket</span>
            <h3 className="cb-section-title">One-time Orders</h3>
          </div>
          <button
            type="button"
            className="cb-export-btn"
            disabled={items.length === 0}
            onClick={() => downloadCsv(`orders-${data?.clientId ?? id}.csv`, [
              ["Order ID", "Date", "Product", "Qty", "Amount", "Status"],
              ...rawOrders.map(o => [o.id, o.created_at, o.product_name, o.qty, o.total, o.status]),
            ])}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>ios_share</span>
            Export CSV
          </button>
        </div>

        <div className="cb-table-card">
          <div className="cb-table-scroll">
            <table className="cb-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Product</th>
                  <th>Qty</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th className="cb-th-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 && (
                  <tr><td colSpan={6} style={{ textAlign: "center", padding: "2rem", color: "#6b7280" }}>No individual items</td></tr>
                )}
                {items.map(item => (
                  <tr key={item.id}>
                    <td className="cb-td-bold">{item.date}</td>
                    <td>{item.product}</td>
                    <td>{item.qty}</td>
                    <td>{item.amount}</td>
                    <td><span className="cb-status-badge">{item.status}</span></td>
                    <td className="cb-action-cell">
                      <button type="button" className="cb-act-outline" onClick={() => navigate(`/admin/orders/${item.id}`)}>View</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

    </div>
  );
}

export { AdminCustomerBilling };
