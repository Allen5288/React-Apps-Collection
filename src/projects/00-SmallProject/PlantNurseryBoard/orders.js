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
//
// Day 3 adds change / cancel while an order is still placed, plus
// attention flags. Once picking starts the plants are being
// staged for that customer, so the order is no longer a diary
// entry to shuffle; cancelling removes it from the board, which
// is what frees its stock and bench places straight away.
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

// --- Day 3: change / cancel while placed, plus attention flags ---

// Only a placed order can be changed or cancelled. Once picking
// starts, plants are being staged for that customer and the
// promise on the bench no longer matches a shuffled diary entry;
// ready and collected are settled. The screen hides the buttons,
// but the rule lives here so it holds however it is called.
export function canChangeOrCancel(order) {
  return order?.status === 'placed';
}

// Cancel a still-placed order: it leaves the board entirely,
// which frees its stock and its bench places for another customer
// straight away (both rules count every order on the board).
// There is no "cancelled" status to keep, because a cancelled
// order needs no stage and no takings. Returns the new board;
// the input array is never mutated.
export function cancelOrder(orders, orderId) {
  const order = orders.find((entry) => entry.id === orderId);
  if (!order) return { ok: false, reason: 'not_found' };
  if (!canChangeOrCancel(order)) return { ok: false, reason: 'not_placed' };
  return {
    ok: true,
    cancelled: order,
    orders: orders.filter((entry) => entry.id !== orderId),
  };
}

// Change a still-placed order. Any field left out of `changes`
// keeps its current value; the id and placed status are kept and
// the input order is never mutated. The same named refusals as
// createOrder apply, with three differences that keep a change
// from being punished for promises it already holds:
//
// - The order does not count against itself: stock and bench
//   checks run against every other order, so keeping the same
//   plants on a full bench day, or the last monsteras, is not
//   refused for clashing with its own reservation.
// - Keeping the same pickup date and window is allowed even
//   after that window has started today (the customer rang to
//   add a basil to a window already held). Moving to a different
//   date or window must pass the full not-in-the-past and
//   not-already-started checks.
// - Lead time: moving the pickup is a new promise, so the whole
//   order's lead time is re-checked from today. Keeping the
//   pickup, only a new plant line or an increased quantity
//   imposes lead time from today — plants already reserved for
//   that date are already on their way, and re-imposing their
//   lead time would refuse an unchanged save.
//
// Prices already quoted are honoured: a plant or extra already
// on the order keeps its snapshotted name and price even if the
// catalogue has moved since; a plant or extra added by the
// change is priced from today's catalogue. The bulk discount is
// recomputed from the resulting snapshot, so crossing the
// 10-plant threshold in either direction reprices the discount
// and nothing else.
export function changeOrder(
  order,
  changes = {},
  existingOrders = [],
  now = new Date(),
) {
  if (!order) return { ok: false, reason: 'not_found' };
  if (!canChangeOrCancel(order)) return { ok: false, reason: 'not_placed' };

  const customerName = (changes.customerName ?? order.customerName).trim();
  if (!customerName) return { ok: false, reason: 'missing_customer' };

  const pickupDate = changes.pickupDate ?? order.pickupDate;
  if (!isRealDate(pickupDate)) return { ok: false, reason: 'invalid_date' };

  const pickupWindow = getPickupWindow(
    changes.pickupWindowId ?? order.pickupWindowId,
  );
  if (!pickupWindow) return { ok: false, reason: 'unknown_pickup_window' };

  const samePickup =
    pickupDate === order.pickupDate &&
    pickupWindow.id === order.pickupWindowId;
  if (!samePickup) {
    if (pickupDate < localDateString(now)) {
      return { ok: false, reason: 'date_in_past' };
    }
    if (
      pickupDate === localDateString(now) &&
      now.getHours() * 60 + now.getMinutes() >= pickupWindow.startMinutes
    ) {
      return { ok: false, reason: 'pickup_window_passed' };
    }
  }

  const lines = mergeLines(
    changes.lines ??
      order.lines.map((line) => ({
        plantId: line.plantId,
        quantity: line.quantity,
      })),
  );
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

  const extraIds = [
    ...new Set(
      changes.extraIds ?? order.extras.map((extra) => extra.extraId),
    ),
  ];
  for (const extraId of extraIds) {
    if (!getExtra(extraId)) return { ok: false, reason: 'unknown_extra' };
  }

  // Lead time, as described above: a moved pickup re-checks every
  // line from today; a kept pickup checks only what is new or
  // increased against the original reservation.
  const originalQuantities = new Map(
    order.lines.map((line) => [line.plantId, line.quantity]),
  );
  const leadLines = samePickup
    ? lines.filter(
        (line) => line.quantity > (originalQuantities.get(line.plantId) ?? 0),
      )
    : lines;
  if (leadLines.length > 0) {
    const leadDays = Math.max(
      ...leadLines.map((line) => getPlant(line.plantId).readyInDays),
    );
    const earliestPickupDate = dateOffsetString(now, leadDays);
    if (pickupDate < earliestPickupDate) {
      return { ok: false, reason: 'lead_time', earliestPickupDate };
    }
  }

  const others = existingOrders.filter((entry) => entry.id !== order.id);
  for (const line of lines) {
    const available = stockRemaining(others, line.plantId);
    if (line.quantity > available) {
      return {
        ok: false,
        reason: 'insufficient_stock',
        plantId: line.plantId,
        available,
      };
    }
  }

  const plantCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const load = pickupDayLoad(others, pickupDate);
  if (plantCount > load.remainingPlants) {
    return {
      ok: false,
      reason: 'picking_day_full',
      remainingPlants: load.remainingPlants,
    };
  }

  // Snapshot: keep the quoted name and price for anything already
  // on the order; price additions from today's catalogue.
  const originalLines = new Map(
    order.lines.map((line) => [line.plantId, line]),
  );
  const changedLines = lines.map((line) => {
    const original = originalLines.get(line.plantId);
    const plant = getPlant(line.plantId);
    const name = original?.name ?? plant.name;
    const unitPriceCents = original?.unitPriceCents ?? plant.priceCents;
    return {
      plantId: plant.id,
      name,
      unitPriceCents,
      quantity: line.quantity,
      lineTotalCents: unitPriceCents * line.quantity,
    };
  });
  const originalExtras = new Map(
    order.extras.map((extra) => [extra.extraId, extra]),
  );
  const changedExtras = extraIds.map((extraId) => {
    const original = originalExtras.get(extraId);
    const extra = getExtra(extraId);
    return {
      extraId: extra.id,
      name: original?.name ?? extra.name,
      priceCents: original?.priceCents ?? extra.priceCents,
    };
  });
  const plantSubtotalCents = changedLines.reduce(
    (sum, line) => sum + line.lineTotalCents,
    0,
  );
  const discountCents =
    plantCount >= BULK_DISCOUNT_MIN_PLANTS
      ? Math.round((plantSubtotalCents * BULK_DISCOUNT_PERCENT) / 100)
      : 0;

  return {
    ok: true,
    order: {
      ...order,
      customerName,
      lines: changedLines,
      extras: changedExtras,
      discountCents,
      pickupDate,
      pickupWindowId: pickupWindow.id,
      pickupStartMinutes: pickupWindow.startMinutes,
      notes: (changes.notes ?? order.notes).trim(),
      status: 'placed',
    },
  };
}

