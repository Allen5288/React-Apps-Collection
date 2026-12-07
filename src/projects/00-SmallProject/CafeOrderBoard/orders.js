// orders.js — the order rules for CafeOrderBoard, with no UI and
// no network. Kept pure (plain functions, no React) so the rules
// can be tested with node --test and reused by any front end — the
// same shape as the SalonBooking case in this repo, so the two
// cases can be compared side by side.
//
// An order is { id, items, total_cents, status, createdAt }. Each
// line is a snapshot of the menu at order time — { menuId, name,
// price_cents, qty } — so a later menu change never rewrites what
// a customer was charged. Money is in CENTS everywhere (see
// menu.js); totals are integer sums, never float maths.
//
// The status flow is one way: new -> preparing -> ready ->
// collected. Collected is terminal: the order has left the counter
// and can no longer move or be cancelled. A cancelled order is
// removed from the list (there is no "cancelled" status to show on
// the board), and only a new or preparing order can be cancelled —
// once an order is ready, the food is made and the sale stands.
//
// An order can be EDITED (its items changed) only while it is new
// or preparing — once it is ready the food is already made. A
// ready order can be VOIDED instead: the staff write it off (made
// wrong, customer walked away) and it leaves the board. A void is
// the deliberate write-off path; a cancel is the customer changing
// their mind before the food is made. A collected order can
// neither be edited nor voided — the money is taken.
//
// The kitchen view shows only the orders the kitchen still has
// to act on: preparing (oldest first, so the longest-waiting
// order is cooked next) then ready (waiting at the pass).
//
// Every failure returns a named reason, not a thrown error, so the
// UI can show the right message for each one instead of a generic
// "something went wrong". The order list is treated as immutable:
// a new array is returned, the old one is untouched, so React state
// updates stay predictable.
import { getMenuItem } from './menu.js';

export const STATUS_FLOW = ['new', 'preparing', 'ready', 'collected'];

// Formats a cents amount for the screen only — the only place
// dollars appear. The stored value stays in cents.
export function formatPriceCents(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

// The total of an order, in cents, from its lines. Recomputed from
// the lines rather than trusting a stored total, so the two can
// never disagree.
export function orderTotal(order) {
  return order.items.reduce((sum, line) => sum + line.price_cents * line.qty, 0);
}

function validateItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, reason: 'empty-order' };
  }
  for (const item of items) {
    if (!item || !getMenuItem(item.menuId)) {
      return { ok: false, reason: 'unknown-menu-item' };
    }
    if (!Number.isInteger(item.qty) || item.qty <= 0) {
      return { ok: false, reason: 'invalid-qty' };
    }
  }
  return { ok: true };
}

// Creates the order (with an id) when valid, otherwise returns the
// validation failure unchanged — the caller checks `ok` and never
// has to catch. Lines are snapshots of the menu at order time.
export function createOrder({ items }, orders) {
  const validation = validateItems(items);
  if (!validation.ok) return validation;
  const nextId = orders.reduce((max, order) => Math.max(max, order.id), 0) + 1;
  const orderLines = items.map((item) => {
    const menuItem = getMenuItem(item.menuId);
    return {
      menuId: menuItem.id,
      name: menuItem.name,
      price_cents: menuItem.price_cents,
      qty: item.qty,
    };
  });
  const order = {
    id: nextId,
    items: orderLines,
    total_cents: orderLines.reduce((sum, line) => sum + line.price_cents * line.qty, 0),
    status: 'new',
    createdAt: new Date().toISOString(),
  };
  return { ok: true, order, orders: [...orders, order] };
}

// Moves an order one step along the flow: new -> preparing ->
// ready -> collected. Collected is terminal, so advancing it is a
// named failure rather than a silent no-op.
export function advanceOrder(orderId, orders) {
  const found = orders.find((order) => order.id === orderId);
  if (!found) return { ok: false, reason: 'order-not-found' };
  const currentIndex = STATUS_FLOW.indexOf(found.status);
  if (currentIndex === STATUS_FLOW.length - 1) {
    return { ok: false, reason: 'already-collected' };
  }
  const updated = { ...found, status: STATUS_FLOW[currentIndex + 1] };
  return {
    ok: true,
    order: updated,
    orders: orders.map((order) => (order.id === orderId ? updated : order)),
  };
}

// Cancelling removes the order from the board. Only a new or
// preparing order can be cancelled — once it is ready the food is
// made, and once collected it has left the counter.
export function cancelOrder(orderId, orders) {
  const found = orders.find((order) => order.id === orderId);
  if (!found) return { ok: false, reason: 'order-not-found' };
  if (found.status !== 'new' && found.status !== 'preparing') {
    return { ok: false, reason: 'cannot-cancel' };
  }
  return { ok: true, orders: orders.filter((order) => order.id !== orderId) };
}

