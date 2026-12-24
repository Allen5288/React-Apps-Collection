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
  canEdit,
  canCancel,
  editPreorder,
  cancelPreorder,
  pickupFlag,
  pickupFlagCounts,
  demoSeedOrders,
  filterOrders,
  hasActiveFilters,
  isDemoOrder,
  daySummary,
} from './orders.js';
import { loadOrders, saveOrders } from './storage.js';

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

// --- Day 3: edit / cancel while new, due-slot flags ---

test('only a new order can be edited or cancelled', () => {
  for (const status of STATUS_FLOW) {
    assert.equal(canEdit({ status }), status === 'new');
    assert.equal(canCancel({ status }), status === 'new');
  }
  const baking = { ...createPreorder(validInput(), [], NOW).order, status: 'baking' };
  assert.deepEqual(editPreorder(baking, validInput(), [baking], NOW), {
    ok: false,
    reason: 'not_editable',
  });
  assert.equal(cancelPreorder([baking], baking.id).reason, 'not_cancellable');
});

test('editing a new order re-quotes lines and keeps id and status', () => {
  const order = createPreorder(validInput({ id: 'o1' }), [], NOW).order;
  const result = editPreorder(
    order,
    validInput({
      customer: 'Priya S',
      lines: [{ itemId: 'croissant', quantity: 2 }],
    }),
    [order],
    NOW,
  );
  assert.equal(result.ok, true);
  assert.equal(result.order.id, 'o1');
  assert.equal(result.order.status, 'new');
  assert.equal(result.order.customer, 'Priya S');
  assert.equal(orderTotalCents(result.order), 1100);
  assert.equal(order.customer, 'Priya'); // input untouched
});

test('an edit does not count against its own slot capacity', () => {
  const slot = getPickupSlot('slot-1400'); // capacity 8
  const mine = createPreorder(
    validInput({ id: 'mine', slotId: 'slot-1400' }),
    [],
    NOW,
  ).order;
  const others = Array.from({ length: slot.capacity - 1 }, (_, i) => ({
    id: `o${i}`,
    customer: `Customer ${i}`,
    date: TODAY,
    slotId: 'slot-1400',
    lines: [],
    status: 'new',
  }));
  const board = [mine, ...others]; // slot now full, including mine
  const keep = editPreorder(
    mine,
    validInput({ slotId: 'slot-1400', lines: [{ itemId: 'lamington', quantity: 1 }] }),
    board,
    NOW,
  );
  assert.equal(keep.ok, true);
  // Moving a different order into that full slot is still refused.
  const outsider = createPreorder(validInput({ id: 'out' }), [], NOW).order;
  assert.equal(
    editPreorder(outsider, validInput({ slotId: 'slot-1400' }), board, NOW).reason,
    'slot_full',
  );
});

test('keeping a started slot is allowed; moving into one is not', () => {
  const order = createPreorder(validInput({ id: 'o1' }), [], NOW).order;
  const started = new Date(2026, 11, 21, 8, 15); // slot-0800 under way
  const keep = editPreorder(
    order,
    validInput({ lines: [{ itemId: 'croissant', quantity: 1 }] }),
    [order],
    started,
  );
  assert.equal(keep.ok, true);
  const later = createPreorder(
    validInput({ id: 'o2', slotId: 'slot-1000' }),
    [],
    NOW,
  ).order;
  assert.equal(
    editPreorder(later, validInput({ slotId: 'slot-0800' }), [later], started)
      .reason,
    'slot_started',
  );
});

test('edits still refuse empty items and missing customer', () => {
  const order = createPreorder(validInput({ id: 'o1' }), [], NOW).order;
  assert.equal(
    editPreorder(order, validInput({ lines: [] }), [order], NOW).reason,
    'empty_items',
  );
  assert.equal(
    editPreorder(order, validInput({ customer: ' ' }), [order], NOW).reason,
    'missing_customer',
  );
});

