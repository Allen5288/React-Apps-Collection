// orders.test.js — tests for the FloristOrderBoard order rules.
// Pure functions, so node --test runs them with no browser and no
// build step: node --test orders.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createOrder,
  advanceOrder,
  cancelOrder,
  orderBoard,
  completedRevenueCents,
  orderSubtotal,
  orderTotal,
  orderStems,
  deliveryFeeCents,
  localDateString,
  formatPriceCents,
  STATUS_FLOW,
} from './orders.js';
import { getDeliveryZone } from './catalogue.js';

// A pinned shop clock: Wednesday 16 Dec 2026, 10am local — before
// the same-day delivery cut-off.
const MORNING = new Date(2026, 11, 16, 10, 0, 0);
// The same day at 3pm — after the cut-off.
const AFTERNOON = new Date(2026, 11, 16, 15, 0, 0);

function placeOrder(overrides = {}, orders = [], now = MORNING) {
  return createOrder(
    {
      customer: 'Mia Chen',
      phone: '0412 345 678',
      recipient: 'Jo Chen',
      arrangementId: 'classic-bouquet',
      qty: 1,
      addOns: [{ addOnId: 'gift-card', qty: 1 }],
      fulfilment: 'delivery',
      deliveryZoneId: 'local',
      deliveryDate: '2026-12-17',
      message: 'Happy birthday!',
      ...overrides,
    },
    orders,
    now,
  );
}

test('a valid delivery order snapshots prices and totals in cents', () => {
  const result = placeOrder();
  assert.equal(result.ok, true);
  const { order } = result;
  assert.equal(order.id, 1);
  assert.equal(order.status, 'new');
  assert.equal(order.arrangement.name, 'Classic Bouquet');
  assert.equal(order.arrangement.price_cents, 8500);
  // 8500 bouquet + 500 card = 9000 subtotal, under the free
  // threshold, so the local zone fee of 1200 applies.
  assert.equal(order.subtotal_cents, 9000);
  assert.equal(order.delivery_fee_cents, 1200);
  assert.equal(order.total_cents, 10200);
  assert.equal(orderSubtotal(order), 9000);
  assert.equal(orderTotal(order), 10200);
  assert.equal(orderStems(order), 20);
  assert.equal(result.orders.length, 1);
});

test('recipient defaults to the customer, and ids keep counting up', () => {
  const first = placeOrder({ recipient: '  ' });
  assert.equal(first.order.recipient, 'Mia Chen');
  const second = placeOrder({}, first.orders);
  assert.equal(second.order.id, 2);
  // The input list is never mutated.
  assert.equal(first.orders.length, 1);
});

test('pickup is free and carries no delivery zone', () => {
  const result = placeOrder({ fulfilment: 'pickup', deliveryZoneId: undefined });
  assert.equal(result.ok, true);
  assert.equal(result.order.deliveryZone, null);
  assert.equal(result.order.delivery_fee_cents, 0);
  assert.equal(result.order.total_cents, 9000);
});

test('delivery is free once the subtotal reaches the threshold', () => {
  // Premium bouquet 12500 alone clears the 12000 threshold.
  const result = placeOrder({
    arrangementId: 'premium-bouquet',
    addOns: [],
    deliveryZoneId: 'outer',
  });
  assert.equal(result.ok, true);
  assert.equal(result.order.subtotal_cents, 12500);
  assert.equal(result.order.delivery_fee_cents, 0);
  assert.equal(result.order.total_cents, 12500);
  // Exactly on the threshold is free too; one cent under is not.
  const metro = { zoneId: 'metro', name: 'Metro', fee_cents: 1800 };
  assert.equal(deliveryFeeCents(12000, metro), 0);
  assert.equal(deliveryFeeCents(11999, metro), 1800);
  assert.equal(deliveryFeeCents(5000, null), 0);
  assert.equal(getDeliveryZone('metro').fee_cents, 1800);
});

test('quantities multiply arrangement and add-on lines', () => {
  const result = placeOrder({
    arrangementId: 'seasonal-posy',
    qty: 2,
    addOns: [{ addOnId: 'glass-vase', qty: 2 }],
    fulfilment: 'pickup',
  });
  assert.equal(result.ok, true);
  // 2 x 5500 + 2 x 2500 = 16000.
  assert.equal(result.order.subtotal_cents, 16000);
  assert.equal(orderStems(result.order), 24);
});

test('named reasons for bad input, and nothing is added', () => {
  const cases = [
    [{ customer: ' ' }, 'missing-customer'],
    [{ arrangementId: 'nope' }, 'unknown-arrangement'],
    [{ qty: 0 }, 'invalid-qty'],
    [{ qty: 1.5 }, 'invalid-qty'],
    [{ addOns: [{ addOnId: 'nope', qty: 1 }] }, 'unknown-add-on'],
    [{ addOns: [{ addOnId: 'gift-card', qty: 0 }] }, 'invalid-add-on-qty'],
    [{ fulfilment: 'drone' }, 'unknown-fulfilment'],
    [{ deliveryZoneId: 'moon' }, 'unknown-delivery-zone'],
    [{ deliveryZoneId: undefined }, 'unknown-delivery-zone'],
    [{ deliveryDate: '17/12/2026' }, 'invalid-delivery-date'],
    [{ deliveryDate: '2026-02-31' }, 'invalid-delivery-date'],
    [{ deliveryDate: '2026-12-15' }, 'delivery-date-in-past'],
  ];
  for (const [overrides, reason] of cases) {
    const result = placeOrder(overrides);
    assert.equal(result.ok, false, JSON.stringify(overrides));
    assert.equal(result.reason, reason, JSON.stringify(overrides));
  }
});

