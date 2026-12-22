import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext";
import { useToast } from "../context/ToastContext";
import { formatDate, indiaDate, rupees } from "../lib/format";
import { DELIVERY_TIMES, MAX_DAYS_AHEAD, PLANS, nextDelivery, planOf, startFrom, timeOf } from "../lib/plans";
import { DeliveryAddress, useDeliveryAddress } from "./DeliveryAddress";
import "./SubscribePlans.css";

/**
 * Popup to choose a subscription plan for one product and put it in the cart.
 * line is the cart line being changed, if any.
 */
function SubscribePlans({ product, initialQty = 1, line, onClose }) {
  const { addPlanToCart, rituals } = useApp();
  const { showToast } = useToast();
  const [plan,  setPlan]  = useState(line?.frequency ?? "daily");
  const [qty,   setQty]   = useState(line?.quantity ?? initialQty);
  const [start, setStart] = useState(() => startFrom(line?.startDate));
  const [time,  setTime]  = useState(line?.deliveryTime ?? DELIVERY_TIMES[0].key);
  const [busy,  setBusy]  = useState(false);
  const [error, setError] = useState("");
  const address = useDeliveryAddress();

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async (e) => {
    e.preventDefault();
    if (rituals.some(r => r.productId === product.id)) {
      setError(`You already have a subscription for ${product.name}. You can pause it in My Schedule.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await address.save();
      addPlanToCart(product.id, { quantity: qty, frequency: plan, startDate: start, deliveryTime: time }, line?.key);
      showToast(`${product.name} (${planOf(plan).name}) added to your cart. Check out to confirm it.`);
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const perDelivery = product.price * (qty || 0);

  return (
    <div className="modal-overlay sp-overlay" onClick={onClose}>
      <form className="modal-sheet sp-sheet" role="dialog" aria-modal="true" aria-labelledby="sp-title"
        onClick={e => e.stopPropagation()} onSubmit={submit}>
        <div className="sp-head">
          <h3 id="sp-title">Choose your plan</h3>
          <button type="button" className="sp-close" onClick={onClose} aria-label="Close">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
        <p className="sp-note">{product.name} · {rupees(product.price)} / {product.unit}</p>

        <fieldset className="sp-plans">
          <legend className="sp-legend">Subscription plan</legend>
          {PLANS.map((p, i) => (
            <label key={p.key} className={`sp-plan${plan === p.key ? " sp-plan-on" : ""}`}>
              <input type="radio" name="plan" value={p.key} checked={plan === p.key} autoFocus={i === 0}
                onChange={() => setPlan(p.key)} />
              <span className="sp-plan-text">
                <strong>{p.name}</strong>
                <span>{p.desc}</span>
              </span>
              <span className="sp-plan-price">about {rupees(perDelivery * p.perMonth)}<span> / month</span></span>
            </label>
          ))}
        </fieldset>

        <div className="sp-row">
          <label className="sp-field">
            Quantity per delivery
            <input type="number" min="1" max="100" step="1" required value={qty}
              onChange={e => setQty(e.target.value === "" ? "" : Number(e.target.value))} />
          </label>
          <label className="sp-field">
            Start day
            <input type="date" required min={indiaDate(1)} max={indiaDate(MAX_DAYS_AHEAD)} value={start}
              onChange={e => setStart(e.target.value)} />
          </label>
        </div>

        <label className="sp-field">
          Delivery time
          <select value={time} onChange={e => setTime(e.target.value)}>
            {DELIVERY_TIMES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        </label>

        <p className="sp-note">
          {start && <>First delivery: <strong>{formatDate(nextDelivery(plan, start), { weekday: "short", day: "numeric", month: "short" })}, {timeOf(time).label}</strong>. </>}
          {rupees(perDelivery)} per delivery before GST, added to your monthly bill. You can pause anytime.
        </p>
        <DeliveryAddress address={address} />
        {error && <p className="sp-error" role="alert">{error}</p>}

        <div className="sp-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !address.saved}>
            {busy ? "Adding…" : line?.deliveryType === "ritual" ? "Update plan" : "Subscribe"}
          </button>
        </div>
      </form>
    </div>
  );
}

export { SubscribePlans };
