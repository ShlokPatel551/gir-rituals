import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { useToast } from "../context/ToastContext";
import { api } from "../lib/api";
import { formatDate, indiaDate, rupees } from "../lib/format";
import { cartTotals } from "../lib/cartTotals";
import { DELIVERY_TIMES, MAX_DAYS_AHEAD, PLANS, deliveryDays, nextDelivery, planOf, timeOf } from "../lib/plans";
import { DeliveryAddress, useDeliveryAddress } from "../components/DeliveryAddress";
import "./Schedule.css";

/* ── Images ─────────────────────────────────────────────────── */
const TABLE_IMGS = {
  milk: "https://lh3.googleusercontent.com/aida-public/AB6AXuBJeQczHDdt8A2yjqJG0L7XBV_dc43hjIE8lW5NVrrJmqjeICKsQUXosRxyNT34ekw8rkecK97dQsTjOvC60QNkWKOsbs8eGmGQ5wXIwLlN1DXFw9Pcr5pVooaXfw1kP2dmFpeyIodsv1KRMHJZwxszJkEvmRxIaFzqi1NLz1NieB5-lExi9AUTvPlDCYbDLJJCHU65oMYrOI_nWAOqQF-Al3_gKBxKb_6DkyKGEv_GV1zdB4GTwRsNQZTKyIPD04msdh9uo-V-W6_O",
  ghee: "https://lh3.googleusercontent.com/aida-public/AB6AXuDUCkJfsrQCoIGP1zBZeMuEAI5C_fVFf6XRQ67EJ2usaJ_uNmYwnpNvdypQ2SlwQhcQZiJA4YEW_B1T5l7Yoz28ZC7d9A5n3hlLyfC6t3qvPUGzxCkspncmnSwAkFIWWBSpB1SnMCTdDPlf1_hwfe1VqFnrwivNTnTdpiiqHg2UheosSZ6gw--jRBjmUBj1u7CwukJvIwbsf5AEsDlP6SNLcKDhb3VAjDHUgcBdt8A9ucr01RpCswImTzk37BIQPtLqVrF4NgU99BaX",
};

const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

const STATUS_LABEL = {
  delivered:   "Delivered",
  paused:      "Paused",
  scheduled:   "Scheduled",
  incart:      "In cart", // a subscription the customer has not checked out yet
  unconfirmed: "Not confirmed", // past day the farm has not marked as delivered
};

