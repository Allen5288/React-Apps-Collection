// editing.test.js — tests for editing an order and the due
// flags. Pure functions, so node --test runs them with no
// browser and no build step: node --test editing.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrder, advanceOrder } from './orders.js';
import { canEditOrder, editOrder, orderDueFlag, dueCounts } from './editing.js';

// A pinned shop clock: Friday 18 Dec 2026, 10am local — before
// the same-day delivery cut-off.
const MORNING = new Date(2026, 11, 18, 10, 0, 0);
// The same day at 3pm — after the cut-off.
const AFTERNOON = new Date(2026, 11, 18, 15, 0, 0);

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
      deliveryDate: '2026-12-19',
      message: 'Happy birthday!',
      ...overrides,
    },
    orders,
    now,
  );
}

// The edit input that changes nothing — tests override one field
// at a time from here.
function editInput(overrides = {}) {
  return {
    customer: 'Mia Chen',
    phone: '0412 345 678',
    recipient: 'Jo Chen',
    arrangementId: 'classic-bouquet',
    qty: 1,
    addOns: [{ addOnId: 'gift-card', qty: 1 }],
    fulfilment: 'delivery',
    deliveryZoneId: 'local',
    deliveryDate: '2026-12-19',
    message: 'Happy birthday!',
    ...overrides,
  };
}

test('editing a new order changes the lines and recomputes the total', () => {
  const placed = placeOrder();
  const result = editOrder(
    placed.orders,
    1,
    editInput({
      arrangementId: 'seasonal-posy',
      qty: 2,
      addOns: [{ addOnId: 'glass-vase', qty: 1 }],
      deliveryZoneId: 'metro',
      deliveryDate: '2026-12-20',
      message: 'Get well soon',
    }),
    MORNING,
  );
  assert.equal(result.ok, true);
  const { order } = result;
  // Identity and history survive the edit.
  assert.equal(order.id, 1);
  assert.equal(order.status, 'new');
  assert.equal(order.createdAt, placed.order.createdAt);
  assert.equal(order.arrangement.name, 'Seasonal Posy');
  assert.equal(order.deliveryDate, '2026-12-20');
  assert.equal(order.message, 'Get well soon');
  // 2 x 5500 posy + 2500 vase = 13500, over the free-delivery
  // threshold, so even the metro zone fee drops to zero.
  assert.equal(order.subtotal_cents, 13500);
  assert.equal(order.delivery_fee_cents, 0);
  assert.equal(order.total_cents, 13500);
  // The input list is never mutated.
  assert.equal(placed.orders[0].arrangement.name, 'Classic Bouquet');
  assert.equal(result.orders.length, 1);
});

test('an arranging order can be edited, ready and completed cannot', () => {
  let { orders } = placeOrder();
  assert.equal(canEditOrder(orders[0]), true);

  orders = advanceOrder(orders, 1).orders; // arranging
  assert.equal(canEditOrder(orders[0]), true);
  const edited = editOrder(orders, 1, editInput({ phone: '0400 111 222' }), MORNING);
  assert.equal(edited.ok, true);
  assert.equal(edited.order.status, 'arranging');
  assert.equal(edited.order.phone, '0400 111 222');
  orders = edited.orders;

  orders = advanceOrder(orders, 1).orders; // ready — flowers are cut
  assert.equal(canEditOrder(orders[0]), false);
  assert.equal(editOrder(orders, 1, editInput(), MORNING).reason, 'cannot-edit');

  orders = advanceOrder(orders, 1).orders; // completed
  assert.equal(editOrder(orders, 1, editInput(), MORNING).reason, 'cannot-edit');
  assert.equal(editOrder(orders, 999, editInput(), MORNING).reason, 'order-not-found');
  assert.equal(canEditOrder(null), false);
});

