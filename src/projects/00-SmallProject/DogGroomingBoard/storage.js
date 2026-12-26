// storage.js — localStorage persistence for DogGroomingBoard.
//
// Appointments live under one versioned key, so a refresh (or
// closing the tab mid-morning) does not wipe the board. Functions
// take the storage object as an argument instead of reaching for
// window.localStorage themselves — testable with node --test, no
// DOM. Same shape as the BakeryPreorderBoard storage module.
//
// Rules, all about not losing or inventing appointments:
// - Corrupt JSON loads as an empty list, never a crash, and
//   loading never writes, so the broken entry is left in place
//   to inspect instead of being silently overwritten.
// - Only well-formed appointments are kept: string id, owner and
//   dog, a dog size, service, groomer and start time the price
//   list knows, a real YYYY-MM-DD date, a status in the flow, and
//   the snapshot taken at booking (service name and integer-cent
//   price, add-on lines with no duplicates, duration and start
//   minutes that agree with the start time and finish by close).
//   Anything else is dropped rather than breaking the board or
//   the groomer-minute caps. Duplicate ids keep the first — two
//   appointments with one id would advance together. An
//   appointment createAppointment made always passes, so a real
//   booking is never dropped.
// - A failed save returns false instead of throwing (storage
//   full, or unavailable in private mode); the screen shows the
//   appointment either way and warns it is not saved.
// - "Nothing stored yet" is told apart from "an empty board was
//   stored" (hasStoredAppointments), so the day-4 demo seed can
//   load only on a first visit. A corrupt or unreadable entry
//   counts as stored: unknown is not empty, and seeding must
//   never paper over it.
import {
  CLOSE_MINUTES,
  getDogSize,
  getGroomer,
  getService,
  getStartTime,
} from './services.js';
import { STATUS_FLOW } from './appointments.js';

export const STORAGE_KEY = 'dog-grooming-board-v1';

function isRealDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [year, month, day] = date.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
}

function isValidAppointment(appointment) {
  if (!appointment || typeof appointment !== 'object') return false;
  if (typeof appointment.id !== 'string' || !appointment.id.trim()) {
    return false;
  }
  if (
    typeof appointment.ownerName !== 'string' ||
    !appointment.ownerName.trim()
  ) {
    return false;
  }
  if (typeof appointment.dogName !== 'string' || !appointment.dogName.trim()) {
    return false;
  }
  if (!getDogSize(appointment.dogSize)) return false;
  if (!getService(appointment.serviceId)) return false;
  if (!getGroomer(appointment.groomerId)) return false;
  const start = getStartTime(appointment.startTimeId);
  if (!start) return false;
  if (typeof appointment.date !== 'string' || !isRealDate(appointment.date)) {
    return false;
  }
  if (!STATUS_FLOW.includes(appointment.status)) return false;
  if (
    typeof appointment.serviceName !== 'string' ||
    !appointment.serviceName.trim()
  ) {
    return false;
  }
  if (
    !Number.isInteger(appointment.servicePriceCents) ||
    appointment.servicePriceCents < 0
  ) {
    return false;
  }
  if (
    typeof appointment.groomerName !== 'string' ||
    !appointment.groomerName.trim()
  ) {
    return false;
  }
  // The booked minutes must agree with the start time and finish
  // by close — the overlap and cap rules trust these numbers.
  if (appointment.startMinutes !== start.startMinutes) return false;
  if (
    !Number.isInteger(appointment.durationMinutes) ||
    appointment.durationMinutes <= 0 ||
    appointment.startMinutes + appointment.durationMinutes > CLOSE_MINUTES
  ) {
    return false;
  }
  if (
    appointment.puppyAgeMonths !== null &&
    appointment.puppyAgeMonths !== undefined &&
    !Number.isInteger(appointment.puppyAgeMonths)
  ) {
    return false;
  }
  if (typeof appointment.notes !== 'string') return false;
  if (!Array.isArray(appointment.addOns)) return false;

  const seenAddOns = new Set();
  for (const addOn of appointment.addOns) {
    if (!addOn || typeof addOn !== 'object') return false;
    if (typeof addOn.addOnId !== 'string' || !addOn.addOnId) return false;
    if (typeof addOn.name !== 'string' || !addOn.name.trim()) return false;
    if (!Number.isInteger(addOn.priceCents) || addOn.priceCents < 0) {
      return false;
    }
    if (!Number.isInteger(addOn.minutes) || addOn.minutes < 0) return false;
    if (seenAddOns.has(addOn.addOnId)) return false;
    seenAddOns.add(addOn.addOnId);
  }
  return true;
}

export function loadAppointments(storage) {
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
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const seenIds = new Set();
  return parsed.filter((appointment) => {
    if (!isValidAppointment(appointment) || seenIds.has(appointment.id)) {
      return false;
    }
    seenIds.add(appointment.id);
    return true;
  });
}

export function saveAppointments(storage, appointments) {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(appointments));
    return true;
  } catch {
    return false;
  }
}

// True once anything has been stored under the key — including
// an empty list, and including a corrupt entry. False only when
// the key is absent (first visit). Unreadable storage counts as
// stored, so callers never seed over an unknown state.
export function hasStoredAppointments(storage) {
  if (!storage) return true;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return raw !== null && raw !== undefined;
  } catch {
    return true;
  }
}
