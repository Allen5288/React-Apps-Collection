// orders.js — preorder rules for BakeryPreorderBoard. Pure
// functions over plain data (no React, no localStorage), so every
// rule can be tested with node --test — the same shape as the
// FloristOrderBoard case.
//
// A preorder is a customer, one or more menu lines, a pickup date
// and a pickup slot. Lines snapshot the menu name and price at
// order time, so a later price change never rewrites what a
// customer was quoted. Totals are recomputed from the lines in
// integer cents. Prices are GST-inclusive AUD (see menu.js): the
// total already contains GST, and gstIncludedCents reports the
// component inside it (total / 11, rounded to the nearest cent).
//
// Capacity: each slot accepts a fixed number of preorders per
// day. Every order for that date and slot counts against it,
// including collected ones — they used oven and counter space
// that day, so collecting an order does not free a promise for
// someone else. A full slot refuses the order by name.
//
// Status flow: new -> baking -> ready -> collected. advanceOrder
// moves exactly one step and refuses at the end of the flow;
// there is no skipping (an order cannot be ready before it has
// been in the oven) and no going backwards.
import { getMenuItem, getPickupSlot } from './menu.js';

export const STATUS_FLOW = ['new', 'baking', 'ready', 'collected'];

export const STATUS_LABELS = {
  new: 'New',
  baking: 'Baking',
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

export function formatPriceCents(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

export function orderTotalCents(order) {
  return order.lines.reduce(
    (sum, line) => sum + line.priceCents * line.quantity,
    0,
  );
}

// GST already inside a GST-inclusive total: at 10% GST the tax
// component is one eleventh of the amount paid.
export function gstIncludedCents(totalCents) {
  return Math.round(totalCents / 11);
}

export function orderItemCount(order) {
  return order.lines.reduce((sum, line) => sum + line.quantity, 0);
}

// How many preorders already hold this date + slot, and how many
// promises are left. Unknown slots report zero capacity rather
// than throwing, so the screen can render defensively.
export function slotUsage(orders, date, slotId) {
  const slot = getPickupSlot(slotId);
  const booked = orders.filter(
    (order) => order.date === date && order.slotId === slotId,
  ).length;
  const capacity = slot ? slot.capacity : 0;
  return { booked, capacity, remaining: Math.max(0, capacity - booked) };
}

export function isSlotFull(orders, date, slotId) {
  return slotUsage(orders, date, slotId).remaining === 0;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Create a preorder, or refuse it with a named reason the screen
// can turn into a sentence. Input lines are { itemId, quantity };
// duplicate items merge into one line. `now` is injectable so the
// past-date and started-slot rules are testable.
export function createPreorder(input, existingOrders = [], now = new Date()) {
  const customer = (input?.customer ?? '').trim();
  if (!customer) return { ok: false, reason: 'missing_customer' };

  const date = input?.date ?? '';
  if (!DATE_PATTERN.test(date)) return { ok: false, reason: 'invalid_date' };
  if (date < localDateString(now)) return { ok: false, reason: 'date_in_past' };

  const slot = getPickupSlot(input?.slotId);
  if (!slot) return { ok: false, reason: 'unknown_slot' };
  if (
    date === localDateString(now) &&
    now.getHours() * 60 + now.getMinutes() >= slot.startMinutes
  ) {
    return { ok: false, reason: 'slot_started' };
  }

  const requested = (input?.lines ?? []).filter((line) => line.quantity > 0);
  if (requested.length === 0) return { ok: false, reason: 'empty_items' };

  const merged = new Map();
  for (const line of requested) {
    const item = getMenuItem(line.itemId);
    if (!item) return { ok: false, reason: 'unknown_item' };
    if (!Number.isInteger(line.quantity)) {
      return { ok: false, reason: 'invalid_quantity' };
    }
    const existing = merged.get(item.id);
    if (existing) existing.quantity += line.quantity;
    else {
      merged.set(item.id, {
        itemId: item.id,
        name: item.name,
        priceCents: item.priceCents,
        quantity: line.quantity,
      });
    }
  }

  if (isSlotFull(existingOrders, date, slot.id)) {
    return { ok: false, reason: 'slot_full' };
  }

  const order = {
    id: input.id ?? `order-${existingOrders.length + 1}`,
    customer,
    date,
    slotId: slot.id,
    lines: [...merged.values()],
    status: 'new',
  };
  return { ok: true, order };
}

export function canAdvance(order) {
  const index = STATUS_FLOW.indexOf(order.status);
  return index >= 0 && index < STATUS_FLOW.length - 1;
}

// Move one step along new -> baking -> ready -> collected.
// Returns a new order; the input is never mutated. A collected
// (or unknown-status) order is refused by name.
export function advanceOrder(order) {
  if (!canAdvance(order)) return { ok: false, reason: 'already_collected' };
  const next = STATUS_FLOW[STATUS_FLOW.indexOf(order.status) + 1];
  return { ok: true, order: { ...order, status: next } };
}

// The board, grouped by status in flow order. Within a group,
// earliest pickup first (date, then slot start), then customer
// name, so the next thing out of the oven is always on top.
// Groups are returned even when empty so the screen can show
// every stage. Input is never mutated.
export function boardGroups(orders) {
  const slotStart = (order) => getPickupSlot(order.slotId)?.startMinutes ?? 0;
  return STATUS_FLOW.map((status) => ({
    status,
    label: STATUS_LABELS[status],
    orders: orders
      .filter((order) => order.status === status)
      .slice()
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          slotStart(a) - slotStart(b) ||
          a.customer.localeCompare(b.customer),
      ),
  }));
}
