// orders.js — order history for ShopCatalogue, as pure functions.
//
// Commit 5 of 5. Commits 1–4 built a catalogue, a cart, shareable
// filter URLs and a checkout — but once an order was placed it
// vanished: the shop had no record of what to hold for whom, and
// the customer had no way back to their order number. This module
// closes that loop: every placed order is kept (localStorage, on
// this device), and the shop sees today's pickups at a glance.
//
// Scope, stated honestly: this is a single-device record, not a
// backend. localStorage holds the orders for the shop's own
// browser; a second device, or a cleared browser, does not see
// them. That is the right scope for a small shop's pickup list —
// and the functions say so, instead of pretending to be a
// database. The day the shop outgrows it, this module is the seam:
// replace loadOrders / saveOrders with an API call and nothing
// else in the component changes.
//
// The component owns the orders state; this module owns the rules,
// so the rules can be tested without rendering anything (run:
// node --test orders.test.js).
//
// Rules:
// - History is append-only and bounded: the newest order goes
//   first, and the list is capped at 50 orders so localStorage
//   never grows without bound. Old orders fall off the end — the
//   shop's day sheet is today, not last year.
// - "Today's pickups" is derived, never stored: the orders whose
//   pickupDate is today and whose status is still "reserved".
//   Deriving it means it can never disagree with the history.
// - Marking an order collected changes its status, never deletes
//   it: the shop can still see what was collected today, and a
//   mistaken tap is visible instead of silent.
// - Nothing here mutates its inputs: recordOrder and markCollected
//   return new arrays, and a storage failure (private mode, full
//   quota) is swallowed — a shop that cannot save history still
//   takes orders; it just does not keep them.

export const ORDERS_STORAGE_KEY = "ponds-and-pine-orders";
export const MAX_ORDERS_KEPT = 50;

function toDateString(date) {
  // Local YYYY-MM-DD (not toISOString, which is UTC and can be
  // yesterday in Sydney). A pickup date is a local date.
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function todayString(now = new Date()) {
  return toDateString(now);
}

function storageOrNull() {
  // The window guard keeps this safe outside a browser (tests,
  // server rendering). A storage that throws on access is treated
  // the same as no storage: history is a convenience, not a
  // requirement for taking an order.
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadOrders(storage = storageOrNull()) {
  // Returns the stored orders, newest first — or [] when there is
  // nothing stored, the stored value is corrupt, or storage is
  // unavailable. A corrupt value is treated as empty, not as an
  // error the shop has to fix: the orders are a convenience, and
  // a bad JSON blob must not break the catalogue.
  if (!storage) return [];
  try {
    const raw = storage.getItem(ORDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (order) =>
        order &&
        typeof order.id === "string" &&
        typeof order.pickupDate === "string" &&
        Array.isArray(order.lines),
    );
  } catch {
    return [];
  }
}

export function saveOrders(orders, storage = storageOrNull()) {
  // Best effort: a failure to save (quota, private mode) is
  // swallowed, so the shop keeps trading. Returns true when the
  // save landed, false when it did not — the component does not
  // have to care, but a test can check.
  if (!storage) return false;
  try {
    storage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
    return true;
  } catch {
    return false;
  }
}

export function recordOrder(orders, order) {
  // Newest first, capped at MAX_ORDERS_KEPT. The input array is
  // not mutated — the component holds the returned array in state.
  return [order, ...orders].slice(0, MAX_ORDERS_KEPT);
}

export function todaysPickups(orders, now = new Date()) {
  // Today's pickups, in the order they were placed: orders whose
  // pickup date is today and that have not been collected yet.
  // Derived from the history every render, so collecting an order
  // removes it from this list at once.
  const today = todayString(now);
  return orders.filter(
    (order) => order.pickupDate === today && order.status === "reserved",
  );
}

export function collectedToday(orders, now = new Date()) {
  // What the shop already handed over today — the other half of
  // the day sheet, so a collected order is still visible.
  const today = todayString(now);
  return orders.filter(
    (order) => order.pickupDate === today && order.status === "collected",
  );
}

export function markCollected(orders, orderId) {
  // Returns a new array with that order's status set to
  // "collected". An unknown id returns the orders unchanged — a
  // tap on a stale row is a no-op, not an error.
  return orders.map((order) =>
    order.id === orderId ? { ...order, status: "collected" } : order,
  );
}
