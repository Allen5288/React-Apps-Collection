// stats.js — the day summary figures for CafeOrderBoard, pure
// functions over the orders array. No React, no localStorage, so
// they are covered by the same node --test suite as the order
// rules in orders.js.
//
// The board holds one day's orders: there is no date filter here,
// because the case has no day rollover — same rule as dayTakings
// in orders.js, which also reads the whole board.
//
// REVENUE: the takings are the collected orders only. An order
// still on the board has not left the counter, so it does not
// count. A voided or cancelled order never counts either — it is
// removed from the board entirely (see voidOrder / cancelOrder in
// orders.js), so it cannot reach these functions at all. There is
// no "voided" status to filter on; the removal is the filter.
//
// MONEY: cents, as integers, like everything else in this case.
// Dollars appear only when a figure is shown on screen.
//
// BUSIEST HOUR: the UTC hour (0–23) of createdAt with the most
// orders placed. UTC, because createdAt is stored as a UTC ISO
// string; reading the local hour instead would make the answer
// depend on the device's timezone and untestable. Ties go to the
// earliest hour, so the answer is deterministic.
//
// TOP ITEM: the item with the most units ordered, counted across
// every order on the board (a voided order has left the board, so
// it never counts). Ties go to the item that appears first on the
// board, so the answer is deterministic.
import { STATUS_FLOW } from './orders.js';

// The day's revenue, in cents: the sum of collected orders only.
export function revenueCents(orders) {
  return orders
    .filter((order) => order.status === 'collected')
    .reduce((sum, order) => sum + order.total_cents, 0);
}

// How many orders sit in each status. Every status in the flow
// is always present, even at zero, so the screen can read any
// status without checking first. An order with a status outside
// the flow is ignored — the board never creates one, and a stray
// value must not invent a status on the summary.
export function countsByStatus(orders) {
  const counts = { new: 0, preparing: 0, ready: 0, collected: 0 };
  for (const order of orders) {
    if (STATUS_FLOW.includes(order.status)) {
      counts[order.status] += 1;
    }
  }
  return counts;
}

// The average number of items (units, not lines) per order.
// 0 when the board is empty. The exact value, not rounded —
// rounding is a display choice for the screen.
export function averageItemsPerOrder(orders) {
  if (orders.length === 0) return 0;
  const items = orders.reduce(
    (sum, order) =>
      sum + order.items.reduce((lineSum, line) => lineSum + line.qty, 0),
    0,
  );
  return items / orders.length;
}

// The busiest hour of the day: { hour, count }, or null when the
// board is empty. Ties go to the earliest hour.
export function busiestHour(orders) {
  if (orders.length === 0) return null;
  const perHour = new Array(24).fill(0);
  for (const order of orders) {
    perHour[new Date(order.createdAt).getUTCHours()] += 1;
  }
  let bestHour = 0;
  for (let hour = 1; hour < 24; hour += 1) {
    if (perHour[hour] > perHour[bestHour]) bestHour = hour;
  }
  return { hour: bestHour, count: perHour[bestHour] };
}

// The top-selling item: { name, qty }, or null when no items
// have been ordered. Counted by units across every order on the
// board. Ties go to the item that appears first on the board.
export function topSellingItem(orders) {
  const sold = new Map();
  for (const order of orders) {
    for (const line of order.items) {
      sold.set(line.name, (sold.get(line.name) || 0) + line.qty);
    }
  }
  let top = null;
  for (const [name, qty] of sold) {
    if (top === null || qty > top.qty) top = { name, qty };
  }
  return top;
}

// The whole day summary in one object, for the screen: every
// figure above, plus the total order count. One call, one render.
export function daySummary(orders) {
  return {
    totalOrders: orders.length,
    revenueCents: revenueCents(orders),
    countsByStatus: countsByStatus(orders),
    averageItemsPerOrder: averageItemsPerOrder(orders),
    busiestHour: busiestHour(orders),
    topSellingItem: topSellingItem(orders),
  };
}
