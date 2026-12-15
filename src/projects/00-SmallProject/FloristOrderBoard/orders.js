// orders.js — the order rules for FloristOrderBoard, with no UI
// and no network. Kept pure (plain functions, no React) so the
// rules can be tested with node --test and reused by any front
// end — the same shape as the CafeOrderBoard and BikeRepairBoard
// cases in this repo, so the cases can be compared side by side.
//
// An order is { id, customer, phone, recipient, arrangement,
// addOns, fulfilment, deliveryZone, deliveryDate, message,
// subtotal_cents, delivery_fee_cents, total_cents, status,
// createdAt }. The arrangement line is a snapshot of the catalogue
// at order time — { arrangementId, name, price_cents, stems, qty }
// — and add-on lines are { addOnId, name, price_cents, qty }, so a
// later price change never rewrites what a customer was quoted.
// Money is in CENTS everywhere (see catalogue.js); totals are
// integer sums, never float maths, and are recomputed from the
// lines rather than trusted from storage.
//
// The status flow is one way: new -> arranging -> ready ->
// completed. "Completed" means the flowers left the shop — handed
// to the customer for pickup, or delivered by the van; the screen
// picks the word from the fulfilment. Completed is terminal. A
// cancelled order is removed from the list (there is no
// "cancelled" status to show on the board), and only a new or
// arranging order can be cancelled — once an order is ready the
// flowers are cut and arranged, so the sale stands.
//
// Two delivery rules sit on top of the flow:
// - The fee comes from the delivery zone, and drops to zero once
//   the subtotal reaches the free-delivery threshold. Pickup is
//   always free and carries no zone.
// - Same-day delivery closes at the cut-off hour in catalogue.js.
//   A delivery dated today placed at or after the cut-off is
//   refused; same-day pickup is still allowed. Dates before today
//   are refused for both. "Today" is the shop's local calendar
//   day, taken from the injected `now`, so tests can pin the clock
//   instead of depending on when they run.
//
// The board view shows only the orders the shop still has to act
// on: ready first (waiting at the counter or for the van), then
// arranging, then new — earliest delivery date first within a
// status, oldest first on a tie, so today's flowers are never
// buried under next week's. Completed orders are off the board;
// they count towards the takings only.
//
// Every failure returns a named reason, not a thrown error, so the
// UI can show the right message for each one instead of a generic
// "something went wrong". The order list is treated as immutable:
// a new array is returned, the old one is untouched, so React
// state updates stay predictable.
import {
  getArrangement,
  getAddOn,
  getDeliveryZone,
  FREE_DELIVERY_THRESHOLD_CENTS,
  SAME_DAY_DELIVERY_CUTOFF_HOUR,
} from './catalogue.js';

export const STATUS_FLOW = ['new', 'arranging', 'ready', 'completed'];

export const STATUS_LABELS = {
  new: 'New',
  arranging: 'Arranging',
  ready: 'Ready',
  completed: 'Completed',
};

export const FULFILMENTS = ['pickup', 'delivery'];

