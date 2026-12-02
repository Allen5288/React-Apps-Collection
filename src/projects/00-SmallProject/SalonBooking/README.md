# SalonBooking — book a salon appointment

A small booking app for a hair salon: a customer picks a service,
a date and a free slot, enters a name and phone number, and books.
Cancelling frees the slot immediately. Commit 2 of 5 (2 Dec 2026) adds persistence — bookings survive a refresh in localStorage. Commit 3 of 5 (3 Dec 2026) adds the stylist picker — each stylist has their own book. Later commits add a booking summary and a demo seed.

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
- `SalonBooking.jsx` — the booking screen.
- `slots.test.js` + `booking.test.js` + `storage.test.js` + `stylists.test.js` — 39 tests (8 + 17 + 6 + 8).

## Run the tests

```bash
node --test src/projects/00-SmallProject/SalonBooking/slots.test.js src/projects/00-SmallProject/SalonBooking/booking.test.js src/projects/00-SmallProject/SalonBooking/storage.test.js src/projects/00-SmallProject/SalonBooking/stylists.test.js
```

Tested locally 3 Dec 2026: 39 passed (8 slots + 17 booking + 6 storage + 8 stylists). The JSX compiles with esbuild (bundled cleanly).

## Why start-time matching is enough

Bookings are one client per stylist per slot, and the slot list
already prevents overruns (a colour cannot start at 16:00), so
checking the start time is enough — there is no need to compare
overlapping time ranges. Since commit 3 the check is per stylist:
a slot is free when *that* stylist is free, so two stylists can
take the same time for the same service. A booking made before
stylists existed has no stylist and blocks the slot for everyone
— otherwise a slot the screen shows as free could already be taken.

## Persistence

Bookings are stored in localStorage under the versioned key
`salon-bookings-v1`. The screen loads them on open and saves on
every change (book or cancel). A corrupt stored value loads as an
empty book and is left in place — opening the screen never
overwrites it; only the next booking change saves over it. A
failed save (full or blocked storage) is reported as a return
value, never thrown, so a booking is never lost to an error the
customer cannot see.

## What I will add next

- Commit 2 (done 2026-12-02): persistence (save bookings to localStorage, reload on open). Also fixed in this commit: `slots.js` used `require()` in an ESM file, which threw on every slot calculation — replaced with a top-level import.
- Commit 3 (done 2026-12-03): a stylist picker — Mia (haircut, colour; off Sundays), Ava (haircut, consult; off Mondays), Zoe (colour, consult; off Wednesdays); slots are per stylist, bookings store the stylist. Tests: 39 (24 existing + 8 stylists + 7 booking).
- Commit 4: a booking summary + price total.
- Commit 5: polish + a demo seed of bookings.
