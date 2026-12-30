// orders.test.js — node --test tests for the pickup-order rules.
// Run from this folder: node --test orders.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceOrder,
  boardGroups,
  canAdvance,
  createOrder,
  dateOffsetString,
  gstIncludedCents,
  orderPlantCount,
  orderTotalCents,
  pickupDayLoad,
  quoteOrder,
  reservedPlants,
  stockRemaining,
  STATUS_FLOW,
} from './orders.js';

// Fixed "now": Thursday 31 Dec 2026, 7:00am local — before the
// first pickup window, so same-day pickups are open.
const NOW = new Date(2026, 11, 31, 7, 0);
const TODAY = '2026-12-31';
const SATURDAY = '2027-01-02';

function validInput(overrides = {}) {
  return {
    customerName: 'Sam',
    lines: [{ plantId: 'basil-pot', quantity: 2 }],
    extraIds: [],
    pickupDate: TODAY,
    pickupWindowId: 'pickup-1100',
    ...overrides,
  };
}

function order(overrides = {}, existing = []) {
  const result = createOrder(validInput(overrides), existing, NOW);
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.order;
}

test('quote prices lines, counts plants, and adds extras once per order', () => {
  const quote = quoteOrder({
    lines: [
      { plantId: 'basil-pot', quantity: 2 },
      { plantId: 'lavender', quantity: 1 },
    ],
    extraIds: ['potting-mix', 'potting-mix'],
  });
  assert.equal(quote.plantCount, 3);
  assert.equal(quote.plantSubtotalCents, 2 * 1200 + 1500);
  assert.equal(quote.discountCents, 0);
  assert.equal(quote.extrasTotalCents, 1800);
  assert.equal(quote.totalCents, 2 * 1200 + 1500 + 1800);
});

test('quote merges duplicate plant lines before pricing', () => {
  const quote = quoteOrder({
    lines: [
      { plantId: 'basil-pot', quantity: 2 },
      { plantId: 'basil-pot', quantity: 3 },
    ],
  });
  assert.equal(quote.lines.length, 1);
  assert.equal(quote.lines[0].quantity, 5);
  assert.equal(quote.plantSubtotalCents, 5 * 1200);
});

test('bulk discount is 10% of the plant subtotal from 10 plants, extras excluded', () => {
  const nine = quoteOrder({
    lines: [{ plantId: 'tomato-seedling', quantity: 9 }],
    extraIds: ['potting-mix'],
  });
  assert.equal(nine.discountCents, 0);

  const ten = quoteOrder({
    lines: [{ plantId: 'tomato-seedling', quantity: 10 }],
    extraIds: ['potting-mix'],
  });
  assert.equal(ten.plantSubtotalCents, 9000);
  assert.equal(ten.discountCents, 900);
  assert.equal(ten.totalCents, 9000 - 900 + 1800);
});

test('quote returns null for empty lines, unknown ids and bad quantities', () => {
  assert.equal(quoteOrder({ lines: [] }), null);
  assert.equal(quoteOrder(), null);
  assert.equal(
    quoteOrder({ lines: [{ plantId: 'fern', quantity: 1 }] }),
    null,
  );
  assert.equal(
    quoteOrder({
      lines: [{ plantId: 'basil-pot', quantity: 1 }],
      extraIds: ['delivery'],
    }),
    null,
  );
  for (const quantity of [0, -1, 1.5, '2']) {
    assert.equal(
      quoteOrder({ lines: [{ plantId: 'basil-pot', quantity }] }),
      null,
    );
  }
});

test('GST component is one eleventh of the GST-inclusive total', () => {
  assert.equal(gstIncludedCents(11000), 1000);
  assert.equal(gstIncludedCents(0), 0);
  assert.equal(gstIncludedCents(2400), 218);
});

test('createOrder snapshots names and prices and starts placed', () => {
  const placed = order({ extraIds: ['gift-wrap'], notes: '  For Mum  ' });
  assert.equal(placed.status, 'placed');
  assert.equal(placed.lines[0].name, 'Basil Pot (140mm)');
  assert.equal(placed.lines[0].unitPriceCents, 1200);
  assert.equal(placed.extras[0].priceCents, 800);
  assert.equal(placed.notes, 'For Mum');
  assert.equal(orderPlantCount(placed), 2);
  assert.equal(orderTotalCents(placed), 2 * 1200 + 800);
});

