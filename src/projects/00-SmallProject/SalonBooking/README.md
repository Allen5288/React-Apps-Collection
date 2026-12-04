# SalonBooking — book a salon appointment

A small booking app for a hair salon: a customer picks a service,
a date and a free slot, enters a name and phone number, and books.
Cancelling frees the slot immediately. Commit 2 of 5 (2 Dec 2026) adds persistence — bookings survive a refresh in localStorage. Commit 3 of 5 (3 Dec 2026) adds the stylist picker — each stylist has their own book. Commit 4 of 5 (4 Dec 2026) adds the booking summary — one line per booking, the total price, the total chair time, and a per-stylist breakdown. Commit 5 of 5 (5 Dec 2026) adds polish and a demo seed — the case is finished.

## Services

| Service | Duration | Price (AUD) |
| --- | --- | --- |
| Haircut | 45 min | $65 |
| Colour | 120 min | $180 |
| Consultation | 30 min | $0 (free) |

## Hours

Open 09:00–17:00, lunch break 12:00–13:00 (no 12:00 start).
Slots are start times, and a service can only start when it
finishes by 17:00 — so a colour (120 min) cannot start after
15:00, while a consult (30 min) can start at 16:00.

## Stylists

| Stylist | Services | Day off |
| --- | --- | --- |
| Mia | Haircut, Colour | Sunday |
| Ava | Haircut, Consultation | Monday |
| Zoe | Colour, Consultation | Wednesday |

The picker lists only the stylists who offer the chosen service
and are not off that day. A slot is free when *that* stylist is
free, so two stylists can take the same time for the same service.
A booking stores its stylist, and the booking list shows who the
customer is seeing. Bookings made before stylists existed have no
stylist and block the slot for everyone — otherwise a slot the
screen shows as free could already be taken.

## Files

- `services.js` — the menu, and end-time maths.
- `stylists.js` — the stylists, what they offer, their days off.
- `slots.js` — start times per service, and which are free (per stylist since commit 3).
- `booking.js` — validation + create/cancel, no UI, no network.
- `storage.js` — localStorage persistence (load/save, corrupt-safe).
- `summary.js` — the booking summary: summary lines, price total, duration total, per-stylist breakdown (pure functions, no UI).
- `seedDemo.js` — demo bookings for today and tomorrow (commit 5): load three sample bookings, clear only the seeded ones.
- `SalonBooking.jsx` — the booking screen.
- `slots.test.js` + `booking.test.js` + `storage.test.js` + `stylists.test.js` + `summary.test.js` + `seedDemo.test.js` — 65 tests (8 + 17 + 6 + 8 + 14 + 12).

## Run the tests

```bash
node --test src/projects/00-SmallProject/SalonBooking/slots.test.js src/projects/00-SmallProject/SalonBooking/booking.test.js src/projects/00-SmallProject/SalonBooking/storage.test.js src/projects/00-SmallProject/SalonBooking/stylists.test.js src/projects/00-SmallProject/SalonBooking/summary.test.js src/projects/00-SmallProject/SalonBooking/seedDemo.test.js
```

Tested locally 5 Dec 2026: 65 passed (8 slots + 17 booking + 6 storage + 8 stylists + 14 summary + 12 seed demo). The JSX compiles with esbuild (bundled cleanly, verified here with npx esbuild).

## Demo seed

"Try demo data" (under the Bookings heading) loads three realistic
bookings — a haircut with Mia today at 10:00, a colour with Zoe
today at 13:00, and a consultation with Ava tomorrow at 09:00 —
so the screen, the summary and the totals can be shown without
typing bookings in by hand. The dates are relative to today, so the
demo stays plausible whenever it is pressed. "Clear demo data"
removes only those seeded bookings (they carry a `demo: true`
flag); real bookings are never touched, and the button only appears
while demo bookings are in the book.

Three guarantees, all tested in `seedDemo.test.js`:

- Loading twice never duplicates — an entry is skipped when a demo
  booking for the same service, date and time is already there.
- A real booking in a demo slot wins: that entry is skipped, not
  forced in over it.
- A preferred stylist who is off that day is swapped for the first
  stylist who can do the job (Mia is off Sundays, Ava Mondays,
  Zoe Wednesdays), so the seed works on any day of the week.

## Why start-time matching is enough

