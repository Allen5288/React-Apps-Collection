// orders.test.js — node --test tests for the pickup-order rules.
// Run from this folder: node --test orders.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceOrder,
  attentionFlags,
  attentionOrders,
  boardGroups,
  canAdvance,
  canChangeOrCancel,
  cancelOrder,
  changeOrder,
  createOrder,
  dateOffsetString,
  formatWaitMinutes,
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

// --- Day 3: change / cancel while placed, attention flags ---

test('canChangeOrCancel is true only while placed', () => {
  const placed = order();
  assert.equal(canChangeOrCancel(placed), true);
  for (const status of ['picking', 'ready', 'collected']) {
    assert.equal(canChangeOrCancel({ ...placed, status }), false);
  }
  assert.equal(canChangeOrCancel(null), false);
  assert.equal(canChangeOrCancel(undefined), false);
});

test('cancelOrder frees stock and bench places straight away', () => {
  const monstera = order(
    {
      customerName: 'Mia',
      lines: [{ plantId: 'monstera', quantity: 2 }],
      pickupDate: '2027-01-01',
    },
    [],
  );
  const basil = order({ customerName: 'Ben' }, [monstera]);
  const board = [monstera, basil];
  assert.equal(stockRemaining(board, 'monstera'), 6);
  assert.equal(pickupDayLoad(board, '2027-01-01').plantCount, 2);

  const result = cancelOrder(board, monstera.id);
  assert.equal(result.ok, true);
  assert.equal(result.cancelled.id, monstera.id);
  assert.deepEqual(
    result.orders.map((entry) => entry.id),
    [basil.id],
  );
  // The plants and the bench places are back for the next customer.
  assert.equal(stockRemaining(result.orders, 'monstera'), 8);
  assert.equal(pickupDayLoad(result.orders, '2027-01-01').plantCount, 0);
  // Input board is untouched.
  assert.equal(board.length, 2);
});

test('cancelOrder refuses unknown ids and orders past placed by name', () => {
  const placed = order();
  assert.deepEqual(cancelOrder([placed], 'order-nope'), {
    ok: false,
    reason: 'not_found',
  });
  for (const status of ['picking', 'ready', 'collected']) {
    const moved = { ...placed, status };
    assert.deepEqual(cancelOrder([moved], moved.id), {
      ok: false,
      reason: 'not_placed',
    });
  }
});

test('changeOrder changes quantity, extras and pickup, keeping id and status', () => {
  const placed = order({ extraIds: ['gift-wrap'] });
  const result = changeOrder(
    placed,
    {
      lines: [
        { plantId: 'basil-pot', quantity: 3 },
        { plantId: 'lavender', quantity: 1 },
      ],
      extraIds: ['potting-mix'],
      pickupDate: '2027-01-01',
      pickupWindowId: 'pickup-0900',
      notes: '  Side gate  ',
    },
    [placed],
    NOW,
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.order.id, placed.id);
  assert.equal(result.order.status, 'placed');
  assert.equal(result.order.pickupDate, '2027-01-01');
  assert.equal(result.order.pickupWindowId, 'pickup-0900');
  assert.equal(result.order.pickupStartMinutes, 9 * 60);
  assert.equal(result.order.notes, 'Side gate');
  assert.equal(orderPlantCount(result.order), 4);
  assert.equal(orderTotalCents(result.order), 3 * 1200 + 1500 + 1800);
  // Input order is untouched.
  assert.equal(placed.lines[0].quantity, 2);
  assert.equal(placed.pickupDate, TODAY);
});

