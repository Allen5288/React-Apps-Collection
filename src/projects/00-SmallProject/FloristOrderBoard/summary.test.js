// summary.test.js — tests for the day summary in summary.js.
// Run with: node --test summary.test.js
// (from this folder; no install, plain ESM like the other cases).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { daySummary } from './summary.js';

// A pinned shop clock: Sunday 20 Dec 2026, 10am local.
const NOW = new Date(2026, 11, 20, 10, 0, 0);

// Builds an order in the shape orders.js creates. Totals are
// deliberately left off: the summary must recompute them from the
// lines, never trust a stored total.
function order(overrides = {}) {
  return {
    id: 1,
    customer: 'Test Customer',
    phone: '',
    recipient: 'Test Customer',
    arrangement: {
      arrangementId: 'seasonal-posy',
      name: 'Seasonal Posy',
      price_cents: 5500,
      stems: 12,
      qty: 1,
    },
    addOns: [],
    fulfilment: 'pickup',
    deliveryZone: null,
    deliveryDate: '2026-12-21',
    message: '',
    status: 'new',
    createdAt: '2026-12-19T00:00:00.000Z',
    ...overrides,
  };
}

const LOCAL = { zoneId: 'local', name: 'Local (same suburb)', fee_cents: 1200 };
const METRO = { zoneId: 'metro', name: 'Metro', fee_cents: 1800 };
const OUTER = { zoneId: 'outer', name: 'Outer suburbs', fee_cents: 2500 };

function sampleOrders() {
  return [
    // Completed, real, pickup: 8500 + 500 gift card = 9000.
    order({
      id: 1,
      status: 'completed',
      deliveryDate: '2026-12-19',
      arrangement: {
        arrangementId: 'classic-bouquet',
        name: 'Classic Bouquet',
        price_cents: 8500,
        stems: 20,
        qty: 1,
      },
      addOns: [
        {
          addOnId: 'gift-card',
          name: 'Gift Card (handwritten)',
          price_cents: 500,
          qty: 1,
        },
      ],
    }),
    // Completed, demo, local delivery: 5500 + 1200 fee = 6700.
    order({
      id: 2,
      status: 'completed',
      demo: true,
      fulfilment: 'delivery',
      deliveryZone: LOCAL,
      deliveryDate: '2026-12-19',
    }),
    // Ready, due today, metro delivery over the free threshold:
    // 12500 subtotal, fee 0.
    order({
      id: 3,
      status: 'ready',
      fulfilment: 'delivery',
      deliveryZone: METRO,
      deliveryDate: '2026-12-20',
      arrangement: {
        arrangementId: 'premium-bouquet',
        name: 'Premium Bouquet',
        price_cents: 12500,
        stems: 30,
        qty: 1,
      },
    }),
    // Arranging, overdue, metro delivery: 7000 + 2500 vase, fee 1800.
    order({
      id: 4,
      status: 'arranging',
      fulfilment: 'delivery',
      deliveryZone: METRO,
      deliveryDate: '2026-12-19',
      arrangement: {
        arrangementId: 'native-bunch',
        name: 'Native Bunch',
        price_cents: 7000,
        stems: 15,
        qty: 1,
      },
      addOns: [{ addOnId: 'glass-vase', name: 'Glass Vase', price_cents: 2500, qty: 1 }],
    }),
    // New, pickup, two posies.
    order({
      id: 5,
      status: 'new',
      arrangement: {
        arrangementId: 'seasonal-posy',
        name: 'Seasonal Posy',
        price_cents: 5500,
        stems: 12,
        qty: 2,
      },
    }),
    // New, outer delivery: 5500 + 2500 fee.
    order({ id: 6, status: 'new', fulfilment: 'delivery', deliveryZone: OUTER }),
  ];
}

test('an empty board summarises to zeros and no top arrangement', () => {
  const summary = daySummary([], NOW);
  assert.equal(summary.date, '2026-12-20');
  assert.equal(summary.totalOrders, 0);
  assert.equal(summary.onBoard, 0);
  assert.deepEqual(summary.byStatus, {
    new: 0,
    arranging: 0,
    ready: 0,
    completed: 0,
  });
  assert.equal(summary.dueToday, 0);
  assert.equal(summary.overdue, 0);
  assert.equal(summary.takingsCents, 0);
  assert.equal(summary.takingsRealCents, 0);
  assert.equal(summary.takingsDemoCents, 0);
  assert.equal(summary.averageCompletedCents, 0);
  assert.deepEqual(summary.fulfilment, { pickup: 0, delivery: 0 });
  assert.deepEqual(summary.deliveryZones, []);
  assert.equal(summary.freeDeliveryOrders, 0);
  assert.equal(summary.deliveryFeesCents, 0);
  assert.equal(summary.topArrangement, null);
});

