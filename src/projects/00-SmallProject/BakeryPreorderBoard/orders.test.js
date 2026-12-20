// orders.test.js — node --test tests for the preorder rules.
// Run from this folder: node --test orders.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MENU_ITEMS, PICKUP_SLOTS, getMenuItem, getPickupSlot } from './menu.js';
import {
  createPreorder,
  advanceOrder,
  canAdvance,
  boardGroups,
  slotUsage,
  isSlotFull,
  orderTotalCents,
  gstIncludedCents,
  orderItemCount,
  formatPriceCents,
  localDateString,
  STATUS_FLOW,
} from './orders.js';

// Fixed "now": Monday 21 Dec 2026, 6:30am local — before the
// first slot starts, so same-day orders are open.
const NOW = new Date(2026, 11, 21, 6, 30);
const TODAY = '2026-12-21';

function validInput(overrides = {}) {
  return {
    customer: 'Priya',
    date: TODAY,
    slotId: 'slot-0800',
    lines: [{ itemId: 'sourdough-loaf', quantity: 1 }],
    ...overrides,
  };
}

test('menu and slots are well formed', () => {
  assert.ok(MENU_ITEMS.length >= 8);
  for (const item of MENU_ITEMS) {
    assert.ok(Number.isInteger(item.priceCents) && item.priceCents > 0);
  }
  assert.equal(new Set(MENU_ITEMS.map((i) => i.id)).size, MENU_ITEMS.length);
  for (const slot of PICKUP_SLOTS) assert.ok(slot.capacity > 0);
  assert.equal(getMenuItem('nope'), null);
  assert.equal(getPickupSlot('nope'), null);
});

test('creates a preorder with snapshotted lines and new status', () => {
  const result = createPreorder(
    validInput({
      lines: [
        { itemId: 'sourdough-loaf', quantity: 2 },
        { itemId: 'croissant', quantity: 3 },
      ],
    }),
    [],
    NOW,
  );
  assert.equal(result.ok, true);
  assert.equal(result.order.status, 'new');
  assert.deepEqual(result.order.lines[0], {
    itemId: 'sourdough-loaf',
    name: 'Sourdough Loaf',
    priceCents: 950,
    quantity: 2,
  });
  assert.equal(orderItemCount(result.order), 5);
  // 2 x $9.50 + 3 x $5.50 = $35.50, GST already included.
  assert.equal(orderTotalCents(result.order), 3550);
  assert.equal(formatPriceCents(3550), '$35.50');
});

test('duplicate items merge into one line, zero quantities drop out', () => {
  const result = createPreorder(
    validInput({
      lines: [
        { itemId: 'lamington', quantity: 2 },
        { itemId: 'lamington', quantity: 4 },
        { itemId: 'croissant', quantity: 0 },
      ],
    }),
    [],
    NOW,
  );
  assert.equal(result.ok, true);
  assert.equal(result.order.lines.length, 1);
  assert.equal(result.order.lines[0].quantity, 6);
});

test('GST component is one eleventh of the inclusive total', () => {
  assert.equal(gstIncludedCents(1100), 100); // $11.00 contains $1.00 GST
  assert.equal(gstIncludedCents(3550), 323); // 3550/11 = 322.72 -> 323
  assert.equal(gstIncludedCents(0), 0);
});

test('refuses missing customer, empty items, unknown item, bad quantity', () => {
  assert.equal(
    createPreorder(validInput({ customer: '  ' }), [], NOW).reason,
    'missing_customer',
  );
  assert.equal(
    createPreorder(validInput({ lines: [] }), [], NOW).reason,
    'empty_items',
  );
  assert.equal(
    createPreorder(
      validInput({ lines: [{ itemId: 'brioche', quantity: 1 }] }),
      [],
      NOW,
    ).reason,
    'unknown_item',
  );
  assert.equal(
    createPreorder(
      validInput({ lines: [{ itemId: 'croissant', quantity: 1.5 }] }),
      [],
      NOW,
    ).reason,
    'invalid_quantity',
  );
});

