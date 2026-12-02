// booking.js — the booking rules, with no UI and no network.
// Kept pure (plain functions, no React) so the rules can be tested
// with node --test and reused by any front end — the same shape as
// the BookingApi case in NodeJS-Apps-Collection, so the two cases
// can be compared side by side.
import { getService } from './services.js';
import { getStylist, isStylistOff } from './stylists.js';
import { availableSlots } from './slots.js';

// A booking is valid when: the service exists, the date is a real
// calendar date, the stylist (when one is picked) exists, offers
// that service and is not off that day, the time is one of the
// service's slots, that slot is still free for that stylist, and
// the customer gave a name and a phone number.
// Every failure returns a named reason, not a thrown error, so the
// UI can show the right message for each one instead of a generic
// "something went wrong".
// The stylist is optional: bookings made before stylists existed
// (commits 1–2) have no stylistId, and they still validate — the
// slot check without a stylist falls back to the old rule, where
// any booking blocks the slot.
export function validateBooking(input, bookings) {
  const { serviceId, stylistId, date, time, customerName, phone } = input;
  if (!getService(serviceId)) {
    return { ok: false, reason: 'unknown-service' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || Number.isNaN(Date.parse(date))) {
    return { ok: false, reason: 'invalid-date' };
  }
  if (stylistId) {
    const stylist = getStylist(stylistId);
    if (!stylist) {
      return { ok: false, reason: 'unknown-stylist' };
    }
    if (!stylist.services.includes(serviceId) || isStylistOff(stylist, date)) {
      return { ok: false, reason: 'stylist-unavailable' };
    }
  }
  if (!availableSlots(serviceId, date, bookings, stylistId).includes(time)) {
    return { ok: false, reason: 'slot-unavailable' };
  }
  if (!customerName || !customerName.trim()) {
    return { ok: false, reason: 'name-required' };
  }
  if (!phone || !phone.trim()) {
    return { ok: false, reason: 'phone-required' };
  }
  return { ok: true };
}

// Creates the booking (with an id) when valid, otherwise returns
// the validation failure unchanged — the caller checks `ok` and
// never has to catch. The booking list is treated as immutable:
// a new array is returned, the old one is untouched, so React
// state updates stay predictable. The booking stores the stylist,
// so the slot stays that stylist's and the booking list can show
// who the customer is seeing.
export function createBooking(input, bookings) {
  const validation = validateBooking(input, bookings);
  if (!validation.ok) return validation;
  const nextId = bookings.reduce((max, booking) => Math.max(max, booking.id), 0) + 1;
  const booking = {
    id: nextId,
    serviceId: input.serviceId,
    stylistId: input.stylistId || null,
    date: input.date,
    time: input.time,
    customerName: input.customerName.trim(),
    phone: input.phone.trim(),
  };
  return { ok: true, booking, bookings: [...bookings, booking] };
}

// Cancelling removes the booking and frees the slot immediately —
// there is no "pending cancellation" state, because the salon
// re-books a freed slot the same day and a half-state would let
// two customers hold the same slot.
export function cancelBooking(bookingId, bookings) {
  const found = bookings.some((booking) => booking.id === bookingId);
  if (!found) return { ok: false, reason: 'booking-not-found' };
  return { ok: true, bookings: bookings.filter((booking) => booking.id !== bookingId) };
}
