// editing.js — editing an order, and due flags, for
// FloristOrderBoard. Pure functions over the orders array (no
// React, no localStorage), so they can be tested with node --test
// — the same shape as orders.js and filters.js.
//
// Customers change their minds: a different arrangement, an extra
// vase, delivery instead of pickup, a new date, a corrected card
// message. An order can be edited while it is still new or
// arranging — the same window in which it can be cancelled. Once
// it is ready the flowers are cut and arranged, so the order
// stands as taken; a completed order is history.
//
// Editing reuses the placement rules from orders.js (same named
// failure reasons), with three differences that matter:
//
// - Unchanged lines keep their quoted prices. The arrangement,
//   add-on and delivery-zone snapshots taken when the order was
//   placed survive an edit that does not change them, so fixing a
//   phone number never re-prices the order from today's price
//   list. A line that does change is priced from the current
//   catalogue — that part of the order is being re-quoted.
// - The date rules only bite on a change. An overdue order can
//   still have its phone number or message fixed without moving
//   its date, and a same-day delivery booked before the cut-off
//   can be edited after it. Moving the date into the past, or
//   onto today for delivery after the cut-off, or switching a
//   same-day pickup to delivery after the cut-off, is refused
//   with the same reasons as placement.
// - Identity survives: id, status, createdAt (and the demo flag,
//   when present) are carried over, and totals are recomputed
//   from the lines, so storage.js still accepts the result.
//
// Due flags answer the other morning question — what must go out
// today, and what is already late? An order still on the board
// (not completed) whose date is today is 'due-today'; one whose
// date has passed is 'overdue', ready orders included: flowers
// waiting past their day are the most urgent thing in the shop.
// A completed order is never flagged — it already left.
import {
  getArrangement,
  getAddOn,
  getDeliveryZone,
  SAME_DAY_DELIVERY_CUTOFF_HOUR,
} from './catalogue.js';
import {
  FULFILMENTS,
  deliveryFeeCents,
  localDateString,
  orderSubtotal,
} from './orders.js';

// Whether an order can still be edited: new or arranging, the
// same window as cancelling. Ready and completed orders stand.
export function canEditOrder(order) {
  return Boolean(order) && (order.status === 'new' || order.status === 'arranging');
}

