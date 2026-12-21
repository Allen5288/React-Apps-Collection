// storage.test.js — persistence rules for BakeryPreorderBoard.
// Run from this folder: node --test storage.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPreorder, advanceOrder } from './orders.js';
import { STORAGE_KEY, loadOrders, saveOrders, hasStoredOrders } from './storage.js';

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    data,
  };
}

function sampleOrder(id = 'order-1') {
  const result = createPreorder(
    {
      id,
      customer: 'Priya',
      date: '2026-12-24',
      slotId: 'slot-0800',
      lines: [{ itemId: 'sourdough-loaf', quantity: 2 }],
    },
    [],
    new Date(2026, 11, 22, 6, 0),
  );
  assert.equal(result.ok, true);
  return result.order;
}

test('round trip: saved orders load back unchanged, any status', () => {
  const storage = fakeStorage();
  const baking = advanceOrder(sampleOrder()).order;
  assert.equal(saveOrders(storage, [baking]), true);
  assert.deepEqual(loadOrders(storage), [baking]);
  assert.equal(hasStoredOrders(storage), true);
});

test('first visit: nothing stored loads empty and reports not stored', () => {
  const storage = fakeStorage();
  assert.deepEqual(loadOrders(storage), []);
  assert.equal(hasStoredOrders(storage), false);
});

test('an explicitly saved empty board is stored, not a first visit', () => {
  const storage = fakeStorage();
  assert.equal(saveOrders(storage, []), true);
  assert.deepEqual(loadOrders(storage), []);
  assert.equal(hasStoredOrders(storage), true);
});

test('corrupt JSON loads empty, counts as stored, and is left untouched', () => {
  const storage = fakeStorage({ [STORAGE_KEY]: '{not json' });
  assert.deepEqual(loadOrders(storage), []);
  assert.equal(hasStoredOrders(storage), true);
  assert.equal(storage.data.get(STORAGE_KEY), '{not json');
});

test('non-array JSON loads empty', () => {
  const storage = fakeStorage({ [STORAGE_KEY]: '{"orders":[]}' });
  assert.deepEqual(loadOrders(storage), []);
});

test('malformed orders are dropped, well-formed ones kept', () => {
  const good = sampleOrder('order-good');
  const badSlot = { ...sampleOrder('order-bad-slot'), slotId: 'slot-9999' };
  const badStatus = { ...sampleOrder('order-bad-status'), status: 'eaten' };
  const badLine = {
    ...sampleOrder('order-bad-line'),
    lines: [{ itemId: 'croissant', name: 'Butter Croissant', priceCents: 5.5, quantity: 1 }],
  };
  const emptyLines = { ...sampleOrder('order-empty'), lines: [] };
  const storage = fakeStorage({
    [STORAGE_KEY]: JSON.stringify([badSlot, good, badStatus, badLine, emptyLines, null, 'x']),
  });
  assert.deepEqual(loadOrders(storage), [good]);
});

test('duplicate ids keep the first order only', () => {
  const first = sampleOrder('order-1');
  const second = { ...sampleOrder('order-1'), customer: 'Sam' };
  const storage = fakeStorage({
    [STORAGE_KEY]: JSON.stringify([first, second]),
  });
  assert.deepEqual(loadOrders(storage), [first]);
});

test('unreadable storage loads empty but counts as stored', () => {
  const storage = {
    getItem: () => { throw new Error('blocked'); },
    setItem: () => { throw new Error('full'); },
  };
  assert.deepEqual(loadOrders(storage), []);
  assert.equal(hasStoredOrders(storage), true);
  assert.equal(saveOrders(storage, [sampleOrder()]), false);
});

test('missing storage never throws', () => {
  assert.deepEqual(loadOrders(null), []);
  assert.equal(saveOrders(null, []), false);
  assert.equal(hasStoredOrders(null), true);
});
