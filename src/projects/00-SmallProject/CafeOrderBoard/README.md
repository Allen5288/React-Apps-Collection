# CafeOrderBoard — the cafe's order board

A small order board for a cafe counter: the staff take an order from
the menu, it joins the queue, and the board shows it moving through
new → preparing → ready → collected. At close, the day takings are
the collected orders only. Commit 1 of 5 (6 Dec 2026): the menu, the
order rules, the totals, and the screen. Commit 2 of 5 (7 Dec 2026):
queue filters + search, and the route in `src/App.js`. Commit 3
of 5 (8 Dec 2026): edit/void an order + kitchen view. Commit 4
of 5 (9 Dec 2026): persistence polish + demo seed. Commit 5 of 5
(10 Dec 2026): day summary stats — the case is finished.

## What it does for the business

Orders stop living on paper dockets. The queue is visible to
everyone at the counter — what is new, what the kitchen is making,
what is ready to hand over — and nothing gets lost when the rush
hits. Cancelling is only possible before an order is ready, so food
that is already made is never written off by accident. At close,
the takings are counted from the orders that actually left the
counter, not from the orders still on the board. The day summary
answers the close-of-day questions from the same board — what the
day took, what is still on it, how big the average order was, when
the rush hit, and what sold most — so the owner does not have to
count dockets by hand.

## 2026-12-10 — Day 5: day summary stats, case finished

The board already knew the takings, but at close the counter wants
more than one number: how many orders are still sitting in each
status, how big the average order was, which hour the rush hit,
and what sold most. The day summary panel answers all five, in
one place, under the queue. Every figure is derived from the same
orders state the board already uses, on every render, so the
summary can never disagree with the queue — the same rule the
takings have followed since day 1.

The figures live in a new module, `stats.js`, as pure functions
over the orders array (no React, no localStorage), covered by the
same `node --test` suite as the order rules:

- `revenueCents(orders)` — the takings: collected orders only,
  the same rule as `dayTakings`. A voided or cancelled order never
  counts, because it is removed from the board entirely — there is
  no "voided" status to filter on; the removal is the filter.
- `countsByStatus(orders)` — how many orders sit in each status
  (`new`, `preparing`, `ready`, `collected`), every status always
  present even at zero, so the screen reads any status without
  checking first.
- `averageItemsPerOrder(orders)` — units per order, not lines
  (2 flat whites + 1 banana bread is 3 items), 0 on an empty
  board; the exact value, rounding left to the screen.
- `busiestHour(orders)` — the hour with the most orders placed
  (`{ hour, count }`, null on an empty board). The hour is UTC,
  because `createdAt` is stored as a UTC ISO string — reading the
  local hour would make the answer depend on the device's
  timezone. Ties go to the earliest hour.
- `topSellingItem(orders)` — the item with the most units ordered
  across every order on the board (`{ name, qty }`, null when
  nothing is ordered). Ties go to the item that appears first on
  the board. A voided order has left the board, so it never
  counts.
- `daySummary(orders)` — all of the above in one object, plus the
  total order count, so the screen makes one call per render.

The panel replaces the old "Day takings" section — the takings
line is still there, worded the same way, with the four new
figures underneath. On an empty board it says the summary appears
once the first order is placed, instead of showing five zeros.
17 new tests; 88 in total. **Case finished.**

What the case does end to end: the counter takes an order from
the menu and watches it move through new → preparing → ready →
collected; the queue can be filtered by status and searched by
item or order number; an order can be edited while it is new or
preparing and voided once it is ready; the kitchen has its own
read-only view with waiting times; orders survive a refresh in
localStorage; demo orders show a busy morning at one click; and
at close the day summary reports the takings, the board, the
average order, the busiest hour and the top item.

## 2026-12-07 — Day 2: queue filters + search

During a rush the board fills up, and the counter needs one order,
not the whole list. The queue can now be filtered by status (all,
new, preparing, ready, collected) and searched by item name or
order number — "latte" finds every latte order, "#3" finds order
#3. The search is case-insensitive and matches part of an item
name; an empty search shows the whole board again.

The board order changed too: the list is now sorted ready first,
then preparing, then new, then collected, oldest first within a
status — so the order the counter needs to hand over next is
always at the top, instead of buried under the newest orders.
Filtering and searching never change the stored list: they derive
a view from it on every render, so clearing the search or picking
"All" always brings the full queue back.

