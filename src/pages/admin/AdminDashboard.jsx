import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../../lib/api";
import { getAdminRole, getAdminSession } from "../../lib/adminAuth";
import { adminAlerts } from "../../lib/adminTools";
import { formatDate, rupees } from "../../lib/format";
import "./AdminDashboard.css";

const QUICK_ACTIONS = [
  { label: "New order",      sub: "Add one-time or subscription", icon: "add_shopping_cart", iconBg: "#d1fae5", iconColor: "#059669", path: "/admin/orders/new"    },
  { label: "Add customer",   sub: "Register a new customer",      icon: "person_add",        iconBg: "#dbeafe", iconColor: "#1d4ed8", path: "/admin/customers/new"      },
  { label: "View deliveries",sub: "Today's route & status",       icon: "local_shipping",    iconBg: "#fef3c7", iconColor: "#d97706", path: "/admin/deliveries"     },
  { label: "Log production", sub: "Record today's batch",         icon: "agriculture",       iconBg: "#f3e8ff", iconColor: "#7c3aed", path: "/admin/production"     },
];

const ACTIVITY = {
  payment:   { icon: "currency_rupee", cls: "act-green", title: "Payment received" },
  order:     { icon: "shopping_cart",  cls: "act-amber", title: "New order"        },
  cancelled: { icon: "cancel",         cls: "act-red",   title: "Order cancelled"  },
  customer:  { icon: "person_add",     cls: "act-blue",  title: "New customer"     },
};

const ORDER_STATUS = {
  active: "To deliver", processing: "To deliver", delivered: "Delivered", completed: "Delivered", cancelled: "Cancelled",
};
const BADGE_CLS = { "To deliver": "pending", Delivered: "completed", Cancelled: "cancelled" };

const LOADING = { count: 0, amount: 0, delivered: 0, pending: 0, paused: 0 };