test('unchanged lines keep their quoted prices, changed lines re-quote', () => {
  const placed = placeOrder();
  // Simulate a price list that has moved since the order was
  // taken: the stored snapshots are what the customer was quoted.
  const quoted = {
    ...placed.order,
    arrangement: { ...placed.order.arrangement, price_cents: 8000 },
    addOns: [{ ...placed.order.addOns[0], price_cents: 400 }],
    deliveryZone: { ...placed.order.deliveryZone, fee_cents: 1000 },
    subtotal_cents: 8400,
    delivery_fee_cents: 1000,
    total_cents: 9400,
  };
  // Fixing the phone and doubling the quantity keeps the quoted
  // bouquet, card and zone prices.
  const kept = editOrder(
    [quoted],
    1,
    editInput({ phone: '0400 111 222', qty: 2 }),
    MORNING,
  );
  assert.equal(kept.ok, true);
  assert.equal(kept.order.arrangement.price_cents, 8000);
  assert.equal(kept.order.addOns[0].price_cents, 400);
  assert.equal(kept.order.deliveryZone.fee_cents, 1000);
  // 2 x 8000 + 400 = 16400, over the threshold: delivery free.
  assert.equal(kept.order.subtotal_cents, 16400);
  assert.equal(kept.order.delivery_fee_cents, 0);

  // Changing the arrangement re-quotes that line from the
  // current price list; the untouched card keeps its quote.
  const changed = editOrder(
    [quoted],
    1,
    editInput({ arrangementId: 'native-bunch' }),
    MORNING,
  );
  assert.equal(changed.order.arrangement.price_cents, 7000);
  assert.equal(changed.order.addOns[0].price_cents, 400);
});

test('switching between pickup and delivery moves the fee with it', () => {
  const placed = placeOrder(); // delivery, total 10200
  const pickup = editOrder(
    placed.orders,
    1,
    editInput({ fulfilment: 'pickup', deliveryZoneId: undefined }),
    MORNING,
  );
  assert.equal(pickup.ok, true);
  assert.equal(pickup.order.deliveryZone, null);
  assert.equal(pickup.order.delivery_fee_cents, 0);
  assert.equal(pickup.order.total_cents, 9000);

  const backToDelivery = editOrder(
    pickup.orders,
    1,
    editInput({ deliveryZoneId: 'outer' }),
    MORNING,
  );
  assert.equal(backToDelivery.order.deliveryZone.zoneId, 'outer');
  assert.equal(backToDelivery.order.delivery_fee_cents, 2500);
  assert.equal(backToDelivery.order.total_cents, 11500);
});

test('the placement reasons apply to edits, and nothing changes', () => {
  const placed = placeOrder();
  const cases = [
    [{ customer: ' ' }, 'missing-customer'],
    [{ arrangementId: 'nope' }, 'unknown-arrangement'],
    [{ qty: 0 }, 'invalid-qty'],
    [{ addOns: [{ addOnId: 'nope', qty: 1 }] }, 'unknown-add-on'],
    [{ addOns: [{ addOnId: 'gift-card', qty: 0 }] }, 'invalid-add-on-qty'],
    [{ fulfilment: 'drone' }, 'unknown-fulfilment'],
    [{ deliveryZoneId: 'moon' }, 'unknown-delivery-zone'],
    [{ deliveryDate: '19/12/2026' }, 'invalid-delivery-date'],
    [{ deliveryDate: '2026-02-31' }, 'invalid-delivery-date'],
    // Moving the date into the past is refused.
    [{ deliveryDate: '2026-12-17' }, 'delivery-date-in-past'],
  ];
  for (const [overrides, reason] of cases) {
    const result = editOrder(placed.orders, 1, editInput(overrides), MORNING);
    assert.equal(result.ok, false, JSON.stringify(overrides));
    assert.equal(result.reason, reason, JSON.stringify(overrides));
  }
  assert.equal(placed.orders[0].deliveryDate, '2026-12-19');
});

