import { rupees } from "../lib/format";
import { Link, useNavigate } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { useToast } from "../context/ToastContext";
import { cartTotals } from "../lib/cartTotals";
import "./Cart.css";

/* ── Product images ─────────────────────────────────────────── */
const PRODUCT_IMGS = {
  milk:   "https://lh3.googleusercontent.com/aida-public/AB6AXuDUBwAsVrFtBz-ThjfsL4wBtlGs5nkhWQgbrGKAD4I09yAX3lMOPqVJotnKFNC4lR2cC7t6BJ-VhO-BKtcMtISnH6CDjA36vO224abotHkxliKJnqyOoeSmKJA3Jd7-9Zm_7uVAYA1vtjIe6ZBzTpwTi1bgxtOh7lFH2YMxaNHQjknJaxJYUF8FxoDwpmVJ1l60lfkN4R8Ae9o3wulP14SJseRIpXHgkh_15uf00nvdKYMVe9xPORLksOA3uPwRljhPrRDk5kWbBa-K",
  ghee:   "https://lh3.googleusercontent.com/aida-public/AB6AXuCiTmIEx28DBMRj6KXJ0fTF9ImOqxnUJJyBknqmNlhmc5sw8JRMpTjYS0AYkJU3bkMOiWIr78g54IIhA1MZc4GJn9tXMa_W88DN6khO_gwHSi9pXukLWE2xyI3qYh6aT-QOtZd4_1U_EHdTrbkjnYwS_mBeDGOAw2pszut3hlr1ausDueRYx4wQHWF3XvOUpgWrBizIr_5tZOLbTPrqSg079S8WEXp4dvgU9HJpHn5PUW5niqW0AuSnAOPw-P5Pz58MI8XRcc5u9QjJ",
  paneer: "https://lh3.googleusercontent.com/aida-public/AB6AXuAatjBp5DXyWvUZZ4BB_9zx4pERQNU1w3VjAvJuJDoLOdyY9IGaAGC921C5xATSHLlQyf7HnkQNWZVsBIiA2Sf-7HGvB8LEn0ohhFobBJ863tviw017miklgYNuulbmq4QpWg0XtFZiY8DzykMODS2yN56yIJDalRLaXk2qAQSuEK1d-zlangC9RaFhYpYwtaPr0Aw5jUw6RAc3w7OTanhzGTsGV5cCivK1sRS0Zhzu79GRYxzC1CMjlnUAJSyTxdE4ZMQQuiGH2Lk7",
  honey:  "https://lh3.googleusercontent.com/aida-public/AB6AXuBCNOyK7_HTwbAMW4DZ59PdwTo0dg8yTMKRp6go0eBbyTxKZI1VzMpAlAwAb754GeYn7jILXdnHAeNNBG9EJVhRHqQwNI9_tR8LnJ6_nxXjYLzsTyenjB0QUJIk9kyLZgB2sBFmTFCm6H3oxk3frSTOegnTlNJnM0NT6D6gCnqqQpR8u1vDkcuVRZSm-wINzvOmmxsGDRpflXVP68KqVKJJwicJJ36raXQKC3DbVtyr15CsuT59qHpmYvASsXhpiUFRla0_BZ0Qb5MS",
};

function imgKey(productId = "") {
  if (productId.includes("ghee"))   return "ghee";
  if (productId.includes("paneer")) return "paneer";
  if (productId.includes("honey"))  return "honey";
  return "milk";
}

