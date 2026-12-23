# BakeryPreorderBoard — the bakery's preorder board

A small preorder board for a neighbourhood bakery: a customer
preorders items from the menu for a pickup date and time slot,
the order joins the board, and the board shows it moving through
new → baking → ready → collected. Each pickup slot takes a fixed
number of preorders a day, so the morning rush is never promised
more than the ovens and the counter can honestly do. Prices are
GST-inclusive AUD — the total shown is the total paid, with the
GST component inside it stated for the receipt.

Commit 4 of 5 (24 Dec 2026): a first visit loads demo seed
orders across every status, and the board can be filtered by
status and pickup date and searched by customer name.

## The five-day plan

- **Day 1 (21 Dec 2026):** menu (GST-inclusive
  prices) and pickup slots with daily capacity, preorder rules
  with named failure reasons, totals + GST component, status
  flow new → baking → ready → collected, the board screen
  grouped by stage, tests.
- **Day 2 (22 Dec 2026):** wire the route in
  `src/App.js` + localStorage persistence, so a refresh
  mid-morning does not wipe the board.
- **Day 3 (23 Dec 2026):** edit or cancel a
  preorder while it is still new (a baking order cannot be
  changed — it is already in the oven) + due-slot flags for
  orders whose pickup window is today or has passed
  uncollected.
- **Day 4 (24 Dec 2026, this commit):** demo seed orders
  across every status + board filters and search (status,
  pickup date, customer name).
- **Day 5:** day summary — the bake list (units per menu item
  still to bake), orders per status, takings from collected
  orders — then the case is finished.

## What it does for the business

Preorders stop living on a notepad by the till. The board is
visible to everyone: what is new, what is in the oven, what is
bagged and waiting, what has gone out — earliest pickup first
within each stage, so the 8am sourdough is never buried under a
lunchtime scroll order. A pickup slot holds only as many
promises as the bakery can keep that day; when it fills, the
board refuses the order with a clear message and shows the
places left in every other slot, so the counter offers the next
window instead of over-promising the rush. A slot that has
already started today cannot be booked into the past. Every
total is quoted from the same menu the board charges from, in
GST-inclusive prices the customer recognises, and each line
snapshots its price at order time, so a menu change tomorrow
never rewrites what someone was quoted today.

## 2026-12-21 — Day 1: menu, preorder rules, capacity, screen

A bakery preorder is a promise against a clock: specific items,
for a named customer, ready in a specific pickup window. The
board takes an order from the menu in `menu.js` — ten items
across bread, pastry, savoury and sweet, each with a
GST-inclusive price — and one of seven pickup slots from 7am to
3pm, each with its own daily capacity (the early rush takes
fewer promises per window than the quieter late morning).

`orders.js` holds the rules as pure functions, so they are
tested without rendering anything:

- `createPreorder(input, existingOrders, now)` validates the
  customer, date (real format, not in the past), slot (known,
  not already started today), and items (known, whole-number
  quantities, at least one), merging duplicate items into one
  line and snapshotting name and price per line. Every refusal
  is a named reason — `missing_customer`, `slot_full`,
  `slot_started`, and so on — which the screen turns into a
  sentence for the counter.
- Slot capacity is per slot per date. `slotUsage` reports
  booked / capacity / remaining, and every order for that date
  and slot counts — including collected ones, which already
  used oven and counter space that day, so collecting an order
  does not free a promise for someone else.
- Money is integer cents. `orderTotalCents` recomputes the
  total from the lines; `gstIncludedCents` reports the GST
  already inside a GST-inclusive total (total ÷ 11, rounded),
  shown for the receipt and never added on top.
- `advanceOrder` moves exactly one step along
  new → baking → ready → collected — no skipping the oven, no
  going backwards, and a collected order refuses by name.
- `boardGroups` groups orders by status in flow order, earliest
  pickup first within a group (date, then slot start, then
  customer), returning empty groups so every stage is visible.

The screen (`BakeryPreorderBoard.jsx`) holds no rules itself: a
form (customer, date, slot with places-left shown in the
picker, a quantity per menu item, a live GST-inclusive quote),
then the board grouped by stage with a next-step button per
order. On day 1 state was component-only and the route was not
wired yet, so that commit could be reviewed as menu + rules +
tests + screen without touching `src/App.js`; day 2 below adds
both.

### Honest limits (day 1)

- Capacity counts preorders, not units: one order for twenty
  croissants takes one slot place. A per-item bake limit is a
  possible later refinement, not claimed here.
- No payment, no customer notification, no edit/cancel yet
  (day 3), and no check that a date is a trading day — a Sunday
  preorder is accepted if the slot has room.

## 2026-12-22 — Day 2: route + localStorage persistence

The board is now reachable at `/bakeryPreorderBoard` (one import
and one route in `src/App.js`, the same pattern as the other
boards), and orders survive a refresh. `storage.js` keeps them
in localStorage under one versioned key
(`bakery-preorder-board-v1`) and takes the storage object as an
argument, so the rules are tested with `node --test` and no DOM:

- Corrupt JSON loads as an empty board, never a crash — and
  loading never writes, so the broken entry stays put to
  inspect instead of being silently overwritten. The screen
  also skips its first save for the same reason.
- Only well-formed orders load: a known pickup slot, a status
  in the flow, and snapshot lines with integer-cent prices and
  whole-number quantities. Malformed entries and duplicate ids
  are dropped (first copy kept), so a hand-edited entry cannot
  break the board or the slot counts. An order the day-1 rules
  created always passes.
- A failed save (storage full, or blocked in private mode)
  returns false instead of throwing: the order stays on screen
  with a warning that a refresh will lose the latest changes.