Bookings are one client per stylist per slot, and the slot list
already prevents overruns (a colour cannot start at 16:00), so
checking the start time is enough — there is no need to compare
overlapping time ranges. Since commit 3 the check is per stylist:
a slot is free when *that* stylist is free, so two stylists can
take the same time for the same service. A booking made before
stylists existed has no stylist and blocks the slot for everyone
— otherwise a slot the screen shows as free could already be taken.

## Booking summary

The summary sits under the booking list and is derived from the
same bookings list — never stored alongside it — so it can never
go stale or disagree with the book. One line per booking
("Haircut with Mia — Fri 4 Dec 2026, 10:00–10:45 — $65"), then
the totals: how many bookings, the total price, and the total
chair time in hours and minutes ("3 bookings — total $245 —
3h 15m in the chair"). A per-stylist breakdown follows ("Mia: 2
bookings — $245 — 2h 45m"), so the salon can see at a glance who
is doing how much of the day's work.

The maths lives in `summary.js` as pure functions, so it is
tested without rendering anything: the end time comes from
`endTimeFor` in services.js, so the line and the slot rules can
never disagree about when a service finishes, and the price
comes from the menu, so a menu change flows into the summary.
A booking for a service that no longer exists still gets a line
("Unknown service", $0) — the summary never hides a booking the
book still holds — and bookings made before stylists existed
group under "any stylist" in the breakdown instead of being
dropped.

## Persistence

Bookings are stored in localStorage under the versioned key
`salon-bookings-v1`. The screen loads them on open and saves on
every change (book or cancel). A corrupt stored value loads as an
empty book and is left in place — opening the screen never
overwrites it; only the next booking change saves over it. A
failed save (full or blocked storage) is reported as a return
value, never thrown, so a booking is never lost to an error the
customer cannot see.

## Polish (commit 5)

Small accessibility and feedback fixes in the screen, nothing
rewritten: the confirmation and error messages are announced with
`aria-live="polite"`, the summary section is too, and after a
successful booking focus moves to the "Booking summary" heading
(`tabIndex={-1}`, so it is focusable without joining the tab
order) so a screen-reader or keyboard user lands on the updated
summary instead of staying on the form. The service and stylist
selects already had labels (each select is wrapped in its
`<label>`), so those were left as they were.

## What the case delivers, end to end

A customer can open the screen, pick a service, a stylist who
offers it that day, a date and a free slot, enter a name and
phone, and book — then see the booking in the list, in the
summary with its price and chair time, and in the per-stylist
breakdown. Cancelling frees the slot at once. Bookings survive a
refresh. The demo seed shows the whole flow in one click. Every
rule (slots, stylists, validation, summary maths, storage,
seeding) is a pure function tested with `node --test` — 65 tests,
no browser and no build step needed to run them.

## Honest limits

- There is no backend: bookings live only in this browser's
  localStorage, so two devices (or two browsers) do not share a
  book, and clearing site data wipes it. There is no login and no
  real confirmation — no SMS or email goes to the customer.
- The phone number is stored as typed; it is not validated beyond
  "not empty", and no format is enforced.
- Times are start times on the hour only (09:00–16:00, no 12:00);
  the salon cannot book half-hour starts or a service that runs
  past 17:00.
- Demo bookings are dated today and tomorrow from the day the
  button is pressed; a demo booking from last week stays in the
  book until it is cancelled or cleared.

## Case finished

- Commit 1 (done 2026-12-01): services, slots, booking rules, screen.
- Commit 2 (done 2026-12-02): persistence (save bookings to localStorage, reload on open). Also fixed in this commit: `slots.js` used `require()` in an ESM file, which threw on every slot calculation — replaced with a top-level import.
- Commit 3 (done 2026-12-03): a stylist picker — Mia (haircut, colour; off Sundays), Ava (haircut, consult; off Mondays), Zoe (colour, consult; off Wednesdays); slots are per stylist, bookings store the stylist. Tests: 39 (24 existing + 8 stylists + 7 booking).
- Commit 4 (done 2026-12-04): a booking summary + price total — `summary.js` (summary lines, price total, duration total, per-stylist breakdown) + 14 tests, wired into the screen as a summary section under the booking list. Tests: 53 (39 existing + 14 summary).
- Commit 5 (done 2026-12-05): polish + demo seed — `seedDemo.js` (three demo bookings for today/tomorrow, idempotent load, clear-only-demo) + 12 tests, "Try demo data" / "Clear demo data" buttons, `aria-live` on the message and summary, focus moves to the summary after booking. Tests: 65 (53 existing + 12 seed demo). Case finished.
