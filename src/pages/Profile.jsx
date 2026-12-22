import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useApp } from "../context/AppContext";
import { useToast } from "../context/ToastContext";
function Profile() {
  const { user, logout } = useApp();
  const navigate = useNavigate();
  const handleLogout = () => {
    if (window.confirm("Are you sure you want to logout?")) {
      logout();
      navigate("/login");
    }
  };
  return <div>
      <h1 className="page-title">Profile</h1>
      <div className="card" style={{ textAlign: "center", marginBottom: "1.5rem" }}>
        <div style={{ width: 72, height: 72, borderRadius: "50%", background: "var(--green-600)", color: "white", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1.5rem", fontWeight: 700, margin: "0 auto 0.75rem" }}>
          {user?.firstName?.[0] ?? "?"}{user?.lastName?.[0] ?? ""}
        </div>
        <strong>{user.firstName} {user.lastName}</strong>
        <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>Client ID: {user.clientId}</p>
      </div>

      <Link to="/profile/settings" className="card" style={{ display: "block", marginBottom: "0.75rem" }}>Account Settings →</Link>
      <Link to="/profile/feedback" className="card" style={{ display: "block", marginBottom: "0.75rem" }}>Ritual Experience (Feedback) →</Link>
      <button type="button" className="btn btn-danger" style={{ width: "100%" }} onClick={handleLogout}>Logout</button>
    </div>;
}
function PersonalInfoForm({ user, onSave }) {
  const [form, setForm] = useState({ firstName: user.firstName ?? "", lastName: user.lastName ?? "", phone: user.phone ?? "" });
  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));
  return <form className="card" style={{ marginBottom: "1rem" }} onSubmit={(e) => { e.preventDefault(); onSave(form, "Personal info saved."); }}>
      <h3>Personal Info</h3>
      <div className="form-group"><label>First name</label><input aria-label="First name" required value={form.firstName} onChange={set("firstName")} /></div>
      <div className="form-group"><label>Last name</label><input aria-label="Last name" required value={form.lastName} onChange={set("lastName")} /></div>
      <div className="form-group"><label>Email (cannot be changed)</label><input aria-label="Email" value={user.email ?? ""} readOnly /></div>
      <div className="form-group"><label>Phone</label><input aria-label="Phone" type="tel" required value={form.phone} onChange={set("phone")} /></div>
      <button type="submit" className="btn btn-primary">Save Changes</button>
    </form>;
}
function AddressForm({ title, field, address, onSave }) {
  const [form, setForm] = useState({ street: "", city: "", state: "", pinCode: "", ...address });
  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));
  return <form className="card" style={{ marginBottom: "1rem" }} onSubmit={(e) => { e.preventDefault(); onSave({ [field]: form }, `${title} saved.`); }}>
      <h3>{title}</h3>
      <div className="form-group"><label>Street</label><input aria-label="Street" required value={form.street} onChange={set("street")} /></div>
      <div className="form-group"><label>City</label><input aria-label="City" required value={form.city} onChange={set("city")} /></div>
      <div className="form-group"><label>State</label><input aria-label="State" required value={form.state} onChange={set("state")} /></div>
      <div className="form-group"><label>PIN Code</label><input aria-label="PIN Code" required inputMode="numeric" pattern="[0-9]{6}" title="6 digits" value={form.pinCode} onChange={set("pinCode")} /></div>
      <button type="submit" className="btn btn-secondary">Save {title}</button>
    </form>;
}
function AccountSettings() {
  const { user, updateProfile, paymentMethods, addPaymentMethod, removePaymentMethod, setDefaultPaymentMethod } = useApp();
  const { showToast } = useToast();
  const handleSave = async (changes, message) => {
    try {
      await updateProfile(changes);
      showToast(message);
    } catch (err) {
      showToast(err.message || "Could not save. Please try again.", "error");
    }
  };
  const navigate = useNavigate();
  const location = useLocation();
  const successMessage = location.state?.message;
  const [currentPass, setCurrentPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [passError, setPassError] = useState("");
  const [showAddMethod, setShowAddMethod] = useState(false);
  const [newMethodType, setNewMethodType] = useState("upi");
  const [newMethodLabel, setNewMethodLabel] = useState("");
  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPassError("");
    if (newPass.length < 8 || !/\d/.test(newPass) || !/[^A-Za-z0-9]/.test(newPass)) {
      setPassError("New password needs 8+ chars, a number, and a special character");
      return;
    }
    if (newPass !== confirmPass) {
      setPassError("New passwords do not match");
      return;
    }
    try {
      await api.changePassword(currentPass, newPass);
      setCurrentPass(""); setNewPass(""); setConfirmPass("");
      navigate("/profile/settings", { state: { message: "Password updated successfully." } });
    } catch (err) {
      setPassError(err.message || "Failed to change password");
    }
  };
  const handleAddMethod = () => {
    if (!newMethodLabel.trim()) return;
    addPaymentMethod({ type: newMethodType, label: newMethodLabel.trim(), isDefault: false });
    setNewMethodLabel("");
    setShowAddMethod(false);
  };
  return <div>
      <Link to="/profile" className="btn btn-ghost" style={{ marginBottom: "1rem", display: "inline-block" }}>← Profile</Link>
      <h1 className="page-title">Account Settings</h1>
      {successMessage && <p className="card" style={{ marginBottom: "1rem", fontSize: "0.9rem", color: "var(--md-primary)" }}>
          {successMessage}
        </p>}

      {/* The keys refill the forms once the saved details have loaded */}
      <PersonalInfoForm key={`${user.clientId}${user.phone}${user.lastName}`} user={user} onSave={handleSave} />

      <div className="card" style={{ marginBottom: "1rem" }}>
        <h3>Change Password</h3>
        <form onSubmit={handleChangePassword}>
          {passError && <p style={{ color: "var(--md-error)", fontSize: "0.9rem", marginBottom: "0.75rem" }}>{passError}</p>}
          <div className="form-group"><label>Current password</label><input aria-label="Current password" type="password" required value={currentPass} onChange={(e) => setCurrentPass(e.target.value)} /></div>
          <div className="form-group"><label>New password</label><input aria-label="New password" type="password" required value={newPass} onChange={(e) => setNewPass(e.target.value)} /></div>
          <div className="form-group"><label>Confirm new password</label><input aria-label="Confirm new password" type="password" required value={confirmPass} onChange={(e) => setConfirmPass(e.target.value)} /></div>
          <button type="submit" className="btn btn-secondary">Update Password</button>
        </form>
      </div>

      <AddressForm key={`b${JSON.stringify(user.billingAddress)}`} title="Billing Address" field="billingAddress" address={user.billingAddress} onSave={handleSave} />
      <AddressForm key={`d${JSON.stringify(user.deliveryAddress)}`} title="Delivery Address" field="deliveryAddress" address={user.deliveryAddress} onSave={handleSave} />

      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
          <h3 style={{ margin: 0 }}>Payment Methods</h3>
          <button type="button" className="btn btn-secondary" style={{ fontSize: "0.85rem" }} onClick={() => setShowAddMethod((v) => !v)}>
            + Add
          </button>
        </div>

        {paymentMethods.map((pm) => <div key={pm.id} style={{ display: "flex", alignItems: "center", gap: "0.5rem", padding: "0.5rem 0", borderBottom: "1px solid var(--border)" }}>
            <span style={{ flex: 1 }}>
              {pm.type === "upi" ? "\u{1F4F2}" : pm.type === "card" ? "\u{1F4B3}" : "\u{1F3E6}"} {pm.label}
            </span>
            {pm.isDefault && <span className="badge badge-delivered" style={{ fontSize: "0.7rem" }}>Default</span>}
            {!pm.isDefault && <button type="button" style={{ fontSize: "0.75rem", background: "none", color: "var(--green-700)", border: "none", cursor: "pointer" }} onClick={() => setDefaultPaymentMethod(pm.id)}>
                Set Default
              </button>}
            <button type="button" style={{ fontSize: "0.75rem", background: "none", color: "#ef4444", border: "none", cursor: "pointer" }} onClick={() => removePaymentMethod(pm.id)}>
              Remove
            </button>
          </div>)}

        {showAddMethod && <div style={{ marginTop: "1rem", padding: "0.75rem", background: "var(--green-50)", borderRadius: 8 }}>
            <div className="form-group">
              <label>Type</label>
              <select aria-label="Type" value={newMethodType} onChange={(e) => setNewMethodType(e.target.value)}>
                <option value="upi">UPI</option>
                <option value="card">Credit / Debit Card</option>
                <option value="netbanking">Net Banking</option>
              </select>
            </div>
            <div className="form-group">
              <label>{newMethodType === "upi" ? "UPI ID" : newMethodType === "card" ? "Card number (last 4)" : "Bank name"}</label>
              <input value={newMethodLabel} onChange={(e) => setNewMethodLabel(e.target.value)} placeholder={newMethodType === "upi" ? "yourname@upi" : ""} />
            </div>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button type="button" className="btn btn-primary" onClick={handleAddMethod}>Save</button>
              <button type="button" className="btn btn-ghost" onClick={() => setShowAddMethod(false)}>Cancel</button>
            </div>
          </div>}
      </div>
    </div>;
}
function Feedback() {
  const [rating, setRating] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const { showToast } = useToast();
  const handleSubmit = async () => {
    if (!rating) { showToast("Please choose a star rating.", "error"); return; }
    setSending(true);
    try {
      await api.sendSupportMessage("Feedback", `${rating}/5 stars. ${comment.trim()}`.trim());
      setSubmitted(true);
    } catch (err) {
      showToast(err.message || "Could not send your feedback.", "error");
    } finally {
      setSending(false);
    }
  };
  if (submitted) {
    return <div className="empty-state">
        <div className="emoji">🙏</div>
        <h2>Thank you!</h2>
        <p>Your feedback helps us improve your ritual.</p>
        <Link to="/profile" className="btn btn-primary" style={{ marginTop: "1rem", display: "inline-block" }}>Back to Profile</Link>
      </div>;
  }
  return <div>
      <Link to="/profile" className="btn btn-ghost" style={{ marginBottom: "1rem", display: "inline-block" }}>← Profile</Link>
      <h1 className="page-title">Ritual Experience</h1>
      <div className="card">
        <p style={{ marginBottom: "0.75rem" }}>Rate your experience</p>
        <div style={{ display: "flex", gap: "0.25rem", marginBottom: "1rem" }}>
          {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${n} star${n > 1 ? "s" : ""}`} aria-pressed={n <= rating} onClick={() => setRating(n)} style={{ background: "none", fontSize: "1.5rem" }}>{n <= rating ? "\u2605" : "\u2606"}</button>)}
        </div>
        <textarea rows={4} maxLength={1900} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Tell us more…" style={{ width: "100%", padding: "0.75rem", borderRadius: 8, border: "1px solid var(--border)" }} />
        <button type="button" className="btn btn-primary" style={{ marginTop: "1rem" }} disabled={sending} onClick={handleSubmit}>{sending ? "Sending…" : "Submit"}</button>
      </div>
    </div>;
}
export {
  AccountSettings,
  Feedback,
  Profile
};
