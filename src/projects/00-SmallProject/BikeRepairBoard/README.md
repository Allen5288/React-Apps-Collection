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

## 2026-12-12 — Day 2: App route + queue filters and search

The board is now reachable from the app: `src/App.js` gains the
import and a `/bikeRepairBoard` route, next to the other small
projects, so the case no longer has to be imported directly to
run.

A busy board is hard to scan, so the screen now has two controls
above the queue, both wired to the same filtered view:

- **Status filter** — a dropdown over the four stages that appear
  on the board (All statuses, Booked, In progress, Awaiting parts,
  Ready). Picking one shows only jobs at that stage.
- **Search** — one box that matches a customer name, a bike, or a
  job number, case-insensitively. Typing `sam` finds Sam's job,
  `trek` finds the red Trek, and `2` or `#2` finds job 2. Clearing
  the box restores the full board.

The logic lives in a new pure module, `filters.js`, in the same
shape as `jobs.js` — no React, no localStorage, so it is covered
by `node --test` instead of needing a browser:

- `filterJobs(jobs, { status, query })` — keeps a job only when
  it passes the status filter AND the search. `status: 'all'` (the
  default) means no status filter, and an empty search matches
  everything. An unknown status matches nothing, rather than
  silently showing the whole board. The search trims the query,
  lowercases it and strips a leading `#`, then matches a
  case-insensitive substring of the customer or bike, or the job
  id exactly. The input list is never mutated and the order it
  arrives in (the `workshopQueue` order) is kept.
- `FILTER_STATUSES` — the dropdown options: `'all'` plus the five
  statuses, in flow order.