test('cancelling a new order frees its slot place', () => {
  const slot = getPickupSlot('slot-1400');
  const board = Array.from({ length: slot.capacity }, (_, i) => ({
    id: `o${i}`,
    customer: `Customer ${i}`,
    date: TODAY,
    slotId: 'slot-1400',
    lines: [{ itemId: 'croissant', name: 'Butter Croissant', priceCents: 550, quantity: 1 }],
    status: 'new',
  }));
  assert.equal(isSlotFull(board, TODAY, 'slot-1400'), true);
  const result = cancelPreorder(board, 'o3');
  assert.equal(result.ok, true);
  assert.equal(result.cancelled.id, 'o3');
  assert.equal(result.orders.length, slot.capacity - 1);
  assert.equal(isSlotFull(result.orders, TODAY, 'slot-1400'), false);
  assert.equal(board.length, slot.capacity); // input untouched
  assert.equal(cancelPreorder(board, 'nope').reason, 'order_not_found');
});

test('pickup flags: overdue, due now, due today, future, collected', () => {
  const at = (h, m = 0) => new Date(2026, 11, 21, h, m);
  const mk = (date, slotId, status = 'ready') => ({
    id: `${date}-${slotId}-${status}`,
    customer: 'Sam',
    date,
    slotId,
    lines: [],
    status,
  });
  assert.equal(pickupFlag(mk('2026-12-20', 'slot-0800'), at(6)), 'overdue');
  assert.equal(pickupFlag(mk(TODAY, 'slot-0800'), at(9)), 'overdue'); // window ended
  assert.equal(pickupFlag(mk(TODAY, 'slot-0800'), at(8, 30)), 'due_now');
  assert.equal(pickupFlag(mk(TODAY, 'slot-0800'), at(8)), 'due_now'); // opens on the hour
  assert.equal(pickupFlag(mk(TODAY, 'slot-1000'), at(8, 30)), 'due_today');
  assert.equal(pickupFlag(mk('2026-12-22', 'slot-0800'), at(8, 30)), null);
  assert.equal(
    pickupFlag(mk('2026-12-20', 'slot-0800', 'collected'), at(8, 30)),
    null,
  );
});

test('pickup flag counts summarise the board for the banner', () => {
  const now = new Date(2026, 11, 21, 8, 30);
  const mk = (date, slotId, status = 'new') => ({
    id: `${date}-${slotId}-${status}`,
    customer: 'Sam',
    date,
    slotId,
    lines: [],
    status,
  });
  const counts = pickupFlagCounts(
    [
      mk('2026-12-20', 'slot-0800'),
      mk(TODAY, 'slot-0800', 'ready'),
      mk(TODAY, 'slot-1000'),
      mk(TODAY, 'slot-1100'),
      mk('2026-12-22', 'slot-0800'),
      mk(TODAY, 'slot-0700', 'collected'),
    ],
    now,
  );
  assert.deepEqual(counts, { overdue: 1, due_now: 1, due_today: 2 });
});

test('demo seed covers every status with snapshot lines and relative dates', () => {
  const seed = demoSeedOrders(NOW);
  assert.equal(seed.length, 6);
  assert.deepEqual(
    [...new Set(seed.map((order) => order.status))].sort(),
    [...STATUS_FLOW].sort(),
  );
  assert.equal(new Set(seed.map((order) => order.id)).size, seed.length);
  for (const order of seed) {
    assert.ok(order.id.startsWith('demo-'));
    assert.ok(order.customer.trim());
    assert.ok(getPickupSlot(order.slotId));
    assert.ok(order.lines.length >= 1);
    for (const line of order.lines) {
      const item = getMenuItem(line.itemId);
      assert.equal(line.name, item.name);
      assert.equal(line.priceCents, item.priceCents);
      assert.ok(Number.isInteger(line.quantity) && line.quantity > 0);
    }
  }
  // Relative to the fixed now: five today, one tomorrow, none past.
  assert.equal(seed.filter((order) => order.date === TODAY).length, 5);
  assert.equal(
    seed.filter((order) => order.date === '2026-12-22').length,
    1,
  );
  // A different "now" shifts the dates with it.
  const later = demoSeedOrders(new Date(2027, 0, 5, 6, 30));
  assert.ok(later.every((order) => order.date >= '2027-01-05'));
});