// Edits one order in place in the list. `input` has the same
// shape as createOrder's input. Returns { ok: true, order,
// orders } with a new list, or { ok: false, reason } —
// 'order-not-found', 'cannot-edit', or one of the placement
// reasons from orders.js — with the list untouched. `now` is
// injectable so the date rules can be tested against a pinned
// clock. The input list is never mutated.
export function editOrder(orders, id, input, now = new Date()) {
  const existing = orders.find((candidate) => candidate.id === id);
  if (!existing) return { ok: false, reason: 'order-not-found' };
  if (!canEditOrder(existing)) return { ok: false, reason: 'cannot-edit' };

  const customer = (input.customer || '').trim();
  if (!customer) return { ok: false, reason: 'missing-customer' };

  const arrangement = getArrangement(input.arrangementId);
  if (!arrangement) return { ok: false, reason: 'unknown-arrangement' };

  const qty = input.qty === undefined ? 1 : input.qty;
  if (!Number.isInteger(qty) || qty <= 0) {
    return { ok: false, reason: 'invalid-qty' };
  }
  // Same arrangement as ordered: keep the quoted snapshot (name,
  // price, stems) and only the quantity may change. A different
  // arrangement is a new quote from the current price list.
  const arrangementLine =
    existing.arrangement.arrangementId === arrangement.id
      ? { ...existing.arrangement, qty }
      : {
          arrangementId: arrangement.id,
          name: arrangement.name,
          price_cents: arrangement.price_cents,
          stems: arrangement.stems,
          qty,
        };

  const addOnLines = [];
  for (const requested of input.addOns || []) {
    const addOn = getAddOn(requested.addOnId);
    if (!addOn) return { ok: false, reason: 'unknown-add-on' };
    if (!Number.isInteger(requested.qty) || requested.qty <= 0) {
      return { ok: false, reason: 'invalid-add-on-qty' };
    }
    const quoted = existing.addOns.find((line) => line.addOnId === addOn.id);
    addOnLines.push(
      quoted
        ? { ...quoted, qty: requested.qty }
        : {
            addOnId: addOn.id,
            name: addOn.name,
            price_cents: addOn.price_cents,
            qty: requested.qty,
          },
    );
  }

  const fulfilment = input.fulfilment || 'pickup';
  if (!FULFILMENTS.includes(fulfilment)) {
    return { ok: false, reason: 'unknown-fulfilment' };
  }

  let deliveryZone = null;
  if (fulfilment === 'delivery') {
    const zone = getDeliveryZone(input.deliveryZoneId);
    if (!zone) return { ok: false, reason: 'unknown-delivery-zone' };
    // Same zone as ordered: keep the quoted fee.
    deliveryZone =
      existing.deliveryZone && existing.deliveryZone.zoneId === zone.id
        ? { ...existing.deliveryZone }
        : { zoneId: zone.id, name: zone.name, fee_cents: zone.fee_cents };
  }

  if (!isValidDateString(input.deliveryDate)) {
    return { ok: false, reason: 'invalid-delivery-date' };
  }
  const today = localDateString(now);
  const dateChanged = input.deliveryDate !== existing.deliveryDate;
  if (dateChanged && input.deliveryDate < today) {
    return { ok: false, reason: 'delivery-date-in-past' };
  }
  // The cut-off bites when the edit puts a delivery onto today:
  // moving the date to today, or switching today's pickup to
  // delivery. A same-day delivery booked before the cut-off can
  // still be edited after it — the van run already has it.
  const putsDeliveryToday =
    fulfilment === 'delivery' &&
    input.deliveryDate === today &&
    (dateChanged || existing.fulfilment !== 'delivery');
  if (putsDeliveryToday && now.getHours() >= SAME_DAY_DELIVERY_CUTOFF_HOUR) {
    return { ok: false, reason: 'same-day-cutoff-passed' };
  }

  const order = {
    ...existing,
    customer,
    phone: (input.phone || '').trim(),
    recipient: (input.recipient || '').trim() || customer,
    arrangement: arrangementLine,
    addOns: addOnLines,
    fulfilment,
    deliveryZone,
    deliveryDate: input.deliveryDate,
    message: (input.message || '').trim(),
  };
  order.subtotal_cents = orderSubtotal(order);
  order.delivery_fee_cents = deliveryFeeCents(order.subtotal_cents, deliveryZone);
  order.total_cents = order.subtotal_cents + order.delivery_fee_cents;

  return {
    ok: true,
    order,
    orders: orders.map((candidate) => (candidate.id === id ? order : candidate)),
  };
}

function isValidDateString(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  // Reject overflow dates like 2026-02-31, which Date would
  // otherwise roll silently into March — same rule as orders.js.
  const parsed = new Date(year, month - 1, day);
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
}

// The due flag for one order against the shop's local day:
// 'overdue' when its date has passed and it is still on the
// board, 'due-today' when its date is today, otherwise null.
// Completed orders are never flagged. `now` is injectable so the
// flag can be tested against a pinned clock.
export function orderDueFlag(order, now = new Date()) {
  if (!order || order.status === 'completed') return null;
  const today = localDateString(now);
  if (order.deliveryDate < today) return 'overdue';
  if (order.deliveryDate === today) return 'due-today';
  return null;
}

// How many board orders are due today and how many are overdue —
// the morning glance above the board. Completed orders count in
// neither.
export function dueCounts(orders, now = new Date()) {
  let dueToday = 0;
  let overdue = 0;
  for (const order of orders) {
    const flag = orderDueFlag(order, now);
    if (flag === 'due-today') dueToday += 1;
    if (flag === 'overdue') overdue += 1;
  }
  return { dueToday, overdue };
}
