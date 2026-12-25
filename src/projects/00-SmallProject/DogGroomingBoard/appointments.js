// appointments.js — booking rules for DogGroomingBoard. Pure
// functions over plain data (no React, no localStorage), so every
// rule can be tested with node --test — the same shape as the
// BakeryPreorderBoard case.
//
// An appointment is an owner, a dog (name and size), one service
// plus optional add-ons, a groomer, a date and a start time. The
// service and add-on names and prices are snapshotted at booking
// time, so a later price-list change never rewrites what an owner
// was quoted. Totals are recomputed from the snapshot in integer
// cents. Prices are GST-inclusive AUD (see services.js): the
// total already contains GST, and gstIncludedCents reports the
// component inside it (total / 11, rounded to the nearest cent).
//
// Two rules protect the groomer's day. Overlap: one groomer grooms
// one dog at a time, so a new appointment may not overlap an
// existing one for the same groomer and date — back-to-back is
// fine, and a collected dog still counts, because it used that
// time. Daily cap: each groomer's booked minutes for the day may
// not pass their cap, so a day of large dogs cannot be promised
// on top of a day already full of them.
//
// Status flow: booked -> checked-in -> grooming -> ready ->
// collected. advanceAppointment moves exactly one step and
// refuses at the end of the flow; there is no skipping (a dog
// cannot be ready before it has been groomed) and no going
// backwards.
import {
  CLOSE_MINUTES,
  getAddOn,
  getDogSize,
  getGroomer,
  getService,
  getStartTime,
} from './services.js';

export const STATUS_FLOW = [
  'booked',
  'checked-in',
  'grooming',
  'ready',
  'collected',
];

export const STATUS_LABELS = {
  booked: 'Booked',
  'checked-in': 'Checked in',
  grooming: 'Grooming',
  ready: 'Ready for pickup',
  collected: 'Collected',
};

// Local YYYY-MM-DD for a Date, without UTC shifting the day.
export function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatPriceCents(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

// GST already inside a GST-inclusive total: at 10% GST the tax
// component is one eleventh of the amount paid.
export function gstIncludedCents(totalCents) {
  return Math.round(totalCents / 11);
}

export function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  if (rest === 0) return `${hours}h`;
  return `${hours}h ${rest}m`;
}

