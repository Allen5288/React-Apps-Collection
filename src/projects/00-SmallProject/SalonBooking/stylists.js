// stylists.js — who works at the salon, what they do, when they are off.
// Three stylists, each with the services they offer and their days off
// (JavaScript weekday numbers: 0 = Sunday … 6 = Saturday). A stylist
// is bookable for a service on a date when they offer that service
// and are not off that day. Days off are per stylist, not per service
// — Mia does colours, but not on Sundays, and the salon does not
// pretend otherwise by offering her that day.
// IDs are stable strings (like the service ids in services.js) so a
// booking keeps meaning the same stylist even if the roster changes.
export const STYLIST = [
  { id: 'mia', name: 'Mia', services: ['haircut', 'colour'], daysOff: [0] },
  { id: 'ava', name: 'Ava', services: ['haircut', 'consult'], daysOff: [1] },
  { id: 'zoe', name: 'Zoe', services: ['colour', 'consult'], daysOff: [3] },
];

export function getStylist(stylistId) {
  return STYLIST.find((stylist) => stylist.id === stylistId) || null;
}

// The weekday is worked out in UTC, not local time: new Date('2026-12-02')
// parses as midnight UTC, and getDay() in Sydney would already be the
// same date — but a date parsed at midnight UTC is the previous evening
// in a US timezone, so local getDay() would answer for the wrong day.
// Building the date with Date.UTC and reading getUTCDay() gives the
// weekday of the date as written, in every timezone.
export function isStylistOff(stylist, date) {
  const [year, month, day] = (date || '').split('-').map(Number);
  if (!year || !month || !day) return false;
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return stylist.daysOff.includes(weekday);
}

// Who can take this service on this date — offers the service and is
// not off that day. The picker shows only these, so the customer can
// never pick a stylist who cannot do the job that day.
export function stylistsForService(serviceId, date) {
  return STYLIST.filter(
    (stylist) => stylist.services.includes(serviceId) && !isStylistOff(stylist, date),
  );
}
