import { useState, useRef, useEffect } from "react";
import { Link, NavLink, Outlet, useNavigate, useLocation } from "react-router-dom";
import { getAdminSession, getAdminRole, logoutAdmin } from "../lib/adminAuth";
import { adminAlerts } from "../lib/adminTools";
import { api } from "../lib/api";
import "./AdminLayout.css";

const ROLE_LABEL = { owner: "Owner", manager: "Manager", accountant: "Accountant" };
const ROLE_COLOR = { owner: "#b45309", manager: "#0369a1", accountant: "#6d28d9" };
const ROLE_BG    = { owner: "#fef3c7", manager: "#e0f2fe", accountant: "#ede9fe" };

const ALL_NAV = [
  { path: "/admin",            label: "Dashboard",  icon: "dashboard",        end: true,  roles: ["owner","manager","accountant"] },
  { path: "/admin/customers",  label: "Customers",  icon: "group",                        roles: ["owner","manager"] },
  { path: "/admin/deliveries", label: "Deliveries", icon: "local_shipping",               roles: ["owner","manager"] },
  { path: "/admin/orders",     label: "Orders",     icon: "shopping_cart",                roles: ["owner","manager"] },
  { path: "/admin/products",   label: "Products",   icon: "inventory_2",                  roles: ["owner","manager"] },
  { path: "/admin/production", label: "Production", icon: "agriculture",                  roles: ["owner","manager"] },
  { path: "/admin/finance",    label: "Finance",    icon: "payments",                     roles: ["owner","accountant"] },
  { path: "/admin/analytics",  label: "Analytics",  icon: "analytics",                    roles: ["owner","accountant"] },
  { path: "/admin/billing",    label: "Billing",    icon: "receipt_long",                 roles: ["owner","accountant"] },
  { path: "/admin/notifications", label: "Notifications", icon: "notifications",              roles: ["owner","manager","accountant"] },
  { path: "/admin/refunds",    label: "Refunds",    icon: "currency_exchange",            roles: ["owner","accountant"] },
  { path: "/admin/offers",     label: "Offers",     icon: "local_activity",               roles: ["owner","manager"] },
  { path: "/admin/campaigns",  label: "Campaigns",  icon: "campaign",                     roles: ["owner","manager"] },
  { path: "/admin/comms",      label: "Comms",      icon: "chat",                         roles: ["owner","manager"] },
  { path: "/admin/settings",   label: "Settings",   icon: "settings",                     roles: ["owner"] },
  { path: "/admin/team",       label: "Team",       icon: "manage_accounts",              roles: ["owner"] },
];

// Pages opened from other pages, so they are not in the menu
const EXTRA_PATHS = [
  { path: "/admin/stock-history",  roles: ["owner","manager"] },
  { path: "/admin/leftover-stock", roles: ["owner","manager"] },
  { path: "/admin/stock",          roles: ["owner","manager"] },
  { path: "/admin/low-stock",      roles: ["owner","manager"] },
  { path: "/admin/out-of-stock",   roles: ["owner","manager"] },
];

// Screens that still show example data
const SAMPLE_PAGES = [
  "/admin/orders/new", "/admin/customers/new", "/admin/production", "/admin/production-log",
  "/admin/stock-history", "/admin/leftover-stock", "/admin/finance", "/admin/analytics",
  "/admin/notifications", "/admin/refunds",
];
function sampleNotice(pathname) {
  if (SAMPLE_PAGES.some(p => pathname === p || pathname.startsWith(`${p}/`)))
    return "This screen shows example data. It is not connected yet, so nothing you do here is saved.";
  return null;
}

