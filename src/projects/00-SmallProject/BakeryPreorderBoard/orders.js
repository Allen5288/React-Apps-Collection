// orders.js — preorder rules for BakeryPreorderBoard. Pure
// functions over plain data (no React, no localStorage), so every
// rule can be tested with node --test — the same shape as the
// FloristOrderBoard case.
//
// A preorder is a customer, one or more menu lines, a pickup date
// and a pickup slot. Lines snapshot the menu name and price at
// order time, so a later price change never rewrites what a
// customer was quoted. Totals are recomputed from the lines in
// integer cents. Prices are GST-inclusive AUD (see menu.js): the
// total already contains GST, and gstIncludedCents reports the
// component inside it (total / 11, rounded to the nearest cent).
//
// Capacity: each slot accepts a fixed number of preorders per
// day. Every order for that date and slot counts against it,
// including collected ones — they used oven and counter space
// that day, so collecting an order does not free a promise for
// someone else. A full slot refuses the order by name.
//
// Status flow: new -> baking -> ready -> collected. advanceOrder
// moves exactly one step and refuses at the end of the flow;
// there is no skipping (an order cannot be ready before it has
// been in the oven) and no going backwards.
import { getMenuItem, getPickupSlot } from './menu.js';

export const STATUS_FLOW = ['new', 'baking', 'ready', 'collected'];

export const STATUS_LABELS = {
  new: 'New',
  baking: 'Baking',
  ready: 'Ready for pickup',
  collected: 'Collected',
};

