// seedDemo.js — demo bookings for the SalonBooking screen.
//
// "Try demo data" loads three realistic bookings — today and
// tomorrow, spread across the stylists — so the screen can be shown
// without typing three bookings in by hand. "Clear demo data"
// removes only those seeded bookings, never a real one.
//
// The seed is built through createBooking (booking.js), so a demo
// booking is only ever a booking the normal rules would accept: a
// real booking in the same slot wins and that entry is skipped, and
// a stylist who is off that day is swapped for the first stylist who
// can do the job. Seeded bookings carry `demo: true`, which is how
// clearing finds them and how the screen knows one is already there.
//
// Two rules, both about not surprising the salon:
// - Seeding twice never duplicates: an entry is skipped when a demo
//   booking for the same service, date and time is already in the
//   book. The button can be pressed as often as anyone likes.
// - Seeding never changes the bookings it was given: a new array is
//   returned, the old one is untouched (same shape as booking.js).
//   A real booking in a demo slot is left alone — the demo entry is
//   skipped, not forced in over it.
//
// Dates are relative to today (0 = today, 1 = tomorrow), so the
// demo stays plausible whenever it is pressed — a fixed date would
// go stale the day after it was written. Pass a `from` date in
// tests to pin the days.
import { createBooking } from './booking.js';
import { stylistsForService } from './stylists.js';

// One entry per demo booking: the service, the preferred stylist,
// which day, the start time, and the customer. The stylist is a
// preference, not a promise — see seedDemoBookings.
export const DEMO_SEED = [
  {
    serviceId: 'haircut',
    preferredStylistId: 'mia',
    dayOffset: 0,
    time: '10:00',
    customerName: 'Sarah Chen',
    phone: '0412 345 678',
  },
  {
    serviceId: 'colour',
    preferredStylistId: 'zoe',
    dayOffset: 0,
    time: '13:00',
    customerName: 'Emma Wilson',
    phone: '0423 456 789',
  },
  {
    serviceId: 'consult',
    preferredStylistId: 'ava',
    dayOffset: 1,
    time: '09:00',
    customerName: "Liam O'Brien",
    phone: '0434 567 890',
  },
];

// 'YYYY-MM-DD' for today + dayOffset, in local time — "today" is the
// day on the salon's wall, not a UTC date.
export function demoDate(dayOffset, from = new Date()) {
  const date = new Date(
    from.getFullYear(),
    from.getMonth(),
    from.getDate() + dayOffset,
  );
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function isDemoBooking(booking) {
  return Boolean(booking && booking.demo === true);
}

// Load the demo bookings into the book. Returns
// { bookings, added, skipped }: `added` is how many went in,
// `skipped` lists the entries that did not, with the reason
// ('already-seeded', 'no-stylist', or the booking.js reason such as
// 'slot-unavailable' when a real booking holds the slot).
export function seedDemoBookings(bookings, from = new Date()) {
  let current = bookings;
  let added = 0;
  const skipped = [];
  for (const entry of DEMO_SEED) {
    const date = demoDate(entry.dayOffset, from);
    if (
      current.some(
        (booking) =>
          booking.demo === true &&
          booking.serviceId === entry.serviceId &&
          booking.date === date &&
          booking.time === entry.time,
      )
    ) {
      skipped.push({ ...entry, date, reason: 'already-seeded' });
      continue;
    }
    // The preferred stylist may be off that day (Mia is off
    // Sundays, Ava Mondays, Zoe Wednesdays) — take the first
    // stylist who offers the service that day instead. If nobody
    // can do it, skip the entry rather than seed a bad booking.
    const available = stylistsForService(entry.serviceId, date);
    const stylist =
      available.find((item) => item.id === entry.preferredStylistId) ||
      available[0];
    if (!stylist) {
      skipped.push({ ...entry, date, reason: 'no-stylist' });
      continue;
    }
    const result = createBooking(
      {
        serviceId: entry.serviceId,
        stylistId: stylist.id,
        date,
        time: entry.time,
        customerName: entry.customerName,
        phone: entry.phone,
      },
      current,
    );
    if (!result.ok) {
      skipped.push({ ...entry, date, reason: result.reason });
      continue;
    }
    current = [
      ...result.bookings.slice(0, -1),
      { ...result.booking, demo: true },
    ];
    added += 1;
  }
  return { bookings: current, added, skipped };
}

// Remove only the seeded bookings. Returns
// { bookings, removed } — real bookings are never touched.
export function clearDemoBookings(bookings) {
  const remaining = bookings.filter((booking) => !isDemoBooking(booking));
  return { bookings: remaining, removed: bookings.length - remaining.length };
}