// Minutes from a date + minutes-after-midnight to `now`, positive
// when that moment has passed. Built from local parts so a
// daylight-saving change does not shift the flag by an hour.
function minutesPast(date, minutes, now) {
  const [year, month, day] = date.split('-').map(Number);
  const moment = new Date(year, month - 1, day, 0, minutes);
  return Math.floor((now - moment) / 60000);
}

// "45 min", "2 h 5 min", "1 d 3 h" — how long past the pickup
// window an order is, in words the counter can act on.
export function formatWaitMinutes(minutes) {
  if (!Number.isFinite(minutes) || minutes < 1) return '0 min';
  const whole = Math.floor(minutes);
  const days = Math.floor(whole / (24 * 60));
  const hours = Math.floor((whole % (24 * 60)) / 60);
  const rest = whole % 60;
  if (days > 0) return hours > 0 ? `${days} d ${hours} h` : `${days} d`;
  if (hours > 0) return rest > 0 ? `${hours} h ${rest} min` : `${hours} h`;
  return `${rest} min`;
}

// Attention flags for one order at `now` (injectable for tests).
// Two orders need the counter, not just the board:
// - pickup_passed: still placed or picking, but the pickup
//   window has started without the order being ready or
//   collected — the customer may be at the counter, running
//   late, or have forgotten, and the bench place is held.
// - ready_not_collected: marked ready and the pickup window
//   has passed without collection, so staged plants are waiting
//   and the customer may need a call. An order readied early,
//   before its window, is not flagged yet — the customer was
//   told the later time, and there is no ready-at timestamp, so
//   the window start is the honest clock available.
// A collected order is never flagged, and exactly at the window
// start nothing is late yet. Flags are derived from the clock,
// never stored: advancing or collecting an order clears or
// changes its flag with nothing to tidy up by hand.
export function attentionFlags(order, now = new Date()) {
  if (!order || !isRealDate(order.pickupDate ?? '')) return [];
  if (!Number.isFinite(order.pickupStartMinutes)) return [];
  const minutesLate = minutesPast(
    order.pickupDate,
    order.pickupStartMinutes,
    now,
  );
  if (minutesLate <= 0) return [];
  if (order.status === 'ready') {
    return [{ kind: 'ready_not_collected', minutesWaiting: minutesLate }];
  }
  if (order.status === 'placed' || order.status === 'picking') {
    return [{ kind: 'pickup_passed', minutesLate }];
  }
  return [];
}

// Every order needing attention at `now`, earliest pickup first
// (date, then window, then customer name — the board's order),
// so the counter works the oldest problem first.
export function attentionOrders(orders, now = new Date()) {
  return orders
    .map((order) => ({ order, flags: attentionFlags(order, now) }))
    .filter((entry) => entry.flags.length > 0)
    .sort(
      (a, b) =>
        a.order.pickupDate.localeCompare(b.order.pickupDate) ||
        a.order.pickupStartMinutes - b.order.pickupStartMinutes ||
        a.order.customerName.localeCompare(b.order.customerName),
    );
}
