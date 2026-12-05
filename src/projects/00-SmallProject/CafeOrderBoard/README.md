# CafeOrderBoard — the cafe's order board

A small order board for a cafe counter: the staff take an order from
the menu, it joins the queue, and the board shows it moving through
new → preparing → ready → collected. At close, the day takings are
the collected orders only. Commit 1 of 5 (6 Dec 2026): the menu, the
order rules, the totals, and the screen.

## What it does for the business

Orders stop living on paper dockets. The queue is visible to
everyone at the counter — what is new, what the kitchen is making,
what is ready to hand over — and nothing gets lost when the rush
hits. Cancelling is only possible before an order is ready, so food
that is already made is never written off by accident. At close,
the takings are counted from the orders that actually left the
counter, not from the orders still on the board.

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
- `orders.js` — validation + create/advance/cancel + day takings, no UI, no network.
- `CafeOrderBoard.jsx` — the order board screen (menu, order builder, queue, day takings).
- `orders.test.js` — 17 tests.

## Run the tests

```bash
node --test src/projects/00-SmallProject/CafeOrderBoard/orders.test.js
```

Tested locally 6 Dec 2026: 17 passed. The JSX compiles with
esbuild (bundled cleanly, verified here with npx esbuild; React
marked external, no install needed).

## How to view the component

The component is not yet wired into the app — that is the day-2
step. Wiring is two lines in `src/App.js`, next to the other
small-project routes:

```js
import CafeOrderBoard from "./projects/00-SmallProject/CafeOrderBoard/CafeOrderBoard.jsx";
// inside <Routes>, alongside the other small projects:
<Route path="/cafeOrderBoard" element={<CafeOrderBoard />} />
```

This mirrors how the other small projects are registered. Note
that the previous case, SalonBooking, is itself not imported or
routed in `src/App.js` (checked 6 Dec 2026: no SalonBooking import
or route, and AppHeader carries no project links) — small-project
components in this repo live as standalone files until a route is
added, so CafeOrderBoard follows the same pattern. Until the route
lands, the logic is fully runnable through the tests above.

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
- Commit 2: queue filters + search (filter by status, find an order by number).
- Commit 3: edit/void an order + kitchen view (a read-only view showing only preparing/ready).
- Commit 4: localStorage persistence polish + demo seed (sample orders for a busy morning, load/clear like SalonBooking's seed).
- Commit 5: print-style ticket + day summary, case finished.

## Not yet

- No route in `src/App.js` yet (day-2 step, see above).
- No queue filters or search — the board lists every order in the order it was placed.
- No edit or void of an order's items; only cancel (new/preparing) exists.
- No kitchen view and no demo seed yet (both in the plan above).
- No print-style ticket and no per-category day summary yet.
- No backend: orders live only in this browser's localStorage, so two devices (or two browsers) do not share a board, and clearing site data wipes it. There is no login and no real payment — takings are the sum of collected orders, not a till reconciliation.
