# SalonBooking — book a salon appointment

A small booking app for a hair salon: a customer picks a service,
a date and a free slot, enters a name and phone number, and books.
Cancelling frees the slot immediately. Commit 2 of 5 (2 Dec 2026) adds persistence — bookings survive a refresh in localStorage. Later commits add a stylist picker and a booking summary.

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

## Files

- `services.js` — the menu, and end-time maths.
- `slots.js` — start times per service, and which are free.
- `booking.js` — validation + create/cancel, no UI, no network.
- `storage.js` — localStorage persistence (load/save, corrupt-safe).
- `SalonBooking.jsx` — the booking screen.
- `slots.test.js` + `booking.test.js` + `storage.test.js` — 24 tests (8 + 10 + 6).

## Run the tests

```bash
node --test src/projects/00-SmallProject/SalonBooking/slots.test.js src/projects/00-SmallProject/SalonBooking/booking.test.js src/projects/00-SmallProject/SalonBooking/storage.test.js
```

Tested locally 2 Dec 2026: 24 passed (8 slots + 10 booking + 6 storage).

## Why start-time matching is enough

Bookings are one client per stylist per slot, and the slot list
already prevents overruns (a colour cannot start at 16:00), so
checking the start time is enough — there is no need to compare
overlapping time ranges. If the salon later adds two stylists,
this is the rule that changes first.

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
- Commit 3: a stylist picker — each stylist has their own slots.
- Commit 4: a booking summary + price total.
- Commit 5: polish + a demo seed of bookings.