test('demo seed orders survive a storage save/load round trip', () => {
  const entries = new Map();
  const fakeStorage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
  };
  const seed = demoSeedOrders(NOW);
  assert.equal(saveOrders(fakeStorage, seed), true);
  assert.deepEqual(loadOrders(fakeStorage), seed);
});

test('filters narrow by status, pickup date and customer search', () => {
  const seed = demoSeedOrders(NOW);
  assert.equal(filterOrders(seed).length, seed.length);
  assert.equal(filterOrders(seed, { status: 'all' }).length, seed.length);
  assert.deepEqual(
    filterOrders(seed, { status: 'new' }).map((order) => order.id),
    ['demo-4', 'demo-5', 'demo-6'],
  );
  assert.deepEqual(
    filterOrders(seed, { date: '2026-12-22' }).map((order) => order.id),
    ['demo-6'],
  );
  // Search is a case-insensitive substring, trimmed.
  assert.deepEqual(
    filterOrders(seed, { search: '  CHEN ' }).map((order) => order.id),
    ['demo-1'],
  );
  assert.deepEqual(
    filterOrders(seed, { search: 'murphy' }).map((order) => order.id),
    ['demo-5'],
  );
  assert.equal(filterOrders(seed, { search: 'nobody' }).length, 0);
});

test('filters combine with AND and an unknown status matches nothing', () => {
  const seed = demoSeedOrders(NOW);
  assert.deepEqual(
    filterOrders(seed, { status: 'new', date: TODAY }).map(
      (order) => order.id,
    ),
    ['demo-4', 'demo-5'],
  );
  assert.equal(
    filterOrders(seed, { status: 'new', date: TODAY, search: 'doyle' })
      .length,
    0,
  );
  assert.equal(filterOrders(seed, { status: 'cancelled' }).length, 0);
  // Filtering is a view: the input list is untouched.
  assert.equal(seed.length, 6);
});

test('hasActiveFilters tells a clear board from a narrowed one', () => {
  assert.equal(hasActiveFilters(), false);
  assert.equal(hasActiveFilters({ status: 'all', date: '', search: '  ' }), false);
  assert.equal(hasActiveFilters({ status: 'ready' }), true);
  assert.equal(hasActiveFilters({ date: TODAY }), true);
  assert.equal(hasActiveFilters({ search: 'chen' }), true);
});

test('day summary of an empty day is all zeros, no busiest slot', () => {
  const summary = daySummary([], TODAY);
  assert.equal(summary.date, TODAY);
  assert.equal(summary.totalOrders, 0);
  assert.deepEqual(summary.byStatus, {
    new: 0,
    baking: 0,
    ready: 0,
    collected: 0,
  });
  assert.equal(summary.uncollectedCount, 0);
  assert.equal(summary.itemCount, 0);
  assert.equal(summary.loafCount, 0);
  assert.deepEqual(summary.bakeList, []);
  assert.equal(summary.collectedCents, 0);
  assert.equal(summary.outstandingCents, 0);
  assert.equal(summary.busiestSlot, null);
  assert.deepEqual(summary.slotCounts, []);
});

test('day summary counts statuses, items, loaves and takings for the seed day', () => {
  const summary = daySummary(demoSeedOrders(NOW), TODAY);
  // Five of the six seed orders are for today (one is tomorrow).
  assert.equal(summary.totalOrders, 5);
  assert.deepEqual(summary.byStatus, {
    new: 2,
    baking: 1,
    ready: 1,
    collected: 1,
  });
  assert.equal(summary.uncollectedCount, 4);
  assert.equal(summary.itemCount, 22);
  // Sourdough (collected) + wholemeal (baking) are the loaves.
  assert.equal(summary.loafCount, 2);
  // Takings are collected only: the $9.50 sourdough. The rest
  // is still to collect, and the two add to the day's value.
  assert.equal(summary.collectedCents, 950);
  assert.equal(summary.collectedGstCents, gstIncludedCents(950));
  assert.equal(summary.outstandingCents, 12300);
  assert.equal(summary.totalValueCents, 13250);
  // Every seed order is demo, so real takings are honestly $0.
  assert.equal(summary.demoOrders, 5);
  assert.equal(summary.realOrders, 0);
  assert.equal(summary.demoCollectedCents, 950);
  assert.equal(summary.realCollectedCents, 0);
});

