// storage.js — localStorage persistence for CafeOrderBoard orders.
//
// The orders live in the browser's localStorage under one versioned
// key, so closing the tab (or the browser) no longer wipes the
// cafe's board. The functions take the storage object as an
// argument instead of reaching for window.localStorage themselves
// — that keeps them testable with node --test (no DOM) and honest
// about what they need. This is the same shape as SalonBooking's
// storage.js, so the two cases can be compared side by side.
//
// Three rules, all about not losing the cafe's orders:
// - A corrupt entry loads as an empty list, never a crash — the
//   screen must open even when the stored JSON is broken. Loading
//   never writes, so a corrupt entry is left in place for the
//   operator to inspect instead of being silently overwritten.
// - Only well-formed orders are kept: an object with a numeric id,
//   a non-empty items list of proper lines, a status in the flow,
//   and a total that matches its lines (see orders.js). A stored
//   entry that fails any of those is dropped, not allowed to break
//   the queue maths or the takings downstream. An order the rules
//   created always passes, so a real order is never dropped.
// - A failed save returns false instead of throwing —
//   localStorage can be full or unavailable (private mode), and an
//   order the counter just took must not disappear into an
//   uncaught error. The component shows the order either way and
//   warns that it is not saved; the return value is there so the
//   warning can be shown.
import { STATUS_FLOW, orderTotal } from './orders.js';

export const STORAGE_KEY = 'cafe-orders-v1';

function isValidOrder(order) {
  if (!order || typeof order !== 'object') return false;
  if (typeof order.id !== 'number') return false;
  if (!Array.isArray(order.items) || order.items.length === 0) return false;
  for (const line of order.items) {
    if (!line || typeof line !== 'object') return false;
    if (typeof line.menuId !== 'string' || typeof line.name !== 'string') return false;
    if (!Number.isInteger(line.price_cents) || line.price_cents < 0) return false;
    if (!Number.isInteger(line.qty) || line.qty <= 0) return false;
  }
  if (!STATUS_FLOW.includes(order.status)) return false;
  if (!Number.isInteger(order.total_cents) || order.total_cents < 0) return false;
  // The stored total must agree with its lines — a hand-edited or
  // half-written entry is corrupt, not an order.
  if (order.total_cents !== orderTotal(order)) return false;
  if (typeof order.createdAt !== 'string') return false;
  return true;
}

export function loadOrders(storage) {
  if (!storage) return [];
  let raw;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return [];
  }
  if (raw === null || raw === undefined) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Corrupt JSON: empty list, and no write — the stored value is
    // left alone so it can be inspected, not destroyed.
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isValidOrder);
}

export function saveOrders(storage, orders) {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(orders));
    return true;
  } catch {
    // Full, blocked, or unavailable storage: report it, do not throw.
    return false;
  }
}
