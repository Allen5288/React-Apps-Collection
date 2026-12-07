// orders.test.js — tests for the CafeOrderBoard order rules.
// Pure functions, so node --test runs them with no browser and no
// build step: node --test orders.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createOrder,
  advanceOrder,
  cancelOrder,
  editOrder,
  voidOrder,
  kitchenQueue,
  dayTakings,
  orderTotal,
  formatPriceCents,
  filterByStatus,
  searchOrders,
  sortQueue,
} from './orders.js';

// 2 x flat white (550c) + 1 x banana bread (750c) = 1850c exactly.
// Integer cents, so there is no 18.4999999 to round away.
test('totals are exact cents: 2 flat whites + 1 banana bread = 1850', () => {
  const result = createOrder(
    {
      items: [
        { menuId: 'flat-white', qty: 2 },
        { menuId: 'banana-bread', qty: 1 },
      ],
    },
    [],
  );
  assert.equal(result.ok, true);
  assert.equal(result.order.total_cents, 1850);
  assert.equal(orderTotal(result.order), 1850);
  assert.equal(formatPriceCents(result.order.total_cents), '$18.50');
});

test('order lines snapshot the menu name and price at order time', () => {
  const result = createOrder({ items: [{ menuId: 'oat-latte', qty: 1 }] }, []);
  assert.equal(result.ok, true);
  assert.deepEqual(result.order.items, [
    { menuId: 'oat-latte', name: 'Oat Latte', price_cents: 600, qty: 1 },
  ]);
  assert.equal(result.order.status, 'new');
  assert.equal(typeof result.order.createdAt, 'string');
});

test('unknown menu item is rejected', () => {
  const result = createOrder({ items: [{ menuId: 'unicorn-frappe', qty: 1 }] }, []);
  assert.deepEqual(result, { ok: false, reason: 'unknown-menu-item' });
});

test('empty order is rejected', () => {
  assert.deepEqual(createOrder({ items: [] }, []), { ok: false, reason: 'empty-order' });
  assert.deepEqual(createOrder({}, []), { ok: false, reason: 'empty-order' });
});

test('qty 0 is rejected', () => {
  const result = createOrder({ items: [{ menuId: 'flat-white', qty: 0 }] }, []);
  assert.deepEqual(result, { ok: false, reason: 'invalid-qty' });
});

test('fractional qty is rejected', () => {
  const result = createOrder({ items: [{ menuId: 'flat-white', qty: 1.5 }] }, []);
  assert.deepEqual(result, { ok: false, reason: 'invalid-qty' });
});

test('missing qty is rejected', () => {
  const result = createOrder({ items: [{ menuId: 'flat-white' }] }, []);
  assert.deepEqual(result, { ok: false, reason: 'invalid-qty' });
});

test('status flows new -> preparing -> ready -> collected', () => {
  const created = createOrder({ items: [{ menuId: 'long-black', qty: 1 }] }, []);
  let orders = created.orders;
  for (const expected of ['preparing', 'ready', 'collected']) {
    const result = advanceOrder(created.order.id, orders);
    assert.equal(result.ok, true);
    assert.equal(result.order.status, expected);
    orders = result.orders;
  }
});

test('cannot advance past collected', () => {
  const created = createOrder({ items: [{ menuId: 'chai-latte', qty: 1 }] }, []);
  let orders = created.orders;
  for (let i = 0; i < 3; i += 1) {
    orders = advanceOrder(created.order.id, orders).orders;
  }
  assert.deepEqual(advanceOrder(created.order.id, orders), {
    ok: false,
    reason: 'already-collected',
  });
});

test('advance of an unknown id is rejected', () => {
  assert.deepEqual(advanceOrder(99, []), { ok: false, reason: 'order-not-found' });
});

test('cancel works for a new order', () => {
  const created = createOrder({ items: [{ menuId: 'smashed-avo', qty: 1 }] }, []);
  const result = cancelOrder(created.order.id, created.orders);
  assert.equal(result.ok, true);
  assert.deepEqual(result.orders, []);
});

test('cancel works for a preparing order', () => {
  const created = createOrder({ items: [{ menuId: 'bacon-egg-roll', qty: 2 }] }, []);
  const orders = advanceOrder(created.order.id, created.orders).orders;
  const result = cancelOrder(created.order.id, orders);
  assert.equal(result.ok, true);
  assert.deepEqual(result.orders, []);
});

test('cancel fails for a ready order', () => {
  const created = createOrder({ items: [{ menuId: 'ham-cheese-croissant', qty: 1 }] }, []);
  let orders = advanceOrder(created.order.id, created.orders).orders;
  orders = advanceOrder(created.order.id, orders).orders;
  assert.deepEqual(cancelOrder(created.order.id, orders), {
    ok: false,
    reason: 'cannot-cancel',
  });
});

