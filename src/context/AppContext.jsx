import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, setToken, clearToken, refreshSession } from "../lib/api";

const EMPTY_USER = {
  clientId: '', firstName: '', lastName: '', email: '', phone: '',
  walletBalance: 0, role: 'customer',
  billingAddress:  { street: '', city: '', state: '', pinCode: '' },
  deliveryAddress: { street: '', city: '', state: '', pinCode: '' },
};

const AppContext = createContext(null);

// The cart and favourites are kept in the browser, separately for each customer account
const storageKey = (name, clientId) => `gir_${name}_${clientId}`;
function readList(name, clientId) {
  try { return JSON.parse(localStorage.getItem(storageKey(name, clientId)) || '[]'); } catch { return []; }
}

function clientIdOf(token) {
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).clientId; } catch { return null; }
}

function AppProvider({ children }) {
  // null = checking, false = logged out, true = logged in
  const [authReady, setAuthReady] = useState(false);
  const [session, setSession]     = useState(false);
  const [user, setUser]           = useState(null);

  const [products, setProducts]         = useState([]);
  const [offers, setOffers]             = useState([]);
  const [banners, setBanners]           = useState([]);
  const [orders, setOrders]             = useState([]);
  const [rituals, setRituals]           = useState([]);
  const [cart, setCart]                 = useState([]);
  const [favourites, setFavourites]     = useState([]);
  const [bills, setBills]               = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [statementEntries, setStatementEntries] = useState([]);
  const [paymentMethods, setPaymentMethods]     = useState([]);
  const [pausedToday, setPausedToday]           = useState({});

  const accountRef = useRef(null);
  const openAccount = useCallback((clientId) => {
    accountRef.current = clientId;
    setCart(clientId ? readList('cart', clientId) : []);
    setFavourites(clientId ? readList('favourites', clientId) : []);
  }, []);
  const saveList = useCallback((name, list) => {
    if (!accountRef.current) return;
    try { localStorage.setItem(storageKey(name, accountRef.current), JSON.stringify(list)); } catch {}
  }, []);

  // Public data — load regardless of auth
  useEffect(() => {
    api.getProducts().then(setProducts).catch(() => {});
    api.getOffers().then(setOffers).catch(() => {});
    api.getBanners().then(setBanners).catch(() => {});
  }, []);

  // On mount: try to restore session from HttpOnly refresh cookie
  const bootRef = useRef(false);
  useEffect(() => {
    if (bootRef.current) return;
    bootRef.current = true;
    // Older versions shared one cart between everyone using this browser
    localStorage.removeItem('gir_cart');
    localStorage.removeItem('gir_favourites');
    refreshSession()
      .then((token) => {
        setToken(token);
        openAccount(clientIdOf(token));
        setSession(true);
      })
      .catch(() => {
        // No valid session cookie — user is logged out
        setSession(false);
      })
      .finally(() => setAuthReady(true));
  }, [openAccount]);

  const loadUserData = useCallback(async () => {
    try {
      const [profile, billsData, notifsData, ritualsData, stmtData, ordersData] = await Promise.all([
        api.getProfile(),
        api.getBills(),
        api.getNotifications(),
        api.getRituals(),
        api.getStatement(),
        api.getOrders(),
      ]);
      setUser(prev => ({ ...(prev ?? {}), ...profile }));
      setPaymentMethods(profile.paymentMethods ?? []);
      setBills(billsData);
      setNotifications(notifsData);
      setRituals(ritualsData);
      setStatementEntries(stmtData);
      setOrders(ordersData);
    } catch (err) {
      console.error('[App] loadUserData:', err.message);
    }
  }, []);

  useEffect(() => {
    if (session) loadUserData();
  }, [session, loadUserData]);

  const login = useCallback((u, token) => {
    setToken(token);
    openAccount(u.clientId);
    setSession(true);
    setUser(u);
  }, [openAccount]);

  const register = useCallback((u, token) => {
    setToken(token);
    openAccount(u.clientId);
    setSession(true);
    setUser(u);
  }, [openAccount]);

  const logout = useCallback(async () => {
    try { await api.logout(); } catch {}
    clearToken();
    localStorage.removeItem("gir_user");
    setSession(false);
    setUser(null);
    setBills([]);
    setNotifications([]);
    setRituals([]);
    setStatementEntries([]);
    setPaymentMethods([]);
    setOrders([]);
    openAccount(null);
  }, [openAccount]);

  const togglePause = useCallback(async (ritualId) => {
    setRituals(prev => {
      const ritual = prev.find(r => r.id === ritualId);
      if (!ritual) return prev;
      const isPaused = ritual.status === "Paused";
      if (isPaused) api.resumeRitual(ritualId).catch(() => {});
      else          api.pauseRitual(ritualId).catch(() => {});
      setPausedToday(p => ({ ...p, [ritualId]: !isPaused }));
      return prev.map(r => r.id === ritualId ? { ...r, status: isPaused ? "Pending" : "Paused" } : r);
    });
  }, []);

  const persistCart = useCallback((next) => saveList('cart', next), [saveList]);

  const addToCart = useCallback((productId, qty = 1) => {
    setCart(prev => {
      const existing = prev.find(c => c.productId === productId);
      const next = existing
        ? prev.map(c => c.productId === productId ? { ...c, quantity: c.quantity + qty } : c)
        : [...prev, { productId, quantity: qty }];
      persistCart(next);
      return next;
    });
  }, [persistCart]);

  const updateCartQty = useCallback((productId, qty) => {
    if (qty <= 0) {
      setCart(prev => { const next = prev.filter(c => c.productId !== productId); persistCart(next); return next; });
      return;
    }
    setCart(prev => { const next = prev.map(c => c.productId === productId ? { ...c, quantity: qty } : c); persistCart(next); return next; });
  }, [persistCart]);

  const setCartDeliveryType = useCallback((productId, deliveryType) => {
    setCart(prev => { const next = prev.map(c => c.productId === productId ? { ...c, deliveryType } : c); persistCart(next); return next; });
  }, [persistCart]);

  const removeFromCart = useCallback((productId) => {
    setCart(prev => { const next = prev.filter(c => c.productId !== productId); persistCart(next); return next; });
  }, [persistCart]);

  const clearCart = useCallback(() => {
    setCart([]);
    persistCart([]);
  }, [persistCart]);

  const toggleFavourite = useCallback((productId) => {
    setFavourites(prev => {
      const next = prev.includes(productId) ? prev.filter(id => id !== productId) : [...prev, productId];
      saveList('favourites', next);
      return next;
    });
  }, [saveList]);

  const createRitual = useCallback(async (productId, quantity = 1, startDate, frequency) => {
    const sub = await api.createRitual({ productId, quantity, startDate, frequency });
    setRituals(prev => [...prev, sub]);
    return sub;
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    api.markAllNotificationsRead().catch(() => {});
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  }, []);

  const markNotificationRead = useCallback((id) => {
    api.markNotificationRead(id).catch(() => {});
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
  }, []);

  const cancelOrder = useCallback(async (orderId) => {
    try {
      await api.cancelOrder(orderId);
      setOrders(prev => prev.map(o => o.id === orderId ? { ...o, status: "cancelled" } : o));
    } catch (err) {
      console.error('[App] cancelOrder:', err.message);
      throw err;
    }
  }, []);

  const addPaymentMethod = useCallback(async (method) => {
    try {
      const pm = await api.addPaymentMethod(method);
      setPaymentMethods(prev => [...prev, pm]);
    } catch (err) {
      console.error('[App] addPaymentMethod:', err.message);
      throw err;
    }
  }, []);

  const removePaymentMethod = useCallback(async (id) => {
    try {
      await api.deletePaymentMethod(id);
      setPaymentMethods(prev => prev.filter(m => m.id !== id));
    } catch (err) {
      console.error('[App] removePaymentMethod:', err.message);
      throw err;
    }
  }, []);

  const setDefaultPaymentMethod = useCallback(async (id) => {
    try {
      await api.setDefaultPaymentMethod(id);
      setPaymentMethods(prev => prev.map(m => ({ ...m, isDefault: m.id === id })));
    } catch (err) {
      console.error('[App] setDefaultPaymentMethod:', err.message);
      throw err;
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const profile = await api.getProfile();
      setUser(prev => ({ ...(prev ?? {}), ...profile }));
    } catch { /* keep what we have */ }
  }, []);

  const updateProfile = useCallback(async (changes) => {
    await api.updateProfile(changes);
    setUser(prev => ({ ...prev, ...changes }));
  }, []);

  const cartCount = cart.reduce((sum, c) => sum + c.quantity, 0);
  const cartTotal = cart.reduce((sum, c) => {
    const p = products.find(x => x.id === c.productId);
    return sum + (p ? p.price * c.quantity : 0);
  }, 0);

  const value = useMemo(() => ({
    authReady,
    session,
    user: user ?? EMPTY_USER,
    walletBalance: user?.walletBalance ?? 0,
    products,
    offers,
    banners,
    orders,
    rituals,
    cart,
    favourites,
    bills,
    notifications,
    pausedToday,
    statementEntries,
    paymentMethods,
    login,
    logout,
    register,
    togglePause,
    addToCart,
    updateCartQty,
    setCartDeliveryType,
    removeFromCart,
    toggleFavourite,
    markAllNotificationsRead,
    markNotificationRead,
    cancelOrder,
    addPaymentMethod,
    removePaymentMethod,
    setDefaultPaymentMethod,
    createRitual,
    updateProfile,
    refreshProfile,
    clearCart,
    cartCount,
    cartTotal,
    loadUserData,
  }), [
    authReady, session, user, products, offers, banners, orders, rituals, cart, favourites, bills,
    notifications, pausedToday, statementEntries, paymentMethods,
    login, logout, register, togglePause, addToCart, updateCartQty, setCartDeliveryType,
    removeFromCart, toggleFavourite, markAllNotificationsRead, markNotificationRead,
    cancelOrder, addPaymentMethod, removePaymentMethod,
    setDefaultPaymentMethod, createRitual, updateProfile, refreshProfile, clearCart, cartCount, cartTotal, loadUserData,
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}

export { AppProvider, useApp };