test('same-day delivery closes at the cut-off, pickup stays open', () => {
  const beforeCutoff = placeOrder({ deliveryDate: '2026-12-16' }, [], MORNING);
  assert.equal(beforeCutoff.ok, true);

  const afterCutoff = placeOrder({ deliveryDate: '2026-12-16' }, [], AFTERNOON);
  assert.equal(afterCutoff.ok, false);
  assert.equal(afterCutoff.reason, 'same-day-cutoff-passed');

  // Exactly 2pm is already too late for the van run.
  const onCutoff = placeOrder(
    { deliveryDate: '2026-12-16' },
    [],
    new Date(2026, 11, 16, 14, 0, 0),
  );
  assert.equal(onCutoff.reason, 'same-day-cutoff-passed');

  // Tomorrow is fine even in the afternoon, and same-day pickup
  // is fine too.
  assert.equal(placeOrder({ deliveryDate: '2026-12-17' }, [], AFTERNOON).ok, true);
  assert.equal(
    placeOrder(
      { deliveryDate: '2026-12-16', fulfilment: 'pickup', deliveryZoneId: undefined },
      [],
      AFTERNOON,
    ).ok,
    true,
  );
});

test('localDateString uses the local calendar day', () => {
  assert.equal(localDateString(new Date(2026, 11, 16, 23, 30)), '2026-12-16');
  assert.equal(localDateString(new Date(2026, 0, 5, 0, 30)), '2026-01-05');
});

test('advance walks new -> arranging -> ready -> completed, then stops', () => {
  let { orders } = placeOrder();
  for (const status of ['arranging', 'ready', 'completed']) {
    const result = advanceOrder(orders, 1);
    assert.equal(result.ok, true);
    assert.equal(result.order.status, status);
    orders = result.orders;
  }
  assert.deepEqual(STATUS_FLOW, ['new', 'arranging', 'ready', 'completed']);
  const done = advanceOrder(orders, 1);
  assert.equal(done.ok, false);
  assert.equal(done.reason, 'already-completed');
  assert.equal(advanceOrder(orders, 999).reason, 'order-not-found');
});

test('cancel works while new or arranging, never once ready', () => {
  const placed = placeOrder();
  const cancelled = cancelOrder(placed.orders, 1);
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.orders.length, 0);

  let { orders } = placeOrder();
  orders = advanceOrder(orders, 1).orders; // arranging
  assert.equal(cancelOrder(orders, 1).ok, true);

  orders = advanceOrder(orders, 1).orders; // ready
  const refused = cancelOrder(orders, 1);
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, 'cannot-cancel');

  orders = advanceOrder(orders, 1).orders; // completed
  assert.equal(cancelOrder(orders, 1).reason, 'cannot-cancel');
  assert.equal(cancelOrder(orders, 999).reason, 'order-not-found');
});

test('the board puts ready first, then earliest delivery date', () => {
  let orders = [];
  orders = placeOrder({ customer: 'A', deliveryDate: '2026-12-20' }, orders).orders;
  orders = placeOrder({ customer: 'B', deliveryDate: '2026-12-17' }, orders).orders;
  orders = placeOrder({ customer: 'C', deliveryDate: '2026-12-18' }, orders).orders;
  orders = placeOrder({ customer: 'D', deliveryDate: '2026-12-16' }, orders).orders;
  // C goes to ready, D all the way to completed.
  orders = advanceOrder(orders, 3).orders;
  orders = advanceOrder(orders, 3).orders;
  for (let i = 0; i < 3; i += 1) orders = advanceOrder(orders, 4).orders;

  const board = orderBoard(orders);
  // Ready C first; then new orders by date: B (17th) before A
  // (20th); completed D is off the board.
  assert.deepEqual(
    board.map((order) => order.customer),
    ['C', 'B', 'A'],
  );
});

test('takings count completed orders only, fee included', () => {
  let orders = [];
  orders = placeOrder({}, orders).orders; // total 10200
  orders = placeOrder({ customer: 'Sam' }, orders).orders;
  assert.equal(completedRevenueCents(orders), 0);
  for (let i = 0; i < 3; i += 1) orders = advanceOrder(orders, 1).orders;
  assert.equal(completedRevenueCents(orders), 10200);
});

test('formatPriceCents is display-only dollars', () => {
  assert.equal(formatPriceCents(10200), '$102.00');
  assert.equal(formatPriceCents(550), '$5.50');
  assert.equal(formatPriceCents(0), '$0.00');
});
