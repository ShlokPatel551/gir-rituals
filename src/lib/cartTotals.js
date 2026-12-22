import { startFrom } from "./plans";

const GST_RATE = 0.05; // keep in sync with server/lib/checkout.js (the server's total is what is charged)

// A product can be in the cart twice: once as a one-time item and once as a subscription
export const cartKey = (c) => `${c.productId}:${c.deliveryType ?? "today"}`;

// One-time items are paid at checkout; subscriptions ("ritual") are billed monthly.
export function cartTotals(cart, products) {
  const items = cart.map(c => {
    const p = products.find(x => x.id === c.productId);
    return {
      key: cartKey(c), productId: c.productId, quantity: c.quantity, deliveryType: c.deliveryType ?? "today",
      name: p?.name ?? c.productId, unit: p?.unit ?? "", price: p?.price ?? 0,
      ...(c.deliveryType === "ritual" && {
        frequency: c.frequency ?? "daily", startDate: startFrom(c.startDate), deliveryTime: c.deliveryTime ?? "6-7",
      }),
    };
  });
  const subtotal = items
    .filter(i => i.deliveryType === "today")
    .reduce((s, i) => s + i.price * i.quantity, 0);
  const gst = Math.round(subtotal * GST_RATE);
  return { items, subtotal, gst, total: subtotal + gst, hasRitual: items.some(i => i.deliveryType === "ritual") };
}
