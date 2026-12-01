// storage.js — localStorage persistence for SalonBooking bookings.
//
// The bookings live in the browser's localStorage under one versioned
// key, so closing the tab (or the browser) no longer wipes the salon's
// book. The functions take the storage object as an argument instead
// of reaching for window.localStorage themselves — that keeps them
// testable with node --test (no DOM) and honest about what they need.
//
// Two rules, both about not losing the salon's data:
// - A corrupt entry loads as an empty list, never a crash — the
//   screen must open even when the stored JSON is broken. Loading
//   never writes, so a corrupt entry is left in place for the
//   operator to inspect instead of being silently overwritten.
// - A failed save returns false instead of throwing — localStorage
//   can be full or unavailable (private mode), and a booking the
//   customer just made must not disappear into an uncaught error.
//   The component shows the booking either way; the save is
//   best-effort, and the return value is there for the day the
//   salon wants to warn about it.

export const STORAGE_KEY = 'salon-bookings-v1';

export function loadBookings(storage) {
  if (!storage) return [];
  let raw;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return [];
  }
  if (raw === null || raw === undefined) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Corrupt JSON: empty list, and no write — the stored value is
    // left alone so it can be inspected, not destroyed.
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  // Keep only well-formed bookings: an object with a numeric id.
  // Anything else in the array is dropped, not allowed to break
  // the slot maths downstream.
  return parsed.filter(
    (booking) =>
      booking && typeof booking === 'object' && typeof booking.id === 'number',
  );
}

export function saveBookings(storage, bookings) {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(bookings));
    return true;
  } catch {
    // Full, blocked, or unavailable storage: report it, do not throw.
    return false;
  }
}