function getGreeting() {
  const h = Number(new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit" }));
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function AdminDashboard() {
  const navigate = useNavigate();
  const [view, setView]           = useState("today");
  const [stats, setStats]         = useState(null);
  const [recentOrders, setRecentOrders] = useState([]);

  useEffect(() => {
    api.adminDashboard().then(setStats).catch(() => {});
    api.adminOrders().then(d => setRecentOrders((d.rows ?? []).slice(0, 5))).catch(() => {});
  }, []);

  const isToday    = view === "today";
  const firstName  = (getAdminSession()?.name ?? "").split(" ")[0];
  const show       = (value) => (stats ? value : "—");
  const overdue    = stats?.overdue ?? LOADING;
  const unpaid     = stats?.unpaid ?? LOADING;
  const deliveries = (isToday ? stats?.deliveriesToday : stats?.deliveriesMonth) ?? LOADING;
  const newCount   = isToday ? stats?.newCustomersToday : stats?.newCustomersMonth;
  const period     = isToday ? "today" : "this month";
  const planned    = deliveries.delivered + deliveries.pending;
  const all        = planned + deliveries.paused;
  const donePct    = planned ? Math.round((deliveries.delivered / planned) * 100) : 0;

  const kpis = [
    { label: "Total customers",      value: show(stats?.totalCustomers),      sub: `${newCount ?? 0} new ${period}`,                     top: "green" },
    { label: "Active subscriptions", value: show(stats?.activeSubscriptions), sub: `${stats?.pausedSubscriptions ?? 0} paused`,           top: "teal"  },
    { label: isToday ? "Today's deliveries" : "Deliveries this month", value: show(planned), sub: `${deliveries.delivered} delivered · ${deliveries.pending} not confirmed`, top: "amber" },
    { label: isToday ? "Received today" : "Received this month", value: show(rupees(isToday ? stats?.revenueToday : stats?.revenueMonth)), sub: "Paid bills and one-time orders", top: "green" },
    { label: "Overdue bills",        value: show(overdue.count),              sub: `${rupees(overdue.amount)} past due date`,             top: "red"   },
    { label: "Unpaid bills",         value: show(unpaid.count),               sub: `${rupees(unpaid.amount)} to collect`,                 top: "blue"  },
  ];

  let offset = 0;
  const segments = [
    { color: "#2d6a4f", label: "Delivered",     n: deliveries.delivered },
    { color: "#b45309", label: "Not confirmed", n: deliveries.pending   },
    { color: "#fbbf24", label: "Paused",        n: deliveries.paused    },
  ].map(s => {
    const pct = all ? (s.n / all) * 100 : 0;
    const seg = { ...s, dash: `${pct} ${100 - pct}`, offset: String(-offset) };
    offset += pct;
    return seg;
  });

  const days    = stats?.last7Days ?? [];
  const maxDay  = Math.max(1, ...days.map(d => d.amount));
  const alerts  = adminAlerts(stats, getAdminRole());
  const activity = stats?.activity ?? [];

  return (
    <div className="adm-dashboard">

      {/* ── Greeting ── */}
      <div className="adm-greeting-row">
        <div>
          <h1 className="adm-greeting-title">{getGreeting()}{firstName ? `, ${firstName}` : ""} 👋</h1>
          <p className="adm-greeting-sub">
            {formatDate(new Date().toISOString(), { weekday: "long", day: "numeric", month: "long", year: "numeric" })} &nbsp;|&nbsp; <strong>Here's how your business looks {period}</strong>
          </p>
        </div>
        <div className="adm-toggle-wrap">
          <button className={`adm-toggle-btn${view === "today" ? " active" : ""}`} onClick={() => setView("today")}>Today</button>
          <button className={`adm-toggle-btn${view === "month" ? " active" : ""}`} onClick={() => setView("month")}>This month</button>
        </div>
      </div>

      {/* ── KPI strip ── */}
      <div className="adm-kpi-strip adm-fade" key={`kpi-${view}`}>
        {kpis.map(k => (
          <div key={k.label} className={`adm-kpi-card adm-top-${k.top}`}>
            <div className="adm-kpi-label">{k.label}</div>
            <div className="adm-kpi-value">{k.value}</div>
            <div className="adm-kpi-sub">{k.sub}</div>
          </div>
        ))}
      </div>

      {/* ── Mid row: donut + revenue bars + quick actions ── */}
      <div className="adm-mid-row adm-fade" key={`mid-${view}`}>

        {/* Donut */}
        <div className="adm-card adm-donut-card">
          <h4 className="adm-card-title">Delivery status breakdown</h4>
          <div className="adm-donut-wrap">
            <svg className="adm-donut-svg" viewBox="0 0 36 36">
              <circle cx="18" cy="18" r="15.915" fill="transparent" stroke="#f2edec" strokeWidth="3.5" />
              {segments.map(seg => (
                <circle key={seg.label} cx="18" cy="18" r="15.915" fill="transparent"
                  stroke={seg.color} strokeWidth="3.5"
                  strokeDasharray={seg.dash} strokeDashoffset={seg.offset}
                />
              ))}
            </svg>
            <div className="adm-donut-center">
              <span className="adm-donut-pct">{donePct}%</span>
              <span className="adm-donut-lbl">Delivered</span>
            </div>
          </div>
          <div className="adm-donut-legend">
            {segments.map(seg => (
              <div key={seg.label} className="adm-legend-row">
                <span className="adm-legend-dot" style={{ background: seg.color }} />
                <span className="adm-legend-name">{seg.label}</span>
                <span className="adm-legend-val">{seg.n}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Revenue bar chart */}
        <div className="adm-card adm-rev-card">
          <div className="adm-card-title-row">
            <h4 className="adm-card-title" style={{ margin: 0 }}>Money received — last 7 days</h4>
            <button className="adm-text-link" onClick={() => navigate("/admin/finance")}>View finance →</button>
          </div>
          <div className="adm-rev-chart">
            {days.map((d, i) => {
              const last = i === days.length - 1;
              return (
                <div key={d.date} className="adm-bar-wrap">
                  <span className="adm-bar-amt">{rupees(Math.round(d.amount))}</span>
                  <div className={`adm-bar${last ? "" : " adm-bar-dim"}`} style={{ height: `${(d.amount / maxDay) * 70}%` }} />
                  <span className={`adm-bar-day${last ? " adm-bar-day-today" : ""}`}>{last ? "Today" : formatDate(d.date, { weekday: "short" })}</span>
                </div>
              );
            })}
          </div>
          <div className="adm-rev-summary">
            <div>
              <div className="adm-rev-stat-label">Today</div>
              <div className="adm-rev-stat-val">{show(rupees(stats?.revenueToday))}</div>
            </div>
            <div>
              <div className="adm-rev-stat-label">Last 7 days</div>
              <div className="adm-rev-stat-val">{show(rupees(days.reduce((s, d) => s + d.amount, 0)))}</div>
            </div>
            <div>
              <div className="adm-rev-stat-label">This month</div>
              <div className="adm-rev-stat-val">{show(rupees(stats?.revenueMonth))}</div>
            </div>
            <div>
              <div className="adm-rev-stat-label">All time</div>
              <div className="adm-rev-stat-val">{show(rupees(stats?.totalRevenue))}</div>
            </div>
          </div>
        </div>

        {/* Quick actions */}
        <div className="adm-card adm-qa-card">
          <div className="adm-section-label">Quick actions</div>
          <div className="adm-qa-list">
            {QUICK_ACTIONS.map(a => (
              <button key={a.label} className="adm-qa-btn" onClick={() => navigate(a.path)}>
                <div className="adm-qa-icon" style={{ background: a.iconBg }}>
                  <span className="material-symbols-outlined" style={{ color: a.iconColor, fontSize: 20, fontVariationSettings: "'FILL' 1" }}>{a.icon}</span>
                </div>
                <div className="adm-qa-text">
                  <span className="adm-qa-label">{a.label}</span>
                  <span className="adm-qa-sub">{a.sub}</span>
                </div>
                <span className="material-symbols-outlined adm-qa-arrow">chevron_right</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Bottom row: orders table + right panel ── */}
      <div className="adm-bot-row">

        {/* Recent orders */}
        <div className="adm-card adm-table-card">
          <div className="adm-table-hdr">
            <div className="adm-table-hdr-left">
              <span className="material-symbols-outlined" style={{ color: "#2d6a4f", fontSize: 20 }}>receipt_long</span>
              <h3 className="adm-card-title" style={{ margin: 0 }}>Recent orders</h3>
            </div>
            <Link to="/admin/orders" className="adm-view-all-btn">View all</Link>
          </div>
          <div className="adm-table-scroll">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Product</th>
                  <th>Qty</th>
                  <th>Ordered</th>
                  <th>Status</th>
                  <th>Amount</th>
                  <th><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody>
                {recentOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="adm-td-empty">No orders yet</td>
                  </tr>
                ) : recentOrders.map((row) => {
                  const name     = `${row.first_name} ${row.last_name}`;
                  const status   = ORDER_STATUS[row.status] ?? "To deliver";
                  return (
                    <tr key={row.id}>
                      <td className="adm-td-name">{name}</td>
                      <td className="adm-td-muted">{row.product_name}</td>
                      <td className="adm-td-muted">{row.qty}</td>
                      <td className="adm-td-muted" style={{ whiteSpace: "nowrap" }}>{formatDate(row.start_date)}</td>
                      <td><span className={`adm-badge adm-badge-${BADGE_CLS[status]}`}>{status}</span></td>
                      <td className="adm-td-amount">{rupees(row.total)}</td>
                      <td><button className="adm-action-btn" onClick={() => navigate(`/admin/orders/${row.id}`)}>View</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right panel */}
        <div className="adm-right-panel">

          {/* Needs attention */}
          <div className="adm-card">
            <div className="adm-section-label">Needs attention</div>
            {stats && alerts.length === 0 && <p className="adm-td-muted" style={{ margin: 0 }}>Nothing needs your attention right now.</p>}
            {alerts.map(a => (
              <button key={a.id} type="button" className={`adm-alert-item alert-${a.tone}`} onClick={() => navigate(a.path)}>
                <span className={`adm-alert-icon alert-icon-${a.tone}`}>
                  <span className="material-symbols-outlined" style={{ fontSize: 18, fontVariationSettings: "'FILL' 1" }}>{a.icon}</span>
                </span>
                <span className="adm-alert-text">
                  <span className="adm-alert-label">{a.title}</span>
                  <span className="adm-alert-sub">{a.text}</span>
                </span>
                <span className={`adm-alert-cta alert-cta-${a.tone}`}>{a.cta}</span>
              </button>
            ))}
          </div>

          {/* Recent activity */}
          <div className="adm-card">
            <div className="adm-section-label">Recent activity</div>
            {stats && activity.length === 0 && <p className="adm-td-muted" style={{ margin: 0 }}>No activity yet.</p>}
            <div className="adm-activity-list">
              {activity.map((a, i) => {
                const meta = ACTIVITY[a.type];
                return (
                  <div key={i} className={`adm-activity-item${i < activity.length - 1 ? " adm-activity-line" : ""}`}>
                    <div className={`adm-act-dot ${meta.cls}`}>
                      <span className="material-symbols-outlined" style={{ fontSize: 15, fontVariationSettings: "'FILL' 1" }}>{meta.icon}</span>
                    </div>
                    <div className="adm-act-body">
                      <div className="adm-act-title">{meta.title} — {a.name}</div>
                      <div className="adm-act-time">{a.detail}{a.amount != null ? ` · ${rupees(a.amount)}` : ""} · {formatDate(a.at.slice(0, 10))}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>
      </div>

    </div>
  );
}

export { AdminDashboard };
