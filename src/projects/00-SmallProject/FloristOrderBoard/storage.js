// storage.js — localStorage persistence for FloristOrderBoard orders.
//
// The orders live in the browser's localStorage under one versioned
// key, so closing the tab (or the browser) does not wipe the
// florist's board. The functions take the storage object as an
// argument instead of reaching for window.localStorage themselves —
// that keeps them testable with node --test (no DOM) and honest
// about what they need. This is the same shape as CafeOrderBoard's
// and BikeRepairBoard's storage.js, so the cases can be compared
// side by side.
//
// Three rules, all about not losing the shop's orders:
// - A corrupt entry loads as an empty list, never a crash — the
//   screen must open even when the stored JSON is broken. Loading
//   never writes, so a corrupt entry is left in place for the
//   operator to inspect instead of being silently overwritten.
// - Only well-formed orders are kept: an object with a numeric id,
//   a customer, a proper arrangement snapshot line, an add-on list
//   of proper snapshot lines, a known fulfilment (with a zone
//   snapshot exactly when it is a delivery), a YYYY-MM-DD delivery
//   date, a status the board knows, and totals that match its
//   lines (see orders.js). A stored entry that fails any of those
//   is dropped, not allowed to break the board order or the
//   takings downstream. Duplicate ids keep the first order only —
//   two orders with one id would advance and cancel together. An
//   order the rules created always passes, so a real order is
//   never dropped.
// - A failed save returns false instead of throwing —
//   localStorage can be full or unavailable (private mode), and an
//   order the florist just took must not disappear into an
//   uncaught error. The component shows the order either way and
//   warns that it is not saved; the return value is there so the
//   warning can be shown.
// - "Nothing stored yet" is told apart from "an empty board was
//   stored" (hasStoredOrders). The demo seed (seedDemo.js) loads
//   only on the first visit, when the key is absent; once
//   anything has been saved — including the empty list left by
//   clearing the demo — the board opens exactly as stored and
//   the demo never comes back on its own. A corrupt entry counts
//   as stored, so seeding never papers over it, and unreadable
//   storage counts as stored too: unknown is not empty.
import {
  STATUS_LABELS,
  FULFILMENTS,
  orderSubtotal,
  orderTotal,
  deliveryFeeCents,
} from './orders.js';

export const STORAGE_KEY = 'florist-order-board-v1';

function isValidOrder(order) {
  if (!order || typeof order !== 'object') return false;
  if (!Number.isInteger(order.id) || order.id <= 0) return false;
  if (typeof order.customer !== 'string' || !order.customer.trim()) return false;
  if (typeof order.phone !== 'string') return false;
  if (typeof order.recipient !== 'string' || !order.recipient.trim()) return false;
  if (typeof order.message !== 'string') return false;

  const line = order.arrangement;
  if (!line || typeof line !== 'object') return false;
  if (typeof line.arrangementId !== 'string' || typeof line.name !== 'string') {
    return false;
  }
  if (!Number.isInteger(line.price_cents) || line.price_cents < 0) return false;
  if (!Number.isInteger(line.stems) || line.stems < 0) return false;
  if (!Number.isInteger(line.qty) || line.qty <= 0) return false;

  if (!Array.isArray(order.addOns)) return false;
  for (const addOn of order.addOns) {
    if (!addOn || typeof addOn !== 'object') return false;
    if (typeof addOn.addOnId !== 'string' || typeof addOn.name !== 'string') {
      return false;
    }
    if (!Number.isInteger(addOn.price_cents) || addOn.price_cents < 0) return false;
    if (!Number.isInteger(addOn.qty) || addOn.qty <= 0) return false;
  }

  if (!FULFILMENTS.includes(order.fulfilment)) return false;
  if (order.fulfilment === 'delivery') {
    const zone = order.deliveryZone;
    if (!zone || typeof zone !== 'object') return false;
    if (typeof zone.zoneId !== 'string' || typeof zone.name !== 'string') {
      return false;
    }
    if (!Number.isInteger(zone.fee_cents) || zone.fee_cents < 0) return false;
  } else if (order.deliveryZone !== null) {
    return false;
  }

  if (
    typeof order.deliveryDate !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(order.deliveryDate)
  ) {
    return false;
  }
  if (!Object.prototype.hasOwnProperty.call(STATUS_LABELS, order.status)) {
    return false;
  }

  // The stored totals must agree with the lines — a hand-edited or
  // half-written entry is corrupt, not an order.
  if (order.subtotal_cents !== orderSubtotal(order)) return false;
  if (
    order.delivery_fee_cents !==
    deliveryFeeCents(order.subtotal_cents, order.deliveryZone)
  ) {
    return false;
  }
  if (order.total_cents !== orderTotal(order)) return false;

  if (typeof order.createdAt !== 'string' || Number.isNaN(Date.parse(order.createdAt))) {
    return false;
  }
  if (order.demo !== undefined && typeof order.demo !== 'boolean') return false;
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
  const seenIds = new Set();
  return parsed.filter((order) => {
    if (!isValidOrder(order) || seenIds.has(order.id)) return false;
    seenIds.add(order.id);
    return true;
  });
}

// Whether anything has ever been saved under the board's key —
// a list of orders, an empty list, or even a corrupt entry.
// False only when the key is absent, which is the one moment the
// demo seed may load (see seedDemo.js). No storage, or storage
// that throws on read, returns true: if what is stored cannot be
// seen, it must not be treated as empty and seeded over.
export function hasStoredOrders(storage) {
  if (!storage) return true;
  let raw;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return true;
  }
  return raw !== null && raw !== undefined;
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
