import { useState } from "react";
import { Navigate, useNavigate, useSearchParams, Link } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { api } from "../lib/api";
import { cartTotals } from "../lib/cartTotals";
import { rupees } from "../lib/format";

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (document.getElementById('razorpay-script')) { resolve(true); return; }
    const s = document.createElement('script');
    s.id  = 'razorpay-script';
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload  = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

// Opens the Razorpay popup; resolves with the signed payment response.
async function openRazorpay(orderData, user, description) {
  const loaded = await loadRazorpayScript();
  if (!loaded) throw new Error('Failed to load Razorpay. Check your internet connection.');
  return new Promise((resolve, reject) => {
    // Customers can retry inside the popup, so a failed attempt only counts once they close it
    let failure = null;
    const rzp = new window.Razorpay({
      key:         orderData.keyId || import.meta.env.VITE_RAZORPAY_KEY_ID,
      amount:      orderData.amount,
      currency:    orderData.currency,
      order_id:    orderData.orderId,
      name:        'Gir Rituals',
      description,
      prefill: {
        name:    `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim(),
        email:   user?.email ?? '',
        contact: user?.phone ?? '',
      },
      theme: { color: '#7B5233' },
      handler: (r) => resolve({
        razorpay_order_id:   r.razorpay_order_id,
        razorpay_payment_id: r.razorpay_payment_id,
        razorpay_signature:  r.razorpay_signature,
      }),
      modal: { ondismiss: () => reject(new Error(failure || 'Payment cancelled')) },
    });
    rzp.on('payment.failed', (resp) => { failure = resp.error?.description || 'Payment failed'; });
    rzp.open();
  });
}

function Payment() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, walletBalance, paymentMethods, bills, cart, products, clearCart, loadUserData } = useApp();

  const isCheckout = searchParams.get("checkout") === "1";
  const cartSummary = cartTotals(cart, products);
  const billId = searchParams.get("billId");
  const bill   = isCheckout ? null : bills.find((b) => b.id === billId);

  const [processing, setProcessing] = useState(false);
  const [error, setError]           = useState("");
  const [method, setMethod]         = useState(
    paymentMethods.find((m) => m.isDefault)?.id ?? "razorpay"
  );
  const [useWallet, setUseWallet] = useState(false);

  // Bill amounts already include GST; the server decides the final amount in both cases
  const gst           = isCheckout ? cartSummary.gst : 0;
  const subtotal      = isCheckout ? cartSummary.subtotal : (bill?.amount ?? 0);
  const walletApplied = useWallet ? Math.min(walletBalance, subtotal + gst) : 0;
  const netPayable    = Math.max(0, subtotal + gst - walletApplied);

  const checkoutReady = !isCheckout || (cart.length > 0 && products.length > 0);

  // The server prices the cart or bill, and only fulfils it once the payment is verified
  const handlePay = async () => {
    setError("");
    setProcessing(true);
    let paymentId = null;
    try {
      const items = cartSummary.items.map(({ productId, quantity, deliveryType, frequency, startDate, deliveryTime }) =>
        ({ productId, quantity, deliveryType, frequency, startDate, deliveryTime }));
      const started = isCheckout
        ? await api.startCheckout({ items, useWallet })
        : await api.startBillPayment({ billId, useWallet });
      if (!started.completed) {
        const response = await openRazorpay(started, user, isCheckout ? 'Order payment' : `Bill payment — ${bill.period}`);
        paymentId = response.razorpay_payment_id;
        const result = isCheckout
          ? await api.confirmCheckout(started.checkoutId, response)
          : await api.verifyPayment(response);
        if (result.credited) {
          setUseWallet(false);
          setError(`We received your ₹${result.amount}, but ${isCheckout ? 'your wallet balance changed before the order was confirmed' : 'the bill was already paid or your wallet balance changed'}. The money has been added to your wallet.`);
          loadUserData();
          return;
        }
      }
      navigate(`/payment/success?amount=${started.amountDue}&orderId=${started.checkoutId ?? started.paymentRef}`, { replace: true });
      if (isCheckout) clearCart();
      loadUserData();
    } catch (err) {
      setError(paymentId
        ? `Your payment went through (${paymentId}) but we could not confirm it yet. Please don't pay again — contact us with this reference.`
        : err.message);
    } finally {
      setProcessing(false);
    }
  };

  if (!isCheckout && (!bill || bill.status === "paid")) {
    return (
      <div style={{ maxWidth: 480, margin: "0 auto", padding: "2rem 1rem", minHeight: "100vh" }}>
        <h1 className="page-title">Payment</h1>
        <p style={{ marginBottom: "1rem" }}>{bill ? "This bill is already paid." : "Select a bill to pay."}</p>
        {error && <p style={{ color: "var(--error)", fontSize: "0.9rem", marginBottom: "1rem" }}>{error}</p>}
        <Link to="/bills" className="btn btn-primary">Go to Bills</Link>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 480, margin: "0 auto", padding: "2rem 1rem", minHeight: "100vh" }}>
      <h1 className="page-title">Payment</h1>

      <div className="card" style={{ marginBottom: "1rem" }}>
        <h3 style={{ marginBottom: "0.75rem" }}>{isCheckout ? "Order Summary" : `Bill — ${bill.period}`}</h3>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "0.4rem 0", borderBottom: "1px solid var(--border)" }}>
          <span>{isCheckout ? "Subtotal" : "Bill total (incl. GST)"}</span><span>{rupees(subtotal)}</span>
        </div>
        {isCheckout && (
          <div style={{ display: "flex", justifyContent: "space-between", padding: "0.4rem 0", borderBottom: "1px solid var(--border)", color: "var(--text-muted)", fontSize: "0.9rem" }}>
            <span>GST (5%)</span><span>{rupees(gst)}</span>
          </div>
        )}
        {walletApplied > 0 && (
          <div style={{ display: "flex", justifyContent: "space-between", padding: "0.4rem 0", borderBottom: "1px solid var(--border)", color: "var(--green-700)", fontSize: "0.9rem" }}>
            <span>Wallet credit applied</span><span>− {rupees(walletApplied)}</span>
          </div>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", padding: "0.5rem 0", fontWeight: 700, fontSize: "1.1rem" }}>
          <span>Net Payable</span><span>{rupees(netPayable)}</span>
        </div>
      </div>

      {walletBalance > 0 && (
        <div className="card" style={{ marginBottom: "1rem" }}>
          <label style={{ display: "flex", alignItems: "center", gap: "0.75rem", cursor: "pointer" }}>
            <input type="checkbox" checked={useWallet} onChange={(e) => setUseWallet(e.target.checked)} />
            <div>
              <strong>Use Wallet Balance</strong>
              <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", margin: 0 }}>Available: {rupees(walletBalance)}</p>
            </div>
          </label>
        </div>
      )}

      <div className="card" style={{ marginBottom: "1rem" }}>
        <h3 style={{ marginBottom: "0.75rem" }}>Payment Method</h3>
        {paymentMethods.map((pm) => (
          <label key={pm.id} style={{ display: "flex", alignItems: "center", gap: "0.5rem", padding: "0.5rem 0", cursor: "pointer" }}>
            <input type="radio" name="pay" value={pm.id} checked={method === pm.id} onChange={() => setMethod(pm.id)} />
            <span>{pm.label}</span>
            {pm.isDefault && <span className="badge badge-delivered" style={{ fontSize: "0.7rem" }}>Default</span>}
          </label>
        ))}
        <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", padding: "0.5rem 0", cursor: "pointer" }}>
          <input type="radio" name="pay" value="razorpay" checked={method === "razorpay"} onChange={() => setMethod("razorpay")} />
          <span>UPI / Cards / Net Banking (Razorpay)</span>
        </label>
      </div>

      {error && (
        <p style={{ color: "var(--error)", fontSize: "0.9rem", marginBottom: "1rem" }}>{error}</p>
      )}

      <button type="button" className="btn btn-primary" onClick={handlePay} disabled={processing || !checkoutReady} style={{ width: "100%" }}>
        {processing ? "Processing…" : netPayable === 0 ? (walletApplied > 0 ? "Pay from Wallet" : "Confirm") : `Pay ${rupees(netPayable)}`}
      </button>
      <Link to={isCheckout ? "/cart" : "/bills"} className="btn btn-ghost" style={{ display: "block", textAlign: "center", marginTop: "0.75rem" }}>Cancel</Link>
    </div>
  );
}

function PaymentSuccess() {
  const [searchParams] = useSearchParams();
  const amount  = searchParams.get("amount");
  const orderId = searchParams.get("orderId");
  if (!amount || !orderId) return <Navigate to="/orders" replace />;
  return (
    <div className="payment-success">
      <div className="check">✓</div>
      <h1>{Number(amount) > 0 ? "Payment Successful" : "Order Confirmed"}</h1>
      <p style={{ margin: "1rem 0", color: "var(--text-muted)" }}>
        {Number(amount) > 0 ? `${rupees(amount)} paid` : "Paid from your wallet or billed monthly"}<br />Reference: {orderId}
      </p>
      <p style={{ fontSize: "0.9rem", marginBottom: "2rem" }}>You can see the details in your orders, schedule and bills.</p>
      <Link to="/home" className="btn btn-primary" style={{ marginBottom: "0.5rem", maxWidth: 280 }}>Go to Home</Link>
      <Link to="/schedule" className="btn btn-secondary" style={{ maxWidth: 280 }}>View Schedule</Link>
    </div>
  );
}

function PaymentFailure() {
  const [searchParams] = useSearchParams();
  const amount = searchParams.get("amount");
  if (!amount) return <Navigate to="/bills" replace />;
  return (
    <div className="payment-failure">
      <div style={{ fontSize: "4rem" }}>✕</div>
      <h1>Payment Failed</h1>
      <p style={{ margin: "1rem 0" }}>Could not process {rupees(amount)}. Your cart is preserved.</p>
      <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginBottom: "1.5rem" }}>Please try again or use a different payment method.</p>
      <Link to="/bills" className="btn btn-primary" style={{ marginBottom: "0.5rem", maxWidth: 280 }}>Back to Bills</Link>
      <Link to="/checkout" className="btn btn-secondary" style={{ marginBottom: "0.5rem", maxWidth: 280 }}>Change Method</Link>
      <Link to="/contact" className="btn btn-ghost" style={{ maxWidth: 280 }}>Request Refund / Store Credit</Link>
    </div>
  );
}

export { Payment, PaymentFailure, PaymentSuccess };
