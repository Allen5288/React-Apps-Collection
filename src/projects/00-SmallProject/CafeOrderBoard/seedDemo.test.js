// seedDemo.test.js — tests for the CafeOrderBoard demo seed
// (seedDemo.js). Times are pinned with a fixed `now`, so the
// placed times are deterministic: node --test seedDemo.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  seedDemoOrders,
  clearDemoOrders,
  isDemoOrder,
  DEMO_SEED,
} from './seedDemo.js';
import { createOrder, dayTakings } from './orders.js';

const NOW = new Date('2026-12-09T08:00:00.000Z');

function orderIds(orders) {
  return orders.map((order) => order.id);
}

test('seeding an empty board adds six demo orders, one per seed entry', () => {
  const result = seedDemoOrders([], NOW);
  assert.equal(result.added, 6);
  assert.deepEqual(result.skipped, []);
  assert.equal(result.orders.length, 6);
  assert.deepEqual(orderIds(result.orders), [1, 2, 3, 4, 5, 6]);
  assert.equal(result.orders.every(isDemoOrder), true);
});

test('seeded orders have the planned statuses, oldest first', () => {
  const { orders } = seedDemoOrders([], NOW);
  assert.deepEqual(
    orders.map((order) => order.status),
    ['collected', 'ready', 'preparing', 'preparing', 'new', 'new'],
  );
});

test('seeded orders have the planned totals in cents', () => {
  const { orders } = seedDemoOrders([], NOW);
  // 1 flat white + 1 bacon & egg roll = 550 + 1400 = 1950.
  // 2 flat white + 1 banana bread = 1100 + 750 = 1850.
  // 1 oat latte + 1 ham & cheese croissant = 600 + 950 = 1550.
  // 1 chai latte + 1 smashed avo = 650 + 1800 = 2450.
  // 2 long black = 1000. 2 banana bread + 1 long black = 2000.
  assert.deepEqual(
    orders.map((order) => order.total_cents),
    [1950, 1850, 1550, 2450, 1000, 2000],
  );
});

test('seeded orders are placed minutes ago, relative to now', () => {
  const { orders } = seedDemoOrders([], NOW);
  assert.deepEqual(
    orders.map((order) => order.createdAt),
    [
      '2026-12-09T07:25:00.000Z',
      '2026-12-09T07:35:00.000Z',
      '2026-12-09T07:42:00.000Z',
      '2026-12-09T07:48:00.000Z',
      '2026-12-09T07:55:00.000Z',
      '2026-12-09T07:58:00.000Z',
    ],
  );
});

test('only the collected seed counts in the day takings', () => {
  const { orders } = seedDemoOrders([], NOW);
  assert.equal(dayTakings(orders), 1950);
});

test('seeding twice never duplicates — every entry is skipped', () => {
  const first = seedDemoOrders([], NOW);
  const second = seedDemoOrders(first.orders, NOW);
  assert.equal(second.added, 0);
  assert.equal(second.orders.length, 6);
  assert.equal(second.skipped.length, 6);
  assert.equal(
    second.skipped.every((entry) => entry.reason === 'already-seeded'),
    true,
  );
});

test('seeding keeps real orders and continues their ids', () => {
  const real = createOrder({ items: [{ menuId: 'long-black', qty: 1 }] }, []);
  const result = seedDemoOrders(real.orders, NOW);
  assert.equal(result.added, 6);
  assert.equal(result.orders.length, 7);
  assert.equal(result.orders[0].id, 1);
  assert.equal(isDemoOrder(result.orders[0]), false);
  assert.deepEqual(orderIds(result.orders.slice(1)), [2, 3, 4, 5, 6, 7]);
});

test('clearDemoOrders removes only the demo orders', () => {
  const real = createOrder({ items: [{ menuId: 'long-black', qty: 1 }] }, []);
  const seeded = seedDemoOrders(real.orders, NOW);
  const cleared = clearDemoOrders(seeded.orders);
  assert.equal(cleared.removed, 6);
  assert.deepEqual(cleared.orders, real.orders);
});

test('clearDemoOrders on a board with no demo orders removes nothing', () => {
  const real = createOrder({ items: [{ menuId: 'long-black', qty: 1 }] }, []);
  const cleared = clearDemoOrders(real.orders);
  assert.equal(cleared.removed, 0);
  assert.deepEqual(cleared.orders, real.orders);
  assert.deepEqual(clearDemoOrders([]), { orders: [], removed: 0 });
});

test('seedDemoOrders does not mutate the input array', () => {
  const real = createOrder({ items: [{ menuId: 'long-black', qty: 1 }] }, []);
  const before = JSON.stringify(real.orders);
  const result = seedDemoOrders(real.orders, NOW);
  assert.equal(JSON.stringify(real.orders), before);
  assert.notEqual(result.orders, real.orders);
});

test('clearDemoOrders does not mutate the input array', () => {
  const seeded = seedDemoOrders([], NOW).orders;
  const before = JSON.stringify(seeded);
  const cleared = clearDemoOrders(seeded);
  assert.equal(JSON.stringify(seeded), before);
  assert.notEqual(cleared.orders, seeded);
});

test('isDemoOrder is false for real orders and non-orders', () => {
  const real = createOrder({ items: [{ menuId: 'long-black', qty: 1 }] }, []);
  assert.equal(isDemoOrder(real.orders[0]), false);
  assert.equal(isDemoOrder(null), false);
  assert.equal(isDemoOrder({}), false);
  assert.equal(isDemoOrder({ demo: false }), false);
});

test('the seed plan covers every status on the board', () => {
  const statuses = new Set(DEMO_SEED.map((entry) => entry.status));
  assert.deepEqual([...statuses].sort(), ['collected', 'new', 'preparing', 'ready']);
});