// Local YYYY-MM-DD for a Date, without UTC shifting the day.
export function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatPriceCents(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

export function orderTotalCents(order) {
  return order.lines.reduce(
    (sum, line) => sum + line.priceCents * line.quantity,
    0,
  );
}

// GST already inside a GST-inclusive total: at 10% GST the tax
// component is one eleventh of the amount paid.
export function gstIncludedCents(totalCents) {
  return Math.round(totalCents / 11);
}

export function orderItemCount(order) {
  return order.lines.reduce((sum, line) => sum + line.quantity, 0);
}

// How many preorders already hold this date + slot, and how many
// promises are left. Unknown slots report zero capacity rather
// than throwing, so the screen can render defensively.
export function slotUsage(orders, date, slotId) {
  const slot = getPickupSlot(slotId);
  const booked = orders.filter(
    (order) => order.date === date && order.slotId === slotId,
  ).length;
  const capacity = slot ? slot.capacity : 0;
  return { booked, capacity, remaining: Math.max(0, capacity - booked) };
}

export function isSlotFull(orders, date, slotId) {
  return slotUsage(orders, date, slotId).remaining === 0;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Create a preorder, or refuse it with a named reason the screen
// can turn into a sentence. Input lines are { itemId, quantity };
// duplicate items merge into one line. `now` is injectable so the
// past-date and started-slot rules are testable.
export function createPreorder(input, existingOrders = [], now = new Date()) {
  const customer = (input?.customer ?? '').trim();
  if (!customer) return { ok: false, reason: 'missing_customer' };

  const date = input?.date ?? '';
  if (!DATE_PATTERN.test(date)) return { ok: false, reason: 'invalid_date' };
  if (date < localDateString(now)) return { ok: false, reason: 'date_in_past' };

  const slot = getPickupSlot(input?.slotId);
  if (!slot) return { ok: false, reason: 'unknown_slot' };
  if (
    date === localDateString(now) &&
    now.getHours() * 60 + now.getMinutes() >= slot.startMinutes
  ) {
    return { ok: false, reason: 'slot_started' };
  }

  const requested = (input?.lines ?? []).filter((line) => line.quantity > 0);
  if (requested.length === 0) return { ok: false, reason: 'empty_items' };

  const merged = new Map();
  for (const line of requested) {
    const item = getMenuItem(line.itemId);
    if (!item) return { ok: false, reason: 'unknown_item' };
    if (!Number.isInteger(line.quantity)) {
      return { ok: false, reason: 'invalid_quantity' };
    }
    const existing = merged.get(item.id);
    if (existing) existing.quantity += line.quantity;
    else {
      merged.set(item.id, {
        itemId: item.id,
        name: item.name,
        priceCents: item.priceCents,
        quantity: line.quantity,
      });
    }
  }

  if (isSlotFull(existingOrders, date, slot.id)) {
    return { ok: false, reason: 'slot_full' };
  }

  const order = {
    id: input.id ?? `order-${existingOrders.length + 1}`,
    customer,
    date,
    slotId: slot.id,
    lines: [...merged.values()],
    status: 'new',
  };
  return { ok: true, order };
}

export function canAdvance(order) {
  const index = STATUS_FLOW.indexOf(order.status);
  return index >= 0 && index < STATUS_FLOW.length - 1;
}

// Move one step along new -> baking -> ready -> collected.
// Returns a new order; the input is never mutated. A collected
// (or unknown-status) order is refused by name.
export function advanceOrder(order) {
  if (!canAdvance(order)) return { ok: false, reason: 'already_collected' };
  const next = STATUS_FLOW[STATUS_FLOW.indexOf(order.status) + 1];
  return { ok: true, order: { ...order, status: next } };
}

// The board, grouped by status in flow order. Within a group,
// earliest pickup first (date, then slot start), then customer
// name, so the next thing out of the oven is always on top.
// Groups are returned even when empty so the screen can show
// every stage. Input is never mutated.
export function boardGroups(orders) {
  const slotStart = (order) => getPickupSlot(order.slotId)?.startMinutes ?? 0;
  return STATUS_FLOW.map((status) => ({
    status,
    label: STATUS_LABELS[status],
    orders: orders
      .filter((order) => order.status === status)
      .slice()
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          slotStart(a) - slotStart(b) ||
          a.customer.localeCompare(b.customer),
      ),
  }));
}

// --- Day 3: edit / cancel while new, and due-slot flags ---

// Only a new preorder can be changed or cancelled. Once baking
// starts the items are in the oven: changing the order would
// promise something the bake no longer matches, and cancelling
// would waste food already made. Ready/collected are likewise
// settled. The screen hides the buttons, but the rule lives
// here so it holds however the function is called.
export function canEdit(order) {
  return order?.status === 'new';
}

export function canCancel(order) {
  return order?.status === 'new';
}

// Edit a still-new preorder: same validation as creating one
// (customer, date, slot, items, capacity), with two honest
// differences. First, the order does not count against its own
// slot capacity — keeping the same full slot while changing a
// quantity is not a new promise. Second, keeping the same date
// and slot is allowed even after that slot has started today
// (the customer rang to add a loaf to a window already held);
// moving to a different date or slot must pass the full
// not-in-the-past / not-started / has-room checks. Lines are
// re-snapshotted from the current menu, so an edit re-quotes at
// today's prices; the id and new status are preserved and the
// input order is never mutated.
export function editPreorder(order, input, existingOrders = [], now = new Date()) {
  if (!canEdit(order)) return { ok: false, reason: 'not_editable' };
  const others = existingOrders.filter((entry) => entry.id !== order.id);
  const sameWindow =
    input?.date === order.date && input?.slotId === order.slotId;
  // Midnight at the start of the held pickup day: not in the
  // past relative to itself, and before every slot starts.
  const effectiveNow = sameWindow
    ? new Date(`${order.date}T00:00:00`)
    : now;
  const result = createPreorder(
    { ...input, id: order.id },
    others,
    effectiveNow,
  );
  if (!result.ok) return result;
  return { ok: true, order: { ...result.order, status: 'new' } };
}

// Cancel a still-new preorder, returning the remaining orders.
// Removing it frees its slot place for someone else — unlike a
// collected order, a cancelled one never used the oven, so the
// promise can honestly be re-offered. Unknown ids and orders
// past new are refused by name; input is never mutated.
export function cancelPreorder(orders, orderId) {
  const order = orders.find((entry) => entry.id === orderId);
  if (!order) return { ok: false, reason: 'order_not_found' };
  if (!canCancel(order)) return { ok: false, reason: 'not_cancellable' };
  return {
    ok: true,
    cancelled: order,
    orders: orders.filter((entry) => entry.id !== orderId),
  };
}

// Due-slot flag for one order, so the counter can see at a
// glance what needs attention now:
// - 'overdue': pickup date has passed, or today's window has
//   ended, and the order is still not collected.
// - 'due_now': today's window is open right now.
// - 'due_today': pickup is later today.
// - null: pickup is in the future, or already collected.
// Slots are one-hour windows, so a window ends 60 minutes after
// it starts. `now` is injectable for tests. An unknown slot on
// a today/past order still flags by date rather than vanishing.
export function pickupFlag(order, now = new Date()) {
  if (!order || order.status === 'collected') return null;
  const today = localDateString(now);
  if (order.date < today) return 'overdue';
  if (order.date > today) return null;
  const slot = getPickupSlot(order.slotId);
  if (!slot) return 'due_today';
  const minutes = now.getHours() * 60 + now.getMinutes();
  if (minutes >= slot.startMinutes + 60) return 'overdue';
  if (minutes >= slot.startMinutes) return 'due_now';
  return 'due_today';
}

export const PICKUP_FLAG_LABELS = {
  overdue: 'Overdue — pickup window passed, not collected',
  due_now: 'Due now — pickup window open',
  due_today: 'Due today',
};

// Counts for the board banner: how many uncollected orders are
// overdue, due in the open window, or still due later today.
export function pickupFlagCounts(orders, now = new Date()) {
  const counts = { overdue: 0, due_now: 0, due_today: 0 };
  for (const order of orders) {
    const flag = pickupFlag(order, now);
    if (flag) counts[flag] += 1;
  }
  return counts;
}

// --- Day 4: demo seed orders, and board filters / search ---

function dateOffsetString(now, offsetDays) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  date.setDate(date.getDate() + offsetDays);
  return localDateString(date);
}