test('createOrder refuses a missing customer, empty order and unknown ids by name', () => {
  assert.equal(
    createOrder(validInput({ customerName: '  ' }), [], NOW).reason,
    'missing_customer',
  );
  assert.equal(
    createOrder(validInput({ lines: [] }), [], NOW).reason,
    'empty_order',
  );
  assert.equal(
    createOrder(
      validInput({ lines: [{ plantId: 'fern', quantity: 1 }] }),
      [],
      NOW,
    ).reason,
    'unknown_plant',
  );
  assert.equal(
    createOrder(validInput({ extraIds: ['delivery'] }), [], NOW).reason,
    'unknown_extra',
  );
  assert.equal(
    createOrder(validInput({ pickupWindowId: 'pickup-1700' }), [], NOW)
      .reason,
    'unknown_pickup_window',
  );
});

test('createOrder refuses bad quantities and over the per-order maximum', () => {
  const bad = createOrder(
    validInput({ lines: [{ plantId: 'basil-pot', quantity: 0 }] }),
    [],
    NOW,
  );
  assert.equal(bad.reason, 'invalid_quantity');
  assert.equal(bad.plantId, 'basil-pot');

  // Split lines merge first: 4 + 3 basil is 7, over the maximum of 6.
  const over = createOrder(
    validInput({
      lines: [
        { plantId: 'basil-pot', quantity: 4 },
        { plantId: 'basil-pot', quantity: 3 },
      ],
    }),
    [],
    NOW,
  );
  assert.equal(over.reason, 'over_max_per_order');
  assert.equal(over.maxPerOrder, 6);
});

test('pickup date must be a real date, not in the past', () => {
  assert.equal(
    createOrder(validInput({ pickupDate: '2027-02-31' }), [], NOW).reason,
    'invalid_date',
  );
  assert.equal(
    createOrder(validInput({ pickupDate: '30/12/2026' }), [], NOW).reason,
    'invalid_date',
  );
  assert.equal(
    createOrder(validInput({ pickupDate: '2026-12-30' }), [], NOW).reason,
    'date_in_past',
  );
});

test('a pickup window that has already started today is refused, tomorrow is fine', () => {
  const lateMorning = new Date(2026, 11, 31, 11, 5);
  assert.equal(
    createOrder(validInput(), [], lateMorning).reason,
    'pickup_window_passed',
  );
  const tomorrow = createOrder(
    validInput({ pickupDate: '2027-01-01' }),
    [],
    lateMorning,
  );
  assert.equal(tomorrow.ok, true, JSON.stringify(tomorrow));
});

test('lead time is set by the slowest plant in the order', () => {
  // A lemon tree needs 2 days: 31 Dec order, earliest pickup 2 Jan.
  const tooSoon = createOrder(
    validInput({
      lines: [
        { plantId: 'basil-pot', quantity: 1 },
        { plantId: 'lemon-tree', quantity: 1 },
      ],
      pickupDate: '2027-01-01',
    }),
    [],
    NOW,
  );
  assert.equal(tooSoon.reason, 'lead_time');
  assert.equal(tooSoon.earliestPickupDate, SATURDAY);

  const onTime = order({
    lines: [{ plantId: 'lemon-tree', quantity: 1 }],
    pickupDate: SATURDAY,
  });
  assert.equal(onTime.pickupDate, SATURDAY);
});

test('dateOffsetString rolls over month and year boundaries', () => {
  assert.equal(dateOffsetString(NOW, 0), TODAY);
  assert.equal(dateOffsetString(NOW, 1), '2027-01-01');
  assert.equal(dateOffsetString(NOW, 2), SATURDAY);
});

