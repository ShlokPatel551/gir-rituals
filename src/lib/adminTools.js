import { rupees } from "./format";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Things that need the team's attention, from the dashboard figures. Used by the dashboard and the bell. */
export function adminAlerts(stats, role) {
  if (!stats) return [];
  const { overdue, ordersToDeliver, deliveriesToday, unreadMessages } = stats;
  return [
    overdue.count > 0 && {
      id: "overdue", roles: ["owner", "accountant"], tone: "red", icon: "warning", path: "/admin/billing", cta: "Open",
      title: plural(overdue.count, "overdue bill"), text: `${rupees(overdue.amount)} not collected yet`, count: overdue.count,
    },
    ordersToDeliver > 0 && {
      id: "orders", roles: ["owner", "manager"], tone: "amber", icon: "shopping_cart", path: "/admin/orders", cta: "Open",
      title: `${plural(ordersToDeliver, "order")} to deliver`, text: "One-time orders not marked delivered", count: ordersToDeliver,
    },
    deliveriesToday.pending > 0 && {
      id: "deliveries", roles: ["owner", "manager"], tone: "amber", icon: "local_shipping", path: "/admin/deliveries", cta: "Open",
      title: `${deliveriesToday.pending} daily ${deliveriesToday.pending === 1 ? "delivery" : "deliveries"} not confirmed`,
      text: "Mark today's route as you deliver", count: deliveriesToday.pending,
    },
    unreadMessages > 0 && {
      id: "messages", roles: ["owner", "manager"], tone: "amber", icon: "chat", path: "/admin/comms", cta: "Reply",
      title: plural(unreadMessages, "unread message"), text: "From customers", count: unreadMessages,
    },
  ].filter(a => a && a.roles.includes(role));
}

/** WhatsApp chat link for a customer's phone number, or null if there isn't a usable one. */
export function whatsappLink(phone, text = "") {
  const digits = String(phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length < 10) return null;
  const number = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/** Download rows (an array of arrays, header first) as a CSV file that opens in Excel. */
export function downloadCsv(filename, rows) {
  const cell = (value) => {
    let s = String(value ?? "");
    if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d\s.-]+$/.test(s)) s = `'${s}`; // stop Excel running it as a formula
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
