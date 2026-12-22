const BASE = import.meta.env.VITE_API_URL ? `${import.meta.env.VITE_API_URL}/api` : '/api';

// ── In-memory token store ──────────────────────────────────────────
// Access tokens are NEVER written to localStorage (XSS risk).
// The HttpOnly refresh cookie handles persistence across page loads.
// Admin and customer logins are separate, so both can be open in one browser.
const _tokens = { admin: null, customer: null };

export function setToken(token, who = 'customer') { _tokens[who] = token; }
export function clearToken(who = 'customer')      { _tokens[who] = null; }

// ── Singleton refresh promise (prevents concurrent refresh races) ──
const _refreshing = { admin: null, customer: null };

async function doRefresh(who) {
  if (_refreshing[who]) return _refreshing[who];
  _refreshing[who] = fetch(`${BASE}/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ admin: who === 'admin' }),
  })
    .then(r => r.json())
    .then(data => {
      if (!data.token) throw new Error('Refresh failed');
      setToken(data.token, who);
      return data.token;
    })
    .finally(() => { _refreshing[who] = null; });
  return _refreshing[who];
}

// Exported so AppContext can call it on mount to restore session from cookie
export async function refreshSession(who = 'customer') {
  return doRefresh(who);
}

async function request(path, options = {}, _isRetry = false) {
  const { method = 'GET', body, headers = {} } = options;
  const who   = path.startsWith('/admin/') ? 'admin' : 'customer';
  const token = _tokens[who];
  const res = await fetch(`${BASE}${path}`, {
    method,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  // Auto-refresh on 401, but not if this is already a retry or the refresh endpoint itself
  // A 401 without a token is a wrong password or code, which the page itself explains
  if (res.status === 401 && token && !_isRetry) {
    try {
      await doRefresh(who);
      return request(path, options, true);
    } catch {
      clearToken(who);
      window.location.href = who === 'admin' ? '/admin/login' : '/';
      throw new Error('Session expired. Please log in again.');
    }
  }

  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export const api = {
  // Auth
  login:           (email, password, rememberMe)  => request('/auth/login',           { method: 'POST', body: { email, password, rememberMe: !!rememberMe } }),
  register:        (data)                         => request('/auth/register',         { method: 'POST', body: data }),
  logout:          (admin = false)                => request('/auth/logout',           { method: 'POST', body: { admin } }),
  sendOtp:         (identifier)                   => request('/auth/otp/send',         { method: 'POST', body: { identifier } }),
  verifyOtp:       (identifier, code)             => request('/auth/otp/verify',       { method: 'POST', body: { identifier, code } }),
  config:          ()                             => request('/config'),
  googleAuth:      (accessToken)                  => request('/auth/google',           { method: 'POST', body: { accessToken } }),
  appleAuth:       (identityToken, firstName, lastName) => request('/auth/apple', { method: 'POST', body: { identityToken, firstName, lastName } }),
  forgotPassword:  (email)                        => request('/auth/forgot-password',  { method: 'POST', body: { email } }),
  resetPassword:   (email, code, newPassword)     => request('/auth/reset-password',   { method: 'POST', body: { email, code, newPassword } }),
  changePassword:  (currentPassword, newPassword) => request('/auth/change-password',  { method: 'POST', body: { currentPassword, newPassword } }),

  // Products
  getProducts: ()   => request('/products'),
  getProduct:  (id) => request(`/products/${id}`),

  // Banners
  getBanners: () => request('/banners'),

  // User
  getProfile:        ()      => request('/user/profile'),
  updateProfile:     (data)  => request('/user/profile',    { method: 'PUT',  body: data }),
  getStatement:      (month) => request(`/user/statement${month ? `?month=${encodeURIComponent(month)}` : ''}`),
  addPaymentMethod:  (data)  => request('/user/payment-methods',              { method: 'POST',   body: data }),
  deletePaymentMethod: (id)  => request(`/user/payment-methods/${id}`,        { method: 'DELETE' }),
  setDefaultPaymentMethod: (id) => request(`/user/payment-methods/${id}/default`, { method: 'PUT' }),

  // Contact form and feedback
  sendSupportMessage: (subject, message) => request('/support', { method: 'POST', body: { subject, message } }),

  // Bills
  getBills: ()         => request('/bills'),

  // Orders
  getOrders:   ()      => request('/orders'),
  cancelOrder: (id)    => request(`/orders/${id}/cancel`, { method: 'PUT' }),
  startCheckout:   (data)     => request('/orders/checkout',               { method: 'POST', body: data }),
  confirmCheckout: (id, data) => request(`/orders/checkout/${id}/confirm`, { method: 'POST', body: data }),

  // Schedule
  getSchedule: (month) => request(`/schedule${month ? `?month=${encodeURIComponent(month)}` : ''}`),

  // Offers
  getOffers: () => request('/offers'),

  // Notifications
  getNotifications:         ()   => request('/notifications'),
  markAllNotificationsRead: ()   => request('/notifications/read-all', { method: 'PUT' }),
  markNotificationRead:     (id) => request(`/notifications/${id}/read`, { method: 'PUT' }),

  // Rituals / subscriptions
  getRituals:    ()     => request('/rituals'),
  createRitual:  (data) => request('/rituals',             { method: 'POST', body: data }),
  pauseRitual:   (id)   => request(`/rituals/${id}/pause`,  { method: 'POST' }),
  resumeRitual:  (id)   => request(`/rituals/${id}/resume`, { method: 'POST' }),

  // Payments (Razorpay)
  startBillPayment: (data) => request('/payments/create-order', { method: 'POST', body: data }),
  verifyPayment:    (data) => request('/payments/verify',       { method: 'POST', body: data }),

  // Admin — auth + dashboard
  adminLogin:     (email, password) => request('/admin/login',      { method: 'POST', body: { email, password } }),
  adminDashboard: ()                => request('/admin/dashboard'),

  // Admin — customers
  adminCustomers: (page, limit) => request(`/admin/customers?page=${page||1}&limit=${limit||50}`),
  adminCustomer:  (id)          => request(`/admin/customers/${id}`),

  // Admin — orders
  adminOrders: (page, limit, status) => request(`/admin/orders?page=${page||1}&limit=${limit||50}${status ? `&status=${status}` : ''}`),
  adminOrder:          (id)         => request(`/admin/orders/${encodeURIComponent(id)}`),
  adminSetOrderStatus: (id, status) => request(`/admin/orders/${encodeURIComponent(id)}/status`, { method: 'PUT', body: { status } }),

  // Admin — billing
  adminBilling:        (page, limit) => request(`/admin/billing?page=${page||1}&limit=${limit||50}`),
  adminGenerateBills:  (period)      => request('/admin/billing/generate', { method: 'POST', body: { period } }),

  adminMarkBillPaid:   (id)          => request(`/admin/bills/${encodeURIComponent(id)}/mark-paid`, { method: 'POST' }),

  // Admin — finance
  adminFinance: () => request('/admin/finance'),

  // Admin — analytics
  adminAnalytics: () => request('/admin/analytics'),

  // Admin — refunds
  adminRefunds: (page, limit) => request(`/admin/refunds?page=${page||1}&limit=${limit||50}`),

  // Admin — team management
  adminTeam:           ()              => request('/admin/team'),
  adminTeamCreate:     (data)          => request('/admin/team',           { method: 'POST',   body: data }),
  adminTeamSetRole:    (id, adminRole) => request(`/admin/team/${id}/role`, { method: 'PATCH',  body: { adminRole } }),
  adminTeamRemove:     (id)            => request(`/admin/team/${id}`,      { method: 'DELETE' }),

  // Admin — deliveries
  adminDeliveries:     (date) => request(`/admin/deliveries?date=${date}`),
  adminDeliveryStatus: (data) => request('/admin/deliveries/status', { method: 'PUT', body: data }),

  // Admin — app settings
  adminSettings:       ()     => request('/admin/settings'),
  adminSaveSettings:   (data) => request('/admin/settings', { method: 'PUT', body: data }),

  // Admin — products CRUD
  adminProducts:       ()              => request('/admin/products'),
  adminCreateProduct:  (data)          => request('/admin/products',        { method: 'POST',   body: data }),
  adminUpdateProduct:  (id, data)      => request(`/admin/products/${id}`,  { method: 'PUT',    body: data }),
  adminDeleteProduct:  (id)            => request(`/admin/products/${id}`,  { method: 'DELETE' }),

  // Admin — customer bill creation
  adminCreateBill:     (cid, data)     => request(`/admin/customers/${cid}/bills`, { method: 'POST', body: data }),

  // Admin — subscription management
  adminUpdateSub:      (id, data)      => request(`/admin/subscriptions/${id}`,    { method: 'PATCH', body: data }),

  // Admin — offers CRUD
  adminOffers:        (status) => request(`/admin/offers${status && status !== 'all' ? `?status=${status}` : ''}`),
  adminCreateOffer:   (data)   => request('/admin/offers',      { method: 'POST',   body: data }),
  adminUpdateOffer:   (id, data) => request(`/admin/offers/${id}`, { method: 'PUT', body: data }),
  adminDeleteOffer:   (id)     => request(`/admin/offers/${id}`, { method: 'DELETE' }),

  // Admin — banners CRUD
  adminBanners:       (status) => request(`/admin/banners${status && status !== 'all' ? `?status=${status}` : ''}`),
  adminCreateBanner:  (data)   => request('/admin/banners',      { method: 'POST',   body: data }),
  adminUpdateBanner:  (id, data) => request(`/admin/banners/${id}`, { method: 'PUT', body: data }),
  adminDeleteBanner:  (id)     => request(`/admin/banners/${id}`, { method: 'DELETE' }),

  // Comms
  adminCommsStatus:        ()          => request('/admin/comms/status'),
  adminCommsConversations: ()          => request('/admin/comms/conversations'),
  adminCommsMessages:      (id)        => request(`/admin/comms/conversations/${id}`),
  adminCommsSend:          (id, body)  => request(`/admin/comms/conversations/${id}/messages`, { method: 'POST', body: { body } }),
  adminCommsBroadcasts:    ()          => request('/admin/comms/broadcasts'),
  adminCommsBroadcastSend: (data)      => request('/admin/comms/broadcasts', { method: 'POST', body: data }),
  adminCommsTeam:          ()          => request('/admin/comms/team'),
  adminCommsTeamSend:      (body)      => request('/admin/comms/team', { method: 'POST', body: { body } }),
};