test('counts orders per status and how many are still on the board', () => {
  const summary = daySummary(sampleOrders(), NOW);
  assert.equal(summary.totalOrders, 6);
  assert.deepEqual(summary.byStatus, {
    new: 2,
    arranging: 1,
    ready: 1,
    completed: 2,
  });
  assert.equal(summary.onBoard, 4);
  assert.equal(summary.completedCount, 2);
});

test('due-today and overdue count board orders only, never completed', () => {
  const summary = daySummary(sampleOrders(), NOW);
  // One ready order due today, one arranging order overdue; the
  // two completed orders dated yesterday are not flagged.
  assert.equal(summary.dueToday, 1);
  assert.equal(summary.overdue, 1);
});

test('takings are completed orders only, split real from demo', () => {
  const summary = daySummary(sampleOrders(), NOW);
  assert.equal(summary.takingsCents, 15700);
  assert.equal(summary.takingsRealCents, 9000);
  assert.equal(summary.takingsDemoCents, 6700);
  assert.equal(summary.averageCompletedCents, 7850);
});

test('an order carrying demo: false counts as real takings', () => {
  const summary = daySummary(
    [order({ status: 'completed', demo: false, deliveryDate: '2026-12-19' })],
    NOW,
  );
  assert.equal(summary.takingsRealCents, 5500);
  assert.equal(summary.takingsDemoCents, 0);
});

test('the average completed order rounds to the nearest cent', () => {
  const orders = [
    order({ id: 1, status: 'completed', deliveryDate: '2026-12-19' }),
    order({
      id: 2,
      status: 'completed',
      deliveryDate: '2026-12-19',
      arrangement: {
        arrangementId: 'gift-posy',
        name: 'Gift Posy',
        price_cents: 1001,
        stems: 1,
        qty: 1,
      },
    }),
  ];
  // (5500 + 1001) / 2 = 3250.5, rounded up to 3251.
  assert.equal(daySummary(orders, NOW).averageCompletedCents, 3251);
});

test('delivery mix counts pickup, delivery, zones, free delivery and fees', () => {
  const summary = daySummary(sampleOrders(), NOW);
  assert.deepEqual(summary.fulfilment, { pickup: 2, delivery: 4 });
  // Busiest zone first; the one-order zones sort by name.
  assert.deepEqual(summary.deliveryZones, [
    { zoneId: 'metro', name: 'Metro', orders: 2 },
    { zoneId: 'local', name: 'Local (same suburb)', orders: 1 },
    { zoneId: 'outer', name: 'Outer suburbs', orders: 1 },
  ]);
  // Only the premium bouquet reached the $120 free threshold.
  assert.equal(summary.freeDeliveryOrders, 1);
  assert.equal(summary.deliveryFeesCents, 1200 + 1800 + 2500);
});

test('top arrangement is by units, across every order held', () => {
  const summary = daySummary(sampleOrders(), NOW);
  // Seasonal Posy: 1 (demo) + 2 (pickup) + 1 (outer) = 4 units
  // over 3 orders — more than any single-unit arrangement.
  assert.deepEqual(summary.topArrangement, {
    arrangementId: 'seasonal-posy',
    name: 'Seasonal Posy',
    units: 4,
    orders: 3,
  });
});

test('top arrangement ties break by orders, then by name', () => {
  const orders = [
    // Two units on one order.
    order({
      id: 1,
      arrangement: {
        arrangementId: 'native-bunch',
        name: 'Native Bunch',
        price_cents: 7000,
        stems: 15,
        qty: 2,
      },
    }),
    // Two units over two orders — wins the tie.
    order({ id: 2 }),
    order({ id: 3 }),
  ];
  assert.equal(daySummary(orders, NOW).topArrangement.arrangementId, 'seasonal-posy');

  const nameTie = [
    order({
      id: 1,
      arrangement: {
        arrangementId: 'rose-dozen',
        name: 'Dozen Roses',
        price_cents: 9900,
        stems: 12,
        qty: 1,
      },
    }),
    order({
      id: 2,
      arrangement: {
        arrangementId: 'classic-bouquet',
        name: 'Classic Bouquet',
        price_cents: 8500,
        stems: 20,
        qty: 1,
      },
    }),
  ];
  // Same units, same orders: Classic Bouquet sorts first,
  // whichever order the list is in.
  assert.equal(daySummary(nameTie, NOW).topArrangement.name, 'Classic Bouquet');
  assert.equal(
    daySummary([...nameTie].reverse(), NOW).topArrangement.name,
    'Classic Bouquet',
  );
});

test('the summary never mutates the orders list', () => {
  const orders = sampleOrders();
  const before = JSON.stringify(orders);
  daySummary(orders, NOW);
  assert.equal(JSON.stringify(orders), before);
});