test('refuses past dates, malformed dates and unknown slots', () => {
  assert.equal(
    createPreorder(validInput({ date: '2026-12-20' }), [], NOW).reason,
    'date_in_past',
  );
  assert.equal(
    createPreorder(validInput({ date: '21/12/2026' }), [], NOW).reason,
    'invalid_date',
  );
  assert.equal(
    createPreorder(validInput({ slotId: 'slot-2300' }), [], NOW).reason,
    'unknown_slot',
  );
});

test('a slot that has already started today is refused, tomorrow is fine', () => {
  const lateMorning = new Date(2026, 11, 21, 8, 15);
  assert.equal(
    createPreorder(validInput(), [], lateMorning).reason,
    'slot_started',
  );
  const tomorrow = createPreorder(
    validInput({ date: '2026-12-22' }),
    [],
    lateMorning,
  );
  assert.equal(tomorrow.ok, true);
});

test('slot capacity is per date and collected orders still count', () => {
  const slot = getPickupSlot('slot-1400'); // capacity 8
  const full = Array.from({ length: slot.capacity }, (_, i) => ({
    id: `o${i}`,
    customer: `Customer ${i}`,
    date: TODAY,
    slotId: 'slot-1400',
    lines: [],
    status: i === 0 ? 'collected' : 'new',
  }));
  assert.deepEqual(slotUsage(full, TODAY, 'slot-1400'), {
    booked: 8,
    capacity: 8,
    remaining: 0,
  });
  assert.equal(isSlotFull(full, TODAY, 'slot-1400'), true);
  assert.equal(
    createPreorder(validInput({ slotId: 'slot-1400' }), full, NOW).reason,
    'slot_full',
  );
  // Same slot tomorrow, and a different slot today, still have room.
  assert.equal(slotUsage(full, '2026-12-22', 'slot-1400').remaining, 8);
  assert.equal(isSlotFull(full, TODAY, 'slot-0800'), false);
  assert.deepEqual(slotUsage(full, TODAY, 'nope'), {
    booked: 0,
    capacity: 0,
    remaining: 0,
  });
});

test('status advances one step at a time and stops at collected', () => {
  let order = createPreorder(validInput(), [], NOW).order;
  const seen = [order.status];
  while (canAdvance(order)) {
    const step = advanceOrder(order);
    assert.equal(step.ok, true);
    order = step.order;
    seen.push(order.status);
  }
  assert.deepEqual(seen, STATUS_FLOW);
  assert.deepEqual(advanceOrder(order), {
    ok: false,
    reason: 'already_collected',
  });
});

test('advanceOrder does not mutate the input order', () => {
  const order = createPreorder(validInput(), [], NOW).order;
  advanceOrder(order);
  assert.equal(order.status, 'new');
});

test('board groups by status, earliest pickup first, input untouched', () => {
  const mk = (customer, slotId, status, date = TODAY) => ({
    id: customer,
    customer,
    date,
    slotId,
    lines: [],
    status,
  });
  const orders = [
    mk('Zoe', 'slot-1000', 'new'),
    mk('Amy', 'slot-0800', 'new'),
    mk('Ben', 'slot-0800', 'baking'),
    mk('Kim', 'slot-0700', 'new', '2026-12-22'),
  ];
  const groups = boardGroups(orders);
  assert.deepEqual(
    groups.map((g) => g.status),
    STATUS_FLOW,
  );
  assert.deepEqual(
    groups[0].orders.map((o) => o.customer),
    ['Amy', 'Zoe', 'Kim'],
  );
  assert.deepEqual(
    groups[1].orders.map((o) => o.customer),
    ['Ben'],
  );
  assert.equal(groups[2].orders.length, 0); // ready group still shown
  assert.equal(orders[0].customer, 'Zoe'); // original order kept
});

test('localDateString uses the local calendar day', () => {
  assert.equal(localDateString(new Date(2026, 11, 21, 23, 59)), TODAY);
  assert.equal(localDateString(new Date(2027, 0, 1, 0, 1)), '2027-01-01');
});