function seedLines(requested) {
  return requested.map(({ itemId, quantity }) => {
    const item = getMenuItem(itemId);
    return {
      itemId: item.id,
      name: item.name,
      priceCents: item.priceCents,
      quantity,
    };
  });
}

// Demo orders for a first visit, so the board shows every stage
// instead of four empty columns. Dates are relative to `now`
// (today and tomorrow), lines snapshot today's menu prices the
// same way createPreorder does, and ids are fixed demo-* ids so
// they are recognisable and never collide with order-<timestamp>
// ids from the form. The screen loads these only when nothing
// has ever been stored (see hasStoredOrders in storage.js), so
// a real board — even an empty one the counter cleared — is
// never overwritten or re-seeded.
export function demoSeedOrders(now = new Date()) {
  const today = dateOffsetString(now, 0);
  const tomorrow = dateOffsetString(now, 1);
  const seed = [
    {
      id: 'demo-1',
      customer: 'Mia Chen',
      date: today,
      slotId: 'slot-0700',
      status: 'collected',
      lines: [{ itemId: 'sourdough-loaf', quantity: 1 }],
    },
    {
      id: 'demo-2',
      customer: 'Jack Thompson',
      date: today,
      slotId: 'slot-0800',
      status: 'ready',
      lines: [
        { itemId: 'croissant', quantity: 4 },
        { itemId: 'banana-bread-slice', quantity: 2 },
      ],
    },
    {
      id: 'demo-3',
      customer: 'Priya Nair',
      date: today,
      slotId: 'slot-0900',
      status: 'baking',
      lines: [
        { itemId: 'wholemeal-loaf', quantity: 1 },
        { itemId: 'cinnamon-scroll', quantity: 2 },
      ],
    },
    {
      id: 'demo-4',
      customer: 'Sam Okafor',
      date: today,
      slotId: 'slot-1000',
      status: 'new',
      lines: [{ itemId: 'sausage-roll', quantity: 6 }],
    },
    {
      id: 'demo-5',
      customer: 'Ella Murphy',
      date: today,
      slotId: 'slot-1200',
      status: 'new',
      lines: [
        { itemId: 'almond-croissant', quantity: 2 },
        { itemId: 'lamington', quantity: 4 },
      ],
    },
    {
      id: 'demo-6',
      customer: 'Liam Doyle',
      date: tomorrow,
      slotId: 'slot-0800',
      status: 'new',
      lines: [
        { itemId: 'white-tin-loaf', quantity: 2 },
        { itemId: 'spinach-feta-roll', quantity: 3 },
      ],
    },
  ];
  return seed.map((order) => ({ ...order, lines: seedLines(order.lines) }));
}

// Board filters: status, pickup date and a customer-name search,
// combined with AND so the counter can narrow to, say, today's
// ready orders for "chen". An empty/'all' status, an empty date
// and a blank search each mean "no restriction on that field";
// a status outside the flow matches nothing rather than silently
// showing everything. Search is a case-insensitive substring of
// the customer name. Filtering is a view only — it never changes
// slot usage, flags or what is stored. Input is never mutated.
export function filterOrders(orders, filters = {}) {
  const status = filters.status ?? 'all';
  const date = (filters.date ?? '').trim();
  const search = (filters.search ?? '').trim().toLowerCase();
  return orders.filter((order) => {
    if (status !== 'all' && status !== '' && order.status !== status) {
      return false;
    }
    if (date && order.date !== date) return false;
    if (search && !order.customer.toLowerCase().includes(search)) {
      return false;
    }
    return true;
  });
}

