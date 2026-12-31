// storage.js — localStorage persistence for PlantNurseryBoard.
//
// Orders live under one versioned key, so a refresh (or closing
// the tab mid-morning) does not wipe the board. Functions take
// the storage object as an argument instead of reaching for
// window.localStorage themselves — testable with node --test, no
// DOM. Same shape as the DogGroomingBoard storage module.
//
// Rules, all about not losing or inventing orders:
// - Corrupt JSON loads as an empty list, never a crash, and
//   loading never writes, so the broken entry is left in place
//   to inspect instead of being silently overwritten.
// - Only well-formed orders are kept: string id and customer, a
//   plant, extra and pickup window the catalogue knows, a real
//   YYYY-MM-DD pickup date, a status in the flow, and the
//   snapshot taken at order time (plant and extra names and
//   integer-cent prices, no duplicate plant or extra lines,
//   quantities within the per-order maximum, line totals and
//   the bulk discount that agree with the snapshot, and pickup
//   minutes that agree with the window). Anything else is
//   dropped rather than breaking the board, the stock counts or
//   the picking cap. Duplicate ids keep the first — two orders
//   with one id would advance together. An order createOrder
//   made always passes, so a real order is never dropped.
// - A failed save returns false instead of throwing (storage
//   full, or unavailable in private mode); the screen shows the
//   order either way and warns it is not saved.
// - "Nothing stored yet" is told apart from "an empty board was
//   stored" (hasStoredOrders), so the day-4 demo seed can load
//   only on a first visit. A corrupt or unreadable entry counts
//   as stored: unknown is not empty, and seeding must never
//   paper over it.
import {
  BULK_DISCOUNT_MIN_PLANTS,
  BULK_DISCOUNT_PERCENT,
  getExtra,
  getPickupWindow,
  getPlant,
} from './catalogue.js';
import { STATUS_FLOW } from './orders.js';

export const STORAGE_KEY = 'plant-nursery-board-v1';

function isRealDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [year, month, day] = date.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
}

function isValidOrder(order) {
  if (!order || typeof order !== 'object') return false;
  if (typeof order.id !== 'string' || !order.id.trim()) return false;
  if (typeof order.customerName !== 'string' || !order.customerName.trim()) {
    return false;
  }
  if (typeof order.pickupDate !== 'string' || !isRealDate(order.pickupDate)) {
    return false;
  }
  const pickupWindow = getPickupWindow(order.pickupWindowId);
  if (!pickupWindow) return false;
  // The board sorts on these minutes, so they must agree with
  // the window the order claims.
  if (order.pickupStartMinutes !== pickupWindow.startMinutes) return false;
  if (!STATUS_FLOW.includes(order.status)) return false;
  if (typeof order.notes !== 'string') return false;
  if (!Array.isArray(order.lines) || order.lines.length === 0) return false;
  if (!Array.isArray(order.extras)) return false;

  const seenPlants = new Set();
  let plantCount = 0;
  let plantSubtotalCents = 0;
  for (const line of order.lines) {
    if (!line || typeof line !== 'object') return false;
    const plant = getPlant(line.plantId);
    if (!plant) return false;
    if (typeof line.name !== 'string' || !line.name.trim()) return false;
    if (!Number.isInteger(line.unitPriceCents) || line.unitPriceCents < 0) {
      return false;
    }
    if (
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > plant.maxPerOrder
    ) {
      return false;
    }
    if (line.lineTotalCents !== line.unitPriceCents * line.quantity) {
      return false;
    }
    if (seenPlants.has(line.plantId)) return false;
    seenPlants.add(line.plantId);
    plantCount += line.quantity;
    plantSubtotalCents += line.lineTotalCents;
  }

  const seenExtras = new Set();
  for (const extra of order.extras) {
    if (!extra || typeof extra !== 'object') return false;
    if (!getExtra(extra.extraId)) return false;
    if (typeof extra.name !== 'string' || !extra.name.trim()) return false;
    if (!Number.isInteger(extra.priceCents) || extra.priceCents < 0) {
      return false;
    }
    if (seenExtras.has(extra.extraId)) return false;
    seenExtras.add(extra.extraId);
  }

  // The discount is recomputed from the snapshot the same way
  // quoteOrder took it, so a stored total can never quietly
  // disagree with the lines above it.
  const expectedDiscountCents =
    plantCount >= BULK_DISCOUNT_MIN_PLANTS
      ? Math.round((plantSubtotalCents * BULK_DISCOUNT_PERCENT) / 100)
      : 0;
  if (order.discountCents !== expectedDiscountCents) return false;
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