Three pure functions in `orders.js` do the work, so they are
covered by the same `node --test` suite as the order rules:
`filterByStatus(orders, status)` (`'all'` keeps the whole board;
an unknown status matches nothing, so a typo can never silently
show everything), `searchOrders(orders, query)` (empty or blank
query returns all), and `sortQueue(orders)` (returns a new array;
the input is untouched). The component holds the filter and the
search text as state and shows "Showing X of Y orders" whenever
the view is narrower than the board. 14 new tests; 31 in total.

## 2026-12-09 — Day 4: persistence polish + demo seed

The board already saved to localStorage, but the save and load
lived inside the component, untested, and a failed save was
silent — the counter would only find out at close, when the
queue was already gone. The load and save now live in their own
module, `storage.js`, in the same shape as SalonBooking's
`storage.js`: the storage object is passed in, so the functions
are tested with `node --test` and no DOM. Loading still never
writes (a corrupt entry loads as an empty board and is left in
place to inspect), but it now also drops malformed stored
entries — an order without items, a status outside the flow, or
a total that disagrees with its lines — instead of letting one
bad entry break the queue maths or the takings. A failed save
still returns false instead of throwing, and the screen now
shows it: a warning that the orders are not saved and will be
lost if the tab closes.

The board also has demo data now, built the same way as
SalonBooking's seed: "Try demo orders" loads six sample orders
for a busy morning — one collected, one ready, two preparing,
two new — so the board, the filters, the search, the kitchen
view and the takings can all be shown without taking six orders
by hand. Each seed is built through the normal order rules
(`createOrder`, then walking the status flow), so a demo order
is only ever an order the rules would accept, and its placed
time is minutes before now, so the kitchen's waiting times look
like a real morning. Loading twice never duplicates (an entry
whose items are already on the board as a demo order is
skipped), and "Clear demo orders" removes only the seeded
orders, never a real one. 24 new tests; 71 in total.

## 2026-12-08 — Day 3: edit/void an order + kitchen view

Customers change their minds after ordering, and the kitchen
needs its own view of the pass. An order can now be edited while
it is new or preparing: Edit loads its items back into the order
builder, the counter changes quantities or swaps items, and
saving writes the changes onto the same order — same id, same
status, same place in the queue, total recomputed from the new
items. Cancelling the edit leaves the order exactly as it was.
Once an order is ready the food is already made, so editing
stops there — and cancelling stops there too. A ready order can
instead be voided: the staff write it off (made wrong, customer
walked away) and it leaves the board. A voided order never counts
in the day takings, because only collected orders do. Collected
orders can neither be edited nor voided — the money is taken.

The split is deliberate: cancel is the customer changing their
mind before the food is made (new/preparing only), void is the
staff writing off food that is already made (ready only). The
queue buttons follow the same split, so the counter can never
click the wrong one by accident: Edit and Cancel appear on new
and preparing orders, Void appears on ready orders, and a
collected order shows no action buttons at all.

The kitchen view is a second screen for the pass, switched from
the counter view with one toggle. It is read-only — no buttons —
so nothing can be changed from the kitchen by accident; every
change still happens at the counter. It shows only preparing and
ready orders, preparing first and oldest first, so the order the
kitchen should cook next is always at the top, with how long
each order has been waiting in minutes. New orders are not shown
(the kitchen only starts work once the counter advances them to
preparing) and collected orders have left the counter.

Three pure functions in `orders.js` do the work, covered by the
same `node --test` suite: `editOrder(orderId, items, orders)`
(replaces the items, recomputes the total, keeps id/status/
createdAt; `'cannot-edit'` for ready or collected orders, and
the same item validation as `createOrder`), `voidOrder(orderId,
orders)` (removes a ready order; `'cannot-void'` for anything
else), and `kitchenQueue(orders)` (preparing then ready, oldest
first within a status; returns a new array, the input is
untouched). 16 new tests; 47 in total.

## Menu

Prices are invented for this fictional cafe — they are not a real
cafe's prices.

| Item | Category | Price (AUD) |
| --- | --- | --- |
| Flat White | coffee | $5.50 |
| Oat Latte | coffee | $6.00 |
| Long Black | coffee | $5.00 |
| Chai Latte | coffee | $6.50 |
| Smashed Avocado on Sourdough | food | $18.00 |
| Bacon & Egg Roll | food | $14.00 |
| Banana Bread | food | $7.50 |
| Ham & Cheese Croissant | food | $9.50 |

## The money-in-cents rule