/* ── Product Card ────────────────────────────────────────────── */
function CartProductCard({ item, onQtyChange, onRemove, deliveryType, onTypeChange }) {
  const img = PRODUCT_IMGS[imgKey(item.productId)];
  const lineTotal = item.price * item.quantity;
  return (
    <div className="ct-product-card">
      <div className="ct-product-thumb">
        <img
          src={img}
          alt={item.name}
          className="ct-product-thumb-img"
          onError={e => { e.target.style.display = "none"; }}
        />
      </div>
      <div className="ct-product-body">
        <div className="ct-product-header">
          <div>
            <h3 className="ct-product-name">{item.name}</h3>
            <p className="ct-product-sub">{item.subtitle}</p>
          </div>
          <button
            type="button"
            className="ct-delete-btn"
            onClick={() => onRemove(item.productId)}
            aria-label="Remove item"
          >
            <span className="material-symbols-outlined">delete</span>
          </button>
        </div>

        {/* ── Delivery type selector ── */}
        <div className="ct-delivery-seg" role="group" aria-label="Delivery type">
          <button
            type="button"
            className={`ct-delivery-opt${deliveryType === "ritual" ? " ct-delivery-opt-active" : ""}`}
            onClick={() => onTypeChange(item.productId, "ritual")}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>autorenew</span>
            Daily Ritual
          </button>
          <button
            type="button"
            className={`ct-delivery-opt${deliveryType === "today" ? " ct-delivery-opt-active" : ""}`}
            onClick={() => onTypeChange(item.productId, "today")}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>today</span>
            Just for Today
          </button>
        </div>

        {deliveryType === "ritual" && (
          <p className="ct-delivery-hint">
            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>info</span>
            Delivered every day — pause or cancel anytime from your schedule.
          </p>
        )}

        <div className="ct-product-footer">
          <div className="ct-qty-stepper">
            <button
              type="button"
              className="ct-qty-btn"
              onClick={() => onQtyChange(item.productId, item.quantity - 1)}
            >−</button>
            <span className="ct-qty-val">{String(item.quantity).padStart(2, "0")}</span>
            <button
              type="button"
              className="ct-qty-btn"
              onClick={() => onQtyChange(item.productId, item.quantity + 1)}
            >+</button>
          </div>
          <span className="ct-product-price">₹{lineTotal.toLocaleString("en-IN")}</span>
        </div>
      </div>
    </div>
  );
}

/* ── Main Cart Component ─────────────────────────────────────── */
function Cart() {
  const { cart, updateCartQty, setCartDeliveryType, removeFromCart, products } = useApp();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const { items, subtotal, gst, total, hasRitual } = cartTotals(cart, products);

  const handleRemove = (productId) => {
    removeFromCart(productId);
    showToast("Item removed from cart.", "info");
  };

  if (items.length === 0) {
    return (
      <div className="ct-page">
        <div className="ct-success-view">
          <h1 className="ct-success-title">Your cart is empty</h1>
          <p className="ct-success-desc">Add something from our farm to get started.</p>
          <div className="ct-success-btns">
            <Link to="/products" className="ct-btn-primary">Browse Products</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ct-page">

      {/* 2-column grid */}
      <div className="ct-grid">

        {/* ══ LEFT ══ */}
        <div className="ct-left">

          <h2 className="ct-section-title">Your Selected Rituals</h2>

          <div className="ct-products-list">
            {items.map(item => (
              <CartProductCard
                key={item.productId}
                item={{ ...item, subtitle: item.unit }}
                onQtyChange={updateCartQty}
                onRemove={handleRemove}
                deliveryType={item.deliveryType}
                onTypeChange={setCartDeliveryType}
              />
            ))}
          </div>
        </div>

        {/* ══ RIGHT — Summary ══ */}
        <aside className="ct-right">
          <div className="ct-summary-card">
            <h3 className="ct-summary-title">Summary</h3>

            <div className="ct-summary-rows">
              {items.map(item => (
                <div key={item.productId} className="ct-summary-row">
                  <span className="ct-summary-item-name">{item.name}</span>
                  <span className={`ct-summary-type-chip ${item.deliveryType === "ritual" ? "ct-type-ritual" : "ct-type-today"}`}>
                    {item.deliveryType === "ritual" ? "Daily" : "1×"}
                  </span>
                </div>
              ))}
              <div className="ct-summary-row">
                <span>Subtotal</span>
                <span>{rupees(subtotal)}</span>
              </div>
              <div className="ct-summary-row">
                <span>GST (5%)</span>
                <span>₹{gst.toLocaleString("en-IN")}</span>
              </div>
              <div className="ct-summary-row">
                <span>Delivery Fee</span>
                <span className="ct-free-tag">FREE</span>
              </div>
            </div>

            <div className="ct-summary-divider" />

            <div className="ct-summary-total">
              <span>Pay Now</span>
              <span>{rupees(total)}</span>
            </div>

            {hasRitual && <p className="ct-delivery-hint">Daily items are added to your monthly bill.</p>}

            <button type="button" className="ct-proceed-btn" onClick={() => navigate("/checkout")}>
              Proceed to Checkout
              <span className="material-symbols-outlined">arrow_forward</span>
            </button>

            <div className="ct-trust-badges">
              <div className="ct-trust-badge">
                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>verified_user</span>
                Safe &amp; Secure Payments
              </div>
              <div className="ct-trust-badge">
                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>eco</span>
                Eco-friendly Packaging Guaranteed
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

export { Cart };
