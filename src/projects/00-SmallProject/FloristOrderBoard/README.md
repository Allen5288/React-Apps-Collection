# FloristOrderBoard — the florist's order board

A small order board for a florist: an order is taken from the
arrangement and add-on price lists, it joins the board, and the
board shows it moving through new → arranging → ready →
completed. Delivery is priced by zone and free over a threshold,
and same-day delivery closes at a 2pm cut-off while same-day
pickup stays open. At close, the day summary counts the orders in
each stage, the takings from the completed orders only (split
real from demo), the pickup/delivery mix and the top arrangement.
Commit 5 of 5 (20 Dec 2026) — the case is finished: the day
summary closes the board out, and a first visit still opens on
demo orders across every status that clearing never confuses with
a real order. The board is routed at
`/floristOrderBoard`
and can be filtered by status, pickup/delivery and date, and
searched by customer, recipient or order number.

## The five-day plan

- **Day 1 (16 Dec 2026):** catalogue (arrangements, add-ons,
  delivery zones), order rules with named failure reasons,
  delivery fee + free-delivery threshold, same-day cut-off,
  localStorage persistence, the board screen, tests.
- **Day 2 (17 Dec 2026):** wire the route in `src/App.js` +
  board filters and search (status, fulfilment, date,
  customer/recipient/order number).
- **Day 3 (18 Dec 2026):** edit an order while it is still new
  or arranging + due-today / overdue flags against the delivery
  date.
- **Day 4 (19 Dec 2026):** demo seed orders across every status
  + persistence polish (clear-demo that never touches real
  orders).
- **Day 5 (20 Dec 2026, this commit):** day summary stats
  (orders per status, takings, delivery mix, top arrangement) —
  the case is finished.

## What it does for the business

Orders stop living on paper dockets and sticky notes. The board
is visible to everyone in the shop — what is new, what is on the
bench being arranged, what is ready for the counter or the van —
with the earliest delivery dates first, so today's flowers are
never buried under next week's. When the board gets long, it can
be narrowed to one stage, to pickups or deliveries only, to one
day's run, or searched by the name said at the counter — the
customer, the recipient, or the order number. The delivery fee
is quoted from the same zone list the board charges from, and
drops to zero once the order reaches the free-delivery
threshold, so the customer is never charged a different number
from the one they were quoted. Same-day delivery closes at 2pm,
when the van run is planned: an order placed after that is
refused with a clear message instead of being promised and
missed, while same-day pickup stays open. Cancelling is only
possible before an order is ready, so flowers that are already
cut are never written off by accident. Customers also change
their minds — a different arrangement, an extra vase, delivery
instead of pickup — and while the order is still new or being
arranged it can be edited in place, at the prices already quoted
for anything that did not change. Orders due today and orders
already past their day are flagged where they sit, so the
morning glance answers what must go out and what is late before
anyone reads a date. A new shop does not open on an empty board
either: the first visit shows demo orders in every stage —
including one overdue and three due today — so the board can be
tried before the first real order is taken, and clearing the
demo leaves the shop's own orders exactly as they were. At
close, the day summary answers the end-of-day questions from the
same orders list the board shows: how many orders sit in each
stage, what is due today or already late, the takings counted
from the orders that actually left the shop (with any demo money
shown separately, so a trial board never inflates the day), how
the work split between pickup and delivery and which zones the
van covered, and which arrangement sold most — the numbers for
tomorrow's flower order, not just today's board.

## 2026-12-16 — Day 1: price lists, order rules, delivery, screen

A flower order is not just a queue entry: it is an arrangement
plus add-ons, for a recipient who is often not the customer, with
a date the flowers must be ready by and a delivery fee that
depends on how far the van has to go. The board takes an order
from the price lists in `catalogue.js` — eight arrangements
(Seasonal Posy through Table Centrepiece, each with a fixed price
and a stem count), six add-ons (gift card, vase, chocolates,
candle, balloon, plant food), and three delivery zones (local,
metro, outer) — and every total is the integer-cent sum of the
lines plus the fee. Arrangement, add-on and zone lines are
snapshots of the price list at order time, so a later price
change never rewrites what a customer was quoted.

The rules live in `orders.js`, as pure functions over the orders
array (no React, no localStorage), covered by the same
`node --test` suite as the other cases in this repo:

