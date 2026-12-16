// filters.test.js — node --test suite for the board filters.
// The fixtures are plain objects in the order shape orders.js
// produces, trimmed to the fields the filters read; the filter
// rules do not care about prices or lines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterOrders,
  hasActiveFilter,
  FILTER_STATUSES,
  FILTER_FULFILMENTS,
} from './filters.js';

const ORDERS = [
  {
    id: 1,
    customer: 'Mia Chen',
    recipient: 'Mia Chen',
    status: 'new',
    fulfilment: 'pickup',
    deliveryDate: '2026-12-18',
  },
  {
    id: 2,
    customer: 'Jack Smith',
    recipient: 'Ruby Smith',
    status: 'arranging',
    fulfilment: 'delivery',
    deliveryDate: '2026-12-18',
  },
  {
    id: 3,
    customer: 'Ava Nguyen',
    recipient: 'Liam Nguyen',
    status: 'ready',
    fulfilment: 'delivery',
    deliveryDate: '2026-12-19',
  },
  {
    id: 12,
    customer: 'Noah Brown',
    recipient: 'Ella Brown',
    status: 'ready',
    fulfilment: 'pickup',
    deliveryDate: '2026-12-20',
  },
  {
    id: 4,
    customer: 'Zoe Taylor',
    recipient: 'Zoe Taylor',
    status: 'completed',
    fulfilment: 'delivery',
    deliveryDate: '2026-12-17',
  },
];

const ids = (orders) => orders.map((order) => order.id);

test('no criteria returns every order, in the order given', () => {
  assert.deepEqual(ids(filterOrders(ORDERS)), [1, 2, 3, 12, 4]);
  assert.deepEqual(
    ids(filterOrders(ORDERS, { status: 'all', fulfilment: 'all', date: '', query: '  ' })),
    [1, 2, 3, 12, 4],
  );
});

test('status filter narrows to one stage; unknown status matches nothing', () => {
  assert.deepEqual(ids(filterOrders(ORDERS, { status: 'ready' })), [3, 12]);
  assert.deepEqual(ids(filterOrders(ORDERS, { status: 'new' })), [1]);
  // 'completed' is not a board dropdown option, but the pure
  // function still honours it for a list that has completed orders.
  assert.deepEqual(ids(filterOrders(ORDERS, { status: 'completed' })), [4]);
  assert.deepEqual(ids(filterOrders(ORDERS, { status: 'lost' })), []);
});

test('fulfilment filter splits pickup from delivery', () => {
  assert.deepEqual(ids(filterOrders(ORDERS, { fulfilment: 'pickup' })), [1, 12]);
  assert.deepEqual(ids(filterOrders(ORDERS, { fulfilment: 'delivery' })), [2, 3, 4]);
  assert.deepEqual(ids(filterOrders(ORDERS, { fulfilment: 'courier' })), []);
});

test('date filter keeps one exact delivery/pickup day', () => {
  assert.deepEqual(ids(filterOrders(ORDERS, { date: '2026-12-18' })), [1, 2]);
  assert.deepEqual(ids(filterOrders(ORDERS, { date: '2026-12-25' })), []);
  // A malformed date fails closed instead of showing the board.
  assert.deepEqual(ids(filterOrders(ORDERS, { date: '18/12/2026' })), []);
  assert.deepEqual(ids(filterOrders(ORDERS, { date: '2026-12-8' })), []);
});

test('search matches customer and recipient, case-insensitively', () => {
  assert.deepEqual(ids(filterOrders(ORDERS, { query: 'mia' })), [1]);
  assert.deepEqual(ids(filterOrders(ORDERS, { query: 'RUBY' })), [2]);
  // A shared surname finds the order from either side of it.
  assert.deepEqual(ids(filterOrders(ORDERS, { query: 'nguyen' })), [3]);
  assert.deepEqual(ids(filterOrders(ORDERS, { query: 'nobody' })), []);
});

test('search matches the order number exactly, with or without #', () => {
  assert.deepEqual(ids(filterOrders(ORDERS, { query: '12' })), [12]);
  assert.deepEqual(ids(filterOrders(ORDERS, { query: '#12' })), [12]);
  assert.deepEqual(ids(filterOrders(ORDERS, { query: ' #3 ' })), [3]);
  // Exact, not substring: "1" finds order 1, not order 12.
  assert.deepEqual(ids(filterOrders(ORDERS, { query: '1' })), [1]);
});

test('filters combine: an order must pass every one', () => {
  assert.deepEqual(
    ids(filterOrders(ORDERS, { status: 'ready', fulfilment: 'delivery' })),
    [3],
  );
  assert.deepEqual(
    ids(filterOrders(ORDERS, { date: '2026-12-18', fulfilment: 'pickup' })),
    [1],
  );
  assert.deepEqual(
    ids(filterOrders(ORDERS, { status: 'ready', query: 'brown' })),
    [12],
  );
  // Each filter alone matches something; together they match
  // nothing, and that is the honest answer.
  assert.deepEqual(
    ids(filterOrders(ORDERS, { status: 'new', fulfilment: 'delivery' })),
    [],
  );
});

test('filtering never mutates or reshuffles the input list', () => {
  const before = ids(ORDERS);
  const filtered = filterOrders(ORDERS, { status: 'ready' });
  assert.deepEqual(ids(ORDERS), before);
  assert.notEqual(filtered, ORDERS);
});

test('hasActiveFilter tells an empty board from a filtered one', () => {
  assert.equal(hasActiveFilter(), false);
  assert.equal(
    hasActiveFilter({ status: 'all', fulfilment: 'all', date: '', query: ' ' }),
    false,
  );
  assert.equal(hasActiveFilter({ status: 'ready' }), true);
  assert.equal(hasActiveFilter({ fulfilment: 'pickup' }), true);
  assert.equal(hasActiveFilter({ date: '2026-12-18' }), true);
  assert.equal(hasActiveFilter({ query: 'mia' }), true);
});

test('dropdown options cover the board, not the takings', () => {
  assert.deepEqual(FILTER_STATUSES, ['all', 'new', 'arranging', 'ready']);
  assert.deepEqual(FILTER_FULFILMENTS, ['all', 'pickup', 'delivery']);
});