export function hasActiveFilters(filters = {}) {
  const status = filters.status ?? 'all';
  return (
    (status !== 'all' && status !== '') ||
    Boolean((filters.date ?? '').trim()) ||
    Boolean((filters.search ?? '').trim())
  );
}

// --- Day 5: day summary / bake list ---

// Demo orders carry no flag field; they are recognisable by the
// fixed demo-* ids demoSeedOrders gives them, which form orders
// (order-<timestamp>) never use. That is enough to keep demo
// takings from being read as real money in the summary below.
export function isDemoOrder(order) {
  return typeof order?.id === 'string' && order.id.startsWith('demo-');
}

// One day's numbers for the counter and the bakers, from the
// orders for that pickup date (every order when no date is
// given). Pure and read-only, like the rest of this module:
//
// - byStatus counts each stage; uncollected is everything not
//   yet collected, the number still owed a pickup.
// - itemCount is every unit promised that day; loafCount is
//   the Bread-category share of it (looked up on today's menu,
//   so a line for an item since removed from the menu counts
//   as an item but not as a loaf).
// - bakeList is units per item still to bake: new orders only.
//   Baking orders are already in the oven and ready/collected
//   are done, so counting them would have the bakers make
//   everything twice. Most units first, then name.
// - Money stays in integer cents from the snapshot lines:
//   collectedCents is the day's takings (what has actually
//   gone out), outstandingCents is the value still to collect,
//   and the demo/real split of both order counts and takings
//   stops seed orders inflating the till.
// - busiestSlot is the pickup window holding the most orders
//   that day (earliest window wins a tie), or null on an
//   empty day. slotCounts keeps every used window in slot
//   order for the panel.
export function daySummary(orders, date = null) {
  const scoped = date
    ? orders.filter((order) => order.date === date)
    : orders.slice();
  const byStatus = Object.fromEntries(STATUS_FLOW.map((s) => [s, 0]));
  const bake = new Map();
  const slots = new Map();
  let itemCount = 0;
  let loafCount = 0;
  let collectedCents = 0;
  let outstandingCents = 0;
  let demoOrders = 0;
  let demoCollectedCents = 0;

  for (const order of scoped) {
    if (order.status in byStatus) byStatus[order.status] += 1;
    const total = orderTotalCents(order);
    const items = orderItemCount(order);
    itemCount += items;
    for (const line of order.lines) {
      if (getMenuItem(line.itemId)?.category === 'Bread') {
        loafCount += line.quantity;
      }
      if (order.status === 'new') {
        const entry = bake.get(line.itemId) ?? {
          itemId: line.itemId,
          name: line.name,
          quantity: 0,
        };
        entry.quantity += line.quantity;
        bake.set(line.itemId, entry);
      }
    }
    if (order.status === 'collected') collectedCents += total;
    else outstandingCents += total;
    if (isDemoOrder(order)) {
      demoOrders += 1;
      if (order.status === 'collected') demoCollectedCents += total;
    }
    const slotEntry = slots.get(order.slotId) ?? {
      slotId: order.slotId,
      label: getPickupSlot(order.slotId)?.label ?? order.slotId,
      startMinutes: getPickupSlot(order.slotId)?.startMinutes ?? 0,
      orders: 0,
      itemCount: 0,
    };
    slotEntry.orders += 1;
    slotEntry.itemCount += items;
    slots.set(order.slotId, slotEntry);
  }

  const slotCounts = [...slots.values()].sort(
    (a, b) => a.startMinutes - b.startMinutes,
  );
  const busiest = slotCounts.reduce(
    (best, entry) => (!best || entry.orders > best.orders ? entry : best),
    null,
  );

  return {
    date,
    totalOrders: scoped.length,
    byStatus,
    uncollectedCount: scoped.length - byStatus.collected,
    itemCount,
    loafCount,
    bakeList: [...bake.values()].sort(
      (a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name),
    ),
    collectedCents,
    collectedGstCents: gstIncludedCents(collectedCents),
    outstandingCents,
    totalValueCents: collectedCents + outstandingCents,
    demoOrders,
    realOrders: scoped.length - demoOrders,
    demoCollectedCents,
    realCollectedCents: collectedCents - demoCollectedCents,
    slotCounts: slotCounts.map(({ startMinutes, ...entry }) => entry),
    busiestSlot: busiest
      ? {
          slotId: busiest.slotId,
          label: busiest.label,
          orders: busiest.orders,
          itemCount: busiest.itemCount,
        }
      : null,
  };
}