function SidebarContent({ onNavClick, onLogout, adminRole }) {
  const nav = ALL_NAV.filter(item => item.roles.includes(adminRole));
  return (
    <>
      <div className="admin-brand">
        <div className="admin-brand-logo-row">
          <div className="admin-brand-icon-box">
            <span className="material-symbols-outlined admin-brand-eco">eco</span>
          </div>
          <div>
            <h1 className="admin-brand-title">Gir Rituals</h1>
            <p className="admin-brand-sub">Premium Dairy Admin</p>
          </div>
        </div>
      </div>

      <nav className="admin-nav">
        {nav.map(item => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.end}
            className={({ isActive }) => `admin-nav-link ${isActive ? "active" : ""}`}
            onClick={onNavClick}
          >
            <span className="material-symbols-outlined admin-nav-icon">{item.icon}</span>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="admin-sidebar-bottom">
        <button type="button" className="admin-support-btn" onClick={onLogout}>
          Sign out
        </button>
        <Link to="/" className="admin-back-link" onClick={onNavClick}>← Customer app</Link>
      </div>
    </>
  );
}

function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [admin]         = useState(() => getAdminSession());
  const adminRole       = getAdminRole();
  const [searchQuery,    setSearchQuery]    = useState("");
  const [notifOpen,      setNotifOpen]      = useState(false);
  const [userMenuOpen,   setUserMenuOpen]   = useState(false);
  const [drawerOpen,     setDrawerOpen]     = useState(false);
  const [searchExpanded, setSearchExpanded] = useState(false);

  const notifRef   = useRef(null);
  const userMenuRef = useRef(null);
  const searchRef  = useRef(null);

  const adminName     = admin?.name  ?? "Admin";
  const adminEmail    = admin?.email ?? "";
  const adminInitials = adminName.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();

  // Check if current route is accessible to this role
  const allowedPaths = [...ALL_NAV, ...EXTRA_PATHS].filter(n => n.roles.includes(adminRole)).map(n => n.path);
  const currentBase  = "/" + location.pathname.split("/").slice(1, 3).join("/");
  const routeAllowed = allowedPaths.some(p => p === "/admin" ? location.pathname === "/admin" : location.pathname.startsWith(p));

  const [readIds, setReadIds] = useState(() => new Set());
  const [stats, setStats]     = useState(null);
  useEffect(() => {
    let current = true;
    api.adminDashboard().then(s => { if (current) setStats(s); }).catch(() => {});
    return () => { current = false; };
  }, [location.pathname]);
  // Read again as soon as the number changes
  const notifs = adminAlerts(stats, adminRole)
    .map(a => ({ ...a, id: `${a.id}-${a.count}` }))
    .map(a => ({ ...a, read: readIds.has(a.id) }));
  const unread = notifs.filter(n => !n.read).length;

  function markAllRead() {
    setReadIds(new Set(notifs.map(n => n.id)));
  }
  function handleNotifClick(link, id) {
    setReadIds(prev => new Set([...prev, id]));
    setNotifOpen(false);
    navigate(link);
  }
  const handleLogout = async () => {
    await logoutAdmin(); // the login page sends you back in while the session still exists
    navigate("/admin/login");
  };

  // Close dropdowns on outside click
  useEffect(() => {
    function handler(e) {
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
    }
    if (notifOpen) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [notifOpen]);

  useEffect(() => {
    function handler(e) {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) setUserMenuOpen(false);
    }
    if (userMenuOpen) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [userMenuOpen]);

  useEffect(() => {
    function handler(e) {
      if (searchRef.current && !searchRef.current.contains(e.target)) setSearchExpanded(false);
    }
    if (searchExpanded) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [searchExpanded]);

  // Close drawer on Escape
  useEffect(() => {
    function handler(e) {
      if (e.key === "Escape") setDrawerOpen(false);
    }
    if (drawerOpen) document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [drawerOpen]);

  return (
    <div className="admin-shell">

      {/* ── Fixed desktop sidebar ── */}
      <aside className="admin-sidebar">
        <SidebarContent onNavClick={() => {}} onLogout={handleLogout} adminRole={adminRole} />
      </aside>

      {/* ── Mobile drawer overlay ── */}
      {drawerOpen && (
        <div className="admin-drawer-overlay" onClick={() => setDrawerOpen(false)}>
          <aside className="admin-drawer" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              className="admin-drawer-close"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close menu"
            >
              <span className="material-symbols-outlined">close</span>
            </button>
            <SidebarContent
              onNavClick={() => setDrawerOpen(false)}
              onLogout={handleLogout}
              adminRole={adminRole}
            />
          </aside>
        </div>
      )}

      {/* ── Fixed top header ── */}
      <header className="admin-topbar">
        <div className="admin-topbar-left">
          {/* Hamburger — mobile only */}
          <button
            type="button"
            className="admin-hamburger"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
          >
            <span className="material-symbols-outlined">menu</span>
          </button>

          <h2 className="admin-console-title">Admin Console</h2>

          {/* Search — collapses to icon on mobile */}
          {allowedPaths.includes("/admin/customers") && <div
            className={`admin-search-wrap${searchExpanded ? " admin-search-expanded" : ""}`}
            ref={searchRef}
          >
            <span className="material-symbols-outlined admin-search-icon">search</span>
            <input
              type="text"
              className="admin-search-input"
              placeholder="Search customers, then press Enter"
              aria-label="Search customers"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              onFocus={() => setSearchExpanded(true)}
              onKeyDown={e => {
                if (e.key !== "Enter" || !searchQuery.trim()) return;
                navigate(`/admin/customers?search=${encodeURIComponent(searchQuery.trim())}`);
                setSearchQuery("");
                setSearchExpanded(false);
              }}
            />
          </div>}

          {/* Search icon button — mobile only, expands search */}
          {allowedPaths.includes("/admin/customers") && <button
            type="button"
            className="admin-icon-btn admin-search-icon-btn"
            onClick={() => setSearchExpanded(s => !s)}
            aria-label="Search"
          >
            <span className="material-symbols-outlined">search</span>
          </button>}
        </div>

        <div className="admin-topbar-actions">

          {/* Notification bell */}
          <div className="admin-notif-wrap" ref={notifRef}>
            <button
              type="button"
              className="admin-icon-btn"
              aria-label="Notifications"
              onClick={() => setNotifOpen(o => !o)}
            >
              <span className="material-symbols-outlined">notifications</span>
              {unread > 0 && <span className="admin-notif-badge">{unread}</span>}
            </button>

            {notifOpen && (
              <div className="admin-notif-dropdown">
                <div className="admin-notif-header">
                  <h4 className="admin-notif-title">Notifications</h4>
                  {unread > 0 && (
                    <button type="button" className="admin-notif-mark-all" onClick={markAllRead}>
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="admin-notif-list">
                  {notifs.length === 0 && <p className="admin-notif-item-desc" style={{ padding: "1.25rem", textAlign: "center" }}>Nothing needs your attention.</p>}
                  {notifs.map(n => (
                    <button
                      key={n.id}
                      type="button"
                      className={`admin-notif-item ${!n.read ? "admin-notif-item-unread" : ""}`}
                      onClick={() => handleNotifClick(n.path, n.id)}
                    >
                      <div className="admin-notif-icon-wrap" style={{ background: n.tone === "red" ? "#ffdad6" : "#fef3c7" }}>
                        <span className="material-symbols-outlined" style={{ fontSize: 18, color: n.tone === "red" ? "#ba1a1a" : "#92400e" }}>
                          {n.icon}
                        </span>
                      </div>
                      <div className="admin-notif-content">
                        <p className="admin-notif-item-title">{n.title}</p>
                        <p className="admin-notif-item-desc">{n.text}</p>
                      </div>
                      {!n.read && <span className="admin-notif-unread-dot" />}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* User pill */}
          <div className="admin-user-menu-wrap" ref={userMenuRef}>
            <button
              type="button"
              className="admin-user-pill"
              onClick={() => setUserMenuOpen(o => !o)}
              aria-label="User menu"
            >
              <div className="admin-topbar-user-info">
                <p className="admin-topbar-name">{admin?.name ?? "Admin"}</p>
                <p className="admin-topbar-org" style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                  <span style={{ display:"inline-block", padding:"1px 8px", borderRadius:12, fontSize:"0.65rem", fontWeight:700, background: ROLE_BG[adminRole], color: ROLE_COLOR[adminRole], letterSpacing:"0.03em" }}>
                    {ROLE_LABEL[adminRole] || adminRole}
                  </span>
                </p>
              </div>
              <div className="admin-topbar-avatar" style={{ background: "#7B5233" }}>
                {adminInitials}
              </div>
            </button>

            {userMenuOpen && (
              <div className="admin-user-dropdown">
                <div className="admin-user-dd-header">
                  <div className="admin-user-dd-avatar" style={{ background: "#7B5233" }}>
                    {adminInitials}
                  </div>
                  <div className="admin-user-dd-info">
                    <p className="admin-user-dd-name">{adminName}</p>
                    <p className="admin-user-dd-email">{adminEmail}</p>
                    <span className="admin-user-dd-role-badge" style={{ background: ROLE_BG[adminRole], color: ROLE_COLOR[adminRole], border: "none" }}>
                      {ROLE_LABEL[adminRole] || "Admin"}
                    </span>
                  </div>
                </div>
                <div className="admin-user-dd-divider" />
                <div className="admin-user-dd-links">
                  <button
                    type="button"
                    className="admin-user-dd-link"
                    onClick={() => { setUserMenuOpen(false); navigate("/admin/settings"); }}
                  >
                    <span className="material-symbols-outlined">settings</span>
                    Settings
                  </button>
                  <button
                    type="button"
                    className="admin-user-dd-link"
                    onClick={() => { setUserMenuOpen(false); navigate("/"); }}
                  >
                    <span className="material-symbols-outlined">storefront</span>
                    Customer App
                  </button>
                </div>
                <div className="admin-user-dd-divider" />
                <div className="admin-user-dd-footer">
                  <button
                    type="button"
                    className="admin-user-dd-logout"
                    onClick={handleLogout}
                  >
                    <span className="material-symbols-outlined">logout</span>
                    Sign out
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ── Scrollable main content ── */}
      <main className="admin-main">
        <div className="admin-content-inner">
          {routeAllowed && sampleNotice(location.pathname) && (
            <p role="note" style={{ margin: "0 0 1rem", padding: "0.75rem 1rem", borderRadius: 8, border: "1px solid #fcd34d", background: "#fffbeb", color: "#92400e", fontWeight: 600 }}>
              {sampleNotice(location.pathname)}
            </p>
          )}
          {routeAllowed ? <Outlet /> : (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: 320, textAlign: "center", color: "#6b7280" }}>
              <span className="material-symbols-outlined" style={{ fontSize: 56, color: "#d1d5db", marginBottom: "1rem" }}>lock</span>
              <h2 style={{ margin: "0 0 0.5rem", color: "#374151" }}>Access Restricted</h2>
              <p style={{ margin: "0 0 1.5rem", maxWidth: 360, lineHeight: 1.6 }}>
                Your role <strong style={{ color: ROLE_COLOR[adminRole] }}>{ROLE_LABEL[adminRole]}</strong> does not have permission to view this page.
              </p>
              <button type="button" onClick={() => navigate("/admin")}
                style={{ padding: "0.5rem 1.25rem", borderRadius: 8, border: "none", background: "#4a7c59", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
                Go to Dashboard
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export { AdminLayout };