Every price is stored and added in CENTS, as an integer. 2 × flat
white (550c) + 1 × banana bread (750c) is exactly 1850c — never
18.4999999. Dollars appear only when a price is shown on screen
(`formatPriceCents` in `orders.js`), and are never stored or added.
An order line is a snapshot of the menu at order time (name and
price copied in), so a later menu change never rewrites what a
customer was charged.

## Status flow

`new → preparing → ready → collected`. Collected is terminal: the
order has left the counter and can no longer move. A cancelled
order is removed from the board — there is no "cancelled" status to
show. Only a `new` or `preparing` order can be cancelled; once it
is `ready` the food is made and the sale stands. Editing follows
the same line: only `new` or `preparing` orders can be edited. A
`ready` order can be voided instead — the staff write-off for food
that is already made — and a `collected` order can neither be
edited nor voided.

## Files

- `menu.js` — the menu (8 items, coffee/food, prices in cents).
- `orders.js` — validation + create/advance/cancel + day takings, no UI, no network. Now also filter/search/sort for the queue, plus edit/void and the kitchen queue.
- `stats.js` — day summary figures (revenue, counts by status, average items per order, busiest hour, top-selling item), pure functions over the orders array, no React, no localStorage.
- `storage.js` — localStorage load/save under the versioned key `cafe-orders-v1`, with malformed-entry filtering; save failure returns false, never throws.
- `seedDemo.js` — six demo orders for a busy morning, built through the normal order rules; loading twice never duplicates, clearing removes only demo orders.
- `CafeOrderBoard.jsx` — the order board screen (menu, order builder, queue with filter + search, day summary). Now also edit/void buttons per order, a read-only kitchen view with waiting times, a save-failure warning, and Try/Clear demo orders.
- `orders.test.js` — 47 tests.
- `storage.test.js` — 11 tests.
- `seedDemo.test.js` — 13 tests.
- `stats.test.js` — 17 tests.

## Run the tests

```bash
node --test src/projects/00-SmallProject/CafeOrderBoard/orders.test.js src/projects/00-SmallProject/CafeOrderBoard/storage.test.js src/projects/00-SmallProject/CafeOrderBoard/seedDemo.test.js src/projects/00-SmallProject/CafeOrderBoard/stats.test.js
```

Tested locally 10 Dec 2026: 88 passed (47 order rules + 11
storage + 13 demo seed + 17 day summary). The JSX compiles with esbuild
(bundled cleanly, verified here with npx esbuild; React marked
external, no install needed).

## How to view the component

The component is wired into the app in `src/App.js` (import plus
`<Route path="/cafeOrderBoard" element={<CafeOrderBoard />} />`),
next to the other small-project routes — SalonBooking is wired
the same way at `/salonBooking`. Run the app and open
`/React-Apps-Collection/cafeOrderBoard`.

## Persistence

Orders are stored in localStorage under the versioned key
`cafe-orders-v1` (see `storage.js`). The screen loads them on
open and saves on every change (place, advance, cancel). A
corrupt stored value loads as an empty board and is left in
place — opening the screen never overwrites it; only the next
order change saves over it. A malformed stored entry (missing
items, a status outside the flow, a total that disagrees with
its lines) is dropped on load, so one bad entry cannot break
the queue or the takings. A failed save (full or blocked
storage) is shown as a warning on screen, never thrown, so an
order is never lost to an error the staff cannot see.

## Build plan

- Commit 1 (done 6 Dec 2026): menu + order rules + totals + screen. Tests: 17.
- Commit 2 (done 7 Dec 2026): queue filters + search (filter by status, find an order by number or item) + route in `src/App.js`. Tests: 31.
- Commit 3 (done 8 Dec 2026): edit/void an order + kitchen view (read-only, preparing/ready only, waiting times). Tests: 47.
- Commit 4 (done 9 Dec 2026): localStorage persistence polish (storage.js: malformed-entry filtering, save-failure warning) + demo seed (six orders for a busy morning, load/clear). Tests: 71.
- Commit 5 (done 10 Dec 2026): day summary stats (stats.js: revenue, counts by status, average order, busiest hour, top item) + summary panel on screen. Tests: 88. **Case finished.**

## What this case does not do

- No print-style ticket and no per-category day summary — the summary reports the whole day, not coffee vs food.
- No backend: orders live only in this browser's localStorage, so two devices (or two browsers) do not share a board, and clearing site data wipes it. There is no login and no real payment — takings are the sum of collected orders, not a till reconciliation.