test('bake list is new orders only, most units first', () => {
  const summary = daySummary(demoSeedOrders(NOW), TODAY);
  // New today: 6 sausage rolls; 2 almond croissants + 4
  // lamingtons. Baking/ready/collected items are not re-baked.
  assert.deepEqual(summary.bakeList, [
    { itemId: 'sausage-roll', name: 'Sausage Roll', quantity: 6 },
    { itemId: 'lamington', name: 'Lamington', quantity: 4 },
    { itemId: 'almond-croissant', name: 'Almond Croissant', quantity: 2 },
  ]);
  // Tomorrow scopes to the one order due then.
  const tomorrow = daySummary(demoSeedOrders(NOW), '2026-12-22');
  assert.equal(tomorrow.totalOrders, 1);
  assert.equal(tomorrow.itemCount, 5);
  assert.equal(tomorrow.loafCount, 2);
  assert.deepEqual(
    tomorrow.bakeList.map((entry) => [entry.itemId, entry.quantity]),
    [
      ['spinach-feta-roll', 3],
      ['white-tin-loaf', 2],
    ],
  );
});

test('busiest slot: most orders wins, earliest window breaks a tie', () => {
  // Seed day: one order per slot, so the 7am window wins.
  const seed = daySummary(demoSeedOrders(NOW), TODAY);
  assert.equal(seed.busiestSlot.slotId, 'slot-0700');
  assert.equal(seed.busiestSlot.orders, 1);
  assert.deepEqual(
    seed.slotCounts.map((entry) => entry.slotId),
    ['slot-0700', 'slot-0800', 'slot-0900', 'slot-1000', 'slot-1200'],
  );
  const mk = (id, slotId, status = 'new') => ({
    id,
    customer: 'Sam',
    date: TODAY,
    slotId,
    lines: [
      { itemId: 'croissant', name: 'Butter Croissant', priceCents: 550, quantity: 2 },
    ],
    status,
  });
  const busy = daySummary(
    [mk('o1', 'slot-1000'), mk('o2', 'slot-1000'), mk('o3', 'slot-0800')],
    TODAY,
  );
  assert.equal(busy.busiestSlot.slotId, 'slot-1000');
  assert.equal(busy.busiestSlot.orders, 2);
  assert.equal(busy.busiestSlot.itemCount, 4);
  assert.equal(busy.busiestSlot.label, getPickupSlot('slot-1000').label);
});

test('real and demo takings split, and the input is untouched', () => {
  const real = createPreorder(
    validInput({ id: 'order-1', lines: [{ itemId: 'sourdough-loaf', quantity: 2 }] }),
    [],
    NOW,
  ).order;
  const board = [
    ...demoSeedOrders(NOW),
    { ...real, status: 'collected' },
  ];
  const before = JSON.stringify(board);
  const summary = daySummary(board, TODAY);
  assert.equal(summary.demoOrders, 5);
  assert.equal(summary.realOrders, 1);
  assert.equal(summary.collectedCents, 950 + 1900);
  assert.equal(summary.demoCollectedCents, 950);
  assert.equal(summary.realCollectedCents, 1900);
  assert.equal(isDemoOrder({ id: 'demo-1' }), true);
  assert.equal(isDemoOrder(real), false);
  assert.equal(isDemoOrder(null), false);
  // No date means every order on the board, tomorrow included.
  assert.equal(daySummary(board).totalOrders, 7);
  assert.equal(JSON.stringify(board), before);
});
