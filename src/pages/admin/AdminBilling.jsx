import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../../lib/api";
import "./AdminBilling.css";

function prevMonthDefault() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return d.toISOString().slice(0, 7);
}

function billStatus(b) {
  if (b.status === 'paid') return 'paid';
  const today = new Date().toISOString().slice(0, 10);
  if (b.due_date && b.due_date < today) return 'overdue';
  return 'pending';
}

const STATUS_CSS   = { paid: 'bil-badge-paid', overdue: 'bil-badge-overdue', pending: 'bil-badge-pending' };
const STATUS_LABEL = { paid: 'PAID', overdue: 'OVERDUE', pending: 'PENDING' };

function fmtMoney(n) {
  return '₹' + Number(n || 0).toLocaleString('en-IN');
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function AdminBilling() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab]   = useState("subscriptions");
  const [bills, setBills]           = useState([]);
  const [meta, setMeta]             = useState({ total: 0, unpaid: 0, revenue: 0, outstanding: 0 });
  const [loading, setLoading]       = useState(true);
  const [search, setSearch]         = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Generate modal
  const [showModal, setShowModal]   = useState(false);
  const [period, setPeriod]         = useState(prevMonthDefault);
  const [generating, setGenerating] = useState(false);
  const [genResult, setGenResult]   = useState(null);

  // Toast
  const [toastMsg, setToastMsg]         = useState("");
  const [toastVisible, setToastVisible] = useState(false);

  function showToast(msg) {
    setToastMsg(msg);
    setToastVisible(true);
  }
  useEffect(() => {
    if (!toastVisible) return;
    const t = setTimeout(() => setToastVisible(false), 3000);
    return () => clearTimeout(t);
  }, [toastVisible]);

  async function loadBills() {
    setLoading(true);
    try {
      const data = await api.adminBilling(1, 200);
      setBills(data.rows || []);
      setMeta({
        total:       data.total       || 0,
        unpaid:      data.unpaid      || 0,
        revenue:     data.revenue     || 0,
        outstanding: data.outstanding || 0,
      });
    } catch (err) {
      showToast(err.message || 'Failed to load billing data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadBills(); }, []);

  function openModal() {
    setGenResult(null);
    setPeriod(prevMonthDefault());
    setShowModal(true);
  }
  function closeModal() {
    setShowModal(false);
    setGenResult(null);
  }

  async function handleGenerate(e) {
    e.preventDefault();
    setGenerating(true);
    setGenResult(null);
    try {
      const result = await api.adminGenerateBills(period);
      setGenResult(result);
      if (result.created > 0) {
        showToast(`${result.created} bill${result.created !== 1 ? 's' : ''} generated for ${result.label}`);
        loadBills();
      }
    } catch (err) {
      setGenResult({ error: err.message });
    } finally {
      setGenerating(false);
    }
  }

  // Filter bills
  const filtered = bills.filter(b => {
    const st = billStatus(b);
    if (statusFilter !== 'all' && st !== statusFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      const name = `${b.first_name || ''} ${b.last_name || ''}`.toLowerCase();
      if (!name.includes(q) && !b.client_id?.toLowerCase().includes(q) && !b.email?.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const collectionRate = meta.total > 0
    ? Math.round(((meta.total - meta.unpaid) / meta.total) * 100)
    : 0;

  return (
    <div className="bil-page">

      {/* Header */}
      <div className="bil-header-row">
        <div>
          <h2 className="bil-page-title">Billing Overview</h2>
          <p className="bil-page-sub">Manage recurring dairy subscriptions and retail product orders.</p>
        </div>
        <button type="button" className="bil-btn-primary" onClick={openModal}>
          <span className="material-symbols-outlined" style={{ fontSize: 20 }}>receipt_long</span>
          Generate Bills
        </button>
      </div>

      {/* Metrics */}
      <div className="bil-metrics-grid">
        <div className="bento-card bil-metric-card">
          <div className="bil-metric-top">
            <span className="bil-metric-label">Total Outstanding</span>
            <span className="material-symbols-outlined bil-icon-brown">account_balance_wallet</span>
          </div>
          <div className="bil-metric-value">{fmtMoney(meta.outstanding)}</div>
          <div className="bil-metric-note bil-note-error">
            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>receipt</span>
            {meta.unpaid} unpaid bill{meta.unpaid !== 1 ? 's' : ''}
          </div>
        </div>

        <div className="bento-card bil-metric-card">
          <div className="bil-metric-top">
            <span className="bil-metric-label">Total Bills</span>
            <span className="material-symbols-outlined bil-icon-green">description</span>
          </div>
          <div className="bil-metric-value">{meta.total}</div>
          <div className="bil-metric-note bil-note-green">
            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>check_circle</span>
            {meta.total - meta.unpaid} paid
          </div>
        </div>

        <div className="bento-card bil-metric-card">
          <div className="bil-metric-top">
            <span className="bil-metric-label">Revenue Collected</span>
            <span className="material-symbols-outlined bil-icon-secondary">payments</span>
          </div>
          <div className="bil-metric-value">{fmtMoney(meta.revenue)}</div>
          <div className="bil-metric-note bil-note-green">
            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>trending_up</span>
            All time paid bills
          </div>
        </div>

        <div className="bento-card bil-metric-card">
          <div className="bil-metric-top">
            <span className="bil-metric-label">Collection Rate</span>
            <span className="material-symbols-outlined bil-icon-amber">percent</span>
          </div>
          <div className="bil-metric-value">{collectionRate}%</div>
          <div className="bil-metric-note bil-note-green">
            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>stars</span>
            Bills paid on time
          </div>
        </div>
      </div>

      {/* Tabs card */}
      <div className="bento-card bil-tabs-card">
        <div className="bil-tab-bar">
          <button
            type="button"
            className={`bil-tab-btn ${activeTab === "subscriptions" ? "bil-tab-active" : ""}`}
            onClick={() => setActiveTab("subscriptions")}
          >
            Monthly Bills
          </button>
          <button
            type="button"
            className={`bil-tab-btn ${activeTab === "orders" ? "bil-tab-active" : ""}`}
            onClick={() => setActiveTab("orders")}
          >
            Individual Orders
          </button>
        </div>

        {/* Monthly bills panel */}
        {activeTab === "subscriptions" && (
          <div className="bil-tab-panel">
            <div className="bil-panel-toolbar">
              <div className="bil-toolbar-left">
                <div className="bil-search-wrap">
                  <span className="material-symbols-outlined bil-search-icon">person_search</span>
                  <input
                    type="text"
                    className="bil-search-input"
                    placeholder="Search by name, ID or email…"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                  />
                </div>
                <select className="bil-select" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                  <option value="all">Status: All</option>
                  <option value="pending">Pending</option>
                  <option value="overdue">Overdue</option>
                  <option value="paid">Paid</option>
                </select>
              </div>
              <div className="bil-toolbar-right">
                <button type="button" className="bil-btn-primary" onClick={openModal}>
                  <span className="material-symbols-outlined" style={{ fontSize: 20 }}>add</span>
                  Generate New Bills
                </button>
              </div>
            </div>

            {loading ? (
              <div className="bil-empty">
                <span className="material-symbols-outlined bil-loading-icon">progress_activity</span>
                <p>Loading bills…</p>
              </div>
            ) : filtered.length === 0 ? (
              <div className="bil-empty">
                <span className="material-symbols-outlined" style={{ fontSize: 48, color: 'var(--admin-outline)' }}>receipt_long</span>
                <p>
                  {search || statusFilter !== 'all'
                    ? 'No bills match your filters.'
                    : 'No bills yet. Click "Generate New Bills" to create bills for all active subscriptions.'}
                </p>
                {!search && statusFilter === 'all' && (
                  <button type="button" className="bil-btn-primary" onClick={openModal}>
                    <span className="material-symbols-outlined" style={{ fontSize: 20 }}>add</span>
                    Generate Bills
                  </button>
                )}
              </div>
            ) : (
              <div className="admin-table-wrap" style={{ border: 'none', borderRadius: 0 }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Period</th>
                      <th>Due Date</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map(b => {
                      const st       = billStatus(b);
                      const initials = `${b.first_name?.[0] || ''}${b.last_name?.[0] || ''}`.toUpperCase();
                      return (
                        <tr key={b.id}>
                          <td>
                            <div
                              className="adm-customer-cell bil-customer-link"
                              onClick={() => navigate(`/admin/customers/${b.client_id}`)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={e => e.key === 'Enter' && navigate(`/admin/customers/${b.client_id}`)}
                            >
                              <div className="adm-avatar">{initials}</div>
                              <div>
                                <p className="adm-customer-name">{b.first_name} {b.last_name}</p>
                                <p className="adm-cell-muted">{b.client_id}</p>
                              </div>
                            </div>
                          </td>
                          <td className="adm-cell-muted">{b.period}</td>
                          <td className="adm-cell-muted">{fmtDate(b.due_date)}</td>
                          <td><strong className="bil-amount">{fmtMoney(b.amount)}</strong></td>
                          <td>
                            <span className={`bil-badge ${STATUS_CSS[st]}`}>{STATUS_LABEL[st]}</span>
                          </td>
                          <td>
                            <div className="bil-row-actions">
                              <button
                                type="button"
                                className="bil-icon-btn"
                                title="View billing history"
                                onClick={() => navigate(`/admin/customers/${b.client_id}/billing`)}
                              >
                                <span className="material-symbols-outlined" style={{ fontSize: 20 }}>open_in_new</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Orders panel */}
        {activeTab === "orders" && (
          <div className="bil-tab-panel">
            <div className="bil-empty" style={{ padding: '3rem 0' }}>
              <span className="material-symbols-outlined" style={{ fontSize: 48, color: 'var(--admin-outline)' }}>shopping_bag</span>
              <p>Individual order payments are managed via the <strong>Orders</strong> section.</p>
              <button type="button" className="bil-btn-primary" onClick={() => navigate('/admin/orders')}>
                <span className="material-symbols-outlined" style={{ fontSize: 20 }}>arrow_forward</span>
                Go to Orders
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Insights bento */}
      <div className="bil-insights-grid">
        <div className="bil-insights-dark">
          <div className="bil-insights-decor" />
          <div className="bil-insights-body-wrap">
            <h3 className="bil-insights-title">Auto-Billing Engine Active</h3>
            <p className="bil-insights-desc">
              Bills are automatically generated on the 1st of each month for all active subscriptions,
              accounting for paused days and mid-month starts. You can also trigger generation
              manually for any past period.
            </p>
            <div className="bil-insights-btns">
              <button type="button" className="bil-insights-btn-light" onClick={openModal}>
                Generate Bills Now
              </button>
              <button type="button" className="bil-insights-btn-ghost" onClick={() => navigate('/admin/analytics')}>
                View Analytics
              </button>
            </div>
          </div>
        </div>

        <div className="bento-card bil-refund-card">
          <div className="bil-refund-icon-wrap">
            <span className="material-symbols-outlined" style={{ fontSize: 32, color: 'var(--admin-primary)' }}>
              settings_backup_restore
            </span>
          </div>
          <h3 className="bil-refund-title">Refund Processing</h3>
          <p className="bil-refund-desc">
            Review pending refund requests from cancelled orders.
          </p>
          <button type="button" className="bil-refund-btn" onClick={() => navigate('/admin/refunds')}>
            Review Requests
          </button>
        </div>
      </div>

      {/* FAB */}
      <button type="button" className="bil-fab" onClick={openModal} aria-label="Generate bills">
        <span className="material-symbols-outlined" style={{ fontSize: 24 }}>receipt_long</span>
      </button>

      {/* Generate Bills Modal */}
      {showModal && (
        <div className="bil-modal-backdrop" onClick={closeModal}>
          <div className="bil-modal" onClick={e => e.stopPropagation()}>
            <div className="bil-modal-header">
              <h3 className="bil-modal-title">Generate Monthly Bills</h3>
              <button type="button" className="bil-modal-close" onClick={closeModal}>
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {genResult ? (
              <div className="bil-modal-body">
                {genResult.error ? (
                  <div className="bil-result bil-result-error">
                    <span className="material-symbols-outlined">error</span>
                    <p>{genResult.error}</p>
                  </div>
                ) : (
                  <div className="bil-result bil-result-success">
                    <span className="material-symbols-outlined">check_circle</span>
                    <div>
                      <p className="bil-result-title">Bills generated for {genResult.label}</p>
                      <p className="bil-result-sub">
                        <strong>{genResult.created}</strong> created &nbsp;·&nbsp;
                        <strong>{genResult.skipped}</strong> skipped (already billed)
                        {genResult.errors?.length > 0 && (
                          <> &nbsp;·&nbsp; <strong className="bil-result-err">{genResult.errors.length} errors</strong></>
                        )}
                      </p>
                    </div>
                  </div>
                )}
                <div className="bil-modal-actions">
                  <button type="button" className="bil-btn-outline" onClick={() => setGenResult(null)}>
                    Generate Another
                  </button>
                  <button type="button" className="bil-btn-primary" onClick={closeModal}>
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleGenerate}>
                <div className="bil-modal-body">
                  <p className="bil-modal-desc">
                    Select a billing period. Bills will be created for all active subscription customers,
                    minus any paused days. Customers already billed for this period will be skipped.
                  </p>
                  <div className="bil-modal-field">
                    <label className="bil-modal-label">Billing Period</label>
                    <input
                      type="month"
                      className="bil-month-input"
                      value={period}
                      onChange={e => setPeriod(e.target.value)}
                      required
                      max={new Date().toISOString().slice(0, 7)}
                    />
                  </div>
                </div>
                <div className="bil-modal-actions">
                  <button type="button" className="bil-btn-outline" onClick={closeModal}>
                    Cancel
                  </button>
                  <button type="submit" className="bil-btn-primary" disabled={generating}>
                    {generating ? (
                      <>
                        <span className="material-symbols-outlined bil-spin" style={{ fontSize: 20 }}>progress_activity</span>
                        Generating…
                      </>
                    ) : (
                      <>
                        <span className="material-symbols-outlined" style={{ fontSize: 20 }}>receipt_long</span>
                        Generate Bills
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Toast */}
      <div className={`bil-toast ${toastVisible ? "bil-toast-visible" : ""}`}>
        <span className="material-symbols-outlined" style={{ fontSize: 20, color: "var(--admin-primary-fixed)" }}>
          check_circle
        </span>
        <p className="bil-toast-msg">{toastMsg}</p>
        <button type="button" className="bil-toast-close" onClick={() => setToastVisible(false)}>
          <span className="material-symbols-outlined" style={{ fontSize: 18 }}>close</span>
        </button>
      </div>

    </div>
  );
}

export { AdminBilling };