// Formats a cents amount for the screen only — the only place
// dollars appear. The stored value stays in cents.
export function formatPriceCents(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

// The flowers + add-ons subtotal for an order, in cents, from its
// lines. Recomputed from the lines rather than trusting a stored
// subtotal, so the two can never disagree.
export function orderSubtotal(order) {
  const arrangement = order.arrangement.price_cents * order.arrangement.qty;
  const addOns = order.addOns.reduce(
    (sum, line) => sum + line.price_cents * line.qty,
    0,
  );
  return arrangement + addOns;
}

// The delivery fee for a subtotal and zone: free for pickup (no
// zone), free once the subtotal reaches the threshold, otherwise
// the zone fee. Pure, so the screen can quote the fee live while
// the form is being filled in.
export function deliveryFeeCents(subtotalCents, deliveryZone) {
  if (!deliveryZone) return 0;
  if (subtotalCents >= FREE_DELIVERY_THRESHOLD_CENTS) return 0;
  return deliveryZone.fee_cents;
}

// The full amount the customer pays, in cents: subtotal plus the
// delivery fee, both recomputed from the order's own lines and
// zone snapshot.
export function orderTotal(order) {
  const subtotal = orderSubtotal(order);
  return subtotal + deliveryFeeCents(subtotal, order.deliveryZone);
}

// Total stems in the order — the florist's rough guide to how much
// bench work and cooler space it takes.
export function orderStems(order) {
  return order.arrangement.stems * order.arrangement.qty;
}

// The local calendar day of a Date as YYYY-MM-DD. Built from the
// local getters, not toISOString, so an evening order in Sydney is
// not dated tomorrow by UTC.
export function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isValidDateString(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  // Reject overflow dates like 2026-02-31, which Date would
  // otherwise roll silently into March.
  const parsed = new Date(year, month - 1, day);
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
}

function nextId(orders) {
  return orders.reduce((max, order) => Math.max(max, order.id), 0) + 1;
}

// Places an order. Returns { ok: true, order, orders } with the
// new list, or { ok: false, reason } with a named reason and the
// list untouched. `now` is injectable so the same-day cut-off and
// past-date rules can be tested against a pinned clock.
export function createOrder(input, orders, now = new Date()) {
  const customer = (input.customer || '').trim();
  if (!customer) return { ok: false, reason: 'missing-customer' };

  const arrangement = getArrangement(input.arrangementId);
  if (!arrangement) return { ok: false, reason: 'unknown-arrangement' };

  const qty = input.qty === undefined ? 1 : input.qty;
  if (!Number.isInteger(qty) || qty <= 0) {
    return { ok: false, reason: 'invalid-qty' };
  }

  const addOnLines = [];
  for (const requested of input.addOns || []) {
    const addOn = getAddOn(requested.addOnId);
    if (!addOn) return { ok: false, reason: 'unknown-add-on' };
    if (!Number.isInteger(requested.qty) || requested.qty <= 0) {
      return { ok: false, reason: 'invalid-add-on-qty' };
    }
    addOnLines.push({
      addOnId: addOn.id,
      name: addOn.name,
      price_cents: addOn.price_cents,
      qty: requested.qty,
    });
  }

  const fulfilment = input.fulfilment || 'pickup';
  if (!FULFILMENTS.includes(fulfilment)) {
    return { ok: false, reason: 'unknown-fulfilment' };
  }

  let deliveryZone = null;
  if (fulfilment === 'delivery') {
    const zone = getDeliveryZone(input.deliveryZoneId);
    if (!zone) return { ok: false, reason: 'unknown-delivery-zone' };
    // Snapshot the zone like the price lines: a later fee change
    // never rewrites what this customer was quoted.
    deliveryZone = { zoneId: zone.id, name: zone.name, fee_cents: zone.fee_cents };
  }

  if (!isValidDateString(input.deliveryDate)) {
    return { ok: false, reason: 'invalid-delivery-date' };
  }
  const today = localDateString(now);
  if (input.deliveryDate < today) {
    return { ok: false, reason: 'delivery-date-in-past' };
  }
  if (
    fulfilment === 'delivery' &&
    input.deliveryDate === today &&
    now.getHours() >= SAME_DAY_DELIVERY_CUTOFF_HOUR
  ) {
    return { ok: false, reason: 'same-day-cutoff-passed' };
  }

  const order = {
    id: nextId(orders),
    customer,
    phone: (input.phone || '').trim(),
    // Who the flowers are for; defaults to the customer for the
    // common case of buying for yourself.
    recipient: (input.recipient || '').trim() || customer,
    arrangement: {
      arrangementId: arrangement.id,
      name: arrangement.name,
      price_cents: arrangement.price_cents,
      stems: arrangement.stems,
      qty,
    },
    addOns: addOnLines,
    fulfilment,
    deliveryZone,
    deliveryDate: input.deliveryDate,
    message: (input.message || '').trim(),
    status: 'new',
    createdAt: now.toISOString(),
  };
  order.subtotal_cents = orderSubtotal(order);
  order.delivery_fee_cents = deliveryFeeCents(order.subtotal_cents, deliveryZone);
  order.total_cents = order.subtotal_cents + order.delivery_fee_cents;

  return { ok: true, order, orders: [...orders, order] };
}

function replaceOrder(orders, updated) {
  return orders.map((order) => (order.id === updated.id ? updated : order));
}

// One step along new -> arranging -> ready -> completed. Completed
// is terminal. Returns { ok: true, order, orders } or a named
// reason ('order-not-found', 'already-completed').
export function advanceOrder(orders, id) {
  const order = orders.find((candidate) => candidate.id === id);
  if (!order) return { ok: false, reason: 'order-not-found' };
  const step = STATUS_FLOW.indexOf(order.status);
  if (step === STATUS_FLOW.length - 1) {
    return { ok: false, reason: 'already-completed' };
  }
  const updated = { ...order, status: STATUS_FLOW[step + 1] };
  return { ok: true, order: updated, orders: replaceOrder(orders, updated) };
}

// Removes an order from the board. Allowed while new or arranging;
// never once ready (the flowers are cut) or completed (the money
// is taken).
export function cancelOrder(orders, id) {
  const order = orders.find((candidate) => candidate.id === id);
  if (!order) return { ok: false, reason: 'order-not-found' };
  if (order.status === 'ready' || order.status === 'completed') {
    return { ok: false, reason: 'cannot-cancel' };
  }
  return { ok: true, orders: orders.filter((candidate) => candidate.id !== id) };
}

const BOARD_ORDER = { ready: 0, arranging: 1, new: 2 };

// The board: ready first, then arranging, then new; earliest
// delivery date first within a status, oldest first on a tie.
// Completed orders are off the board.
export function orderBoard(orders) {
  return orders
    .filter((order) => order.status !== 'completed')
    .sort((a, b) => {
      const byStatus = BOARD_ORDER[a.status] - BOARD_ORDER[b.status];
      if (byStatus !== 0) return byStatus;
      if (a.deliveryDate !== b.deliveryDate) {
        return a.deliveryDate < b.deliveryDate ? -1 : 1;
      }
      return a.id - b.id;
    });
}

// The takings: completed orders only, at the total each customer
// actually paid (delivery fee included).
export function completedRevenueCents(orders) {
  return orders
    .filter((order) => order.status === 'completed')
    .reduce((sum, order) => sum + orderTotal(order), 0);
}