test('cancel fails for a collected order', () => {
  const created = createOrder({ items: [{ menuId: 'banana-bread', qty: 1 }] }, []);
  let orders = created.orders;
  for (let i = 0; i < 3; i += 1) {
    orders = advanceOrder(created.order.id, orders).orders;
  }
  assert.deepEqual(cancelOrder(created.order.id, orders), {
    ok: false,
    reason: 'cannot-cancel',
  });
});

test('dayTakings counts only collected orders', () => {
  const first = createOrder({ items: [{ menuId: 'flat-white', qty: 1 }] }, []);
  const second = createOrder({ items: [{ menuId: 'banana-bread', qty: 2 }] }, first.orders);
  let orders = second.orders;
  // Collect the first order only; the second stays new.
  for (let i = 0; i < 3; i += 1) {
    orders = advanceOrder(first.order.id, orders).orders;
  }
  assert.equal(dayTakings(orders), 550);
  assert.equal(dayTakings([]), 0);
});

test('createOrder does not mutate the input array', () => {
  const before = [];
  const result = createOrder({ items: [{ menuId: 'flat-white', qty: 1 }] }, before);
  assert.equal(result.ok, true);
  assert.deepEqual(before, []);
  assert.notEqual(result.orders, before);
});

test('advanceOrder does not mutate the input order or array', () => {
  const created = createOrder({ items: [{ menuId: 'oat-latte', qty: 1 }] }, []);
  const before = created.orders;
  const result = advanceOrder(created.order.id, before);
  assert.equal(result.ok, true);
  assert.equal(before[0].status, 'new');
  assert.equal(result.order.status, 'preparing');
  assert.notEqual(result.orders, before);
  assert.notEqual(result.order, before[0]);
});

// --- Day 2: queue filters + search ------------------------------------

// A small board to filter, search and sort: one order per status,
// with known items and fixed creation times so sort order is
// deterministic. #1 new (flat white, 07:00), #2 preparing (oat
// latte, 06:00 — older than #1), #3 ready (banana bread, 08:00),
// #4 collected (long black, 09:00).
function makeBoard() {
  const first = createOrder({ items: [{ menuId: 'flat-white', qty: 1 }] }, []);
  const second = createOrder({ items: [{ menuId: 'oat-latte', qty: 2 }] }, first.orders);
  const third = createOrder({ items: [{ menuId: 'banana-bread', qty: 1 }] }, second.orders);
  const fourth = createOrder({ items: [{ menuId: 'long-black', qty: 1 }] }, third.orders);
  let orders = fourth.orders;
  orders = advanceOrder(2, orders).orders;
  orders = advanceOrder(3, orders).orders;
  orders = advanceOrder(3, orders).orders;
  for (let i = 0; i < 3; i += 1) {
    orders = advanceOrder(4, orders).orders;
  }
  const createdAt = {
    1: '2026-12-07T07:00:00.000Z',
    2: '2026-12-07T06:00:00.000Z',
    3: '2026-12-07T08:00:00.000Z',
    4: '2026-12-07T09:00:00.000Z',
  };
  return orders.map((order) => ({ ...order, createdAt: createdAt[order.id] }));
}

function orderIds(orders) {
  return orders.map((order) => order.id);
}

test('filterByStatus keeps only the matching status', () => {
  const board = makeBoard();
  assert.deepEqual(orderIds(filterByStatus(board, 'ready')), [3]);
  assert.deepEqual(orderIds(filterByStatus(board, 'new')), [1]);
  assert.deepEqual(orderIds(filterByStatus(board, 'collected')), [4]);
});

test("filterByStatus 'all' returns every order as a new array", () => {
  const board = makeBoard();
  const result = filterByStatus(board, 'all');
  assert.deepEqual(orderIds(result), [1, 2, 3, 4]);
  assert.notEqual(result, board);
});

test('filterByStatus with an unknown status returns empty', () => {
  assert.deepEqual(filterByStatus(makeBoard(), 'cancelled'), []);
  assert.deepEqual(filterByStatus(makeBoard(), 'queued'), []);
});

test('filterByStatus does not mutate the input array', () => {
  const board = makeBoard();
  const before = JSON.stringify(board);
  filterByStatus(board, 'ready');
  assert.equal(JSON.stringify(board), before);
});

test('searchOrders with an empty query returns all orders', () => {
  const board = makeBoard();
  assert.deepEqual(orderIds(searchOrders(board, '')), [1, 2, 3, 4]);
  assert.notEqual(searchOrders(board, ''), board);
});

test('searchOrders with a blank query returns all orders', () => {
  assert.deepEqual(orderIds(searchOrders(makeBoard(), '   ')), [1, 2, 3, 4]);
});

