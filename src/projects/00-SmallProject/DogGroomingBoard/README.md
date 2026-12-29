# DogGroomingBoard — the grooming salon's appointment board

A small appointment board for a neighbourhood dog grooming
salon: an owner books a dog in for a service with a named
groomer at a start time, and the board shows the dog moving
through booked → checked in → grooming → ready → collected. A
bigger dog costs more and takes longer, so size scales both the
price and the time booked. One groomer grooms one dog at a
time, and each groomer's day is capped in grooming minutes, not
dog count. Prices are GST-inclusive AUD — the total shown is
the total paid, with the GST component inside it stated for the
receipt.

Commit 5 of 5 (30 Dec 2026): the day summary — counts per
status, groomer minutes against cap, collected takings with
demo appointments split out, busiest groomer, uncollected
count. **Case finished.** Day 4 loaded demo seed appointments
across every status and added board filters/search by status,
date, groomer, and dog or owner name. Day 3 added reschedule/cancel while still booked plus attention
flags for a start passed without check-in and a ready dog not
collected. Day 2 wired
the route in `src/App.js` (`/dogGroomingBoard`) and persisted
appointments in localStorage; day 1 landed the price list, dog
sizes and groomers, the booking rules with named failure
reasons, the board screen grouped by stage, and tests.

## The five-day plan

- **Day 1 (26 Dec 2026):** services and add-ons
  (GST-inclusive prices), dog sizes that scale price and
  duration, groomers with skills and a daily minutes cap,
  booking rules with named failure reasons, totals + GST
  component, status flow booked → checked in → grooming →
  ready → collected, the board screen grouped by stage, tests.
- **Day 2 (27 Dec 2026):** wire the route in `src/App.js` +
  localStorage persistence, so a refresh mid-morning does not
  wipe the board.
- **Day 3 (28 Dec 2026):** reschedule or cancel an appointment
  while it is still booked (a dog already checked in cannot be
  moved) + attention flags for dogs whose start has passed
  without check-in and dogs ready but not collected.
- **Day 4 (29 Dec 2026):** demo seed appointments across every
  status + board filters and search (status, date, groomer,
  dog or owner name).
- **Day 5 (30 Dec 2026, this commit):** day summary —
  appointments per status, each groomer's booked minutes
  against their cap, takings from collected appointments with
  demo appointments split out, busiest groomer, uncollected
  count. Case finished.

## What it does for the business

Bookings stop living in a diary only one person can read. The
board is visible to everyone: who is due in, who is on the
table, who is ready and waiting — earliest appointment first
within each stage, so the 8am bath is never buried under an
afternoon clip. The quote is honest about size: a 35kg dog's
full groom is priced and timed as the bigger job it is, before
the owner is standing at the counter. A groomer cannot be
promised to two dogs at once, cannot be booked for a service
they do not do, and cannot have a day stacked past their
minutes cap just because each individual booking looked small.
Add-ons already included in a service are refused rather than
charged twice, and a puppy intro is kept for puppies, so a
grown dog is not squeezed into the gentle short groom. Every
total is quoted from the same price list the board charges
from, in GST-inclusive prices the owner recognises, and each
booking snapshots its service and add-on prices, so a price
change tomorrow never rewrites what someone was quoted today.
Plans change, so a booking that has not started can be moved or
cancelled from the board and the groomer's time is freed for
another dog straight away; and the board itself points at the
two dogs who need a person rather than a stage — one whose
start has passed with no check-in, and one ready and waiting
past the time the owner was told. And when the phone rings —
"is Pepper ready?", "what has Priya got on tomorrow?" — the
counter filters the board instead of scanning five columns.
At close, the day summary answers the owner's questions from
the same board — how many dogs, who carried the day, what was
banked, who has not been collected — with demo money kept out
of the takings, so trying the board never inflates the till.

## 2026-12-26 — Day 1: price list, booking rules, groomer caps, screen

A grooming appointment is a promise against two clocks: the
dog's, because a large double coat takes the time it takes, and
the groomer's, because their day is finite. The board books
from the price list in `services.js` — five services (bath &
brush, full groom, de-shed, puppy intro, nail trim), four
add-ons, four dog sizes, three groomers with different skills
and daily caps, and six start times from 8am to 3pm with a 5pm
close.

`appointments.js` holds the rules as pure functions, so they
are tested without rendering anything:

- `quoteAppointment({ serviceId, dogSize, addOnIds })` prices a
  combination: a size-sensitive service is scaled by the size
  percentage and rounded to the nearest $5 (a medium full groom
  is $105, not $106.25), add-ons are flat, and duration is the
  base minutes plus the size's extra minutes plus add-on
  minutes. A standalone nail trim is size-insensitive — same
  price, same 15 minutes, every dog. The quote also names any
  add-on the service already includes.
- `createAppointment(input, existingAppointments, now)`
  validates the owner and dog, date (a real calendar date, not
  in the past), service, size, puppy age for a puppy intro
  (3–6 months), add-ons (known, not already included), groomer
  (known, qualified for the service), and start time (known,
  not already passed today, finishing by the 5pm close —
  finishing exactly on close is fine). Every refusal is a named
  reason — `groomer_busy`, `groomer_day_full`,
  `addon_included`, and so on — which the screen turns into a
  sentence for the counter.
- Overlap is per groomer per date: a new appointment may not
  overlap an existing one for that groomer, back-to-back is
  fine, and a collected dog still holds its time because it
  used it. The daily cap counts booked grooming minutes
  against each groomer's cap (420 minutes, 240 for part-time
  Tom), so four large grooms fill a day the way eight nail
  trims do not.
- Money is integer cents. `appointmentTotalCents` recomputes
  the total from the snapshot; `gstIncludedCents` reports the
  GST already inside a GST-inclusive total (total ÷ 11,
  rounded), shown for the receipt and never added on top.
- `advanceAppointment` moves exactly one step along
  booked → checked in → grooming → ready → collected — no
  skipping the groom, no going backwards, and a collected dog
  refuses by name.
- `boardGroups` groups appointments by status in flow order,
  earliest first within a group (date, then start time, then
  dog name), returning empty groups so every stage is visible.

The screen (`DogGroomingBoard.jsx`) holds no rules itself: a
form (owner, dog and size, service with its description, puppy
age when relevant, add-on checkboxes that flag ones already
included, a groomer picker showing minutes left for the chosen
date and who does not do the chosen service, date, start time,
notes, and a live GST-inclusive quote with duration and ready
time), then the board grouped by stage with a next-step button
per dog.

### Honest limits (day 1)

- Appointments are component-state only and the route is not
  wired yet (day 2), so this screen is not reachable in the
  running app from this commit alone.
- Duration is an estimate from size and service; a matted or
  nervous dog can still run long, and the board does not
  re-plan the rest of the day around it. The de-matting add-on
  is how extra time is booked honestly up front.
- No payment, no owner notification, no reschedule/cancel yet
  (day 3), and no check that a date is a trading day — a Sunday
  booking is accepted if the groomer has room.
- Size is owner-declared by weight band; the board does not
  weigh the dog, and a dog booked as medium that arrives large
  is a counter conversation, not a rule.

## 2026-12-27 — Day 2: route + localStorage persistence

The board is reachable at `/dogGroomingBoard` (one import and
one route in `src/App.js`, matching the earlier boards'
camelCase routes), and appointments now survive a refresh.

`storage.js` keeps appointments under one versioned key
(`dog-grooming-board-v1`), following the BakeryPreorderBoard
pattern: the functions take the storage object as an argument,
so they are tested with `node --test` and no DOM.

- Corrupt JSON loads as an empty board, never a crash, and
  loading never writes — the broken entry stays in place to
  inspect instead of being silently overwritten. The screen
  also skips its first save for the same reason: writing the
  just-loaded board straight back would destroy that evidence.
- Only well-formed appointments are kept: owner and dog, a dog
  size, service, groomer and start time the price list knows, a
  real calendar date, a status in the flow, and the booking
  snapshot (service name and integer-cent price, add-on lines
  with no duplicates, start and duration minutes that agree
  with the start time and finish by the 5pm close). The overlap
  and groomer-minute cap rules trust those minutes, so a stored
  appointment whose minutes disagree with its start time is
  dropped rather than allowed to corrupt the day's load.
  Duplicate ids keep the first — two appointments with one id
  would advance together. An appointment `createAppointment`
  made always passes, so a real booking is never dropped.
- A failed save (storage full, or blocked in private mode)
  returns false instead of throwing; the appointment stays on
  screen and the board warns it is not saved, so a refresh
  losing it is never a surprise.
- `hasStoredAppointments` tells "nothing stored yet" apart from
  "an empty board was stored", so the day-4 demo seed can load
  only on a first visit. A corrupt or unreadable entry counts
  as stored: unknown is not empty, and seeding must never paper
  over it.

