// seedDemo.test.js — tests for the FloristOrderBoard demo seed
// (seedDemo.js). `now` is pinned to a Saturday afternoon, after
// the same-day delivery cut-off, so the due-today deliveries in
// the seed prove they were placed the day before:
// node --test seedDemo.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  seedDemoOrders,
  clearDemoOrders,
  isDemoOrder,
  DEMO_SEED,
} from './seedDemo.js';
import {
  createOrder,
  orderBoard,
  completedRevenueCents,
  orderTotal,
} from './orders.js';
import { dueCounts, orderDueFlag } from './editing.js';

// 19 Dec 2026, 15:30 local — past the 14:00 same-day cut-off.
const NOW = new Date(2026, 11, 19, 15, 30, 0);

function realOrder(orders = []) {
  const created = createOrder(
    {
      customer: 'Real Customer',
      arrangementId: 'seasonal-posy',
      fulfilment: 'pickup',
      deliveryDate: '2026-12-20',
    },
    orders,
    NOW,
  );
  assert.equal(created.ok, true);
  return created;
}

test('seeding an empty board adds eight demo orders, one per seed entry', () => {
  const empty = [];
  const result = seedDemoOrders(empty, NOW);
  assert.equal(result.added, 8);
  assert.deepEqual(result.skipped, []);
  assert.equal(result.orders.length, DEMO_SEED.length);
  assert.deepEqual(
    result.orders.map((order) => order.id),
    [1, 2, 3, 4, 5, 6, 7, 8],
  );
  assert.equal(result.orders.every(isDemoOrder), true);
  // The input list is never mutated.
  assert.deepEqual(empty, []);
});

test('seeded orders cover every status, oldest first', () => {
  const { orders } = seedDemoOrders([], NOW);
  assert.deepEqual(
    orders.map((order) => order.status),
    [
      'completed',
      'ready',
      'arranging',
      'new',
      'ready',
      'arranging',
      'new',
      'new',
    ],
  );
});

test('seeded orders are due yesterday, today and over the next days', () => {
  const { orders } = seedDemoOrders([], NOW);
  assert.deepEqual(
    orders.map((order) => order.deliveryDate),
    [
      '2026-12-18',
      '2026-12-18',
      '2026-12-19',
      '2026-12-19',
      '2026-12-19',
      '2026-12-21',
      '2026-12-20',
      '2026-12-22',
    ],
  );
  // One ready order overdue, three due today; the completed
  // order due yesterday is never flagged.
  assert.deepEqual(dueCounts(orders, NOW), { dueToday: 3, overdue: 1 });
  assert.equal(orderDueFlag(orders[0], NOW), null);
  assert.equal(orderDueFlag(orders[1], NOW), 'overdue');
});

test('seeded orders were placed hours ago, before their due day', () => {
  const { orders } = seedDemoOrders([], NOW);
  assert.deepEqual(
    orders.map(
      (order) => (NOW.getTime() - Date.parse(order.createdAt)) / 3600000,
    ),
    DEMO_SEED.map((entry) => entry.placedHoursAgo),
  );
});

test('seeded totals and fees are the price-list sums in cents', () => {
  const { orders } = seedDemoOrders([], NOW);
  // Classic 8500 + card 500 + local 1200; native 7000 + vase
  // 2500 + metro 1800; premium 12500 + chocolates 2200, free
  // delivery over the threshold; roses 9900 + card 500 + local
  // 1200; two posies 11000 + balloon 1200, pickup; centrepiece
  // 9500 + plant food 800 + metro 1800; orchid 6500 + plant
  // food 800, pickup; wreath 11000 + card 500 + outer 2500.
  assert.deepEqual(
    orders.map((order) => order.total_cents),
    [10200, 11300, 14700, 11600, 12200, 12100, 7300, 14000],
  );
  assert.deepEqual(
    orders.map((order) => order.delivery_fee_cents),
    [1200, 1800, 0, 1200, 0, 1800, 0, 2500],
  );
  for (const order of orders) {
    assert.equal(order.total_cents, orderTotal(order));
  }
  // Exactly one completed order, so the takings are it alone.
  assert.equal(completedRevenueCents(orders), 10200);
});

test('the seeded board reads ready, arranging, then new, earliest due first', () => {
  const { orders } = seedDemoOrders([], NOW);
  assert.deepEqual(
    orderBoard(orders).map((order) => order.id),
    [2, 5, 3, 6, 4, 7, 8],
  );
});

test('seeding is deterministic for a pinned now, and dates move with now', () => {
  assert.deepEqual(seedDemoOrders([], NOW).orders, seedDemoOrders([], NOW).orders);
  const tomorrow = new Date(2026, 11, 20, 9, 0, 0);
  const { orders } = seedDemoOrders([], tomorrow);
  assert.equal(orders[2].deliveryDate, '2026-12-20');
  assert.equal(orders[1].deliveryDate, '2026-12-19');
});

test('seeding a board with a real order adds nothing and touches nothing', () => {
  const { orders: withReal } = realOrder();
  const result = seedDemoOrders(withReal, NOW);
  assert.equal(result.added, 0);
  assert.equal(result.orders, withReal);
  assert.equal(result.skipped.length, DEMO_SEED.length);
  assert.equal(
    result.skipped.every((entry) => entry.reason === 'board-not-empty'),
    true,
  );
});

test('seeding twice never duplicates', () => {
  const first = seedDemoOrders([], NOW);
  const second = seedDemoOrders(first.orders, NOW);
  assert.equal(second.added, 0);
  assert.equal(second.orders.length, 8);
});

test('clearing removes only the demo orders, never a real one', () => {
  const seeded = seedDemoOrders([], NOW).orders;
  const { orders: mixed, order: real } = realOrder(seeded);
  const result = clearDemoOrders(mixed);
  assert.equal(result.removed, 8);
  assert.deepEqual(result.orders, [real]);
  // The mixed list itself is untouched.
  assert.equal(mixed.length, 9);
});

test('clearing keeps orders without the demo flag, including demo: false', () => {
  const { order: real } = realOrder();
  const notDemo = { ...real, id: 99, demo: false };
  const result = clearDemoOrders([real, notDemo]);
  assert.equal(result.removed, 0);
  assert.deepEqual(result.orders, [real, notDemo]);
  assert.deepEqual(clearDemoOrders([]), { orders: [], removed: 0 });
});

test('an emptied board can be seeded again on purpose', () => {
  const seeded = seedDemoOrders([], NOW).orders;
  const cleared = clearDemoOrders(seeded).orders;
  const again = seedDemoOrders(cleared, NOW);
  assert.equal(again.added, 8);
  assert.deepEqual(again.orders, seeded);
});