test('stock is shared across orders, and collected plants still count', () => {
  // Monstera stock is 8, maximum 2 per order, ready in 1 day.
  const orders = [];
  for (let index = 0; index < 4; index += 1) {
    orders.push(
      order(
        {
          lines: [{ plantId: 'monstera', quantity: 2 }],
          pickupDate: '2027-01-01',
        },
        orders,
      ),
    );
  }
  assert.equal(reservedPlants(orders, 'monstera'), 8);
  assert.equal(stockRemaining(orders, 'monstera'), 0);

  const refused = createOrder(
    validInput({
      lines: [{ plantId: 'monstera', quantity: 1 }],
      pickupDate: '2027-01-01',
    }),
    orders,
    NOW,
  );
  assert.equal(refused.reason, 'insufficient_stock');
  assert.equal(refused.available, 0);

  // Collecting an order does not put its plants back on the shelf.
  const collected = { ...orders[0], status: 'collected' };
  assert.equal(
    stockRemaining([collected, ...orders.slice(1)], 'monstera'),
    0,
  );
  assert.equal(stockRemaining([], 'fern'), 0);
});

test('the picking cap counts plants per pickup date, not orders', () => {
  // 12 + 12 + 10 + 6 = 40 plants fills the bench for Saturday.
  const orders = [
    order(
      { lines: [{ plantId: 'native-grass', quantity: 12 }], pickupDate: SATURDAY },
      [],
    ),
  ];
  orders.push(
    order(
      { lines: [{ plantId: 'lavender', quantity: 8 }], pickupDate: SATURDAY },
      orders,
    ),
  );
  orders.push(
    order(
      {
        lines: [{ plantId: 'tomato-seedling', quantity: 10 }],
        pickupDate: SATURDAY,
      },
      orders,
    ),
  );
  orders.push(
    order(
      { lines: [{ plantId: 'basil-pot', quantity: 6 }], pickupDate: SATURDAY },
      orders,
    ),
  );
  // Four more native grass would take the day to 40 exactly: fine.
  orders.push(
    order(
      { lines: [{ plantId: 'native-grass', quantity: 4 }], pickupDate: SATURDAY },
      orders,
    ),
  );
  const load = pickupDayLoad(orders, SATURDAY);
  assert.equal(load.count, 5);
  assert.equal(load.plantCount, 40);
  assert.equal(load.remainingPlants, 0);

  const refused = createOrder(
    validInput({
      lines: [{ plantId: 'basil-pot', quantity: 1 }],
      pickupDate: SATURDAY,
    }),
    orders,
    NOW,
  );
  assert.equal(refused.reason, 'picking_day_full');
  assert.equal(refused.remainingPlants, 0);

  // A different pickup date has its own bench.
  assert.equal(pickupDayLoad(orders, TODAY).plantCount, 0);
  assert.equal(order({ pickupDate: TODAY }, orders).status, 'placed');
});

test('advanceOrder moves one step at a time and refuses after collected', () => {
  let current = order();
  for (const next of STATUS_FLOW.slice(1)) {
    assert.equal(canAdvance(current), true);
    const result = advanceOrder(current);
    assert.equal(result.ok, true);
    assert.equal(result.order.status, next);
    assert.notEqual(result.order, current);
    current = result.order;
  }
  assert.equal(canAdvance(current), false);
  assert.deepEqual(advanceOrder(current), {
    ok: false,
    reason: 'already_collected',
  });
});

test('boardGroups keeps flow order, sorts earliest pickup first, keeps empty groups', () => {
  const later = order({ customerName: 'Zoe', pickupDate: SATURDAY });
  const earlierWindow = order({
    customerName: 'Amy',
    pickupWindowId: 'pickup-0900',
  });
  const sameSlot = order({ customerName: 'Ben' });
  const ready = { ...order({ customerName: 'Kim' }), status: 'ready' };
  const input = [later, sameSlot, ready, earlierWindow];

  const groups = boardGroups(input);
  assert.deepEqual(
    groups.map((group) => group.status),
    STATUS_FLOW,
  );
  assert.deepEqual(
    groups[0].orders.map((entry) => entry.customerName),
    ['Amy', 'Ben', 'Zoe'],
  );
  assert.equal(groups[1].orders.length, 0);
  assert.equal(groups[2].orders[0].customerName, 'Kim');
  // Input order is untouched.
  assert.equal(input[0].customerName, 'Zoe');
});
