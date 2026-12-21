const GST_RATE = 0.05; // keep in sync with server/lib/checkout.js (the server's total is what is charged)

// One-time items are paid at checkout; daily rituals are billed monthly.
export function cartTotals(cart, products) {
  const items = cart.map(c => {
    const p = products.find(x => x.id === c.productId);
    return {
      productId: c.productId, quantity: c.quantity, deliveryType: c.deliveryType ?? "today",
      name: p?.name ?? c.productId, unit: p?.unit ?? "", price: p?.price ?? 0,
    };
  });
  const subtotal = items
    .filter(i => i.deliveryType === "today")
    .reduce((s, i) => s + i.price * i.quantity, 0);
  const gst = Math.round(subtotal * GST_RATE);
  return { items, subtotal, gst, total: subtotal + gst, hasRitual: items.some(i => i.deliveryType === "ritual") };
}
