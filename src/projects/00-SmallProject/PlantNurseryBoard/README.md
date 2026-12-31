# PlantNurseryBoard — the nursery's pickup-order board

A pickup-order board for a neighbourhood plant nursery: a
customer reserves plants from a small stock list for a pickup
date and window, and the board shows the order moving placed →
picking → ready → collected. Stock is finite and shared across
orders, some plants need lead time before they can be collected,
and the picking bench can only stage so many plants per pickup
date. Prices are GST-inclusive AUD — the total shown is the
total paid, with the GST component inside it stated for the
receipt.

Commit 2 of 5 (1 Jan 2027): the route is wired in `src/App.js`
(`/plantNurseryBoard`) and orders persist in localStorage, so a
refresh mid-morning does not wipe the board. Day 1 landed the
plant list with stock, per-order maximums and lead times,
extras charged once per order, the order rules with named
failure reasons, a bulk discount on larger plant orders, totals
+ GST component, status flow placed → picking → ready →
collected, the board screen grouped by stage, and tests.

## The five-day plan

- **Day 1 (31 Dec 2026):** plant catalogue
  (GST-inclusive prices, stock, per-order maximum, lead time),
  extras, pickup windows, a daily picking cap counted in plants,
  order rules with named failure reasons, bulk discount from 10
  plants, totals + GST component, status flow, the board screen
  grouped by stage, tests.
- **Day 2 (1 Jan 2027, this commit):** wire the route in `src/App.js` +
  localStorage persistence, so a refresh mid-morning does not
  wipe the board.
- **Day 3 (2 Jan 2027):** change or cancel an order while it is
  still placed (stock and bench places freed straight away) +
  attention flags for a pickup window passed without collection
  and a ready order still waiting.
- **Day 4 (3 Jan 2027):** demo seed orders across every status +
  board filters and search (status, pickup date, plant, customer
  name).
- **Day 5 (4 Jan 2027):** day summary — orders per status,
  plants promised against the picking cap, stock left per plant,
  collected takings with demo orders split out, busiest pickup
  window, uncollected count. Case finished.

## What it does for the business

Weekend plant orders stop living in a notebook only one person
can read, and the same lemon tree stops being promised to three
customers. The board is visible to everyone: what is to pick,
what is staged and waiting, who is due in which window —
earliest pickup first within each stage. Stock is checked
against every order already taken, collected orders included,
because those plants have left the yard; a per-order maximum
keeps one bulk buyer from clearing a line the nursery wants
spread across customers. Lead time is honest up front: a fruit
tree brought in from the growing yard sets the earliest pickup
for the whole order, named in the refusal, instead of the
customer finding out at the counter. The picking cap counts
plants, not orders, so one order of twelve grasses fills the
bench the way it should. Every total is quoted from the same
price list the board charges from, in GST-inclusive prices, and
each order snapshots its plant and extra prices, so a price
change tomorrow never rewrites what someone was quoted today.

## 2026-12-31 — Day 1: catalogue, stock and lead-time rules, screen

A pickup order is a promise against three limits at once: the
shelf, because stock is finite; the calendar, because some
plants are not on site yet; and the bench, because staging
plants takes hands. The board orders from the catalogue in
`catalogue.js` — six plants (lemon tree, tomato seedlings,
basil, monstera, lavender, native grass), three extras charged
once per order, four pickup windows from 9am to 3pm, a picking
cap of 40 plants per pickup date, and a 10% bulk discount on
the plant subtotal from 10 plants.

`orders.js` holds the rules as pure functions, so they are
tested without rendering anything:

- `quoteOrder({ lines, extraIds })` prices an order: duplicate
  plant lines merge into one line first (2 basil + 3 basil is
  one line of 5, so the per-order maximum sees the real
  quantity), extras are charged once per order however many
  plants there are, and the bulk discount applies to the plant
  subtotal only — a bag of potting mix is not discounted just
  because the plants beside it are.
- `createOrder(input, existingOrders, now)` validates the
  customer, pickup date (a real calendar date, not in the past),
  plant lines (known plant, whole-number quantity, within the
  per-order maximum), extras, and pickup window (known, not
  already started today). Every refusal is a named reason —
  `insufficient_stock`, `lead_time`, `picking_day_full`, and so
  on — which the screen turns into a sentence for the counter,
  with the useful number attached (how many are left, the
  earliest pickup date, how many bench places remain).
- Stock is reserved across all existing orders: a collected
  order still holds its plants out of stock, because they went
  home in someone's car. `stockRemaining` is what the form shows
  beside each plant before an order is taken.
