// orders.js — pickup-order rules for PlantNurseryBoard. Pure
// functions over plain data (no React, no localStorage), so every
// rule can be tested with node --test — the same shape as the
// DogGroomingBoard case.
//
// An order is a customer, one or more plant lines (plant +
// quantity), optional extras charged once per order, a pickup
// date and a pickup window. Plant and extra names and prices are
// snapshotted at order time, so a later price-list change never
// rewrites what a customer was quoted. Totals are recomputed from
// the snapshot in integer cents. Prices are GST-inclusive AUD
// (see catalogue.js): the total already contains GST, and
// gstIncludedCents reports the component inside it (total / 11,
// rounded to the nearest cent).
//
// Three rules protect the nursery. Stock: a plant line may not
// reserve more than the stock left after every existing order —
// a collected order still counts, because those plants left the
// yard. Lead time: pickup may not be sooner than the slowest
// plant in the order can be ready. Picking cap: one pickup date
// may not be promised more plants than the bench can stage, so a
// Saturday of bulk orders cannot be stacked past the cap just
// because each order looked reasonable on its own.
//
// Status flow: placed -> picking -> ready -> collected.
// advanceOrder moves exactly one step and refuses at the end of
// the flow; there is no skipping (an order cannot be ready before
// it has been picked) and no going backwards.
import {
  BULK_DISCOUNT_MIN_PLANTS,
  BULK_DISCOUNT_PERCENT,
  MAX_PLANTS_PER_PICKUP_DAY,
  getExtra,
  getPickupWindow,
  getPlant,
} from './catalogue.js';

export const STATUS_FLOW = ['placed', 'picking', 'ready', 'collected'];

export const STATUS_LABELS = {
  placed: 'Placed',
  picking: 'Picking',
  ready: 'Ready for pickup',
  collected: 'Collected',
};

// Local YYYY-MM-DD for a Date, without UTC shifting the day.
export function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// YYYY-MM-DD offset by whole days from a Date's local day. Built
// from local parts so month/year rollover and daylight saving
// behave the way a calendar on the wall does.
export function dateOffsetString(date, offsetDays) {
  const shifted = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  shifted.setDate(shifted.getDate() + offsetDays);
  return localDateString(shifted);
}