test('an overdue order can be fixed without moving its date', () => {
  // Placed on the 16th for the 17th; by the 18th it is overdue.
  const placed = placeOrder(
    { deliveryDate: '2026-12-17' },
    [],
    new Date(2026, 11, 16, 10, 0, 0),
  );
  const fixed = editOrder(
    placed.orders,
    1,
    editInput({ deliveryDate: '2026-12-17', phone: '0400 111 222' }),
    MORNING,
  );
  assert.equal(fixed.ok, true);
  assert.equal(fixed.order.phone, '0400 111 222');
  assert.equal(fixed.order.deliveryDate, '2026-12-17');
  // But moving it to a different past day is still refused.
  const moved = editOrder(
    placed.orders,
    1,
    editInput({ deliveryDate: '2026-12-16' }),
    MORNING,
  );
  assert.equal(moved.reason, 'delivery-date-in-past');
});

test('the same-day cut-off only bites when the edit puts delivery on today', () => {
  // Booked before the cut-off for today: still editable after it.
  const sameDay = placeOrder({ deliveryDate: '2026-12-18' }, [], MORNING);
  const edited = editOrder(
    sameDay.orders,
    1,
    editInput({ deliveryDate: '2026-12-18', message: 'Sorry, running late' }),
    AFTERNOON,
  );
  assert.equal(edited.ok, true);

  // Moving a delivery onto today after the cut-off is refused;
  // moving it to today before the cut-off is fine.
  const tomorrow = placeOrder();
  assert.equal(
    editOrder(tomorrow.orders, 1, editInput({ deliveryDate: '2026-12-18' }), AFTERNOON)
      .reason,
    'same-day-cutoff-passed',
  );
  assert.equal(
    editOrder(tomorrow.orders, 1, editInput({ deliveryDate: '2026-12-18' }), MORNING).ok,
    true,
  );

  // Switching today's pickup to delivery after the cut-off is
  // refused too — the van run is already planned.
  const pickupToday = placeOrder(
    { fulfilment: 'pickup', deliveryZoneId: undefined, deliveryDate: '2026-12-18' },
    [],
    AFTERNOON,
  );
  assert.equal(
    editOrder(pickupToday.orders, 1, editInput({ deliveryDate: '2026-12-18' }), AFTERNOON)
      .reason,
    'same-day-cutoff-passed',
  );
});

test('recipient defaults back to the customer when cleared', () => {
  const placed = placeOrder();
  const result = editOrder(placed.orders, 1, editInput({ recipient: '  ' }), MORNING);
  assert.equal(result.order.recipient, 'Mia Chen');
});

test('due flags: overdue, due today, future, and completed never', () => {
  let orders = [];
  orders = placeOrder({ customer: 'Late', deliveryDate: '2026-12-17' }, orders, new Date(2026, 11, 16, 10)).orders;
  orders = placeOrder({ customer: 'Today', deliveryDate: '2026-12-18' }, orders).orders;
  orders = placeOrder({ customer: 'Later', deliveryDate: '2026-12-19' }, orders).orders;
  orders = placeOrder({ customer: 'Done', deliveryDate: '2026-12-17' }, orders, new Date(2026, 11, 16, 10)).orders;
  // The last order leaves the shop; a ready order past its day
  // stays flagged — it is the most urgent thing on the board.
  for (let i = 0; i < 3; i += 1) orders = advanceOrder(orders, 4).orders;
  orders = advanceOrder(orders, 1).orders;
  orders = advanceOrder(orders, 1).orders; // Late is ready

  const byCustomer = Object.fromEntries(
    orders.map((order) => [order.customer, orderDueFlag(order, MORNING)]),
  );
  assert.deepEqual(byCustomer, {
    Late: 'overdue',
    Today: 'due-today',
    Later: null,
    Done: null,
  });
  assert.equal(orderDueFlag(null, MORNING), null);
  assert.deepEqual(dueCounts(orders, MORNING), { dueToday: 1, overdue: 1 });
  assert.deepEqual(dueCounts([], MORNING), { dueToday: 0, overdue: 0 });
});