- `createOrder({ customer, phone, recipient, arrangementId, qty,
  addOns, fulfilment, deliveryZoneId, deliveryDate, message },
  orders, now)` — places the order when valid, otherwise returns
  a named reason (`missing-customer`, `unknown-arrangement`,
  `invalid-qty`, `unknown-add-on`, `invalid-add-on-qty`,
  `unknown-fulfilment`, `unknown-delivery-zone`,
  `invalid-delivery-date`, `delivery-date-in-past`,
  `same-day-cutoff-passed`) instead of throwing, so the screen can
  show the right message for each one. The recipient defaults to
  the customer. `now` is injectable so the date rules can be
  tested against a pinned clock; totals are recomputed from the
  lines, never trusted from storage.
- `deliveryFeeCents(subtotalCents, deliveryZone)` — the fee rule
  on its own: free for pickup (no zone), free once the subtotal
  reaches $120.00, otherwise the zone fee. The screen uses it for
  the live quote under the form, so the quoted number is the
  charged number.
- `advanceOrder(orders, id)` — one step along new → arranging →
  ready → completed. Completed is terminal.
- `cancelOrder(orders, id)` — removes the order from the board.
  Allowed while new or arranging; never once ready (the flowers
  are cut) or completed (the money is taken).
- `orderBoard(orders)` — the board: ready first (waiting at the
  counter or for the van), then arranging, then new; earliest
  delivery date first within a status, oldest first on a tie.
  Completed orders are off the board.
- `completedRevenueCents(orders)` — the takings: completed
  orders only, delivery fees included.
- `orderSubtotal(order)` / `orderTotal(order)` /
  `orderStems(order)` — the subtotal, the amount paid and the
  stem count, recomputed from the lines.
- `localDateString(date)` — the shop's local calendar day as
  `YYYY-MM-DD`, from the local getters rather than UTC, so an
  evening order is not dated tomorrow.
- `formatPriceCents(cents)` — dollars appear only on screen; the
  stored value stays in cents.

Two date rules deserve a note. A delivery or pickup date before
today is refused, and overflow dates like `2026-02-31` are
rejected instead of rolling into March. Same-day delivery closes
at 14:00 (`SAME_DAY_DELIVERY_CUTOFF_HOUR` in `catalogue.js`): a
delivery dated today placed at or after the cut-off returns
`same-day-cutoff-passed`, while same-day pickup and tomorrow's
delivery stay open.

The screen (`FloristOrderBoard.jsx`) is the order form plus the
board: customer, phone, recipient, arrangement and quantity,
add-on quantities, pickup/delivery with a zone picker, date and
card message, a live quote (subtotal, fee or "free delivery",
total), then the board with Start arranging / Mark ready / Mark
completed and Cancel. Orders persist in localStorage under the
versioned key `florist-order-board-v1` via `storage.js`: a
corrupt entry loads as an empty board and is left in place, a
malformed stored order (including one whose totals disagree with
its lines) is dropped, duplicate ids keep the first order only,
and a failed save warns on screen instead of throwing.

## 2026-12-17 — Day 2: route, board filters and search

The board is now reachable: `src/App.js` imports
`FloristOrderBoard` and routes `/floristOrderBoard` to it, next
to the other order boards (`/cafeOrderBoard`,
`/bikeRepairBoard`) — two lines, no other routing change.

The filtering rules live in `filters.js`, pure functions over
the orders array in the same shape as BikeRepairBoard's
`filters.js`:

- `filterOrders(orders, { status, fulfilment, date, query })` —
  every filter applies together. `status` is one of
  `FILTER_STATUSES` (`all`, `new`, `arranging`, `ready` —
  completed orders are off the board, so they are not a board
  filter) and `fulfilment` one of `FILTER_FULFILMENTS` (`all`,
  `pickup`, `delivery`); an unknown value matches nothing rather
  than silently showing the whole board. `date` is one exact
  delivery/pickup day as `YYYY-MM-DD` (empty for no date filter),
  and a malformed date also matches nothing, so a broken control
  fails closed instead of showing the wrong day's run. `query`
  is a case-insensitive substring of the customer or the
  recipient — often two different people — or the order number
  exactly, with or without the `#`, so "#12" and "12" both find
  order 12 while "1" does not drag in orders 10–19. The input
  list is never mutated and its order is kept: the screen passes
  the `orderBoard` order in, so filtering narrows the board but
  never reshuffles it.
- `hasActiveFilter(criteria)` — whether any control is narrowing
  the board, so the screen can tell "the board is empty" apart
  from "nothing matches these filters".

