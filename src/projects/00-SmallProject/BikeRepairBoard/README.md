# BikeRepairBoard — the bike shop's repair board

A small repair board for a bike workshop: the mechanic books a job
from the service and parts price lists, it joins the board, and the
board shows it moving through booked → in-progress → ready →
collected. A job in progress can be put on hold while a part is
ordered, and resumed when the part arrives. At close, the takings
are the collected jobs only. Commit 1 of 5 (11 Dec 2026): the price
lists, the job rules, the estimate, and the screen. Commit 2 of 5
(12 Dec 2026): the route in `src/App.js` + workshop filters and
search. Commit 3 of 5 (13 Dec 2026): edit a job + overdue promised
dates. Commit 4 of 5 (14 Dec 2026): persistence polish + demo seed.
Commit 5 of 5 (15 Dec 2026): day summary stats — the case is
finished.

## What it does for the business

Jobs stop living on paper dockets and whiteboards. The board is
visible to everyone in the shop — what is booked, what is on the
bench, what is waiting for a part, what is ready to collect — and
nothing gets lost when a part is on back order. A job on hold
cannot be advanced by accident, so a bike is never handed over
with a part still missing. Cancelling is only possible before a
job is ready, so work that is already done is never written off
by accident. The estimate is quoted from the same price list the
board uses, in whole cents, so the customer is never charged a
different number from the one they were quoted. At close, the
takings are counted from the bikes that actually left the shop,
not from the jobs still on the board.

## 2026-12-11 — Day 1: price lists, job rules, estimate, screen

A bike repair is not just a queue entry: it is labour plus parts,
and the customer wants a number before the work starts. The board
books a job from two price lists in `services.js` — eight labour
services (Safety Check through E-bike Diagnostic, each with a
fixed price and typical minutes) and eight parts (tubes, pads,
chains, tyres, cables) — and the estimate is the integer-cent sum
of the two. Service and part lines are snapshots of the price
list at booking time, so a later price change never rewrites what
a customer was quoted.

The rules live in `jobs.js`, as pure functions over the jobs array
(no React, no localStorage), covered by the same `node --test`
suite as the other cases in this repo:

- `createJob({ customer, phone, bike, services, parts, promisedBy }, jobs)` —
  books the job when valid, otherwise returns a named reason
  (`missing-customer`, `missing-bike`, `empty-services`,
  `unknown-service`, `unknown-part`, `invalid-part-qty`,
  `invalid-promised-date`) instead of throwing, so the screen can
  show the right message for each one. At least one service is
  required; parts are optional and take whole quantities above
  zero; `promisedBy` is optional and must parse as a date when
  given. The estimate is recomputed from the lines, never trusted
  from storage.
- `advanceJob(jobs, id)` — one step along booked → in-progress →
  ready → collected. Collected is terminal. A job on hold cannot
  advance; it must be resumed first.
- `holdJob(jobs, id)` — in-progress → awaiting-parts, for when a
  part has to be ordered. Only an in-progress job can be held.
- `resumeJob(jobs, id)` — awaiting-parts → in-progress, for when
  the part arrives.
- `cancelJob(jobs, id)` — removes the job from the board. Allowed
  while booked, in-progress or awaiting-parts; never once ready
  (the work is done) or collected (the money is taken).
- `workshopQueue(jobs)` — the board: ready first (bikes waiting at
  the counter), then in-progress, then awaiting-parts, then booked,
  oldest first within a status. Collected jobs are off the board.
- `collectedRevenueCents(jobs)` — the takings: collected jobs only.
- `jobTotal(job)` / `jobMinutes(job)` — the estimate and the total
  bench minutes, recomputed from the lines.
- `formatPriceCents(cents)` — dollars appear only on screen; the
  stored value stays in cents.

The screen (`BikeRepairBoard.jsx`) is the booking form plus the
board: customer, phone, bike, promised date, service checkboxes
and part quantities, then the queue with Start work / Mark ready /
Mark collected, Hold for part, Part arrived, and Cancel. Jobs
persist in localStorage under the versioned key
`bike-repair-board-v1`; a corrupt entry loads as an empty board
and a failed save shows a warning instead of losing the job
silently. The load/save are inline in the component on day 1 and
move into their own module on day 4, in the same shape as
CafeOrderBoard's `storage.js`.

19 new tests; 19 in total. Run them with `node --test jobs.test.js`
from this folder — no browser, no build step.

## 5-day plan

- **Day 2 (12 Dec):** the route in `src/App.js`, plus workshop
  filters (by status) and search (by customer, bike or job number),
  following CafeOrderBoard day 2.
- **Day 3 (13 Dec):** edit a job (change services/parts while
  booked or in-progress, same id, estimate recomputed) and flag
  jobs whose promised date has passed.
- **Day 4 (14 Dec):** persistence polish — load/save in their own
  `storage.js` module, malformed stored jobs dropped — plus a demo
  seed ("Try demo jobs") built through the normal job rules.
- **Day 5 (15 Dec):** day summary stats (takings, jobs per status,
  average estimate, busiest bench day, top service) — then the
  case is finished.

## Limits (honest)

- The board is not wired into `src/App.js` yet — the route is a
  day-2 step, as it was for CafeOrderBoard. Until then, run it by
  importing `BikeRepairBoard` directly.
- Prices are invented for a fictional bike shop, not a real shop's
  price list.
- Jobs live in localStorage only: one browser, one device, no
  sync, no multi-user access. There is no backend, no SMS or email
  when a bike is ready, and no payment handling — the estimate is
  a quote, not an invoice.
- The component was parse-checked with esbuild, not rendered in a
  browser; the job rules are covered by `node --test`, the screen
  itself is not.