- Lead time is set by the slowest plant in the order: basil is
  ready today and a lemon tree needs two days, so an order with
  both cannot be collected tomorrow, and the refusal names the
  earliest date that works.
- The picking cap counts plants per pickup date against the
  bench limit, so four orders of ten fill a day the way ten
  orders of one do not.
- Money is integer cents. `orderTotalCents` recomputes the
  total from the snapshot; `gstIncludedCents` reports the GST
  already inside a GST-inclusive total (total ÷ 11, rounded),
  shown for the receipt and never added on top.
- `advanceOrder` moves exactly one step along placed → picking
  → ready → collected — no skipping the pick, no going
  backwards, and a collected order refuses by name.
- `boardGroups` groups orders by status in flow order, earliest
  pickup first within a group (date, then window, then customer
  name), returning empty groups so every stage is visible.

The screen (`PlantNurseryBoard.jsx`) holds no rules itself: a
form (customer, a quantity box per plant showing price, stock
left, per-order maximum and lead time, extra checkboxes, pickup
date and window with the bench load for the chosen date, notes,
and a live GST-inclusive quote), then the board grouped by
stage with a next-step button per order.

Tests: 16/16 in `orders.test.js` with `node --test`, including
stock running out across four monstera orders, the bench filling
to exactly 40 plants, and lead time rolling over the year
boundary (ordered 31 Dec, lemon tree earliest pickup 2 Jan).

### Honest limits (day 1)

- Orders are component-state only and the route is not wired
  yet (day 2), so this screen is not reachable in the running
  app from this commit alone.
- Stock never comes back: there is no restock, no cancel yet
  (day 3), and a collected order holds its plants out of stock
  for good. That is right for a fixed seasonal list and wrong
  for a nursery that receives deliveries — a restock step is
  beyond this case.
- No payment, no customer notification, and no check that a
  pickup date is a trading day — a public-holiday pickup is
  accepted if the bench has room.
- Quantities are taken as typed; a customer who orders six
  basil and wants two is a counter conversation, not a rule,
  until day 3 adds changing an order while it is still placed.

## 2027-01-01 — Day 2: route + localStorage persistence

The board is reachable at `/plantNurseryBoard` (one lazy import
and one route in `src/App.js`, matching the earlier boards'
camelCase routes), and orders now survive a refresh.

`storage.js` keeps orders under one versioned key
(`plant-nursery-board-v1`), following the DogGroomingBoard
pattern: the functions take the storage object as an argument,
so they are tested with `node --test` and no DOM.

- Corrupt JSON loads as an empty board, never a crash, and
  loading never writes — the broken entry stays in place to
  inspect instead of being silently overwritten. The screen
  also skips its first save for the same reason: writing the
  just-loaded board straight back would destroy that evidence.
- Only well-formed orders are kept: customer, a plant, extra
  and pickup window the catalogue knows, a real calendar
  pickup date, a status in the flow, and the order-time
  snapshot (plant and extra names and integer-cent prices, no
  duplicate plant or extra lines, quantities within the
  per-order maximum, line totals that agree with unit price ×
  quantity, a bulk discount recomputed from the snapshot, and
  pickup minutes that agree with the window). The stock
  counts, picking cap and board sort trust those numbers, so
  a stored order that disagrees with itself is dropped rather
  than allowed to corrupt them. Duplicate ids keep the first
  — two orders with one id would advance together. An order
  `createOrder` made always passes, so a real order is never
  dropped.
- A failed save (storage full, or blocked in private mode)
  returns false instead of throwing; the order stays on
  screen and the board warns it is not saved, so a refresh
  losing it is never a surprise.
- `hasStoredOrders` tells "nothing stored yet" apart from
  "an empty board was stored", so the day-4 demo seed can
  load only on a first visit. A corrupt or unreadable entry
  counts as stored: unknown is not empty, and seeding must
  never paper over it.

Tests: 10/10 in `storage.test.js` with `node --test` (26/26
across the case with day 1's `orders.test.js`), including a
bulk order with an extra round-tripping unchanged and 23
malformed variants dropped while the good order is kept.

### Honest limits (day 2)

- localStorage is per browser, per device: the board does not
  sync between the counter computer and a phone, and clearing
  site data clears the orders. It is persistence against a
  refresh, not an order system of record.
- Stored orders are validated against today's catalogue ids;
  renaming a plant, extra or pickup-window id in
  `catalogue.js` would drop stored orders that use the old id
  on next load. Prices themselves are snapshotted, so a price
  change is safe — only an id rename is not.
- Still no change/cancel or attention flags (day 3), no demo
  seed or filters (day 4), and no day summary (day 5).
