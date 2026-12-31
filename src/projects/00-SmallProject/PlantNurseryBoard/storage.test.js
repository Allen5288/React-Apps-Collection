// storage.test.js — persistence rules for PlantNurseryBoard.
// Run from this folder: node --test storage.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advanceOrder, createOrder } from './orders.js';
import {
  STORAGE_KEY,
  hasStoredOrders,
  loadOrders,
  saveOrders,
} from './storage.js';

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    data,
  };
}

// A bulk order (10 plants, discount taken) with an extra, so the
// round trip covers the snapshot checks too. Pickup is the next
// day, past the native grass lead time.
function sampleOrder(id = 'order-1') {
  const result = createOrder(
    {
      id,
      customerName: 'Sam',
      lines: [
        { plantId: 'native-grass', quantity: 8 },
        { plantId: 'basil-pot', quantity: 2 },
      ],
      extraIds: ['potting-mix'],
      pickupDate: '2027-01-02',
      pickupWindowId: 'pickup-1100',
      notes: 'Leave at the side gate.',
    },
    [],
    new Date(2027, 0, 1, 7, 0),
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.ok(result.order.discountCents > 0);
  return result.order;
}

test('round trip: saved orders load back unchanged, any status', () => {
  const storage = fakeStorage();
  const picking = advanceOrder(sampleOrder()).order;
  assert.equal(saveOrders(storage, [picking]), true);
  assert.deepEqual(loadOrders(storage), [picking]);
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
  for (const raw of ['{}', '"board"', '42', 'null']) {
    const storage = fakeStorage({ [STORAGE_KEY]: raw });
    assert.deepEqual(loadOrders(storage), []);
  }
});

test('malformed orders are dropped, good ones kept', () => {
  const good = sampleOrder();
  const broken = [
    null,
    'order',
    { ...good, id: '' },
    { ...good, id: 'x1', customerName: ' ' },
    { ...good, id: 'x2', pickupDate: '2027-02-31' },
    { ...good, id: 'x3', pickupDate: '02/01/2027' },
    { ...good, id: 'x4', pickupWindowId: 'pickup-0700' },
    // pickupStartMinutes disagrees with the window it claims
    { ...good, id: 'x5', pickupStartMinutes: 540 },
    { ...good, id: 'x6', status: 'done' },
    { ...good, id: 'x7', notes: null },
    { ...good, id: 'x8', lines: [] },
    { ...good, id: 'x9', lines: 'basil-pot' },
    { ...good, id: 'x10', extras: 'potting-mix' },
    // discount does not agree with the snapshot lines
    { ...good, id: 'x11', discountCents: 0 },
    { ...good, id: 'x12', discountCents: -100 },
    {
      ...good,
      id: 'x13',
      lines: [{ ...good.lines[0], plantId: 'orchid' }, good.lines[1]],
    },
    {
      ...good,
      id: 'x14',
      lines: [{ ...good.lines[0], name: '' }, good.lines[1]],
    },
    {
      ...good,
      id: 'x15',
      lines: [{ ...good.lines[0], unitPriceCents: 1400.5 }, good.lines[1]],
    },
    {
      ...good,
      id: 'x16',
      lines: [{ ...good.lines[0], quantity: 0 }, good.lines[1]],
    },
    // over the native grass per-order maximum of 12, totals fixed
    // up so only the maximum can refuse it
    {
      ...good,
      id: 'x17',
      lines: [
        { ...good.lines[0], quantity: 13, lineTotalCents: 13 * 1400 },
        good.lines[1],
      ],
      discountCents: Math.round(((13 * 1400 + 2 * 1200) * 10) / 100),
    },
    // line total disagrees with unit price x quantity
    {
      ...good,
      id: 'x18',
      lines: [{ ...good.lines[0], lineTotalCents: 1 }, good.lines[1]],
    },
    // the same plant on two lines
    { ...good, id: 'x19', lines: [good.lines[0], good.lines[0]] },
    {
      ...good,
      id: 'x20',
      extras: [{ extraId: 'delivery', name: 'Delivery', priceCents: 1500 }],
    },
    {
      ...good,
      id: 'x21',
      extras: [good.extras[0], good.extras[0]],
    },
    {
      ...good,
      id: 'x22',
      extras: [{ ...good.extras[0], priceCents: -1 }],
    },
  ];
  const storage = fakeStorage({
    [STORAGE_KEY]: JSON.stringify([good, ...broken]),
  });
  assert.deepEqual(loadOrders(storage), [good]);
});

test('duplicate ids keep the first order only', () => {
  const first = sampleOrder('same-id');
  const second = { ...sampleOrder('same-id'), customerName: 'Other' };
  const storage = fakeStorage({
    [STORAGE_KEY]: JSON.stringify([first, second]),
  });
  assert.deepEqual(loadOrders(storage), [first]);
});

test('a failed save returns false instead of throwing', () => {
  const full = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  assert.equal(saveOrders(full, [sampleOrder()]), false);
});

test('unreadable storage loads empty and counts as stored', () => {
  const blocked = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {},
  };
  assert.deepEqual(loadOrders(blocked), []);
  assert.equal(hasStoredOrders(blocked), true);
});

test('no storage object at all is safe', () => {
  assert.deepEqual(loadOrders(null), []);
  assert.equal(saveOrders(null, []), false);
  assert.equal(hasStoredOrders(null), true);
});