test('searchOrders matches item names case-insensitively', () => {
  const board = makeBoard();
  assert.deepEqual(orderIds(searchOrders(board, 'LATTE')), [2]);
  assert.deepEqual(orderIds(searchOrders(board, 'oat latte')), [2]);
});

test('searchOrders matches part of an item name', () => {
  const board = makeBoard();
  assert.deepEqual(orderIds(searchOrders(board, 'flat')), [1]);
  assert.deepEqual(orderIds(searchOrders(board, 'bread')), [3]);
});

test('searchOrders finds an order by number, with or without #', () => {
  const board = makeBoard();
  assert.deepEqual(orderIds(searchOrders(board, '3')), [3]);
  assert.deepEqual(orderIds(searchOrders(board, '#4')), [4]);
});

test('searchOrders with no match returns empty', () => {
  const board = makeBoard();
  assert.deepEqual(searchOrders(board, 'unicorn'), []);
  assert.deepEqual(searchOrders(board, '99'), []);
});

test('searchOrders does not mutate the input array', () => {
  const board = makeBoard();
  const before = JSON.stringify(board);
  searchOrders(board, 'latte');
  assert.equal(JSON.stringify(board), before);
});

test('sortQueue puts ready first, then preparing, new, collected', () => {
  assert.deepEqual(orderIds(sortQueue(makeBoard())), [3, 2, 1, 4]);
});

test('sortQueue is oldest first within a status', () => {
  const board = makeBoard();
  // A second new order, placed at 06:30 — older than #1 (07:00),
  // so it must come first among the new orders.
  const extra = createOrder({ items: [{ menuId: 'flat-white', qty: 1 }] }, board);
  const orders = [
    ...board,
    { ...extra.order, createdAt: '2026-12-07T06:30:00.000Z' },
  ];
  assert.deepEqual(orderIds(sortQueue(orders)), [3, 2, 5, 1, 4]);
});

test('sortQueue does not mutate the input and handles an empty list', () => {
  const board = makeBoard();
  const before = JSON.stringify(board);
  const result = sortQueue(board);
  assert.equal(JSON.stringify(board), before);
  assert.notEqual(result, board);
  assert.deepEqual(sortQueue([]), []);
});

// --- Day 3: edit / void an order + kitchen view ------------------------

test('editOrder replaces the items and recomputes the total of a new order', () => {
  const created = createOrder(
    { items: [{ menuId: 'flat-white', qty: 1 }] },
    [],
  );
  const result = editOrder(
    created.order.id,
    [
      { menuId: 'flat-white', qty: 2 },
      { menuId: 'banana-bread', qty: 1 },
    ],
    created.orders,
  );
  assert.equal(result.ok, true);
  assert.equal(result.order.id, created.order.id);
  assert.equal(result.order.status, 'new');
  assert.equal(result.order.createdAt, created.order.createdAt);
  assert.equal(result.order.total_cents, 1850);
  assert.deepEqual(result.order.items, [
    { menuId: 'flat-white', name: 'Flat White', price_cents: 550, qty: 2 },
    { menuId: 'banana-bread', name: 'Banana Bread', price_cents: 750, qty: 1 },
  ]);
  assert.equal(result.orders[0].total_cents, 1850);
});

test('editOrder works for a preparing order and keeps its status', () => {
  const created = createOrder({ items: [{ menuId: 'oat-latte', qty: 1 }] }, []);
  const orders = advanceOrder(created.order.id, created.orders).orders;
  const result = editOrder(
    created.order.id,
    [{ menuId: 'long-black', qty: 2 }],
    orders,
  );
  assert.equal(result.ok, true);
  assert.equal(result.order.status, 'preparing');
  assert.equal(result.order.total_cents, 1000);
});

test('editOrder fails for a ready order — the food is already made', () => {
  const created = createOrder({ items: [{ menuId: 'flat-white', qty: 1 }] }, []);
  let orders = advanceOrder(created.order.id, created.orders).orders;
  orders = advanceOrder(created.order.id, orders).orders;
  assert.deepEqual(editOrder(created.order.id, [{ menuId: 'oat-latte', qty: 1 }], orders), {
    ok: false,
    reason: 'cannot-edit',
  });
});

test('editOrder fails for a collected order', () => {
  const created = createOrder({ items: [{ menuId: 'flat-white', qty: 1 }] }, []);
  let orders = created.orders;
  for (let i = 0; i < 3; i += 1) {
    orders = advanceOrder(created.order.id, orders).orders;
  }
  assert.deepEqual(editOrder(created.order.id, [{ menuId: 'oat-latte', qty: 1 }], orders), {
    ok: false,
    reason: 'cannot-edit',
  });
});