test('changeOrder keeps omitted fields and honours quoted snapshot prices', () => {
  // Simulate a catalogue price rise since ordering: the snapshot
  // says basil was quoted at $10, whatever the list says today.
  const placed = order({ extraIds: ['gift-wrap'] });
  const quoted = {
    ...placed,
    lines: [{ ...placed.lines[0], unitPriceCents: 1000, lineTotalCents: 2000 }],
    extras: [{ ...placed.extras[0], priceCents: 500 }],
  };
  const result = changeOrder(
    quoted,
    {
      lines: [
        { plantId: 'basil-pot', quantity: 3 },
        { plantId: 'lavender', quantity: 1 },
      ],
      extraIds: ['gift-wrap', 'plant-food'],
    },
    [quoted],
    NOW,
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  // Basil and gift wrap keep the quoted prices; lavender and
  // plant food, added by the change, use today's catalogue.
  assert.equal(result.order.lines[0].unitPriceCents, 1000);
  assert.equal(result.order.lines[0].lineTotalCents, 3000);
  assert.equal(result.order.lines[1].unitPriceCents, 1500);
  assert.equal(result.order.extras[0].priceCents, 500);
  assert.equal(result.order.extras[1].priceCents, 1100);
  assert.equal(orderTotalCents(result.order), 3000 + 1500 + 500 + 1100);
  // Customer, pickup and notes were omitted, so they are kept.
  assert.equal(result.order.customerName, 'Sam');
  assert.equal(result.order.pickupDate, TODAY);
  assert.equal(result.order.pickupWindowId, 'pickup-1100');
});

test('changeOrder recomputes the bulk discount across the threshold', () => {
  const nine = order({ lines: [{ plantId: 'tomato-seedling', quantity: 9 }] });
  assert.equal(nine.discountCents, 0);
  const ten = changeOrder(
    nine,
    { lines: [{ plantId: 'tomato-seedling', quantity: 10 }] },
    [nine],
    NOW,
  );
  assert.equal(ten.ok, true, JSON.stringify(ten));
  assert.equal(ten.order.discountCents, 900);
  assert.equal(orderTotalCents(ten.order), 9000 - 900);

  const backDown = changeOrder(
    ten.order,
    { lines: [{ plantId: 'tomato-seedling', quantity: 9 }] },
    [ten.order],
    NOW,
  );
  assert.equal(backDown.ok, true, JSON.stringify(backDown));
  assert.equal(backDown.order.discountCents, 0);
  assert.equal(orderTotalCents(backDown.order), 8100);
});

test('changeOrder does not count the order against its own stock or bench', () => {
  // All 8 monstera reserved, 2 of them by the order being changed.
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
  assert.equal(stockRemaining(orders, 'monstera'), 0);
  const kept = changeOrder(orders[0], { notes: 'Ring on arrival' }, orders, NOW);
  assert.equal(kept.ok, true, JSON.stringify(kept));

  // A different order cannot change into a monstera: none are left.
  const basil = order({ customerName: 'Ben' }, orders);
  const refused = changeOrder(
    basil,
    {
      lines: [{ plantId: 'monstera', quantity: 1 }],
      pickupDate: '2027-01-01',
    },
    [...orders, basil],
    NOW,
  );
  assert.equal(refused.reason, 'insufficient_stock');
  assert.equal(refused.available, 0);
});

test('changeOrder refuses a move onto a full bench day, by name', () => {
  // Fill Saturday's bench to exactly 40 plants (as in day 1).
  const saturday = [];
  for (const lines of [
    [{ plantId: 'native-grass', quantity: 12 }],
    [{ plantId: 'lavender', quantity: 8 }],
    [{ plantId: 'tomato-seedling', quantity: 10 }],
    [{ plantId: 'basil-pot', quantity: 6 }],
    [{ plantId: 'native-grass', quantity: 4 }],
  ]) {
    saturday.push(order({ lines, pickupDate: SATURDAY }, saturday));
  }
  assert.equal(pickupDayLoad(saturday, SATURDAY).remainingPlants, 0);

  // Keeping a Saturday order on Saturday is fine — it holds its
  // own bench places already.
  const kept = changeOrder(saturday[0], { notes: 'Ute access' }, saturday, NOW);
  assert.equal(kept.ok, true, JSON.stringify(kept));

  // Moving today's order onto the full Saturday is refused.
  const today = order({ customerName: 'Ben' }, saturday);
  const moved = changeOrder(
    today,
    { pickupDate: SATURDAY },
    [...saturday, today],
    NOW,
  );
  assert.equal(moved.reason, 'picking_day_full');
  assert.equal(moved.remainingPlants, 0);
});

test('changeOrder lead time: new plants need it, reserved plants do not re-impose it', () => {
  const basil = order();
  // Adding a lemon tree (2 days) to today's pickup is refused.
  const added = changeOrder(
    basil,
    {
      lines: [
        { plantId: 'basil-pot', quantity: 2 },
        { plantId: 'lemon-tree', quantity: 1 },
      ],
    },
    [basil],
    NOW,
  );
  assert.equal(added.reason, 'lead_time');
  assert.equal(added.earliestPickupDate, SATURDAY);

  // The same change with the pickup moved to Saturday works.
  const moved = changeOrder(
    basil,
    {
      lines: [
        { plantId: 'basil-pot', quantity: 2 },
        { plantId: 'lemon-tree', quantity: 1 },
      ],
      pickupDate: SATURDAY,
    },
    [basil],
    NOW,
  );
  assert.equal(moved.ok, true, JSON.stringify(moved));

  // An order already holding a lemon tree for Saturday can change
  // its notes on Friday without the lead time starting again.
  const lemon = order({
    lines: [{ plantId: 'lemon-tree', quantity: 1 }],
    pickupDate: SATURDAY,
  });
  const friday = new Date(2027, 0, 1, 7, 0);
  const noted = changeOrder(lemon, { notes: 'Gift' }, [lemon], friday);
  assert.equal(noted.ok, true, JSON.stringify(noted));

  // But moving that pickup earlier is a new promise: Friday is
  // inside the lemon tree's 2-day lead time from Friday.
  const earlier = changeOrder(
    lemon,
    { pickupDate: '2027-01-01' },
    [lemon],
    friday,
  );
  assert.equal(earlier.reason, 'lead_time');
  assert.equal(earlier.earliestPickupDate, '2027-01-03');
});

test('changeOrder keeps a started window, but moving into one is refused', () => {
  const placed = order(); // today, 11:00am window
  const lateMorning = new Date(2026, 11, 31, 11, 30);

  // Same date and window, already started: adding a basil is fine.
  const kept = changeOrder(
    placed,
    { lines: [{ plantId: 'basil-pot', quantity: 3 }] },
    [placed],
    lateMorning,
  );
  assert.equal(kept.ok, true, JSON.stringify(kept));

  // Moving to the 9:00am window today is moving into the past.
  const movedBack = changeOrder(
    placed,
    { pickupWindowId: 'pickup-0900' },
    [placed],
    lateMorning,
  );
  assert.equal(movedBack.reason, 'pickup_window_passed');

  // Moving the date into the past is refused by name too.
  const movedDay = changeOrder(
    placed,
    { pickupDate: '2026-12-30' },
    [placed],
    NOW,
  );
  assert.equal(movedDay.reason, 'date_in_past');
});

test('changeOrder refuses past-placed orders and bad input by name', () => {
  const placed = order();
  assert.deepEqual(changeOrder(null, {}, [], NOW), {
    ok: false,
    reason: 'not_found',
  });
  for (const status of ['picking', 'ready', 'collected']) {
    assert.equal(
      changeOrder({ ...placed, status }, { notes: 'x' }, [placed], NOW).reason,
      'not_placed',
    );
  }
  assert.equal(
    changeOrder(placed, { customerName: '  ' }, [placed], NOW).reason,
    'missing_customer',
  );
  assert.equal(
    changeOrder(placed, { lines: [] }, [placed], NOW).reason,
    'empty_order',
  );
  assert.equal(
    changeOrder(
      placed,
      { lines: [{ plantId: 'fern', quantity: 1 }] },
      [placed],
      NOW,
    ).reason,
    'unknown_plant',
  );
  assert.equal(
    changeOrder(placed, { extraIds: ['delivery'] }, [placed], NOW).reason,
    'unknown_extra',
  );
  assert.equal(
    changeOrder(placed, { pickupDate: '2027-02-31' }, [placed], NOW).reason,
    'invalid_date',
  );
  assert.equal(
    changeOrder(placed, { pickupWindowId: 'pickup-1700' }, [placed], NOW)
      .reason,
    'unknown_pickup_window',
  );
  const over = changeOrder(
    placed,
    { lines: [{ plantId: 'basil-pot', quantity: 7 }] },
    [placed],
    NOW,
  );
  assert.equal(over.reason, 'over_max_per_order');
  assert.equal(over.maxPerOrder, 6);
});

test('attentionFlags flags a passed pickup window while placed or picking', () => {
  const placed = order(); // today, 11:00am
  // Before the window, and exactly at its start, nothing is late.
  assert.deepEqual(attentionFlags(placed, new Date(2026, 11, 31, 10, 59)), []);
  assert.deepEqual(attentionFlags(placed, new Date(2026, 11, 31, 11, 0)), []);
  assert.deepEqual(attentionFlags(placed, new Date(2026, 11, 31, 11, 45)), [
    { kind: 'pickup_passed', minutesLate: 45 },
  ]);
  assert.deepEqual(
    attentionFlags({ ...placed, status: 'picking' }, new Date(2026, 11, 31, 12, 30)),
    [{ kind: 'pickup_passed', minutesLate: 90 }],
  );
  // A future pickup is never flagged, however late in the day it is.
  const saturday = order({ pickupDate: SATURDAY });
  assert.deepEqual(attentionFlags(saturday, new Date(2026, 11, 31, 23, 59)), []);
});

test('attentionFlags flags a ready order still waiting past its window', () => {
  const ready = { ...order(), status: 'ready' }; // today, 11:00am
  // Readied early is not flagged before the window the customer
  // was told.
  assert.deepEqual(attentionFlags(ready, new Date(2026, 11, 31, 10, 30)), []);
  assert.deepEqual(attentionFlags(ready, new Date(2026, 11, 31, 13, 5)), [
    { kind: 'ready_not_collected', minutesWaiting: 125 },
  ]);
  // Yesterday's ready order is still waiting this morning.
  const yesterday = { ...ready, pickupDate: '2026-12-30' };
  assert.deepEqual(attentionFlags(yesterday, new Date(2026, 11, 31, 9, 0)), [
    { kind: 'ready_not_collected', minutesWaiting: 22 * 60 },
  ]);
});

test('attentionFlags never flags collected orders or malformed input', () => {
  const collected = { ...order(), status: 'collected' };
  assert.deepEqual(
    attentionFlags(collected, new Date(2027, 0, 5, 12, 0)),
    [],
  );
  assert.deepEqual(attentionFlags(null, NOW), []);
  assert.deepEqual(attentionFlags({ status: 'placed' }, NOW), []);
  assert.deepEqual(
    attentionFlags(
      { status: 'placed', pickupDate: '2027-02-31', pickupStartMinutes: 660 },
      NOW,
    ),
    [],
  );
});

test('attentionOrders collects flagged orders earliest pickup first', () => {
  const laterToday = order({ customerName: 'Zoe', pickupWindowId: 'pickup-1300' });
  const readyEarly = {
    ...order({ customerName: 'Amy', pickupWindowId: 'pickup-0900' }),
    status: 'ready',
  };
  const placedMid = order({ customerName: 'Ben' }); // 11:00am
  const collected = { ...order({ customerName: 'Kim' }), status: 'collected' };
  const future = order({ customerName: 'Tom', pickupDate: SATURDAY });

  const flagged = attentionOrders(
    [laterToday, future, placedMid, collected, readyEarly],
    new Date(2026, 11, 31, 14, 0),
  );
  assert.deepEqual(
    flagged.map((entry) => entry.order.customerName),
    ['Amy', 'Ben', 'Zoe'],
  );
  assert.equal(flagged[0].flags[0].kind, 'ready_not_collected');
  assert.equal(flagged[1].flags[0].kind, 'pickup_passed');
});

test('formatWaitMinutes reads as minutes, hours, then days', () => {
  assert.equal(formatWaitMinutes(0), '0 min');
  assert.equal(formatWaitMinutes(45), '45 min');
  assert.equal(formatWaitMinutes(60), '1 h');
  assert.equal(formatWaitMinutes(125), '2 h 5 min');
  assert.equal(formatWaitMinutes(24 * 60), '1 d');
  assert.equal(formatWaitMinutes(27 * 60), '1 d 3 h');
  assert.equal(formatWaitMinutes(Number.NaN), '0 min');
});