// Minutes after midnight as a clock label, e.g. 630 -> "10:30am".
export function minutesLabel(minutes) {
  const hours24 = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const suffix = hours24 >= 12 ? 'pm' : 'am';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(rest).padStart(2, '0')}${suffix}`;
}

// Price and duration for a service + size + add-ons combination,
// or null when any id is unknown. A size-sensitive service price
// is scaled by the size percentage and rounded to the nearest $5;
// add-ons are flat. includedAddOnIds names any add-on the service
// already covers, so the screen can warn before the booking is
// refused for charging twice.
export function quoteAppointment({ serviceId, dogSize, addOnIds = [] } = {}) {
  const service = getService(serviceId);
  const size = getDogSize(dogSize);
  if (!service || !size) return null;

  const addOns = [];
  for (const addOnId of [...new Set(addOnIds)]) {
    const addOn = getAddOn(addOnId);
    if (!addOn) return null;
    addOns.push({
      addOnId: addOn.id,
      name: addOn.name,
      priceCents: addOn.priceCents,
      minutes: addOn.minutes,
    });
  }

  const servicePriceCents = service.sizeSensitive
    ? Math.round((service.basePriceCents * size.pricePercent) / 100 / 500) *
      500
    : service.basePriceCents;
  const durationMinutes =
    service.baseMinutes +
    (service.sizeSensitive ? size.extraMinutes : 0) +
    addOns.reduce((sum, addOn) => sum + addOn.minutes, 0);

  return {
    servicePriceCents,
    addOns,
    totalCents:
      servicePriceCents +
      addOns.reduce((sum, addOn) => sum + addOn.priceCents, 0),
    durationMinutes,
    includedAddOnIds: addOns
      .filter((addOn) =>
        getAddOn(addOn.addOnId).includedIn.includes(service.id),
      )
      .map((addOn) => addOn.addOnId),
  };
}

export function appointmentTotalCents(appointment) {
  return (
    appointment.servicePriceCents +
    appointment.addOns.reduce((sum, addOn) => sum + addOn.priceCents, 0)
  );
}

export function appointmentEndMinutes(appointment) {
  return appointment.startMinutes + appointment.durationMinutes;
}

// One groomer's booked load for one date. Every appointment that
// day counts, including collected ones — they used the groomer's
// time. Unknown groomers report a zero cap rather than throwing,
// so the screen can render defensively.
export function groomerDayLoad(appointments, date, groomerId) {
  const groomer = getGroomer(groomerId);
  const mine = appointments.filter(
    (appointment) =>
      appointment.date === date && appointment.groomerId === groomerId,
  );
  const bookedMinutes = mine.reduce(
    (sum, appointment) => sum + appointment.durationMinutes,
    0,
  );
  const maxMinutes = groomer ? groomer.maxMinutesPerDay : 0;
  return {
    count: mine.length,
    bookedMinutes,
    maxMinutes,
    remainingMinutes: Math.max(0, maxMinutes - bookedMinutes),
  };
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// A real calendar date in YYYY-MM-DD form — the pattern alone
// would accept 2026-02-31.
function isRealDate(date) {
  if (!DATE_PATTERN.test(date)) return false;
  const [year, month, day] = date.split('-').map(Number);
  const parsed = new Date(year, month - 1, day);
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
}

// Create an appointment, or refuse it with a named reason the
// screen can turn into a sentence. `now` is injectable so the
// past-date and already-started rules are testable.
export function createAppointment(
  input,
  existingAppointments = [],
  now = new Date(),
) {
  const ownerName = (input?.ownerName ?? '').trim();
  if (!ownerName) return { ok: false, reason: 'missing_owner' };
  const dogName = (input?.dogName ?? '').trim();
  if (!dogName) return { ok: false, reason: 'missing_dog' };

  const date = input?.date ?? '';
  if (!isRealDate(date)) return { ok: false, reason: 'invalid_date' };
  if (date < localDateString(now)) return { ok: false, reason: 'date_in_past' };

  const service = getService(input?.serviceId);
  if (!service) return { ok: false, reason: 'unknown_service' };
  const size = getDogSize(input?.dogSize);
  if (!size) return { ok: false, reason: 'unknown_size' };

  // A puppy intro is only for puppies: too young is not ready for
  // the salon, too old has outgrown the gentle short groom and
  // should book a full service.
  let puppyAgeMonths = null;
  if (service.id === 'puppy-intro') {
    puppyAgeMonths = input?.puppyAgeMonths;
    if (!Number.isInteger(puppyAgeMonths)) {
      return { ok: false, reason: 'missing_puppy_age' };
    }
    if (puppyAgeMonths < 3) return { ok: false, reason: 'puppy_too_young' };
    if (puppyAgeMonths > 6) return { ok: false, reason: 'puppy_too_old' };
  }

  const addOnIds = [...new Set(input?.addOnIds ?? [])];
  for (const addOnId of addOnIds) {
    const addOn = getAddOn(addOnId);
    if (!addOn) return { ok: false, reason: 'unknown_addon' };
    if (addOn.includedIn.includes(service.id)) {
      return { ok: false, reason: 'addon_included' };
    }
  }

  const groomer = getGroomer(input?.groomerId);
  if (!groomer) return { ok: false, reason: 'unknown_groomer' };
  if (!groomer.skills.includes(service.id)) {
    return { ok: false, reason: 'groomer_not_qualified' };
  }

  const start = getStartTime(input?.startTimeId);
  if (!start) return { ok: false, reason: 'unknown_start_time' };
  if (
    date === localDateString(now) &&
    now.getHours() * 60 + now.getMinutes() >= start.startMinutes
  ) {
    return { ok: false, reason: 'start_passed' };
  }

  const quote = quoteAppointment({
    serviceId: service.id,
    dogSize: size.id,
    addOnIds,
  });
  const endMinutes = start.startMinutes + quote.durationMinutes;
  if (endMinutes > CLOSE_MINUTES) {
    return { ok: false, reason: 'finishes_after_close' };
  }

  const sameGroomerDay = existingAppointments.filter(
    (appointment) =>
      appointment.date === date && appointment.groomerId === groomer.id,
  );
  const overlaps = sameGroomerDay.some(
    (appointment) =>
      start.startMinutes < appointmentEndMinutes(appointment) &&
      appointment.startMinutes < endMinutes,
  );
  if (overlaps) return { ok: false, reason: 'groomer_busy' };

  const load = groomerDayLoad(existingAppointments, date, groomer.id);
  if (quote.durationMinutes > load.remainingMinutes) {
    return { ok: false, reason: 'groomer_day_full' };
  }

  const appointment = {
    id: input.id ?? `appointment-${existingAppointments.length + 1}`,
    ownerName,
    dogName,
    dogSize: size.id,
    puppyAgeMonths,
    serviceId: service.id,
    serviceName: service.name,
    servicePriceCents: quote.servicePriceCents,
    addOns: quote.addOns,
    durationMinutes: quote.durationMinutes,
    groomerId: groomer.id,
    groomerName: groomer.name,
    date,
    startTimeId: start.id,
    startMinutes: start.startMinutes,
    notes: (input?.notes ?? '').trim(),
    status: 'booked',
  };
  return { ok: true, appointment };
}

export function canAdvance(appointment) {
  const index = STATUS_FLOW.indexOf(appointment.status);
  return index >= 0 && index < STATUS_FLOW.length - 1;
}

// Move one step along booked -> checked-in -> grooming -> ready
// -> collected. Returns a new appointment; the input is never
// mutated. A collected (or unknown-status) appointment is
// refused by name.
export function advanceAppointment(appointment) {
  if (!canAdvance(appointment)) {
    return { ok: false, reason: 'already_collected' };
  }
  const next = STATUS_FLOW[STATUS_FLOW.indexOf(appointment.status) + 1];
  return { ok: true, appointment: { ...appointment, status: next } };
}

// The board, grouped by status in flow order. Within a group,
// earliest appointment first (date, then start time), then dog
// name, so the next dog due in is always on top. Groups are
// returned even when empty so the screen can show every stage.
// Input is never mutated.
export function boardGroups(appointments) {
  return STATUS_FLOW.map((status) => ({
    status,
    label: STATUS_LABELS[status],
    appointments: appointments
      .filter((appointment) => appointment.status === status)
      .slice()
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          a.startMinutes - b.startMinutes ||
          a.dogName.localeCompare(b.dogName),
      ),
  }));
}
