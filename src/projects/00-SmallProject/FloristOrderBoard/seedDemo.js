// seedDemo.js — demo orders for the FloristOrderBoard screen.
//
// A first visit (nothing in storage yet — see hasStoredOrders in
// storage.js) opens on eight demo orders spread across every
// status — one completed, two ready, two arranging, three new —
// so the board, the filters, editing and the due flags can be
// tried without taking eight orders by hand first. One ready
// order is a day overdue and three are due today, so both flags
// show; the rest are due over the next three days. "Clear demo
// orders" removes only those seeded orders, never a real one,
// and because clearing saves an empty board, the demo is never
// seeded again on the next visit. An emptied board can load the
// demo again on purpose with "Try demo orders".
//
// The seed is built through createOrder and advanceOrder
// (orders.js), so a demo order is only ever an order the normal
// rules would accept: real price-list lines, totals recomputed
// from the snapshots, and the status reached by walking the
// flow. Seeded orders carry `demo: true`, which is how clearing
// finds them and how the screen labels them. One seed reaches
// the free-delivery threshold, so the free fee shows too, and
// exactly one is completed, so the takings after seeding are
// that order alone.
//
// Two rules, both about not surprising the shop:
// - Seeding only ever fills an empty board. If any order is
//   already there — real or demo — nothing is added and every
//   entry is skipped with reason 'board-not-empty', so demo
//   orders can never land on top of the shop's own orders.
// - Seeding never changes the orders it was given: a new array
//   is returned, the old one is untouched (same shape as
//   orders.js).
//
// Dates are relative to now (dueInDays, placedHoursAgo), so the
// demo stays plausible whenever it is loaded — a fixed date
// would stop being overdue the day after it was written. Every
// order is placed at least the day before it is due, the way
// flower orders usually are, which is also what lets an overdue
// or due-today delivery be created at any hour: at placement
// time its date was still in the future, so neither the
// past-date rule nor the same-day cut-off ever bites. Pass a
// `now` date in tests to pin the seed exactly.
import { createOrder, advanceOrder, localDateString, STATUS_FLOW } from './orders.js';

// One entry per demo order: who ordered, who the flowers are
// for, the arrangement and add-ons, pickup or delivery (with
// zone), the status it should be in, how many hours ago it was
// placed, and its due date as a day offset from today (negative
// means the day has already passed). The seed is listed oldest
// first, the order the orders were taken.
export const DEMO_SEED = [
  {
    customer: 'Tom Baker',
    phone: '0412 000 001',
    recipient: 'Grace Liu',
    arrangementId: 'classic-bouquet',
    qty: 1,
    addOns: [{ addOnId: 'gift-card', qty: 1 }],
    fulfilment: 'delivery',
    deliveryZoneId: 'local',
    message: 'Happy anniversary!',
    status: 'completed',
    placedHoursAgo: 72,
    dueInDays: -1,
  },
  {
    customer: 'Priya Nair',
    phone: '0412 000 002',
    recipient: 'Anika Rao',
    arrangementId: 'native-bunch',
    qty: 1,
    addOns: [{ addOnId: 'glass-vase', qty: 1 }],
    fulfilment: 'delivery',
    deliveryZoneId: 'metro',
    message: '',
    status: 'ready',
    placedHoursAgo: 48,
    dueInDays: -1,
  },
  {
    customer: 'Jack Murphy',
    phone: '0412 000 003',
    recipient: 'Sarah Murphy',
    arrangementId: 'premium-bouquet',
    qty: 1,
    addOns: [{ addOnId: 'chocolates', qty: 1 }],
    fulfilment: 'delivery',
    deliveryZoneId: 'outer',
    message: 'Happy birthday!',
    status: 'arranging',
    placedHoursAgo: 26,
    dueInDays: 0,
  },
  {
    customer: 'Daniel Kim',
    phone: '0412 000 004',
    recipient: 'Hana Kim',
    arrangementId: 'rose-dozen',
    qty: 1,
    addOns: [{ addOnId: 'gift-card', qty: 1 }],
    fulfilment: 'delivery',
    deliveryZoneId: 'local',
    message: 'Thinking of you',
    status: 'new',
    placedHoursAgo: 25,
    dueInDays: 0,
  },
  {
    customer: 'Mia Chen',
    phone: '0412 000 005',
    recipient: '',
    arrangementId: 'seasonal-posy',
    qty: 2,
    addOns: [{ addOnId: 'balloon', qty: 1 }],
    fulfilment: 'pickup',
    message: '',
    status: 'ready',
    placedHoursAgo: 20,
    dueInDays: 0,
  },
  {
    customer: 'Ruby Thompson',
    phone: '0412 000 006',
    recipient: '',
    arrangementId: 'table-centrepiece',
    qty: 1,
    addOns: [{ addOnId: 'plant-food', qty: 1 }],
    fulfilment: 'delivery',
    deliveryZoneId: 'metro',
    message: '',
    status: 'arranging',
    placedHoursAgo: 8,
    dueInDays: 2,
  },
  {
    customer: 'Oliver Smith',
    phone: '0412 000 007',
    recipient: 'Emma Smith',
    arrangementId: 'orchid-plant',
    qty: 1,
    addOns: [{ addOnId: 'plant-food', qty: 1 }],
    fulfilment: 'pickup',
    message: 'Welcome home',
    status: 'new',
    placedHoursAgo: 5,
    dueInDays: 1,
  },
  {
    customer: 'Isla Taylor',
    phone: '0412 000 008',
    recipient: 'The Taylor family',
    arrangementId: 'sympathy-wreath',
    qty: 1,
    addOns: [{ addOnId: 'gift-card', qty: 1 }],
    fulfilment: 'delivery',
    deliveryZoneId: 'outer',
    message: 'With sympathy',
    status: 'new',
    placedHoursAgo: 1,
    dueInDays: 3,
  },
];