// Replaces an order's items with a new set — the customer adds a
// flat white, drops the banana bread, changes a quantity. Only a
// new or preparing order can be edited: once it is ready the food
// is already made, and once collected it has left the counter. The
// new lines are snapshots of the menu at edit time (same rule as
// createOrder), the total is recomputed from them, and the id,
// status and createdAt stay exactly as they were — an edit never
// moves an order back to the start of the flow or the queue.
export function editOrder(orderId, items, orders) {
  const found = orders.find((order) => order.id === orderId);
  if (!found) return { ok: false, reason: 'order-not-found' };
  if (found.status !== 'new' && found.status !== 'preparing') {
    return { ok: false, reason: 'cannot-edit' };
  }
  const validation = validateItems(items);
  if (!validation.ok) return validation;
  const orderLines = items.map((item) => {
    const menuItem = getMenuItem(item.menuId);
    return {
      menuId: menuItem.id,
      name: menuItem.name,
      price_cents: menuItem.price_cents,
      qty: item.qty,
    };
  });
  const updated = {
    ...found,
    items: orderLines,
    total_cents: orderLines.reduce((sum, line) => sum + line.price_cents * line.qty, 0),
  };
  return {
    ok: true,
    order: updated,
    orders: orders.map((order) => (order.id === orderId ? updated : order)),
  };
}

// Voids a ready order: the food was made but the sale will not
// happen (made wrong, customer walked away), so the staff write
// it off and it leaves the board. Only a ready order can be
// voided — a new or preparing order is cancelled instead (the
// food is not made yet), and a collected order is already paid
// for. Like a cancel, a void removes the order; there is no
// "voided" status to show, and a voided order never counts in
// the day takings (only collected orders do).
export function voidOrder(orderId, orders) {
  const found = orders.find((order) => order.id === orderId);
  if (!found) return { ok: false, reason: 'order-not-found' };
  if (found.status !== 'ready') {
    return { ok: false, reason: 'cannot-void' };
  }
  return { ok: true, orders: orders.filter((order) => order.id !== orderId) };
}

// The kitchen's view of the board: only the orders the kitchen
// still has to act on — preparing, then ready. Preparing comes
// first (oldest first, so the longest-waiting order is cooked
// next), then ready (oldest first, waiting at the pass to be
// collected). New orders are not shown: the kitchen only starts
// work once the counter advances them to preparing. Collected
// orders have left the counter. A new array is returned; the
// input is untouched.
const KITCHEN_ORDER = ['preparing', 'ready'];

export function kitchenQueue(orders) {
  return orders
    .filter((order) => KITCHEN_ORDER.includes(order.status))
    .sort((a, b) => {
      const byStatus = KITCHEN_ORDER.indexOf(a.status) - KITCHEN_ORDER.indexOf(b.status);
      if (byStatus !== 0) return byStatus;
      if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
      return a.id - b.id;
    });
}

// The board order for the queue: the orders the counter needs
// next come first — ready to hand over, then being made, then
// new, and collected last (they have left the counter but stay
// listed until the day is closed). Within a status, oldest first,
// so nothing waits behind a newer order.
const QUEUE_ORDER = ['ready', 'preparing', 'new', 'collected'];

// Keeps only the orders in one status. 'all' keeps the whole
// board (as a new array, so the caller can sort it freely). An
// unknown status matches nothing rather than everything, so a
// typo in a filter can never silently show the full board.
export function filterByStatus(orders, status) {
  if (status === 'all') return [...orders];
  if (!STATUS_FLOW.includes(status)) return [];
  return orders.filter((order) => order.status === status);
}

// Finds orders by what the customer ordered, or by order number:
// "flat" finds every Flat White, "3" (or "#3") finds order #3.
// The search is case-insensitive and matches part of an item
// name. An empty or blank query returns the whole list, so
// clearing the search box restores the board instead of emptying
// it. Orders carry no customer name (see the file header), so
// there is nothing to search by name — item name and order
// number are what the counter actually asks for.
export function searchOrders(orders, query) {
  const needle =
    typeof query === 'string' ? query.trim().toLowerCase().replace(/^#/, '') : '';
  if (needle === '') return [...orders];
  return orders.filter((order) => {
    if (/^\d+$/.test(needle) && String(order.id) === needle) return true;
    return order.items.some((line) => line.name.toLowerCase().includes(needle));
  });
}

// Returns the queue in board order (see QUEUE_ORDER): ready
// first, then preparing, then new, then collected, oldest first
// within a status (createdAt, then id as a tie-break). The input
// array is not changed — a new array is returned.
export function sortQueue(orders) {
  return [...orders].sort((a, b) => {
    const byStatus = QUEUE_ORDER.indexOf(a.status) - QUEUE_ORDER.indexOf(b.status);
    if (byStatus !== 0) return byStatus;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    return a.id - b.id;
  });
}

// The day's takings, in cents: the sum of collected orders only.
// An order still on the board has not been paid for yet (or at
// least has not left the counter), so it does not count.
export function dayTakings(orders) {
  return orders
    .filter((order) => order.status === 'collected')
    .reduce((sum, order) => sum + order.total_cents, 0);
}
