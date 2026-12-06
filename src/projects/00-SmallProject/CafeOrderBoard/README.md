# CafeOrderBoard — the cafe's order board

A small order board for a cafe counter: the staff take an order from
the menu, it joins the queue, and the board shows it moving through
new → preparing → ready → collected. At close, the day takings are
the collected orders only. Commit 1 of 5 (6 Dec 2026): the menu, the
order rules, the totals, and the screen. Commit 2 of 5 (7 Dec 2026):
queue filters + search, and the route in `src/App.js`.

## What it does for the business

Orders stop living on paper dockets. The queue is visible to
everyone at the counter — what is new, what the kitchen is making,
what is ready to hand over — and nothing gets lost when the rush
hits. Cancelling is only possible before an order is ready, so food
that is already made is never written off by accident. At close,
the takings are counted from the orders that actually left the
counter, not from the orders still on the board.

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
is `ready` the food is made and the sale stands.

## Files

- `menu.js` — the menu (8 items, coffee/food, prices in cents).
- `orders.js` — validation + create/advance/cancel + day takings, no UI, no network. Now also filter/search/sort for the queue.
- `CafeOrderBoard.jsx` — the order board screen (menu, order builder, queue with filter + search, day takings).
- `orders.test.js` — 31 tests.

## Run the tests

```bash
node --test src/projects/00-SmallProject/CafeOrderBoard/orders.test.js
```

Tested locally 7 Dec 2026: 31 passed. The JSX compiles with
esbuild (bundled cleanly, verified here with npx esbuild; React
marked external, no install needed).

## How to view the component

The component is wired into the app in `src/App.js` (import plus
`<Route path="/cafeOrderBoard" element={<CafeOrderBoard />} />`),
next to the other small-project routes — SalonBooking is wired
the same way at `/salonBooking`. Run the app and open
`/React-Apps-Collection/cafeOrderBoard`.

## Persistence

Orders are stored in localStorage under the versioned key
`cafe-orders-v1`. The screen loads them on open and saves on every
change (place, advance, cancel). A corrupt stored value loads as an
empty board and is left in place — opening the screen never
overwrites it; only the next order change saves over it. A failed
save (full or blocked storage) is reported as a return value, never
thrown, so an order is never lost to an error the staff cannot see.

## Build plan

- Commit 1 (done 6 Dec 2026): menu + order rules + totals + screen. Tests: 17.
- Commit 2 (done 7 Dec 2026): queue filters + search (filter by status, find an order by number or item) + route in `src/App.js`. Tests: 31.
- Commit 3: edit/void an order + kitchen view (a read-only view showing only preparing/ready).
- Commit 4: localStorage persistence polish + demo seed (sample orders for a busy morning, load/clear like SalonBooking's seed).
- Commit 5: print-style ticket + day summary, case finished.

## Not yet

- No edit or void of an order's items; only cancel (new/preparing) exists.
- No kitchen view and no demo seed yet (both in the plan above).
- No print-style ticket and no per-category day summary yet.
- No backend: orders live only in this browser's localStorage, so two devices (or two browsers) do not share a board, and clearing site data wipes it. There is no login and no real payment — takings are the sum of collected orders, not a till reconciliation.
