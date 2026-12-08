// seedDemo.js — demo orders for the CafeOrderBoard screen.
//
// "Try demo orders" loads six realistic orders for a busy morning
// — spread across the board (two new, two preparing, one ready,
// one collected) — so the screen can be shown, filtered, searched
// and advanced without taking six orders by hand first. "Clear
// demo orders" removes only those seeded orders, never a real one.
//
// The seed is built through createOrder and advanceOrder
// (orders.js), so a demo order is only ever an order the normal
// rules would accept: the items are real menu items, the totals
// are recomputed from the lines, and the status is reached by
// walking the flow. Seeded orders carry `demo: true`, which is
// how clearing finds them and how the screen knows one is
// already there.
//
// Two rules, both about not surprising the counter:
// - Seeding twice never duplicates: an entry is skipped when a
//   demo order with the same items is already on the board. The
//   button can be pressed as often as anyone likes.
// - Seeding never changes the orders it was given: a new array
//   is returned, the old one is untouched (same shape as
//   orders.js). A real order is never touched, whatever it holds.
//
// Times are relative to now (minutesAgo), so the demo stays
// plausible whenever it is pressed — a fixed time would go stale
// the hour after it was written, and the kitchen's waiting times
// would be wrong. Pass a `now` date in tests to pin the times.
import { createOrder, advanceOrder, STATUS_FLOW } from './orders.js';

// One entry per demo order: the items, the status it should be
// in, and how many minutes ago it was placed. The board order in
// the seed is the morning as it happened, oldest first.
export const DEMO_SEED = [
  {
    items: [
      { menuId: 'flat-white', qty: 1 },
      { menuId: 'bacon-egg-roll', qty: 1 },
    ],
    status: 'collected',
    minutesAgo: 35,
  },
  {
    items: [
      { menuId: 'flat-white', qty: 2 },
      { menuId: 'banana-bread', qty: 1 },
    ],
    status: 'ready',
    minutesAgo: 25,
  },
  {
    items: [
      { menuId: 'oat-latte', qty: 1 },
      { menuId: 'ham-cheese-croissant', qty: 1 },
    ],
    status: 'preparing',
    minutesAgo: 18,
  },
  {
    items: [
      { menuId: 'chai-latte', qty: 1 },
      { menuId: 'smashed-avo', qty: 1 },
    ],
    status: 'preparing',
    minutesAgo: 12,
  },
  {
    items: [{ menuId: 'long-black', qty: 2 }],
    status: 'new',
    minutesAgo: 5,
  },
  {
    items: [
      { menuId: 'banana-bread', qty: 2 },
      { menuId: 'long-black', qty: 1 },
    ],
    status: 'new',
    minutesAgo: 2,
  },
];

export function isDemoOrder(order) {
  return Boolean(order && order.demo === true);
}

// The items of an order, as one string — the dedupe key. The
// lines are sorted by menu item first, so the same order built
// in a different order still matches.
function itemsSignature(items) {
  return [...items]
    .sort((a, b) => (a.menuId < b.menuId ? -1 : a.menuId > b.menuId ? 1 : 0))
    .map((line) => `${line.menuId}:${line.qty}`)
    .join(',');
}

// Load the demo orders onto the board. Returns
// { orders, added, skipped }: `added` is how many went in,
// `skipped` lists the entries that did not, with the reason
// ('already-seeded', or the orders.js reason such as
// 'unknown-menu-item' if the menu ever drops a seeded item).
export function seedDemoOrders(orders, now = new Date()) {
  let current = orders;
  let added = 0;
  const skipped = [];
  for (const entry of DEMO_SEED) {
    const signature = itemsSignature(entry.items);
    if (
      current.some(
        (order) => isDemoOrder(order) && itemsSignature(order.items) === signature,
      )
    ) {
      skipped.push({ ...entry, reason: 'already-seeded' });
      continue;
    }
    const created = createOrder({ items: entry.items }, current);
    if (!created.ok) {
      skipped.push({ ...entry, reason: created.reason });
      continue;
    }
    // Walk the status flow to the seeded status, then set the
    // placed time so the kitchen waiting times look like a real
    // morning. A collected order is the only one that counts in
    // the day takings — exactly one seed is collected, so the
    // takings after seeding are that order alone.
    let seeded = created.order;
    let board = created.orders;
    const steps = STATUS_FLOW.indexOf(entry.status);
    let ok = true;
    for (let i = 0; i < steps; i += 1) {
      const advanced = advanceOrder(seeded.id, board);
      if (!advanced.ok) {
        ok = false;
        break;
      }
      seeded = advanced.order;
      board = advanced.orders;
    }
    if (!ok) {
      skipped.push({ ...entry, reason: 'cannot-advance' });
      continue;
    }
    seeded = {
      ...seeded,
      createdAt: new Date(now.getTime() - entry.minutesAgo * 60000).toISOString(),
      demo: true,
    };
    current = board.map((order) => (order.id === seeded.id ? seeded : order));
    added += 1;
  }
  return { orders: current, added, skipped };
}

// Remove only the seeded orders. Returns
// { orders, removed } — real orders are never touched.
export function clearDemoOrders(orders) {
  const remaining = orders.filter((order) => !isDemoOrder(order));
  return { orders: remaining, removed: orders.length - remaining.length };
}