### Honest limits (day 2)

- localStorage is per browser, per device: the board does not
  sync between the counter computer and a phone, and clearing
  site data clears the appointments. It is persistence against
  a refresh, not a booking system of record.
- Stored appointments are validated against today's price list
  ids; renaming a service, groomer or start-time id in
  `services.js` would drop stored appointments that use the old
  id on next load. Prices themselves are snapshotted, so a
  price change is safe — only an id rename is not.
- Still no reschedule/cancel or attention flags (day 3), no
  demo seed or filters (day 4), and no day summary (day 5).

## 2026-12-28 — Day 3: reschedule/cancel while booked + attention flags

Owners ring up: the dog is sick, work ran late, can we move to
Thursday. Until today the board could only take bookings and
move dogs along stages, so a changed plan meant a wrong diary.
Now a still-booked appointment carries Reschedule and Cancel
buttons; once a dog is checked in the buttons go away, because
the dog is in the salon and the appointment is no longer a diary
entry to shuffle.

The rules stay in `appointments.js` as pure functions:

- `cancelAppointment(appointments, id)` removes a still-booked
  appointment from the board and returns the new board. There
  is no "cancelled" status: a cancelled dog needs no stage and
  no takings, and removing it is what frees the groomer's
  overlap slot and daily minutes for another dog, since both
  rules count every appointment on the board. A checked-in (or
  later) dog is refused by name (`not_booked`), as is an unknown
  id (`not_found`). The screen asks for confirmation first, with
  the dog, date and time in the question.
- `rescheduleAppointment(appointment, changes, existing, now)`
  moves the date, start time and/or groomer — any field left out
  keeps its current value. It is a diary move, not a re-quote:
  the dog, service, add-ons, duration and the snapshotted prices
  are carried over untouched, so a price-list change since
  booking never reprices the owner. Every diary rule is
  re-checked against the new slot with the same named reasons
  as a fresh booking — real date not in the past, start not
  already passed today, groomer qualified for the service,
  finishing by the 5pm close, no overlap for that groomer, and
  the daily minutes cap. The appointment itself is excluded
  from the overlap and cap checks, so saving without changing
  anything, or moving within its own old slot, is not refused
  for clashing with itself.
- `attentionFlags(appointment, now)` flags the two dogs who
  need the counter: `start_passed` (still booked, start time
  gone by without check-in, with minutes late) and
  `ready_not_collected` (marked ready and the expected finish
  has passed without collection, with minutes waiting). A dog
  readied early, before its expected finish, is not flagged yet
  — the owner was told the later time, and there is no ready-at
  timestamp, so the expected finish is the honest clock
  available. Flags are derived from the clock on each render
  and never stored, so checking a late dog in clears its flag
  with nothing to tidy up by hand.
  `attentionAppointments(appointments, now)` collects every
  flagged dog earliest first; the screen shows the count and
  names at the top of the board and the flag in place on each
  dog's card.

### Honest limits (day 3)

- Cancelling deletes the appointment outright: no cancellation
  history, no no-show record, and no undo beyond booking again.
  A salon that wants to spot repeat no-shows needs that record
  kept somewhere, which this board does not do.
- Reschedule moves the diary slot only — changing the service,
  size or add-ons still means cancel and rebook, which re-quotes
  at today's prices. That is deliberate, but it is a limit.
- The ready flag works from the expected finish, not from when
  the dog was actually marked ready, so a dog readied an hour
  early and collected on time was never flagged, and one readied
  late is flagged from the expected time, not the real one.
- Flags refresh when the board re-renders, not on a timer: a
  board left open untouched will not flag a dog the minute its
  start passes until something on screen changes.
- Still no demo seed or filters (day 4) and no day summary
  (day 5).

## 2026-12-29 — Day 4: demo seed + filters/search

A first visit used to show five empty columns, which proves
nothing about how the board reads with dogs on it. Now, when
nothing has ever been stored, the board loads seven demo
appointments — collected, ready, grooming, checked in, and
booked today, plus two booked for tomorrow — across all three
groomers, four sizes and every service, so each stage, the
attention flags and the filters below can be tried straight
away. A stored board is never re-seeded: even an empty board
the counter cleared on purpose stays empty, and a corrupt
stored entry counts as stored, so the seed never papers over
it (the day-2 `hasStoredAppointments` distinction). An empty
board offers a "Load demo appointments" button instead.

