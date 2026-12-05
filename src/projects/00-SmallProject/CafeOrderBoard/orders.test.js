// orders.test.js — tests for the CafeOrderBoard order rules.
// Pure functions, so node --test runs them with no browser and no
// build step: node --test orders.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createOrder,
  advanceOrder,
  cancelOrder,
  dayTakings,
  orderTotal,
  formatPriceCents,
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
