// storage.test.js — tests for the CafeOrderBoard persistence
// (storage.js). The storage object is injected, so no DOM and no
// real localStorage are needed: node --test storage.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadOrders, saveOrders, STORAGE_KEY } from './storage.js';
import { createOrder, advanceOrder } from './orders.js';

// A minimal in-memory stand-in for window.localStorage.
function memoryStorage(initial = {}) {
  const store = { ...initial };
  return {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => {
      store[key] = value;
    },
    _store: store,
  };
}

function makeOrder() {
  const created = createOrder(
    { items: [{ menuId: 'flat-white', qty: 2 }] },
    [],
  );
  return created.order;
}

test('save then load round-trips the orders', () => {
  const storage = memoryStorage();
  const orders = [makeOrder()];
  assert.equal(saveOrders(storage, orders), true);
  assert.deepEqual(loadOrders(storage), orders);
});

test('load returns [] when nothing is stored', () => {
  assert.deepEqual(loadOrders(memoryStorage()), []);
});

test('load returns [] when storage is missing', () => {
  assert.deepEqual(loadOrders(null), []);
  assert.deepEqual(loadOrders(undefined), []);
});

test('save returns false when storage is missing', () => {
  assert.equal(saveOrders(null, []), false);
  assert.equal(saveOrders(undefined, []), false);
});

test('load returns [] for corrupt JSON and leaves it in place', () => {
  const storage = memoryStorage({ [STORAGE_KEY]: '{not json' });
  assert.deepEqual(loadOrders(storage), []);
  // Loading never writes: the corrupt value is still there to
  // inspect, not silently overwritten.
  assert.equal(storage._store[STORAGE_KEY], '{not json');
});

test('load returns [] when the stored value is not an array', () => {
  const storage = memoryStorage({ [STORAGE_KEY]: '{"id": 1}' });
  assert.deepEqual(loadOrders(storage), []);
});

test('load drops malformed entries and keeps the good ones', () => {
  const good = makeOrder();
  const bad = [
    null,
    'an order',
    42,
    { items: [] },
    { id: '1', items: [{ menuId: 'flat-white', name: 'Flat White', price_cents: 550, qty: 1 }], total_cents: 550, status: 'new', createdAt: '2026-12-09T07:00:00.000Z' },
    { ...good, id: 2, items: [] },
    { ...good, id: 3, status: 'cancelled' },
    { ...good, id: 4, total_cents: 999 },
    { ...good, id: 5, items: [{ menuId: 'flat-white', name: 'Flat White', price_cents: 550, qty: 0 }] },
    { ...good, id: 6, createdAt: 12345 },
  ];
  const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify([good, ...bad]) });
  assert.deepEqual(loadOrders(storage), [good]);
});

test('load keeps orders in every status', () => {
  const created = createOrder({ items: [{ menuId: 'oat-latte', qty: 1 }] }, []);
  let orders = created.orders;
  orders = advanceOrder(created.order.id, orders).orders;
  orders = advanceOrder(created.order.id, orders).orders;
  const storage = memoryStorage();
  assert.equal(saveOrders(storage, orders), true);
  const loaded = loadOrders(storage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].status, 'ready');
  assert.equal(loaded[0].total_cents, 600);
});

test('load returns [] when getItem throws', () => {
  const storage = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {},
  };
  assert.deepEqual(loadOrders(storage), []);
});

test('save returns false instead of throwing when setItem throws', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {
      throw new Error('full');
    },
  };
  assert.equal(saveOrders(storage, [makeOrder()]), false);
});

test('load does not mutate the stored value', () => {
  const orders = [makeOrder()];
  const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify(orders) });
  const before = storage._store[STORAGE_KEY];
  loadOrders(storage);
  assert.equal(storage._store[STORAGE_KEY], before);
});