- `hasStoredOrders` tells "nothing stored yet" apart from "an
  empty board was stored", so the day-4 demo seed can load on
  a first visit only — a corrupt entry counts as stored, so
  seeding never papers over it. No seed yet; that is day 4.

### Honest limits (day 2)

- localStorage is per browser, per device: the board does not
  sync between the counter tablet and the office computer, and
  clearing site data clears the board. That is the honest
  scope of a front-end-only case.
- Same day-1 limits otherwise at that point: capacity counts
  preorders not units, no payment/notification, no
  trading-day check. Edit/cancel arrived on day 3 below.

## 2026-12-23 — Day 3: edit/cancel while new + due-slot flags

Customers change their minds, and the counter needs to see what
is due before the window closes. Both rules live in `orders.js`
as pure functions; the screen only calls them:

- `canEdit` / `canCancel` are true only while an order is
  `new`. Once baking starts the items are in the oven, so
  changing or cancelling would promise something the bake no
  longer matches — `editPreorder` refuses with `not_editable`
  and `cancelPreorder` with `not_cancellable`, by name.
- `editPreorder` reuses the create validation (customer, date,
  slot, items, capacity) with two differences: the order does
  not count against its own slot capacity, so changing a
  quantity in a full slot it already holds is not a new
  promise; and keeping the same date and slot is allowed even
  after that slot has started today, while moving to a
  different window must pass the full not-in-the-past /
  not-started / has-room checks. Lines are re-snapshotted from
  the current menu, so an edit re-quotes at today's prices;
  the id and `new` status are kept.
- `cancelPreorder` removes the order and frees its slot place
  for someone else — unlike a collected order, a cancelled one
  never used the oven, so the promise can honestly be
  re-offered. Unknown ids refuse as `order_not_found`.
- `pickupFlag(order, now)` returns `overdue` (pickup date
  passed, or today's one-hour window ended, still
  uncollected), `due_now` (window open), `due_today` (later
  today), or `null` (future, or already collected).
  `pickupFlagCounts` summarises the board for the banner.
- Screen: Edit loads a new order back into the form (Save
  changes / Cancel edit; the slot picker counts places without
  the order being edited), Cancel preorder asks first, each
  card shows its flag, and a banner counts overdue / due now /
  due later today. Edits and cancels persist through the day-2
  localStorage save like every other change.

### Honest limits (day 3)

- Flags are computed when the board renders; there is no timer
  ticking a `due_today` into `due_now` while the tab sits open
  — any interaction (or a refresh) re-renders with fresh flags.
- No undo for a cancellation, and no record kept of cancelled
  orders: the place is freed and the order is gone.
- Same earlier limits otherwise: capacity counts preorders not
  units, no payment/notification, no trading-day check,
  localStorage is per browser/device.

## 2026-12-24 — Day 4: demo seed + filters and search

A board that opens empty shows nothing, and a busy board needs
a way to find one customer's order fast. Both pieces are pure
functions in `orders.js`; the screen only calls them:

- `demoSeedOrders(now)` returns six demo preorders covering
  every status (collected, ready, baking, and three new — two
  today, one tomorrow), with lines snapshotted from today's
  menu the same way `createPreorder` snapshots them and fixed
  `demo-*` ids that cannot collide with form orders. Dates are
  relative to today, so the demo never opens already stale.
  The screen loads the seed only when `hasStoredOrders` says
  nothing has ever been stored: a stored board — even an empty
  one the counter cleared — is never re-seeded, and a corrupt
  entry is never papered over. An empty board offers a
  "Load demo orders" button instead, so restoring the demo is
  always a deliberate click. Seed orders are ordinary orders
  from then on: they advance, edit and cancel under the same
  rules, count against slot capacity, and persist on the first
  change like any other order.
- `filterOrders(orders, { status, date, search })` narrows the
  board view with AND across the three fields: an exact status
  (or `all`), an exact pickup date, and a case-insensitive
  substring of the customer name. A status outside the flow
  matches nothing rather than silently showing everything.
  `hasActiveFilters` drives the Clear filters button, the
  "Showing X of Y preorders" count and the no-match message.
- Filtering is a view only: slot places in the form, the
  pickup-attention banner and what is stored always see every
  order, so narrowing the view can never free a slot place or
  hide an overdue order from the banner.

### Honest limits (day 4)

- Search matches the customer name only, not items — "who
  ordered sourdough" is the day-5 bake list's job, not a
  search box.
- Demo orders are not labelled on their cards beyond their
  names; they behave exactly like real preorders, which is the
  point of the demo, but a first-time viewer should clear or
  collect them before taking real orders against the same
  slots.
- Same earlier limits otherwise: capacity counts preorders not
  units, no payment/notification, no trading-day check,
  localStorage is per browser/device, flags refresh on render
  rather than on a timer.

## How to run the tests

From this folder:

```sh
node --test orders.test.js storage.test.js
```

`orders.test.js` covers the menu/slot shape, order creation
with snapshotted lines and merged duplicates, GST-inclusive
totals and the GST component, every named refusal, the
started-slot rule, per-date slot capacity (including collected
orders still counting), one-step status transitions, board
grouping, edit/cancel only while new (own-slot capacity,
started-slot keep vs move, cancel freeing a place), and the
due-slot flags and counts, the demo seed (every status,
snapshot lines, relative dates, storage round trip), and the
status/date/customer filters. `storage.test.js` covers the save/load round trip,
first visit vs saved-empty, corrupt and non-array data,
malformed-order and duplicate-id dropping, and unreadable or
missing storage.
