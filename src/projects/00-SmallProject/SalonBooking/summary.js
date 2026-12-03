// summary.js — the booking summary: what the customer booked, what it
// costs, and how long it takes. Pure functions, no React and no
// storage, so the maths is testable with node --test — the same shape
// as booking.js.
//
// The summary is derived from the bookings list, never stored
// alongside it: the price of a haircut lives in services.js, so if
// the menu changes the summary changes with it instead of going
// stale. A booking for a service that no longer exists still gets a
// line (Unknown service, $0) — the summary never hides a booking the
// book still holds.
import { getService, endTimeFor } from './services.js';
import { getStylist } from './stylists.js';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

// The date is formatted in UTC (see stylists.js): a 'YYYY-MM-DD'
// date parsed as midnight UTC is the previous evening in a US
// timezone, so local formatting would print the wrong weekday there.
// 2026-12-04 -> "Fri 4 Dec 2026". Garbage passes through unchanged
// instead of throwing — the summary shows the date as stored.
export function formatDate(date) {
  const [year, month, day] = (date || '').split('-').map(Number);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return date || '';
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(parsed.getTime())) return date;
  return `${WEEKDAYS[parsed.getUTCDay()]} ${day} ${MONTHS[month - 1]} ${year}`;
}

// Whole-dollar AUD: the menu has no cents ($65, $180, $0), so no
// decimals — "$65", not "$65.00".
export function formatPriceAud(amountAud) {
  return new Intl.NumberFormat('en-AU', {
    style: 'currency',
    currency: 'AUD',
    maximumFractionDigits: 0,
  }).format(amountAud);
}

// 195 -> "3h 15m", 45 -> "45 min", 60 -> "1h". A summary that says
// "195 min" makes the customer do the maths; hours and minutes is
// how people talk about a salon visit.
export function formatMinutes(totalMinutes) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

// One line per booking: "Haircut with Mia — Fri 4 Dec 2026,
// 10:00–10:45 — $65". The end time comes from endTimeFor, so the
// line and the slot rules can never disagree about when a service
// finishes. A booking with no stylist (made before stylists existed,
// commits 1–2) says "any stylist" instead of dropping the booking.
export function bookingSummaryLine(booking) {
  const service = getService(booking.serviceId);
  const stylist = booking.stylistId ? getStylist(booking.stylistId) : null;
  const serviceName = service ? service.name : 'Unknown service';
  const stylistName = stylist ? stylist.name : 'any stylist';
  const when = service
    ? `${formatDate(booking.date)}, ${booking.time}–${endTimeFor(booking.serviceId, booking.time)}`
    : `${formatDate(booking.date)}, ${booking.time}`;
  const price = formatPriceAud(service ? service.priceAud : 0);
  return `${serviceName} with ${stylistName} — ${when} — ${price}`;
}

export function bookingSummaryLines(bookings) {
  return bookings.map(bookingSummaryLine);
}

// The total the customer pays across all bookings in the book —
// what the salon takes that day. Unknown services contribute $0:
// they are not on the menu any more, so there is no price to add.
export function totalPriceAud(bookings) {
  return bookings.reduce((total, booking) => {
    const service = getService(booking.serviceId);
    return total + (service ? service.priceAud : 0);
  }, 0);
}

// Total chair time across all bookings — what the day costs the
// salon in time, not money. Same unknown-service rule as the price.
export function totalDurationMinutes(bookings) {
  return bookings.reduce((total, booking) => {
    const service = getService(booking.serviceId);
    return total + (service ? service.durationMinutes : 0);
  }, 0);
}

// Per-stylist breakdown: who is doing how much of the book, and
// what it is worth. Bookings with no stylist group under "any
// stylist" instead of being dropped — they are still real bookings.
// Sorted by stylist name so the list is stable no matter what order
// the bookings were made in.
export function breakdownByStylist(bookings) {
  const byStylist = new Map();
  for (const booking of bookings) {
    const stylist = booking.stylistId ? getStylist(booking.stylistId) : null;
    const key = booking.stylistId || '';
    const entry = byStylist.get(key) || {
      stylistId: booking.stylistId || null,
      stylistName: stylist ? stylist.name : 'any stylist',
      count: 0,
      totalPriceAud: 0,
      totalMinutes: 0,
    };
    const service = getService(booking.serviceId);
    entry.count += 1;
    entry.totalPriceAud += service ? service.priceAud : 0;
    entry.totalMinutes += service ? service.durationMinutes : 0;
    byStylist.set(key, entry);
  }
  return [...byStylist.values()].sort((a, b) =>
    a.stylistName.localeCompare(b.stylistName),
  );
}