test('editOrder validates the new items the same way createOrder does', () => {
  const created = createOrder({ items: [{ menuId: 'flat-white', qty: 1 }] }, []);
  assert.deepEqual(editOrder(created.order.id, [], created.orders), {
    ok: false,
    reason: 'empty-order',
  });
  assert.deepEqual(
    editOrder(created.order.id, [{ menuId: 'unicorn-frappe', qty: 1 }], created.orders),
    { ok: false, reason: 'unknown-menu-item' },
  );
  assert.deepEqual(
    editOrder(created.order.id, [{ menuId: 'flat-white', qty: 0 }], created.orders),
    { ok: false, reason: 'invalid-qty' },
  );
});

test('editOrder of an unknown id is rejected', () => {
  assert.deepEqual(editOrder(99, [{ menuId: 'flat-white', qty: 1 }], []), {
    ok: false,
    reason: 'order-not-found',
  });
});

test('editOrder does not mutate the input order or array', () => {
  const created = createOrder({ items: [{ menuId: 'flat-white', qty: 1 }] }, []);
  const before = created.orders;
  const result = editOrder(created.order.id, [{ menuId: 'oat-latte', qty: 1 }], before);
  assert.equal(result.ok, true);
  assert.equal(before[0].items[0].menuId, 'flat-white');
  assert.equal(before[0].total_cents, 550);
  assert.notEqual(result.orders, before);
  assert.notEqual(result.order, before[0]);
});

test('voidOrder removes a ready order from the board', () => {
  const created = createOrder({ items: [{ menuId: 'flat-white', qty: 1 }] }, []);
  let orders = advanceOrder(created.order.id, created.orders).orders;
  orders = advanceOrder(created.order.id, orders).orders;
  const result = voidOrder(created.order.id, orders);
  assert.equal(result.ok, true);
  assert.deepEqual(result.orders, []);
});

test('voidOrder fails for a new order — cancel it instead', () => {
  const created = createOrder({ items: [{ menuId: 'flat-white', qty: 1 }] }, []);
  assert.deepEqual(voidOrder(created.order.id, created.orders), {
    ok: false,
    reason: 'cannot-void',
  });
});

test('voidOrder fails for a preparing order — cancel it instead', () => {
  const created = createOrder({ items: [{ menuId: 'flat-white', qty: 1 }] }, []);
  const orders = advanceOrder(created.order.id, created.orders).orders;
  assert.deepEqual(voidOrder(created.order.id, orders), {
    ok: false,
    reason: 'cannot-void',
  });
});

test('voidOrder fails for a collected order — the money is taken', () => {
  const created = createOrder({ items: [{ menuId: 'flat-white', qty: 1 }] }, []);
  let orders = created.orders;
  for (let i = 0; i < 3; i += 1) {
    orders = advanceOrder(created.order.id, orders).orders;
  }
  assert.deepEqual(voidOrder(created.order.id, orders), {
    ok: false,
    reason: 'cannot-void',
  });
});

test('voidOrder of an unknown id is rejected', () => {
  assert.deepEqual(voidOrder(99, []), { ok: false, reason: 'order-not-found' });
});

test('voidOrder does not mutate the input array', () => {
  const created = createOrder({ items: [{ menuId: 'flat-white', qty: 1 }] }, []);
  let orders = advanceOrder(created.order.id, created.orders).orders;
  orders = advanceOrder(created.order.id, orders).orders;
  const before = JSON.stringify(orders);
  const result = voidOrder(created.order.id, orders);
  assert.equal(result.ok, true);
  assert.equal(JSON.stringify(orders), before);
  assert.notEqual(result.orders, orders);
});

test('kitchenQueue shows only preparing and ready orders', () => {
  // makeBoard: #1 new, #2 preparing, #3 ready, #4 collected.
  assert.deepEqual(orderIds(kitchenQueue(makeBoard())), [2, 3]);
});

test('kitchenQueue puts preparing first, oldest first within a status', () => {
  const board = makeBoard();
  // A second preparing order, placed at 05:30 — older than #2
  // (06:00), so the kitchen cooks it first.
  const extra = createOrder({ items: [{ menuId: 'chai-latte', qty: 1 }] }, board);
  const advanced = advanceOrder(extra.order.id, [...board, extra.order]).orders;
  const orders = advanced.map((order) =>
    order.id === extra.order.id
      ? { ...order, createdAt: '2026-12-07T05:30:00.000Z' }
      : order,
  );
  assert.deepEqual(orderIds(kitchenQueue(orders)), [5, 2, 3]);
});

test('kitchenQueue does not mutate the input and handles an empty list', () => {
  const board = makeBoard();
  const before = JSON.stringify(board);
  const result = kitchenQueue(board);
  assert.equal(JSON.stringify(board), before);
  assert.notEqual(result, board);
  assert.deepEqual(kitchenQueue([]), []);
});
