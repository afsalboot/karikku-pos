const time = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
// What staff call an order that is not paid yet.
export const orderName = (order) =>
  order.tokenNumber ? `Token ${order.tokenNumber}` : order.customer?.name || `Order from ${time.format(new Date(order.createdAt))}`;
