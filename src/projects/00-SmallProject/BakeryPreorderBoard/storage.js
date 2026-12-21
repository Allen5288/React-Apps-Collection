// storage.js — localStorage persistence for BakeryPreorderBoard.
//
// Orders live under one versioned key, so a refresh (or closing
// the tab mid-morning) does not wipe the board. Functions take
// the storage object as an argument instead of reaching for
// window.localStorage themselves — testable with node --test,
// no DOM. Same shape as the FloristOrderBoard storage module.
//
// Rules, all about not losing or inventing orders:
// - Corrupt JSON loads as an empty list, never a crash, and
//   loading never writes, so the broken entry is left in place
//   to inspect instead of being silently overwritten.
// - Only well-formed orders are kept: string id, customer,
//   YYYY-MM-DD date, a pickup slot the menu knows, a status in
//   the flow, and at least one snapshot line (item, name,
//   integer-cent price, whole-number quantity, no duplicate
//   item). Anything else is dropped rather than breaking the
//   board or the slot counts. Duplicate ids keep the first —
//   two orders with one id would advance together. An order
//   createPreorder made always passes, so a real order is
//   never dropped.
// - A failed save returns false instead of throwing (storage
//   full, or unavailable in private mode); the screen shows
//   the order either way and warns it is not saved.
// - "Nothing stored yet" is told apart from "an empty board
//   was stored" (hasStoredOrders), so the day-4 demo seed can
//   load only on a first visit. A corrupt or unreadable entry
//   counts as stored: unknown is not empty, and seeding must
//   never paper over it.
import { getPickupSlot } from './menu.js';
import { STATUS_FLOW } from './orders.js';

export const STORAGE_KEY = 'bakery-preorder-board-v1';

function isValidOrder(order) {
  if (!order || typeof order !== 'object') return false;
  if (typeof order.id !== 'string' || !order.id.trim()) return false;
  if (typeof order.customer !== 'string' || !order.customer.trim()) {
    return false;
  }
  if (
    typeof order.date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(order.date)
  ) {
    return false;
  }
  if (!getPickupSlot(order.slotId)) return false;
  if (!STATUS_FLOW.includes(order.status)) return false;
  if (!Array.isArray(order.lines) || order.lines.length === 0) return false;

  const seenItems = new Set();
  for (const line of order.lines) {
    if (!line || typeof line !== 'object') return false;
    if (typeof line.itemId !== 'string' || !line.itemId) return false;
    if (typeof line.name !== 'string' || !line.name.trim()) return false;
    if (!Number.isInteger(line.priceCents) || line.priceCents < 0) {
      return false;
    }
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) return false;
    if (seenItems.has(line.itemId)) return false;
    seenItems.add(line.itemId);
  }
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

export function saveOrders(storage, orders) {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(orders));
    return true;
  } catch {
    return false;
  }
}

// True once anything has been stored under the key — including
// an empty list, and including a corrupt entry. False only when
// the key is absent (first visit). Unreadable storage counts as
// stored, so callers never seed over an unknown state.
export function hasStoredOrders(storage) {
  if (!storage) return true;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return raw !== null && raw !== undefined;
  } catch {
    return true;
  }
}