The screen holds the two filter values as state and shows
`N of M on the board`, so it is always clear when a filter is
hiding jobs. When the board has jobs but none match, it says so
("No jobs match that filter or search — clear the search or pick
another status") instead of looking empty. Collected jobs can be
filtered to as well, even though they sit off the board — the
filter runs over the queue, and collected jobs sit off the board —
they count in the takings only — so the status filter covers the
four on-board stages, not Collected. Note the search does
not match on phone number: the three things a customer says at
the counter are a name, a bike, or a job number.

10 new tests; 29 in total. Run them with
`node --test jobs.test.js filters.test.js` from this folder — no
browser, no build step.

## 2026-12-13 — Day 3: edit a job + overdue promised dates

Real jobs change after booking — an extra service, a different
part — so a booked or in-progress job can now be edited. The
screen reuses the booking form in edit mode: **Edit** on the job
loads it into the form, **Save changes** writes it back with the
same id, status and created date, and the estimate is recomputed
in integer cents from the new lines. **Cancel edit** abandons the
change. Once a job is awaiting parts, ready or collected it can
no longer be edited — the parts are ordered, the work is done, or
the bike has left — and the screen says so instead of offering a
button that would fail.

The rules are three new pure functions in `jobs.js`:

- `editJob(jobs, id, changes)` — changes merge over the existing
  job, so a partial edit (phone only) keeps everything else,
  including the original price snapshot lines: a phone-only edit
  must not re-price the job from today's price list. When services
  or parts are provided, lines are re-snapshotted. The merged
  values go through the same validation as a new booking, so the
  named reasons match (`empty-services`, `unknown-part`, …), a
  failed edit leaves the list untouched, and `promisedBy: ''` /
  `phone: ''` clear those fields. Unknown id → `unknown-job`;
  wrong status → `cannot-edit`.
- `isOverdue(job, today)` — the promised date is before today and
  the work is unfinished. Due today is not overdue; ready and
  collected jobs never are. Dates are compared as `YYYY-MM-DD`
  strings, because `Date.parse` on that shape is UTC midnight and
  would flag a job a day early in Sydney.
- `overdueJobs(jobs, today)` — the overdue jobs, in board order.
  The screen shows `N overdue` by the board heading and an
  **Overdue — promised <date>** badge on each late job.

11 new tests; 40 in total. Run them with
`node --test jobs.test.js filters.test.js` from this folder — no
browser, no build step.

## 2026-12-14 — Day 4: persistence polish + demo seed

The load/save that were inline in the component on day 1 now live
in their own module, `storage.js`, in the same shape as
CafeOrderBoard's — and under the same key, `bike-repair-board-v1`,
so jobs already saved in a browser survive the move. Loading never
writes: a corrupt entry loads as an empty board and is left in
place to inspect, and the screen no longer saves on first render,
so a corrupt entry is not overwritten before anyone has had a
chance to look at it. Only well-formed jobs are kept — numeric id,
customer and bike, proper service/part snapshot lines, a status
the board knows (awaiting-parts included; it is not in the main
flow), and an estimate that matches its lines. Anything else is
dropped rather than allowed to break the queue order, the overdue
flag or the takings, and duplicate ids keep the first job only. A
failed save returns false and the screen warns, instead of
throwing.

"Try demo jobs" (`seedDemo.js`) loads six jobs for a busy workshop
day — collected, ready, in progress, awaiting parts and two
booked — built through the normal job rules (`createJob`,
`advanceJob`, `holdJob`), so a demo job is only ever a job the
rules would accept. One is promised yesterday and still
unfinished, so the overdue flag shows too. Times are relative to
now, seeding twice never duplicates, and "Clear demo jobs" removes
only the seeded jobs, never a real one.

30 new tests; 70 in total. Run them with
`node --test jobs.test.js filters.test.js storage.test.js seedDemo.test.js`
from this folder — no browser, no build step.

## 2026-12-15 — Day 5: day summary stats — case finished

At close the owner wants one glance, not a count of dockets, so
the Takings line is now a **Day summary** derived from the same
jobs list the board shows — it can never disagree with the board.
The maths lives in a new pure module, `summary.js`, in the same
shape as `jobs.js` / `filters.js`:

- `daySummary(jobs, today)` — total and on-board jobs, jobs per
  status (all five, awaiting-parts included, zero-filled), jobs
  booked today with their estimate total, takings from collected
  jobs, the estimate value and bench minutes still on the board,
  the average estimate (rounded to the nearest cent, 0 — never
  NaN — on an empty board), due-today and overdue counts, the top
  service and the busiest booking day. Estimates are recomputed
  from the snapshot lines, never trusted from storage, and the
  input list is never mutated.
- `countsByStatus(jobs)` / `topService(jobs)` /
  `busiestBenchDay(jobs)` — the pieces, exported for testing. Top
  service counts service lines across all jobs, ties broken by
  name so job order never changes the answer. Busiest bench day
  groups bench minutes by booking date, earliest date winning a
  tie.

Two honest limits shape the labels: a job records when it was
booked (`createdAt`) but not when it was collected, so takings
cover every collected job on record rather than strictly today's
collections, and the busiest day is by booking date — the day the
work arrived — not the day it was done. A job whose `createdAt`
does not parse still counts in the totals, just in no date stat.

That finishes the case: book from the price lists, move through
booked → in-progress → ready → collected with a hold for parts,
filter and search the board, edit while booked or in progress,
flag overdue promises, persist across refreshes, seed a demo day,
and close with the summary. Run it from the app at
`/bikeRepairBoard`; book a job, or press "Try demo jobs" to see a
busy day and its summary at once.

12 new tests; 82 in total. Run them with
`node --test jobs.test.js filters.test.js storage.test.js seedDemo.test.js summary.test.js`
from this folder — no browser, no build step.

## 5-day plan

- **Day 2 (12 Dec):** done — the route in `src/App.js`, plus
  workshop filters (by status) and search (by customer, bike or
  job number).
- **Day 3 (13 Dec):** done — edit a job (change services/parts
  while booked or in-progress, same id, estimate recomputed) and
  flag jobs whose promised date has passed.
- **Day 4 (14 Dec):** done — persistence polish (load/save in
  `storage.js`, malformed stored jobs dropped) plus a demo seed
  ("Try demo jobs") built through the normal job rules.
- **Day 5 (15 Dec):** done — day summary stats (takings, jobs per
  status, average estimate, busiest bench day, top service). The
  case is finished.

## Limits (honest)

- Prices are invented for a fictional bike shop, not a real shop's
  price list.
- Jobs live in localStorage only: one browser, one device, no
  sync, no multi-user access. There is no backend, no SMS or email
  when a bike is ready, and no payment handling — the estimate is
  a quote, not an invoice.
- No collected-at time is stored, so takings cover every
  collected job on record, not only today's collections, and the
  busiest bench day groups by booking date, not completion date.
- The component was parse-checked with esbuild, not rendered in a
  browser; the job rules, filters, edit, overdue, storage, seed
  and summary logic are covered by `node --test`, the screen
  itself is not.