On the screen, a "Find an order" fieldset sits above the board:
status and pickup/delivery dropdowns, a date picker with a
Today button for the day's run, and the search box. While a
filter is on, the board shows "Showing X of Y orders" and a
Clear filters button, and a no-match board says how many orders
are still on it — a filtered-out order never looks like a lost
one. The filter state is deliberately not persisted: a refresh
always opens on the full board. The takings line is still
counted from every completed order, filtered or not.

Next, day 3: edit an order while it is still new or arranging,
plus due-today / overdue flags against the delivery date.

## 2026-12-18 — Day 3: edit an order, due-today and overdue flags

Customers change their minds before the flowers are cut: a
different arrangement, an extra vase, delivery instead of
pickup, a new date, a corrected card message. The editing and
due-flag rules live in `editing.js`, pure functions over the
orders array in the same shape as `orders.js` and `filters.js`:

- `canEditOrder(order)` — an order can be edited while it is
  new or arranging, the same window in which it can be
  cancelled. Once it is ready the flowers are cut and arranged,
  so the order stands as taken; a completed order is history.
- `editOrder(orders, id, input, now)` — `input` has the same
  shape as `createOrder`'s, and the same named reasons come
  back for bad input, plus `order-not-found` and `cannot-edit`.
  Three differences from placement matter. Unchanged lines keep
  their quoted prices: the arrangement, add-on and zone
  snapshots from when the order was placed survive an edit that
  does not change them, so fixing a phone number never
  re-prices the order from today's price list, while a changed
  line is re-quoted from the current catalogue. The date rules
  only bite on a change: an overdue order can have its phone
  number or message fixed without moving its date, and a
  same-day delivery booked before the 2pm cut-off can still be
  edited after it, but moving the date into the past, onto
  today for delivery after the cut-off, or switching today's
  pickup to delivery after the cut-off is refused. And identity
  survives: id, status and `createdAt` are carried over, totals
  are recomputed from the lines, and the input list is never
  mutated — so an edited order still passes the storage checks
  on the next load.
- `orderDueFlag(order, now)` — `'overdue'` when the order's
  date has passed and it is still on the board, `'due-today'`
  when its date is the shop's local today, otherwise `null`. A
  ready order past its day stays flagged — flowers waiting past
  their day are the most urgent thing in the shop — and a
  completed order is never flagged, because it already left.
- `dueCounts(orders, now)` — how many board orders are due
  today and how many are overdue, for the line above the board.

On the screen, new and arranging orders carry an Edit button
that loads the order back into the same form — saving without
touching anything is a no-op at the quoted prices — with Save
changes and Cancel edit in place of Place order. Cancelling or
advancing the order being edited ends the edit, so the form is
never left pointing at an order that has moved on. Due-today
and overdue orders are flagged on their cards, and when either
count is non-zero a line above the board says how many are
overdue and how many are due today. The counts cover the whole
board, filtered or not, like the takings.

Honest limits: the live quote under the form is always priced
from today's price list, so while editing an order taken before
a price change it can differ from the saved total, which keeps
the quoted prices for unchanged lines — the form says so while
an edit is open. Editing also needs the order's arrangement,
add-ons and zone to still be on the current price lists; an
order for a discontinued line can be cancelled but not edited.
There is no edit history: the board shows the order as it now
stands, not what it was.

Next, day 4: demo seed orders across every status, plus
clear-demo that never touches real orders.

## 2026-12-19 — Day 4: demo seed and persistence polish

An empty board shows nothing of what the screen can do, so a
first visit opens on demo orders. The seed rules live in
`seedDemo.js`, pure functions over the orders array in the same
shape as the other cases in this repo:

- `DEMO_SEED` / `seedDemoOrders(orders, now)` — eight orders
  across every status (one completed, two ready, two arranging,
  three new), built through `createOrder` and `advanceOrder` so
  a demo order is only ever one the normal rules accept, with
  real price-list lines and totals recomputed from the
  snapshots. Seeded orders carry `demo: true` and are labelled
  on their cards. Dates are relative to now — one ready order
  due yesterday, three due today, the rest over the next three
  days — and every order was placed at least the day before it
  is due, the way flower orders usually are, so the overdue and
  due-today deliveries seed cleanly at any hour instead of
  tripping the past-date rule or the 2pm same-day cut-off. One
  seed reaches the free-delivery threshold, and exactly one is
  completed, so the takings after seeding are that order alone.
  Seeding only ever fills an empty board: with any order
  already there, real or demo, nothing is added and every entry
  is skipped as `board-not-empty`, so demo orders can never land
  on top of the shop's own, and seeding twice never duplicates.