export function isDemoOrder(order) {
  return Boolean(order && order.demo === true);
}

// The due date for a seed entry: the shop's local today plus the
// offset, as a YYYY-MM-DD string — local, not UTC, so an evening
// load does not date "today" as tomorrow (see localDateString).
function dueDate(now, dueInDays) {
  return localDateString(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + dueInDays),
  );
}

// Load the demo orders onto an empty board. Returns
// { orders, added, skipped }: `added` is how many went in,
// `skipped` lists the entries that did not, with the reason
// ('board-not-empty', or the orders.js reason such as
// 'unknown-arrangement' if the price list ever drops a seeded
// arrangement). A non-empty board is returned untouched.
export function seedDemoOrders(orders, now = new Date()) {
  if (orders.length > 0) {
    return {
      orders,
      added: 0,
      skipped: DEMO_SEED.map((entry) => ({ ...entry, reason: 'board-not-empty' })),
    };
  }
  let current = orders;
  let added = 0;
  const skipped = [];
  for (const entry of DEMO_SEED) {
    // Placed in the past, due relative to today — see the header
    // for why that keeps every entry inside the order rules.
    const placedAt = new Date(now.getTime() - entry.placedHoursAgo * 3600000);
    const created = createOrder(
      {
        customer: entry.customer,
        phone: entry.phone,
        recipient: entry.recipient,
        arrangementId: entry.arrangementId,
        qty: entry.qty,
        addOns: entry.addOns,
        fulfilment: entry.fulfilment,
        deliveryZoneId: entry.deliveryZoneId,
        deliveryDate: dueDate(now, entry.dueInDays),
        message: entry.message,
      },
      current,
      placedAt,
    );
    if (!created.ok) {
      skipped.push({ ...entry, reason: created.reason });
      continue;
    }
    // Walk the status flow to the seeded status, the same steps
    // the shop would take on the board.
    let board = created.orders;
    let ok = true;
    for (let step = 0; step < STATUS_FLOW.indexOf(entry.status); step += 1) {
      const advanced = advanceOrder(board, created.order.id);
      if (!advanced.ok) {
        ok = false;
        break;
      }
      board = advanced.orders;
    }
    if (!ok) {
      skipped.push({ ...entry, reason: 'cannot-advance' });
      continue;
    }
    current = board.map((order) =>
      order.id === created.order.id ? { ...order, demo: true } : order,
    );
    added += 1;
  }
  return { orders: current, added, skipped };
}

// Remove only the seeded orders. Returns { orders, removed } —
// real orders are never touched, including one that happens to
// carry demo: false.
export function clearDemoOrders(orders) {
  const remaining = orders.filter((order) => !isDemoOrder(order));
  return { orders: remaining, removed: orders.length - remaining.length };
}
