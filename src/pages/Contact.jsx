import { useState } from "react";
import { api } from "../lib/api";
import { useApp } from "../context/AppContext";
import { useToast } from "../context/ToastContext";
const CONTACTS = [
  { label: "WhatsApp", icon: "\u{1F4AC}", href: "https://wa.me/919876543210?text=Hello%20Gir%20Rituals" },
  { label: "Instagram", icon: "\u{1F4F7}", href: "https://instagram.com" },
  { label: "Email", icon: "\u2709\uFE0F", href: "mailto:hello@girrituals.com" },
  { label: "Phone", icon: "\u{1F4DE}", href: "tel:+919876543210" }
];
const SUBJECTS = [
  "General Inquiry",
  "Delivery Issue",
  "Billing / Payment",
  "Refund Request",
  "Subscription Change",
  "Product Quality",
  "Other"
];
function Contact() {
  const { showToast } = useToast();
  const { user } = useApp();
  const [form, setForm] = useState({ subject: SUBJECTS[0], message: "" });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.message.trim()) {
      showToast("Please enter a message.", "error");
      return;
    }
    setSubmitting(true);
    try {
      await api.sendSupportMessage(form.subject, form.message);
      setSubmitted(true);
      showToast("Message sent!");
    } catch (err) {
      showToast(err.message || "Could not send your message.", "error");
    } finally {
      setSubmitting(false);
    }
  };
  return <div>
      <h1 className="page-title">Contact Us</h1>
      <p style={{ color: "var(--text-muted)", marginBottom: "1.5rem" }}>
        We're here for orders, delivery issues, billing queries, and refunds.
      </p>

      {
    /* Quick contact channels */
  }
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "0.5rem", marginBottom: "1.5rem" }}>
        {CONTACTS.map((c) => <a
    key={c.label}
    href={c.href}
    target="_blank"
    rel="noreferrer"
    className="card"
    style={{ display: "flex", alignItems: "center", gap: "0.75rem", textDecoration: "none" }}
  >
            <span style={{ fontSize: "1.375rem" }}>{c.icon}</span>
            <strong style={{ fontSize: "0.9rem" }}>{c.label}</strong>
          </a>)}
      </div>

      {
    /* Full contact form */
  }
      <div className="card" style={{ marginBottom: "1rem" }}>
        <h3 style={{ marginBottom: "1rem" }}>Send a Message</h3>

        {submitted ? <div style={{ textAlign: "center", padding: "1.5rem 0" }}>
            <div style={{ fontSize: "2.5rem", marginBottom: "0.75rem" }}>✅</div>
            <strong>Message Sent!</strong>
            <p style={{ color: "var(--text-muted)", marginTop: "0.5rem", fontSize: "0.9rem" }}>
              Our reply will appear in your notifications. Thank you!
            </p>
            <button
    type="button"
    className="btn btn-secondary"
    style={{ marginTop: "1rem" }}
    onClick={() => {
      setSubmitted(false);
      setForm({ subject: SUBJECTS[0], message: "" });
    }}
  >
              Send Another
            </button>
          </div> : <form onSubmit={handleSubmit}>
            <p style={{ color: "var(--text-muted)", fontSize: "0.9rem" }}>
              Sending as {user.firstName} {user.lastName} ({user.email})
            </p>
            <div className="form-group" style={{ marginTop: "0.75rem" }}>
              <label htmlFor="subject">Subject</label>
              <select id="subject" name="subject" value={form.subject} onChange={handleChange}>
                {SUBJECTS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="message">Message *</label>
              <textarea
    id="message"
    name="message"
    rows={5}
    maxLength={1900}
    placeholder="Describe your issue or question in detail..."
    value={form.message}
    onChange={handleChange}
    required
    style={{ resize: "vertical" }}
  />
            </div>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "Sending\u2026" : "Send Message"}
            </button>
          </form>}
      </div>

      {
    /* Business hours */
  }
      <div className="card">
        <h3>Business Hours</h3>
        <div style={{ marginTop: "0.5rem", display: "flex", flexDirection: "column", gap: "0.25rem" }}>
          <p>📅 Monday – Saturday: 6:00 AM – 8:00 PM</p>
          <p>📅 Sunday: 7:00 AM – 12:00 PM</p>
          <p style={{ marginTop: "0.25rem", fontSize: "0.85rem", color: "var(--text-muted)" }}>
            📍 Gir Somnath, Gujarat — 362135
          </p>
        </div>
      </div>
    </div>;
}
export {
  Contact
};