- `clearDemoOrders(orders)` — removes only the `demo: true`
  orders and reports how many went; a real order is never
  touched, including one carrying `demo: false`.
- `isDemoOrder(order)` — the flag check the screen labels and
  clears by.

The persistence polish is about when the seed may load.
`hasStoredOrders(storage)` in `storage.js` tells "nothing has
ever been stored" apart from "an empty board was stored": the
demo loads only when the storage key is absent. Once anything
has been saved — including the empty list left by clearing the
demo, or a corrupt entry left in place for inspection — the
board opens exactly as stored and the demo never comes back on
its own; unreadable storage counts as stored, because unknown
is not empty. The seed itself is not written to storage until
something changes, so an untouched demo reloads fresh the next
day with dates relative to that day, while the first real
change (placing, advancing, editing, clearing) saves the board
as it then stands, demo orders included, and they round-trip
through storage like any other order. An emptied board can load
the demo again on purpose with "Try demo orders"; clearing the
order loaded in the edit form ends the edit, the same as
cancelling it.

Honest limits: the completed demo order counts in the takings
until the demo is cleared — it is labelled on the board while
it is still on it, and the load message says to clear the demo
when done, but the takings line itself does not split demo from
real. That split belongs with the day 5 summary. The demo names
and phone numbers are invented, like the price list.

## 2026-12-20 — Day 5: day summary, case finished

The board now closes the day out. The summary rules live in
`summary.js`, pure functions over the orders array in the same
shape as the other modules in this case:

- `daySummary(orders, now)` — one derived snapshot of every
  order the board holds: `byStatus` counts (new, arranging,
  ready, completed) with `totalOrders` and `onBoard`, the
  due-today and overdue counts from `editing.js`, and the local
  `date` they were counted against. `now` is injectable so the
  counts can be tested against a pinned clock.
- Takings: `takingsCents` from completed orders only, delivery
  fees included, recomputed from each order's lines rather than
  read from a stored total — and split into `takingsRealCents`
  and `takingsDemoCents`, closing the day 4 gap: a seeded board
  shows its completed demo order as demo money, never as the
  shop's. `averageCompletedCents` is the takings per completed
  order, rounded to the nearest cent (0 when none completed).
- Delivery mix: `fulfilment` counts (pickup vs delivery over all
  orders held), `deliveryZones` busiest first with the zone name
  breaking ties, `freeDeliveryOrders` (delivery orders whose
  recomputed fee came to zero at the $120 threshold) and
  `deliveryFeesCents`, the fees charged across delivery orders.
- `topArrangement` — the arrangement with the most units ordered
  across every order held, because units are the bench work and
  the stock; ties go to the arrangement on more orders, then to
  the name that sorts first, so the answer never depends on list
  order. It reads the snapshot name and id from the order lines,
  so a discontinued arrangement can still top the summary of the
  orders held. `null` when there are no orders.

On the screen, a "Day summary" section under the board replaces
the old takings line: orders per stage, due today and overdue,
takings with the completed count, the average, and the real/demo
split whenever demo money is in it, the delivery mix with its
zones, free deliveries and fees, and the top arrangement. Like
the takings before it, the summary covers every order held,
filtered or not — the filters narrow the board, never the day's
numbers — and an empty board says the summary fills in as orders
are taken instead of showing a row of zeros.

Honest limits: orders carry no completion timestamp and
completed orders are never archived away, so the summary covers
every order the board currently holds — the takings are all
completed orders still held, not strictly one calendar day's
sales, and the status, mix and top-arrangement counts likewise
include orders due on other days. A true per-day report would
need a completed-at stamp and an archive step, which this case
deliberately does not add. There is still no payment, stock or
multi-device sync: one browser's localStorage is the shop's
whole system, and the price list, zones and demo names are
invented.

The case is finished: an order is taken from the price lists
with named refusal reasons, quoted from the same rules it is
charged by, routed and searchable on the board, editable while
the flowers are uncut, flagged when due or late, seeded with a
demo that never touches real orders, persisted across refreshes,
and summarised at close — end to end for the shop it was built
for.

## Running the tests

No install and no build step — the logic is plain ESM and the
tests use Node's built-in runner:

```sh
cd src/projects/00-SmallProject/FloristOrderBoard
node --test orders.test.js storage.test.js filters.test.js editing.test.js seedDemo.test.js summary.test.js
```
