// stats.test.js — tests for the CafeOrderBoard day summary.
// Pure functions, so node --test runs them with no browser and no
// build step: node --test stats.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrder, advanceOrder, voidOrder } from './orders.js';
import {
  revenueCents,
  countsByStatus,
  averageItemsPerOrder,
  busiestHour,
  topSellingItem,
  daySummary,
} from './stats.js';

// A small board with one order per status (two collected), fixed
// creation times so the busiest hour is deterministic (UTC):
// #1 collected, flat white x1 + banana bread x1, 07:15 (1300c)
// #2 collected, flat white x2, 07:40 (1100c)
// #3 ready, oat latte x1, 08:05 (600c)
// #4 preparing, long black x3, 08:20 (1500c)
// #5 new, chai latte x1 + banana bread x2, 09:10 (2150c)
// Revenue 2400c; 11 items over 5 orders (average 2.2); busiest
// hour 07 (2 orders, tied with 08, earliest wins); top item
// Flat White (3 units, tied with Banana Bread and Long Black,
// first on the board wins).
function makeStatsBoard() {
  const first = createOrder(
    {
      items: [
        { menuId: 'flat-white', qty: 1 },
        { menuId: 'banana-bread', qty: 1 },
      ],
    },
    [],
  );
  const second = createOrder({ items: [{ menuId: 'flat-white', qty: 2 }] }, first.orders);
  const third = createOrder({ items: [{ menuId: 'oat-latte', qty: 1 }] }, second.orders);
  const fourth = createOrder({ items: [{ menuId: 'long-black', qty: 3 }] }, third.orders);
  const fifth = createOrder(
    {
      items: [
        { menuId: 'chai-latte', qty: 1 },
        { menuId: 'banana-bread', qty: 2 },
      ],
    },
    fourth.orders,
  );
  let orders = fifth.orders;
  for (let i = 0; i < 3; i += 1) {
    orders = advanceOrder(1, orders).orders;
    orders = advanceOrder(2, orders).orders;
  }
  orders = advanceOrder(3, orders).orders;
  orders = advanceOrder(3, orders).orders;
  orders = advanceOrder(4, orders).orders;
  const createdAt = {
    1: '2026-12-10T07:15:00.000Z',
    2: '2026-12-10T07:40:00.000Z',
    3: '2026-12-10T08:05:00.000Z',
    4: '2026-12-10T08:20:00.000Z',
    5: '2026-12-10T09:10:00.000Z',
  };
  return orders.map((order) => ({ ...order, createdAt: createdAt[order.id] }));
}

// --- Empty board ---------------------------------------------------------

test('empty board: revenue is 0', () => {
  assert.equal(revenueCents([]), 0);
});

test('empty board: every status count is 0', () => {
  assert.deepEqual(countsByStatus([]), {
    new: 0,
    preparing: 0,
    ready: 0,
    collected: 0,
  });
});

test('empty board: average items per order is 0', () => {
  assert.equal(averageItemsPerOrder([]), 0);
});

test('empty board: busiest hour and top item are null', () => {
  assert.equal(busiestHour([]), null);
  assert.equal(topSellingItem([]), null);
});

test('empty board: daySummary is all zeros and nulls', () => {
  assert.deepEqual(daySummary([]), {
    totalOrders: 0,
    revenueCents: 0,
    countsByStatus: { new: 0, preparing: 0, ready: 0, collected: 0 },
    averageItemsPerOrder: 0,
    busiestHour: null,
    topSellingItem: null,
  });
});

// --- Revenue -------------------------------------------------------------

test('revenue counts collected orders only', () => {
  // #1 and #2 collected (1300c + 1100c); #3 ready, #4 preparing
  // and #5 new add nothing.
  assert.equal(revenueCents(makeStatsBoard()), 2400);
});

