// storage.test.js — tests for FloristOrderBoard persistence.
// The storage object is injected, so a plain fake stands in for
// localStorage and node --test runs everything with no DOM:
// node --test storage.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrder } from './orders.js';
import {
  STORAGE_KEY,
  loadOrders,
  saveOrders,
  hasStoredOrders,
} from './storage.js';
import { seedDemoOrders, clearDemoOrders } from './seedDemo.js';

const NOW = new Date(2026, 11, 16, 10, 0, 0);

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem(key) {
      return key in data ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = value;
    },
  };
}

function sampleOrders() {
  const first = createOrder(
    {
      customer: 'Mia Chen',
      recipient: 'Jo Chen',
      arrangementId: 'classic-bouquet',
      addOns: [{ addOnId: 'gift-card', qty: 1 }],
      fulfilment: 'delivery',
      deliveryZoneId: 'local',
      deliveryDate: '2026-12-17',
    },
    [],
    NOW,
  );
  const second = createOrder(
    {
      customer: 'Sam Lee',
      arrangementId: 'orchid-plant',
      fulfilment: 'pickup',
      deliveryDate: '2026-12-16',
    },
    first.orders,
    NOW,
  );
  return second.orders;
}

test('orders round-trip through storage unchanged', () => {
  const storage = fakeStorage();
  const orders = sampleOrders();
  assert.equal(saveOrders(storage, orders), true);
  assert.deepEqual(loadOrders(storage), orders);
});

test('missing, corrupt or non-list entries load as an empty board', () => {
  assert.deepEqual(loadOrders(fakeStorage()), []);
  assert.deepEqual(loadOrders(null), []);
  const corrupt = fakeStorage({ [STORAGE_KEY]: '{not json' });
  assert.deepEqual(loadOrders(corrupt), []);
  // Loading never writes: the corrupt value is left for inspection.
  assert.equal(corrupt.data[STORAGE_KEY], '{not json');
  const notAList = fakeStorage({ [STORAGE_KEY]: '{"id":1}' });
  assert.deepEqual(loadOrders(notAList), []);
});

test('malformed orders are dropped, well-formed ones kept', () => {
  const [good] = sampleOrders();
  const badTotal = { ...good, id: 2, total_cents: good.total_cents + 100 };
  const badStatus = { ...good, id: 3, status: 'lost' };
  const deliveryWithoutZone = { ...good, id: 4, deliveryZone: null };
  const pickupWithZone = {
    ...good,
    id: 5,
    fulfilment: 'pickup',
    delivery_fee_cents: 0,
    total_cents: good.subtotal_cents,
  };
  const storage = fakeStorage({
    [STORAGE_KEY]: JSON.stringify([
      good,
      badTotal,
      badStatus,
      deliveryWithoutZone,
      pickupWithZone,
      'junk',
      null,
    ]),
  });
  assert.deepEqual(
    loadOrders(storage).map((order) => order.id),
    [good.id],
  );
});

test('duplicate ids keep the first order only', () => {
  const [good] = sampleOrders();
  const storage = fakeStorage({
    [STORAGE_KEY]: JSON.stringify([good, { ...good, customer: 'Copy' }]),
  });
  const loaded = loadOrders(storage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].customer, 'Mia Chen');
});

test('a failed save returns false instead of throwing', () => {
  const full = {
    getItem: () => null,
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  assert.equal(saveOrders(full, sampleOrders()), false);
  assert.equal(saveOrders(null, sampleOrders()), false);
});

test('a storage that throws on read loads as an empty board', () => {
  const blocked = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {},
  };
  assert.deepEqual(loadOrders(blocked), []);
});

test('hasStoredOrders is false only when the key has never been written', () => {
  // First visit: nothing stored, so the demo seed may load.
  assert.equal(hasStoredOrders(fakeStorage()), false);
  // A saved board counts, and so does a saved empty board — the
  // empty list left by clearing the demo must not reseed.
  const saved = fakeStorage();
  assert.equal(saveOrders(saved, sampleOrders()), true);
  assert.equal(hasStoredOrders(saved), true);
  const emptied = fakeStorage();
  assert.equal(saveOrders(emptied, []), true);
  assert.equal(hasStoredOrders(emptied), true);
  // A corrupt entry counts as stored: seeding never papers over
  // a value that was left in place for inspection.
  assert.equal(hasStoredOrders(fakeStorage({ [STORAGE_KEY]: '{not json' })), true);
  // Unknown is not empty: no storage, or storage that throws on
  // read, must not be seeded over.
  assert.equal(hasStoredOrders(null), true);
  const blocked = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {},
  };
  assert.equal(hasStoredOrders(blocked), true);
});

test('demo orders round-trip through storage, flag and all', () => {
  const storage = fakeStorage();
  const seeded = seedDemoOrders([], NOW).orders;
  assert.equal(saveOrders(storage, seeded), true);
  assert.deepEqual(loadOrders(storage), seeded);
  // Clearing the demo and saving leaves a stored empty board:
  // the next visit loads it as empty and does not reseed.
  const cleared = clearDemoOrders(seeded).orders;
  assert.equal(saveOrders(storage, cleared), true);
  assert.deepEqual(loadOrders(storage), []);
  assert.equal(hasStoredOrders(storage), true);
});

test('a non-boolean demo flag is dropped, a boolean one is kept', () => {
  const [good] = sampleOrders();
  const storage = fakeStorage({
    [STORAGE_KEY]: JSON.stringify([
      { ...good, id: 2, demo: 'yes' },
      { ...good, id: 3, demo: true },
      { ...good, id: 4, demo: false },
    ]),
  });
  assert.deepEqual(
    loadOrders(storage).map((order) => order.id),
    [3, 4],
  );
});