/* ── Helpers ─────────────────────────────────────────────────── */
// Deliveries and billing run on India dates, whatever timezone the device is in
function indiaToday() {
  return new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}T00:00:00`);
}
function getDaysInMonth(month, year) {
  return new Date(year, month + 1, 0).getDate();
}
function getFirstDayOfWeek(month, year) {
  return new Date(year, month, 1).getDay();
}
function getMonthLabel(month, year) {
  return new Date(year, month, 1).toLocaleDateString("en-IN", {
    month: "long", year: "numeric",
  });
}
function monthKey(month, year) {
  return `${year}-${String(month + 1).padStart(2, "0")}`;
}
function dateKey(day, month, year) {
  return `${monthKey(month, year)}-${String(day).padStart(2, "0")}`;
}
// Paused days are not charged
function amountOf(e) {
  return e.billable ? e.qty * e.rate : 0;
}
// One status for the whole day: delivered once anything is, paused only if everything is
function dayStatus(entries) {
  if (entries.length === 0) return null;
  for (const s of ["delivered", "unconfirmed", "scheduled", "incart"])
    if (entries.some(e => e.status === s)) return s;
  return "paused";
}

// Subscriptions waiting in the cart, in the same shape as the server's schedule entries
function cartEntries(items, month) {
  return items.filter(i => i.deliveryType === "ritual").flatMap(i =>
    deliveryDays(i.frequency, i.startDate, month).map(date => ({
      date, subscriptionId: i.key, productId: i.productId, productName: i.name, unit: i.unit,
      qty: i.quantity, rate: i.price, status: "incart", billable: true,
      frequency: i.frequency, deliveryTime: i.deliveryTime,
    }))
  );
}

// "Pure Gir Cow Milk" does not fit in a calendar day, "Milk" does
const shortName = (name) => name.trim().split(/\s+/).pop();

function useSchedule(month) {
  const [result, setResult] = useState({ month: null, data: null, error: "" });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let current = true;
    api.getSchedule(month)
      .then(data => { if (current) setResult({ month, data, error: "" }); })
      .catch(err => { if (current) setResult({ month, data: null, error: err.message }); });
    return () => { current = false; };
  }, [month, version]);

  const reload  = useCallback(() => setVersion(v => v + 1), []);
  const loading = result.month !== month;
  return { data: loading ? null : result.data, error: loading ? "" : result.error, loading, reload };
}

/* ── Start a delivery ──────────────────────────────────── */
const canStartOn = (date) => date >= indiaDate(1) && date <= indiaDate(MAX_DAYS_AHEAD);

function AddDelivery({ formRef, subscriptions, ready, startDate, onStartDate, onAdded }) {
  const { products, cart, addPlanToCart } = useApp();
  const { showToast } = useToast();
  const [chosen, setChosen] = useState("");
  const [plan,   setPlan]   = useState("daily");
  const [time,   setTime]   = useState(DELIVERY_TIMES[0].key);
  const [qty,    setQty]    = useState(1);
  const [busy,   setBusy]   = useState(false);
  const [error,  setError]  = useState("");

  const inCart    = cart.filter(c => c.deliveryType === "ritual");
  const taken     = new Set([...subscriptions, ...inCart].map(s => s.productId));
  const available = products.filter(p => !taken.has(p.id));
  const product   = available.find(p => p.id === chosen) ?? available[0];
  const address   = useDeliveryAddress();

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await address.save();
      addPlanToCart(product.id, { quantity: qty, frequency: plan, startDate, deliveryTime: time });
      showToast(`${product.name} (${planOf(plan).name}) added to your cart. Check out to confirm it.`);
      setChosen("");
      setQty(1);
      setPlan("daily");
      onAdded(nextDelivery(plan, startDate));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form ref={formRef} className="sc-card sc-add-card" onSubmit={submit}>
      <h5 className="sc-add-title">Add a delivery</h5>
      {!ready ? <p className="sc-add-note">Loading…</p>
        : !product ? <p className="sc-add-note">All our products are already in your schedule or cart.</p>
        : (
        <>
          <label className="sc-add-field">
            Product
            <select value={product.id} onChange={e => setChosen(e.target.value)}>
              {available.map(p => <option key={p.id} value={p.id}>{p.name} ({rupees(p.price)} / {p.unit})</option>)}
            </select>
          </label>
          <label className="sc-add-field">
            Plan
            <select value={plan} onChange={e => setPlan(e.target.value)}>
              {PLANS.map(p => <option key={p.key} value={p.key}>{p.name} ({p.desc.toLowerCase()})</option>)}
            </select>
          </label>
          <div className="sc-add-row">
            <label className="sc-add-field">
              Quantity
              <input type="number" min="1" max="100" step="1" required value={qty}
                onChange={e => setQty(e.target.value === "" ? "" : Number(e.target.value))} />
            </label>
            <label className="sc-add-field">
              Start day
              <input type="date" required min={indiaDate(1)} max={indiaDate(MAX_DAYS_AHEAD)} value={startDate}
                onChange={e => onStartDate(e.target.value)} />
            </label>
          </div>
          <label className="sc-add-field">
            Delivery time
            <select value={time} onChange={e => setTime(e.target.value)}>
              {DELIVERY_TIMES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </label>
          <p className="sc-add-note">
            {startDate && <>First delivery: {formatDate(nextDelivery(plan, startDate))}, {timeOf(time).label}. </>}
            {rupees(product.price * (qty || 0))} per delivery before GST, added to your monthly bill. You can pause anytime.
          </p>
          <DeliveryAddress address={address} />
          {error && <p className="sc-add-error" role="alert">{error}</p>}
          <button type="submit" className="sc-btn-primary sc-add-btn" disabled={busy || !address.saved}>
            {busy ? "Adding…" : "Add to cart"}
          </button>
          <p className="sc-add-note">Need something just once? <Link to="/products">Order it from Products</Link>.</p>
        </>
      )}
    </form>
  );
}

/* ── Main Schedule ───────────────────────────────────────────── */
function Schedule() {
  const today = useMemo(indiaToday, []);
  const { loadUserData, cart, products } = useApp();
  const { showToast } = useToast();

  const [viewMonth,   setViewMonth]   = useState(today.getMonth());
  const [viewYear,    setViewYear]    = useState(today.getFullYear());
  const [selectedDay, setSelectedDay] = useState(today.getDate());
  const [saving,      setSaving]      = useState(null);
  const [startDate,   setStartDate]   = useState(() => indiaDate(1));
  const addRef = useRef(null);

  const { data, error, loading, reload } = useSchedule(monthKey(viewMonth, viewYear));

  const daysInMonth    = getDaysInMonth(viewMonth, viewYear);
  const firstDayOfWeek = getFirstDayOfWeek(viewMonth, viewYear);
  const isCurrentMonth = viewMonth === today.getMonth() && viewYear === today.getFullYear();

  /* Prev-month tail cells */
  const prevMonthTailDays = useMemo(() => {
    if (firstDayOfWeek === 0) return [];
    const pm = viewMonth === 0 ? 11 : viewMonth - 1;
    const py = viewMonth === 0 ? viewYear - 1 : viewYear;
    const dim = getDaysInMonth(pm, py);
    return Array.from({ length: firstDayOfWeek }, (_, i) => dim - firstDayOfWeek + 1 + i);
  }, [viewMonth, viewYear, firstDayOfWeek]);

  const prevMonth = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1); }
    else setViewMonth(m => m - 1);
    setSelectedDay(1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1); }
    else setViewMonth(m => m + 1);
    setSelectedDay(1);
  };

  const allDays = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  const byDate = useMemo(() => {
    const map = {};
    const waiting = cartEntries(cartTotals(cart, products).items, monthKey(viewMonth, viewYear));
    for (const e of [...(data?.entries ?? []), ...waiting]) (map[e.date] ??= []).push(e);
    // Earliest delivery first; ones without a chosen time come first
    for (const list of Object.values(map)) list.sort((a, b) => (a.deliveryTime ?? "").localeCompare(b.deliveryTime ?? ""));
    return map;
  }, [data, cart, products, viewMonth, viewYear]);
  const waitingCount = cart.filter(c => c.deliveryType === "ritual").length;
  const entriesOn = (day) => byDate[dateKey(day, viewMonth, viewYear)] ?? [];

  const allEntries     = data?.entries ?? [];
  const subscriptions  = data?.subscriptions ?? [];
  const statuses       = allDays.map(d => dayStatus(entriesOn(d)));
  const deliveredCount = statuses.filter(s => s === "delivered").length;
  const pausedCount    = statuses.filter(s => s === "paused").length;
  const plannedCount   = statuses.filter(s => s && s !== "paused" && s !== "incart").length;
  const cost      = (list) => list.reduce((sum, e) => sum + amountOf(e), 0);
  const soFar     = cost(allEntries.filter(e => e.date <= data.today));
  const projected = cost(allEntries);

  const entries    = entriesOn(selectedDay);
  const selStatus  = dayStatus(entries);
  const selDateStr = new Date(viewYear, viewMonth, selectedDay)
    .toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

  const selectedKey = dateKey(selectedDay, viewMonth, viewYear);
  const pickDay = (day) => {
    setSelectedDay(day);
    const date = dateKey(day, viewMonth, viewYear);
    if (canStartOn(date)) setStartDate(date);
  };
  const showAdded = (date) => {
    const [y, m, d] = date.split("-").map(Number);
    setViewYear(y);
    setViewMonth(m - 1);
    setSelectedDay(d);
    setStartDate(indiaDate(1));
  };

  const handleToggle = async (sub) => {
    const pausing = sub.status === "active";
    setSaving(sub.id);
    try {
      await (pausing ? api.pauseRitual(sub.id) : api.resumeRitual(sub.id));
      showToast(pausing ? `${sub.productName} paused.` : `${sub.productName} resumed.`);
      reload();
      loadUserData();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="sc-page">

      {/* ══ HEADER ══ */}
      <div className="sc-header">
        <div className="sc-header-text">
          <h2 className="sc-title">My Delivery Ritual</h2>
          <p className="sc-subtitle">
            Track your monthly dairy subscription and manage your delivery schedule with sacred precision.
          </p>
        </div>
        <div className="sc-header-actions">
          <Link to="/bills" className="sc-btn-primary">
            View Bills
          </Link>
        </div>
      </div>

      {waitingCount > 0 && (
        <div className="sc-cart-note">
          <span className="material-symbols-outlined" aria-hidden="true">shopping_cart</span>
          <p>
            <strong>{waitingCount} subscription{waitingCount > 1 ? "s" : ""} in your cart.</strong> Shown on the calendar as “In cart”. Deliveries start only after you check out.
          </p>
          <Link to="/cart" className="sc-btn-primary">Go to cart</Link>
        </div>
      )}

      {/* ══ BODY ══ */}
      <div className="sc-body">

        {/* ── LEFT 8/12 ── */}
        <div className="sc-left">

          {/* Calendar card */}
          <div className="sc-card sc-calendar-card">
            <div className="sc-cal-topbar">
              <div className="sc-cal-topbar-left">
                <h3 className="sc-month-label">{getMonthLabel(viewMonth, viewYear)}</h3>
                <div className="sc-nav-btns">
                  <button type="button" className="sc-nav-btn" onClick={prevMonth} aria-label="Previous month">
                    <span className="material-symbols-outlined">chevron_left</span>
                  </button>
                  <button type="button" className="sc-nav-btn" onClick={nextMonth} aria-label="Next month">
                    <span className="material-symbols-outlined">chevron_right</span>
                  </button>
                </div>
              </div>
              <div className="sc-legend">
                <span className="sc-legend-item sc-legend-delivered">Delivered</span>
                <span className="sc-legend-item sc-legend-paused">Paused</span>
                <span className="sc-legend-item sc-legend-scheduled">Scheduled</span>
                <span className="sc-legend-item sc-legend-unconfirmed">Not confirmed</span>
                <span className="sc-legend-item sc-legend-incart">In cart</span>
              </div>
            </div>

            <div className="sc-cal-grid">
              {/* Weekday headers */}
              {WEEKDAYS.map(w => (
                <div key={w} className="sc-weekday">{w}</div>
              ))}

              {/* Prev-month tail cells */}
              {prevMonthTailDays.map(d => (
                <div key={`prev-${d}`} className="sc-day sc-day-prev">
                  <span className="sc-day-num">{d}</span>
                </div>
              ))}

              {/* Current-month day buttons */}
              {allDays.map(day => {
                const status  = statuses[day - 1];
                const list    = entriesOn(day);
                const isToday = isCurrentMonth && day === today.getDate();
                const isSel   = day === selectedDay;
                return (
                  <button
                    key={day}
                    type="button"
                    className={[
                      "sc-day sc-day-btn",
                      isSel   ? "sc-day-selected" : "",
                      isToday ? "sc-day-today"    : "",
                    ].join(" ")}
                    onClick={() => pickDay(day)}
                  >
                    <span className={`sc-day-num${isSel ? " sc-day-num-sel" : ""}`}>{day}</span>
                    {status && <span className={`sc-dot sc-dot-${status}`} />}
                    {list.slice(0, 2).map(e => (
                      <span key={e.subscriptionId} className={`sc-chip sc-chip-${e.status}`}
                        title={`${e.qty} × ${e.productName}, ${timeOf(e.deliveryTime).label}, ${STATUS_LABEL[e.status]}`}>
                        <strong>{e.qty} × {shortName(e.productName)}</strong>
                        <span>{timeOf(e.deliveryTime).short}</span>
                      </span>
                    ))}
                    {list.length > 2 && <span className="sc-chip-more">+{list.length - 2} more</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Daily schedule table */}
          <div className="sc-table-card">
            <div className="sc-table-hdr">
              <h4 className="sc-table-title">Schedule for {selDateStr}</h4>
              {selStatus && (
                <span className={`sc-tbl-badge sc-tbl-badge-${selStatus}`}>{STATUS_LABEL[selStatus]}</span>
              )}
            </div>

            {entries.length === 0 ? (
              <div className="sc-empty">
                <span className="material-symbols-outlined sc-empty-icon">event_busy</span>
                <p>{loading ? "Loading your schedule…" : error ? `Could not load your schedule: ${error}` : "No delivery scheduled for this day."}</p>
                {error && <button type="button" className="sc-btn-outline" onClick={reload}>Try again</button>}
                {!loading && !error && canStartOn(selectedKey) && (
                  <button type="button" className="sc-btn-outline" onClick={() => {
                    setStartDate(selectedKey);
                    addRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                    addRef.current?.querySelector("select")?.focus({ preventScroll: true });
                  }}>Start a delivery from this day</button>
                )}
              </div>
            ) : (
              <div className="sc-table-wrap">
                <table className="sc-table">
                  <thead className="sc-thead">
                    <tr>
                      <th className="sc-th sc-th-left">Product</th>
                      <th className="sc-th sc-th-center">Qty</th>
                      <th className="sc-th sc-th-right">Rate</th>
                      <th className="sc-th sc-th-right">Amount</th>
                      <th className="sc-th sc-th-right">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map(e => (
                      <tr key={e.subscriptionId} className="sc-tr">
                        <td className="sc-td">
                          <div className="sc-product-cell">
                            {TABLE_IMGS[e.productId] && <img
                              src={TABLE_IMGS[e.productId]}
                              alt={e.productName}
                              className="sc-product-thumb"
                              onError={ev => { ev.target.style.display = "none"; }}
                            />}
                            <div>
                              <p className="sc-product-name">{e.productName}</p>
                              <p className="sc-product-sub">{e.unit} · {planOf(e.frequency).name}</p>
                              <p className="sc-product-time">{selDateStr}, {timeOf(e.deliveryTime).label}</p>
                            </div>
                          </div>
                        </td>
                        <td className="sc-td sc-td-center">{e.qty}</td>
                        <td className="sc-td sc-td-right">{rupees(e.rate)}</td>
                        <td className="sc-td sc-td-right sc-td-amount">{rupees(amountOf(e))}</td>
                        <td className="sc-td sc-td-right">
                          <span className={`sc-badge sc-badge-${e.status}`}>{STATUS_LABEL[e.status]}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* ── SIDEBAR 4/12 ── */}
        <div className="sc-sidebar">

          <AddDelivery
            formRef={addRef}
            subscriptions={subscriptions}
            ready={!!data}
            startDate={startDate}
            onStartDate={setStartDate}
            onAdded={showAdded}
          />

          {/* Monthly stats */}
          <div className="sc-card sc-stats-card">
            <h5 className="sc-stats-title">
              {getMonthLabel(viewMonth, viewYear).split(" ")[0]} Summary
            </h5>
            <div className="sc-stats-row">
              <span className="sc-stats-row-lbl">Days Delivered</span>
              <span className="sc-stats-row-val">{deliveredCount} / {plannedCount}</span>
            </div>
            <div className="sc-progress-track">
              <div
                className="sc-progress-fill"
                style={{ width: plannedCount ? `${(deliveredCount / plannedCount) * 100}%` : "0%" }}
              />
            </div>
            <div className="sc-stats-grid">
              <div>
                <p className="sc-stat-lbl">So far</p>
                <p className="sc-stat-val">{rupees(soFar)}</p>
              </div>
              <div>
                <p className="sc-stat-lbl">Projected</p>
                <p className="sc-stat-val">{rupees(projected)}</p>
              </div>
            </div>
            <p className="sc-stats-note">Estimates before GST. Your monthly bill has the final amount.</p>
          </div>

          {/* Pro Tip */}
          <div className="sc-card sc-tip-card">
            <span className="material-symbols-outlined sc-tip-icon" style={{ fontVariationSettings: "'FILL' 1" }}>
              lightbulb
            </span>
            <div>
              <h6 className="sc-tip-title">Pro Tip</h6>
              <p className="sc-tip-desc">
                Going away? Pause your deliveries here and resume them when you are back. You are not charged for paused days.
              </p>
            </div>
          </div>

          {/* Subscriptions */}
          <div className="sc-card sc-modified-card">
            <div className="sc-modified-top">
              <span className="material-symbols-outlined sc-modified-icon">edit_calendar</span>
              <h5 className="sc-modified-title">Your Rituals</h5>
            </div>
            {subscriptions.map(sub => (
              <div key={sub.id} className="sc-ritual-row">
                <div>
                  <p className="sc-product-name">{sub.productName}</p>
                  <p className="sc-product-sub">{sub.quantity} × {sub.unit} · {planOf(sub.frequency).name} · {timeOf(sub.deliveryTime).label}{sub.status === "paused" ? " · Paused" : ""}</p>
                </div>
                <button
                  type="button"
                  className="sc-btn-outline sc-ritual-btn"
                  disabled={saving !== null}
                  onClick={() => handleToggle(sub)}
                >
                  {sub.status === "paused" ? "Resume" : "Pause"}
                </button>
              </div>
            ))}
            <p className="sc-modified-desc">
              {loading ? "Loading…"
                : error ? "Unavailable right now."
                : subscriptions.length === 0 ? "You have no regular deliveries yet."
                : pausedCount > 0 ? `${pausedCount} paused day${pausedCount > 1 ? "s" : ""} this month.`
                : "Pausing starts today. Resuming restarts deliveries tomorrow."}
            </p>
          </div>
        </div>
      </div>

      {/* ══ FAB ══ */}
      <div className="sc-fab-wrap">
        <Link to="/products" className="sc-fab" aria-label="Add New Ritual">
          <span className="material-symbols-outlined" style={{ fontSize: 28 }}>add</span>
          <span className="sc-fab-tip">Add New Ritual</span>
        </Link>
      </div>
    </div>
  );
}

/* ── DayDetail (light reskin) ────────────────────────────────── */
function DayDetail() {
  const { day } = useParams();
  const today = indiaToday();
  const d     = Math.min(Math.max(Number(day) || today.getDate(), 1), getDaysInMonth(today.getMonth(), today.getFullYear()));
  const month = today.getMonth();
  const year  = today.getFullYear();
  const { data, error, loading } = useSchedule(monthKey(month, year));
  const entries = (data?.entries ?? []).filter(e => e.date === dateKey(d, month, year));

  return (
    <div className="sc-page">
      <Link to="/schedule" className="sc-back-link">
        <span className="material-symbols-outlined">arrow_back</span>
        Back to Schedule
      </Link>
      <h1 className="sc-title" style={{ marginTop: "1rem" }}>
        {new Date(year, month, d).toLocaleDateString("en-IN", {
          weekday: "long", day: "numeric", month: "long", year: "numeric",
        })}
      </h1>

      {entries.length === 0 ? (
        <div className="sc-card sc-empty" style={{ marginTop: "1.5rem" }}>
          <span className="material-symbols-outlined sc-empty-icon">event_busy</span>
          <p>{loading ? "Loading…" : error || "No deliveries scheduled for this day."}</p>
        </div>
      ) : entries.map(e => (
        <div key={e.subscriptionId} className="sc-card" style={{ marginTop: "1rem" }}>
          <strong>{e.productName}</strong>
          <p style={{ margin: "0.5rem 0", color: "#414846" }}>
            Qty: {e.qty} × {e.unit}&nbsp;·&nbsp;Rate: {rupees(e.rate)}&nbsp;·&nbsp;Total: {rupees(amountOf(e))}&nbsp;·&nbsp;{timeOf(e.deliveryTime).label}
          </p>
          <span className={`sc-badge sc-badge-${e.status}`}>{STATUS_LABEL[e.status]}</span>
        </div>
      ))}

      {entries.length > 0 && (
        <Link
          to="/bills"
          className="sc-btn-primary"
          style={{ marginTop: "1.5rem", display: "inline-flex" }}
        >
          View bills
        </Link>
      )}
    </div>
  );
}

export { DayDetail, Schedule };
