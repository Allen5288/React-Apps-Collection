# FloristOrderBoard — the florist's order board

A small order board for a florist: an order is taken from the
arrangement and add-on price lists, it joins the board, and the
board shows it moving through new → arranging → ready →
completed. Delivery is priced by zone and free over a threshold,
and same-day delivery closes at a 2pm cut-off while same-day
pickup stays open. At close, the takings are the completed orders
only. Commit 2 of 5 (17 Dec 2026): the route is wired in
`src/App.js` at `/floristOrderBoard`, and the board can be
filtered by status, pickup/delivery and date, and searched by
customer, recipient or order number.

## The five-day plan

- **Day 1 (16 Dec 2026):** catalogue (arrangements, add-ons,
  delivery zones), order rules with named failure reasons,
  delivery fee + free-delivery threshold, same-day cut-off,
  localStorage persistence, the board screen, tests.
- **Day 2 (17 Dec 2026, this commit):** wire the route in
  `src/App.js` + board filters and search (status, fulfilment,
  date, customer/recipient/order number).
- **Day 3:** edit an order while it is still new or arranging +
  due-today / overdue flags against the delivery date.
- **Day 4:** demo seed orders across every status + persistence
  polish (clear-demo that never touches real orders).
- **Day 5:** day summary stats (orders per status, takings,
  delivery mix, top arrangement) — the case is finished.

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
cut are never written off by accident. At close, the takings are
counted from the orders that actually left the shop, not from
the ones still on the board.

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

## Running the tests

No install and no build step — the logic is plain ESM and the
tests use Node's built-in runner:

```sh
cd src/projects/00-SmallProject/FloristOrderBoard
node --test orders.test.js storage.test.js filters.test.js
```