The rules stay in `appointments.js` as pure functions:

- `demoSeedAppointments(now)` builds the seed through
  `createAppointment` itself, validated as if booked at 7am
  today, so a demo dog is only ever a booking the normal rules
  would accept — qualified groomer, no overlap, inside the
  daily minutes cap, prices snapshotted the same way — then
  moves it to its demo status. Dates are relative to today
  (tomorrow rolls over month and year boundaries), ids are
  fixed `demo-*`, and every seed appointment carries
  `demo: true`, which is how the screen labels it, how
  `clearDemoAppointments` removes only demo dogs and never a
  real booking, and how the day-5 summary will split demo
  takings from real ones. The seed survives a storage
  save/load round trip, flag included.
- `filterAppointments(appointments, { status, date, groomerId,
  search })` narrows the board with AND across the four
  fields, so "today's ready dogs with Priya" is one view. An
  empty or `all` status/groomer, an empty date and a blank
  search each mean no restriction; a status or groomer outside
  the known lists matches nothing rather than silently showing
  everything. Search is a case-insensitive substring of the dog
  name or the owner name — the two names a caller gives.
  `hasActiveFilters` drives the clear-filters button and the
  "showing X of Y" line. Filtering is a view only: it never
  changes groomer load, attention flags (the attention count
  still covers the whole board, filtered or not), or what is
  stored.

### Honest limits (day 4)

- The seed is a morning snapshot: loaded late in the day, the
  ready demo dog and the booked 1:30pm nail trim will already
  be flagged as needing attention. That shows the flags
  working, but it is not a board that re-plans itself around
  the clock.
- Demo appointments are real appointments once loaded — they
  hold groomer slots and minutes until cleared, deliberately,
  so the caps behave honestly. Clearing them is one button,
  but nothing clears them automatically.
- Search covers dog and owner names only, not service, notes
  or phone (there is no phone field), and it is a plain
  substring match — no fuzzy spelling tolerance for a name
  heard over a noisy counter.
- Filters do not persist across a refresh.

## 2026-12-30 — Day 5: day summary, case finished

The board could run the day but could not close it. Now a
"Day summary" section, with its own date picker defaulting to
today, answers the end-of-day questions from the appointments
themselves: how many dogs in each status, each groomer's booked
minutes against their cap (with minutes left and cap used),
takings from collected dogs with the GST component inside them,
the day's booked value as promised against takings as banked,
how many dogs are still to collect (and how many of those are
ready and waiting), the busiest groomer, and which dogs that
day need attention. The summary always covers the whole chosen
day — the board filters above it never narrow the numbers, so
"today's ready dogs with Priya" cannot quietly turn into
today's takings.

`daySummary(appointments, date, now)` in `appointments.js` is a
pure function, derived on every render and never stored, so it
cannot disagree with the board. Only that date counts.
Collected demo dogs are split out of takings into their own
line — a demo dog was never paid for, and the day-4 `demo: true`
flag is what makes the split exact rather than a guess from
names. Busiest groomer is most booked minutes, not most dogs,
with a tie going to the groomer listed first; an empty day has
no busiest groomer. Uncollected is every dog that date not yet
collected, booked through ready, with ready dogs counted
separately because those are waiting in a crate. Attention
reuses the day-3 clock flags. Tests: 52/52 across
`appointments.test.js` and `storage.test.js`, including the demo
seed summarised end to end (five dogs today, one per status,
$120 demo collected and $0 real takings until a real dog is
collected).

### Honest limits (finished case)

- "Collected" means the dog went home, not that money changed
  hands: there is no payment record, method, refund, discount
  or no-show fee, so takings assumes every collected real dog
  was paid in full at its snapshotted total. A salon till needs
  a payment step this board does not have.
- The summary is one date at a time, worked out in the browser.
  There is no week or month view, no export, and no history
  beyond whatever appointments still sit in this browser's
  localStorage — clearing site data clears the record, and a
  second device sees its own board, not this one.
- Demo takings are only as honest as the `demo: true` flag: a
  real booking typed in with a demo dog's name is real money,
  correctly, and a demo dog edited into a real one would need
  the flag removed by hand — there is no edit for it.
- Attention flags and the summary refresh on render, not on a
  timer, and there are still no reminders to owners, no phone
  field, and no recurring bookings. Those are a booking system;
  this case is the counter board, finished at five days.