export function formatPriceCents(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

// GST already inside a GST-inclusive total: at 10% GST the tax
// component is one eleventh of the amount paid.
export function gstIncludedCents(totalCents) {
  return Math.round(totalCents / 11);
}

// Merge duplicate plant lines into one line per plant, keeping
// first-seen order, so "2 basil + 3 basil" is one line of 5 and
// the per-order maximum sees the real quantity.
function mergeLines(lines) {
  const merged = [];
  for (const line of lines ?? []) {
    const existing = merged.find((entry) => entry.plantId === line?.plantId);
    if (existing) {
      existing.quantity += line.quantity;
    } else {
      merged.push({ plantId: line?.plantId, quantity: line?.quantity });
    }
  }
  return merged;
}

// Price a set of plant lines plus extras, or null when any id is
// unknown or any quantity is not a positive integer. The bulk
// discount applies to the plant subtotal only, once the order
// reaches the threshold plant count, rounded to the nearest cent.
export function quoteOrder({ lines = [], extraIds = [] } = {}) {
  const merged = mergeLines(lines);
  if (merged.length === 0) return null;

  const quotedLines = [];
  for (const line of merged) {
    const plant = getPlant(line.plantId);
    if (!plant) return null;
    if (!Number.isInteger(line.quantity) || line.quantity < 1) return null;
    quotedLines.push({
      plantId: plant.id,
      name: plant.name,
      unitPriceCents: plant.priceCents,
      quantity: line.quantity,
      lineTotalCents: plant.priceCents * line.quantity,
    });
  }

  const extras = [];
  for (const extraId of [...new Set(extraIds)]) {
    const extra = getExtra(extraId);
    if (!extra) return null;
    extras.push({
      extraId: extra.id,
      name: extra.name,
      priceCents: extra.priceCents,
    });
  }

  const plantCount = quotedLines.reduce((sum, line) => sum + line.quantity, 0);
  const plantSubtotalCents = quotedLines.reduce(
    (sum, line) => sum + line.lineTotalCents,
    0,
  );
  const discountCents =
    plantCount >= BULK_DISCOUNT_MIN_PLANTS
      ? Math.round((plantSubtotalCents * BULK_DISCOUNT_PERCENT) / 100)
      : 0;
  const extrasTotalCents = extras.reduce(
    (sum, extra) => sum + extra.priceCents,
    0,
  );

  return {
    lines: quotedLines,
    extras,
    plantCount,
    plantSubtotalCents,
    discountCents,
    extrasTotalCents,
    totalCents: plantSubtotalCents - discountCents + extrasTotalCents,
  };
}

export function orderPlantCount(order) {
  return order.lines.reduce((sum, line) => sum + line.quantity, 0);
}

// Recomputed from the snapshot, never from today's catalogue.
export function orderTotalCents(order) {
  const plantSubtotalCents = order.lines.reduce(
    (sum, line) => sum + line.unitPriceCents * line.quantity,
    0,
  );
  const extrasTotalCents = order.extras.reduce(
    (sum, extra) => sum + extra.priceCents,
    0,
  );
  return plantSubtotalCents - order.discountCents + extrasTotalCents;
}

// Plants of one kind already promised to existing orders. Every
// order counts, including collected ones — those plants are gone.
// Unknown plants report zero rather than throwing, so the screen
// can render defensively.
export function reservedPlants(orders, plantId) {
  return orders.reduce(
    (sum, order) =>
      sum +
      order.lines
        .filter((line) => line.plantId === plantId)
        .reduce((lineSum, line) => lineSum + line.quantity, 0),
    0,
  );
}

export function stockRemaining(orders, plantId) {
  const plant = getPlant(plantId);
  if (!plant) return 0;
  return Math.max(0, plant.stock - reservedPlants(orders, plantId));
}

// The picking bench's load for one pickup date, in plants.
export function pickupDayLoad(orders, pickupDate) {
  const mine = orders.filter((order) => order.pickupDate === pickupDate);
  const plantCount = mine.reduce(
    (sum, order) => sum + orderPlantCount(order),
    0,
  );
  return {
    count: mine.length,
    plantCount,
    maxPlants: MAX_PLANTS_PER_PICKUP_DAY,
    remainingPlants: Math.max(0, MAX_PLANTS_PER_PICKUP_DAY - plantCount),
  };
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// A real calendar date in YYYY-MM-DD form — the pattern alone
// would accept 2027-02-31.
function isRealDate(date) {
  if (typeof date !== 'string' || !DATE_PATTERN.test(date)) return false;
  const [year, month, day] = date.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
}

// Create an order, or refuse it with a named reason the screen
// can turn into a sentence. `now` is injectable so the past-date,
// lead-time and already-started-window rules are testable.
export function createOrder(input, existingOrders = [], now = new Date()) {
  const customerName = (input?.customerName ?? '').trim();
  if (!customerName) return { ok: false, reason: 'missing_customer' };

  const pickupDate = input?.pickupDate ?? '';
  if (!isRealDate(pickupDate)) return { ok: false, reason: 'invalid_date' };
  if (pickupDate < localDateString(now)) {
    return { ok: false, reason: 'date_in_past' };
  }

  const lines = mergeLines(input?.lines);
  if (lines.length === 0) return { ok: false, reason: 'empty_order' };
  for (const line of lines) {
    const plant = getPlant(line.plantId);
    if (!plant) return { ok: false, reason: 'unknown_plant' };
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      return { ok: false, reason: 'invalid_quantity', plantId: plant.id };
    }
    if (line.quantity > plant.maxPerOrder) {
      return {
        ok: false,
        reason: 'over_max_per_order',
        plantId: plant.id,
        maxPerOrder: plant.maxPerOrder,
      };
    }
  }

  const extraIds = [...new Set(input?.extraIds ?? [])];
  for (const extraId of extraIds) {
    if (!getExtra(extraId)) return { ok: false, reason: 'unknown_extra' };
  }

  const pickupWindow = getPickupWindow(input?.pickupWindowId);
  if (!pickupWindow) return { ok: false, reason: 'unknown_pickup_window' };
  if (
    pickupDate === localDateString(now) &&
    now.getHours() * 60 + now.getMinutes() >= pickupWindow.startMinutes
  ) {
    return { ok: false, reason: 'pickup_window_passed' };
  }

  // Lead time is set by the slowest plant in the order: the whole
  // pickup waits for the fruit tree, even if the basil is ready.
  const leadDays = Math.max(
    ...lines.map((line) => getPlant(line.plantId).readyInDays),
  );
  const earliestPickupDate = dateOffsetString(now, leadDays);
  if (pickupDate < earliestPickupDate) {
    return { ok: false, reason: 'lead_time', earliestPickupDate };
  }

  for (const line of lines) {
    const available = stockRemaining(existingOrders, line.plantId);
    if (line.quantity > available) {
      return {
        ok: false,
        reason: 'insufficient_stock',
        plantId: line.plantId,
        available,
      };
    }
  }

  const quote = quoteOrder({ lines, extraIds });
  const load = pickupDayLoad(existingOrders, pickupDate);
  if (quote.plantCount > load.remainingPlants) {
    return {
      ok: false,
      reason: 'picking_day_full',
      remainingPlants: load.remainingPlants,
    };
  }

  const order = {
    id: input.id ?? `order-${existingOrders.length + 1}`,
    customerName,
    lines: quote.lines,
    extras: quote.extras,
    discountCents: quote.discountCents,
    pickupDate,
    pickupWindowId: pickupWindow.id,
    pickupStartMinutes: pickupWindow.startMinutes,
    notes: (input?.notes ?? '').trim(),
    status: 'placed',
  };
  return { ok: true, order };
}

export function canAdvance(order) {
  const index = STATUS_FLOW.indexOf(order.status);
  return index >= 0 && index < STATUS_FLOW.length - 1;
}

// Move one step along placed -> picking -> ready -> collected.
// Returns a new order; the input is never mutated. A collected
// (or unknown-status) order is refused by name.
export function advanceOrder(order) {
  if (!canAdvance(order)) return { ok: false, reason: 'already_collected' };
  const next = STATUS_FLOW[STATUS_FLOW.indexOf(order.status) + 1];
  return { ok: true, order: { ...order, status: next } };
}

// The board, grouped by status in flow order. Within a group,
// earliest pickup first (date, then window), then customer name,
// so the next order due at the counter is always on top. Groups
// are returned even when empty so the screen can show every
// stage. Input is never mutated.
export function boardGroups(orders) {
  return STATUS_FLOW.map((status) => ({
    status,
    label: STATUS_LABELS[status],
    orders: orders
      .filter((order) => order.status === status)
      .slice()
      .sort(
        (a, b) =>
          a.pickupDate.localeCompare(b.pickupDate) ||
          a.pickupStartMinutes - b.pickupStartMinutes ||
          a.customerName.localeCompare(b.customerName),
      ),
  }));
}