test('revenue excludes a voided order — it leaves the board', () => {
  const board = makeStatsBoard();
  // #3 is ready: the order the staff would void (made wrong).
  // Before the void it already adds nothing to the revenue, and
  // after voidOrder removes it the revenue is unchanged — a
  // voided order can never count, because there is no voided
  // status to show and the order is gone from the board.
  assert.equal(revenueCents(board), 2400);
  const result = voidOrder(3, board);
  assert.equal(result.ok, true);
  assert.equal(revenueCents(result.orders), 2400);
  assert.equal(result.orders.length, 4);
});

// --- Counts by status ----------------------------------------------------

test('countsByStatus counts every status on the board', () => {
  assert.deepEqual(countsByStatus(makeStatsBoard()), {
    new: 1,
    preparing: 1,
    ready: 1,
    collected: 2,
  });
});

test('countsByStatus ignores a status outside the flow', () => {
  const board = makeStatsBoard();
  const stray = {
    ...board[0],
    id: 99,
    status: 'cancelled',
  };
  assert.deepEqual(countsByStatus([...board, stray]), {
    new: 1,
    preparing: 1,
    ready: 1,
    collected: 2,
  });
});

// --- Average items -------------------------------------------------------

test('average items per order counts units, not lines', () => {
  // 11 units over 5 orders.
  assert.equal(averageItemsPerOrder(makeStatsBoard()), 2.2);
});

test('average items per order can be fractional', () => {
  const first = createOrder({ items: [{ menuId: 'flat-white', qty: 2 }] }, []);
  const second = createOrder(
    {
      items: [
        { menuId: 'oat-latte', qty: 1 },
        { menuId: 'banana-bread', qty: 2 },
      ],
    },
    first.orders,
  );
  // 5 units over 2 orders.
  assert.equal(averageItemsPerOrder(second.orders), 2.5);
});

// --- Busiest hour --------------------------------------------------------

test('busiestHour picks the hour with the most orders', () => {
  const first = createOrder({ items: [{ menuId: 'flat-white', qty: 1 }] }, []);
  const second = createOrder({ items: [{ menuId: 'oat-latte', qty: 1 }] }, first.orders);
  const third = createOrder({ items: [{ menuId: 'long-black', qty: 1 }] }, second.orders);
  const orders = third.orders.map((order, index) => ({
    ...order,
    createdAt: ['2026-12-10T07:05:00.000Z', '2026-12-10T07:50:00.000Z', '2026-12-10T11:20:00.000Z'][
      index
    ],
  }));
  assert.deepEqual(busiestHour(orders), { hour: 7, count: 2 });
});

test('busiestHour ties go to the earliest hour', () => {
  // 07 and 08 both have 2 orders; 09 has 1. The answer is 07.
  assert.deepEqual(busiestHour(makeStatsBoard()), { hour: 7, count: 2 });
});

// --- Top-selling item ----------------------------------------------------

test('topSellingItem counts units across every order', () => {
  // Flat White: 1 + 2 = 3 units, the most on the board.
  assert.deepEqual(topSellingItem(makeStatsBoard()), { name: 'Flat White', qty: 3 });
});

test('topSellingItem ties go to the item first on the board', () => {
  // Flat White, Banana Bread and Long Black all sold 3 units;
  // Flat White appears first (#1, first line), so it wins.
  const board = makeStatsBoard();
  const top = topSellingItem(board);
  assert.equal(top.name, 'Flat White');
  assert.equal(top.qty, 3);
});

// --- Whole summary -------------------------------------------------------

test('daySummary composes every figure for the board', () => {
  assert.deepEqual(daySummary(makeStatsBoard()), {
    totalOrders: 5,
    revenueCents: 2400,
    countsByStatus: { new: 1, preparing: 1, ready: 1, collected: 2 },
    averageItemsPerOrder: 2.2,
    busiestHour: { hour: 7, count: 2 },
    topSellingItem: { name: 'Flat White', qty: 3 },
  });
});

test('stats do not mutate the input array', () => {
  const board = makeStatsBoard();
  const before = JSON.stringify(board);
  daySummary(board);
  assert.equal(JSON.stringify(board), before);
});
