// slots.js — the day's bookable start times, and which are taken.
// The salon opens 09:00–17:00 with a lunch break 12:00–13:00, so
// 12:00 is not a start time. A slot is a START time: a 120-minute
// colour at 16:00 would run to 18:00, past closing, so slots are
// offered per service — the last start time is closing minus the
// service duration (see slotsForService).
export const OPEN_HOURS = ['09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00'];
export const CLOSING_MINUTES = 17 * 60;

function toMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

// Start times that fit this service before closing. A consult
// (30 min) can start at 16:00 and finish 16:30; a colour (120 min)
// cannot start after 15:00. Offering the same slots for every
// service would let a customer book a colour that runs past
// closing — the most common booking bug in a first version.
export function slotsForService(serviceId) {
  const { getService } = require('./services.js');
  const service = getService(serviceId);
  if (!service) return [];
  return OPEN_HOURS.filter(
    (time) => toMinutes(time) + service.durationMinutes <= CLOSING_MINUTES,
  );
}

// A slot is free when no existing booking for that date starts at
// that time. Bookings are per start time, not per overlapping
// range — the salon books one client per stylist per slot, and
// the slot list already prevents overruns, so a start-time match
// is enough (see README, "Why start-time matching is enough").
export function availableSlots(serviceId, date, bookings) {
  const taken = new Set(
    bookings
      .filter((booking) => booking.date === date && booking.serviceId === serviceId)
      .map((booking) => booking.time),
  );
  return slotsForService(serviceId).filter((time) => !taken.has(time));
}
