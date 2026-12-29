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
// backwards. Day 3 adds reschedule / cancel while still booked
// (a checked-in dog cannot be moved) and clock-derived attention
// flags for a start passed without check-in and a ready dog not
// yet collected. Day 4 adds demo seed appointments across every
// status and board filters / search (status, date, groomer, dog
// or owner name). Day 5 adds the day summary: counts per status,
// each groomer's booked minutes against their cap, collected
// takings with demo appointments split out, busiest groomer and
// the uncollected count — derived from the board, never stored.
import {
  CLOSE_MINUTES,
  GROOMERS,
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

// Day 3: reschedule / cancel while still booked, plus attention
// flags. Once a dog is checked in it is physically in the salon,
// so its appointment can no longer be moved or cancelled from the
// board — the counter deals with the dog in front of them, not
// the diary entry.
export function canRescheduleOrCancel(appointment) {
  return appointment?.status === 'booked';
}

// Cancel a still-booked appointment: it leaves the board entirely,
// which frees the groomer's overlap slot and daily minutes for
// another dog (both rules count every appointment on the board).
// There is no "cancelled" status to keep, because a cancelled dog
// needs no stage on the board and no takings. Returns the new
// board; the input array is never mutated.
export function cancelAppointment(appointments, appointmentId) {
  const appointment = appointments.find((entry) => entry.id === appointmentId);
  if (!appointment) return { ok: false, reason: 'not_found' };
  if (!canRescheduleOrCancel(appointment)) {
    return { ok: false, reason: 'not_booked' };
  }
  return {
    ok: true,
    appointment,
    appointments: appointments.filter((entry) => entry.id !== appointmentId),
  };
}

// Move a still-booked appointment to a new date, start time
// and/or groomer (any field left out keeps its current value).
// The dog, service, add-ons and quoted snapshot do not change —
// rescheduling is a diary move, not a re-quote, so a price-list
// change since booking never reprices the owner. Every diary
// rule is re-checked against the new slot exactly as
// createAppointment checks a fresh booking: real date not in the
// past, start not already passed today, groomer qualified for
// the service, finishing by the 5pm close, no overlap for that
// groomer, and the groomer's daily minutes cap. The appointment
// itself is excluded from the overlap and cap checks, so moving
// within its own old slot (or saving without changing anything)
// is not refused for clashing with itself.
export function rescheduleAppointment(
  appointment,
  changes = {},
  existingAppointments = [],
  now = new Date(),
) {
  if (!appointment) return { ok: false, reason: 'not_found' };
  if (!canRescheduleOrCancel(appointment)) {
    return { ok: false, reason: 'not_booked' };
  }

  const date = changes.date ?? appointment.date;
  if (!isRealDate(date)) return { ok: false, reason: 'invalid_date' };
  if (date < localDateString(now)) return { ok: false, reason: 'date_in_past' };

  const groomer = getGroomer(changes.groomerId ?? appointment.groomerId);
  if (!groomer) return { ok: false, reason: 'unknown_groomer' };
  if (!groomer.skills.includes(appointment.serviceId)) {
    return { ok: false, reason: 'groomer_not_qualified' };
  }

  const start = getStartTime(changes.startTimeId ?? appointment.startTimeId);
  if (!start) return { ok: false, reason: 'unknown_start_time' };
  if (
    date === localDateString(now) &&
    now.getHours() * 60 + now.getMinutes() >= start.startMinutes
  ) {
    return { ok: false, reason: 'start_passed' };
  }

  const endMinutes = start.startMinutes + appointment.durationMinutes;
  if (endMinutes > CLOSE_MINUTES) {
    return { ok: false, reason: 'finishes_after_close' };
  }

  const others = existingAppointments.filter(
    (entry) => entry.id !== appointment.id,
  );
  const overlaps = others.some(
    (entry) =>
      entry.date === date &&
      entry.groomerId === groomer.id &&
      start.startMinutes < appointmentEndMinutes(entry) &&
      entry.startMinutes < endMinutes,
  );
  if (overlaps) return { ok: false, reason: 'groomer_busy' };

  const load = groomerDayLoad(others, date, groomer.id);
  if (appointment.durationMinutes > load.remainingMinutes) {
    return { ok: false, reason: 'groomer_day_full' };
  }

  return {
    ok: true,
    appointment: {
      ...appointment,
      date,
      groomerId: groomer.id,
      groomerName: groomer.name,
      startTimeId: start.id,
      startMinutes: start.startMinutes,
    },
  };
}

// Minutes from a date + minutes-after-midnight to `now`, positive
// when that moment has passed. Built from local parts so a
// daylight-saving change does not shift the flag by an hour.
function minutesPast(date, minutes, now) {
  const [year, month, day] = date.split('-').map(Number);
  const moment = new Date(year, month - 1, day, 0, minutes);
  return Math.floor((now - moment) / 60000);
}

// Attention flags for one appointment at `now` (injectable for
// tests). Two dogs need the counter, not just the board:
// - start_passed: still booked but the start time has gone by
//   without check-in — the owner may be running late or may have
//   forgotten, and the groomer's slot is sitting idle.
// - ready_not_collected: marked ready and the expected finish
//   time has passed without collection, so the dog is waiting in
//   a crate and the owner may need a call. A dog readied early,
//   before its expected finish, is not flagged yet — the owner
//   was told the later time. There is no ready-at timestamp, so
//   the expected finish is the honest clock available.
// Flags are derived from the clock, never stored: an appointment
// flagged at 9:20 stops being flagged the moment it is checked
// in, with nothing to clear by hand.
export function attentionFlags(appointment, now = new Date()) {
  if (!appointment || !isRealDate(appointment.date ?? '')) return [];
  const flags = [];
  if (appointment.status === 'booked') {
    const minutesLate = minutesPast(
      appointment.date,
      appointment.startMinutes,
      now,
    );
    if (minutesLate > 0) flags.push({ kind: 'start_passed', minutesLate });
  }
  if (appointment.status === 'ready') {
    const minutesWaiting = minutesPast(
      appointment.date,
      appointmentEndMinutes(appointment),
      now,
    );
    if (minutesWaiting > 0) {
      flags.push({ kind: 'ready_not_collected', minutesWaiting });
    }
  }
  return flags;
}

// Every appointment needing attention at `now`, earliest first
// (date, then start time, then dog name — the board's order), so
// the counter works the oldest problem first.
export function attentionAppointments(appointments, now = new Date()) {
  return appointments
    .map((appointment) => ({
      appointment,
      flags: attentionFlags(appointment, now),
    }))
    .filter((entry) => entry.flags.length > 0)
    .sort(
      (a, b) =>
        a.appointment.date.localeCompare(b.appointment.date) ||
        a.appointment.startMinutes - b.appointment.startMinutes ||
        a.appointment.dogName.localeCompare(b.appointment.dogName),
    );
}

// --- Day 4: demo seed appointments, and board filters / search ---

function dateOffsetString(now, offsetDays) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  date.setDate(date.getDate() + offsetDays);
  return localDateString(date);
}

// Demo appointments for a first visit, so the board shows every
// stage instead of five empty columns. They are built through
// createAppointment itself (validated as if booked at 7am today,
// before the first start time), so a demo dog is only ever a
// booking the normal rules would accept — qualified groomer, no
// overlap, inside the daily minutes cap, prices snapshotted the
// same way — and then moved to its demo status. Dates are
// relative to `now` (today, plus two booked for tomorrow), so
// the seed stays plausible whenever it is loaded; a fixed date
// would go stale the day after it was written. Ids are fixed
// demo-* ids and every seed appointment carries `demo: true`,
// which is how the screen labels them, how clearing finds them,
// and how the day summary can split demo takings from real ones.
// The screen loads these only when nothing has ever been stored
// (see hasStoredAppointments in storage.js), so a real board —
// even an empty one the counter cleared — is never overwritten
// or re-seeded.
export function demoSeedAppointments(now = new Date()) {
  const today = dateOffsetString(now, 0);
  const tomorrow = dateOffsetString(now, 1);
  const bookedAt = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    7,
    0,
  );
  const seed = [
    {
      id: 'demo-1',
      ownerName: 'Mia Chen',
      dogName: 'Biscuit',
      dogSize: 'medium',
      serviceId: 'full-groom',
      addOnIds: ['teeth-clean'],
      groomerId: 'jess',
      date: today,
      startTimeId: 'start-0800',
      notes: 'Demo appointment.',
      status: 'collected',
    },
    {
      id: 'demo-2',
      ownerName: 'Jack Thompson',
      dogName: 'Pepper',
      dogSize: 'small',
      serviceId: 'bath-brush',
      addOnIds: ['nail-trim-addon'],
      groomerId: 'priya',
      date: today,
      startTimeId: 'start-0800',
      notes: 'Demo appointment.',
      status: 'ready',
    },
    {
      id: 'demo-3',
      ownerName: 'Sam Okafor',
      dogName: 'Rocky',
      dogSize: 'large',
      serviceId: 'deshed',
      addOnIds: [],
      groomerId: 'tom',
      date: today,
      startTimeId: 'start-0900',
      notes: 'Demo appointment. Double coat, blows out everywhere.',
      status: 'grooming',
    },
    {
      id: 'demo-4',
      ownerName: 'Ella Murphy',
      dogName: 'Noodle',
      dogSize: 'medium',
      serviceId: 'puppy-intro',
      puppyAgeMonths: 4,
      addOnIds: ['teeth-clean'],
      groomerId: 'priya',
      date: today,
      startTimeId: 'start-1030',
      notes: 'Demo appointment. First groom, take it gently.',
      status: 'checked-in',
    },
    {
      id: 'demo-5',
      ownerName: 'Liam Doyle',
      dogName: 'Miso',
      dogSize: 'small',
      serviceId: 'nail-trim',
      addOnIds: [],
      groomerId: 'jess',
      date: today,
      startTimeId: 'start-1330',
      notes: 'Demo appointment.',
      status: 'booked',
    },
    {
      id: 'demo-6',
      ownerName: 'Priya Nair',
      dogName: 'Ziggy',
      dogSize: 'large',
      serviceId: 'full-groom',
      addOnIds: ['de-matting'],
      groomerId: 'priya',
      date: tomorrow,
      startTimeId: 'start-0900',
      notes: 'Demo appointment. Matting behind the ears.',
      status: 'booked',
    },
    {
      id: 'demo-7',
      ownerName: 'Sarah Wilson',
      dogName: 'Bear',
      dogSize: 'xlarge',
      serviceId: 'bath-brush',
      addOnIds: ['flea-bath'],
      groomerId: 'tom',
      date: tomorrow,
      startTimeId: 'start-1200',
      notes: 'Demo appointment.',
      status: 'booked',
    },
  ];
  const appointments = [];
  for (const entry of seed) {
    const { status, ...input } = entry;
    const result = createAppointment(input, appointments, bookedAt);
    // The seed above is fixed and checked by tests; a refusal
    // here would mean the price list changed under it, and a
    // shorter demo board beats a broken one.
    if (result.ok) {
      appointments.push({ ...result.appointment, status, demo: true });
    }
  }
  return appointments;
}

export function isDemoAppointment(appointment) {
  return Boolean(appointment && appointment.demo === true);
}

// Remove only the demo appointments. Returns
// { appointments, removed } — real bookings are never touched,
// and the input array is never mutated.
export function clearDemoAppointments(appointments) {
  const remaining = appointments.filter(
    (appointment) => !isDemoAppointment(appointment),
  );
  return {
    appointments: remaining,
    removed: appointments.length - remaining.length,
  };
}

function filterText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// Board filters: status, date, groomer and a dog-or-owner search,
// combined with AND so the counter can narrow to, say, today's
// ready dogs with Priya matching "chen". An empty/'all' status or
// groomer, an empty date and a blank search each mean "no
// restriction on that field"; a status or groomer outside the
// known lists matches nothing rather than silently showing
// everything. Search is a case-insensitive substring of the dog
// name or the owner name — the two names a caller gives. Filtering
// is a view only: it never changes overlap or cap load, attention
// flags, or what is stored. Input is never mutated.
export function filterAppointments(appointments, filters = {}) {
  const status = filterText(filters?.status) || 'all';
  const date = filterText(filters?.date);
  const groomerId = filterText(filters?.groomerId) || 'all';
  const search = filterText(filters?.search).toLowerCase();
  return appointments.filter((appointment) => {
    if (status !== 'all' && appointment.status !== status) return false;
    if (date && appointment.date !== date) return false;
    if (groomerId !== 'all' && appointment.groomerId !== groomerId) {
      return false;
    }
    if (
      search &&
      !appointment.dogName.toLowerCase().includes(search) &&
      !appointment.ownerName.toLowerCase().includes(search)
    ) {
      return false;
    }
    return true;
  });
}

export function hasActiveFilters(filters = {}) {
  const status = filterText(filters?.status) || 'all';
  const groomerId = filterText(filters?.groomerId) || 'all';
  return (
    status !== 'all' ||
    groomerId !== 'all' ||
    Boolean(filterText(filters?.date)) ||
    Boolean(filterText(filters?.search))
  );
}


// --- Day 5: day summary ---

// The counter's end-of-day numbers for one date, derived from the
// appointments themselves and never stored, so the summary can
// never disagree with the board. Only appointments on `date`
// count — tomorrow's bookings are tomorrow's summary. Money
// follows the demo flag: takingsCents is collected real money
// only, with demo takings reported beside it rather than inside
// it, because a demo dog was never paid for. "Collected" is the
// board's word for the dog going home; there is no payment
// record behind it, so takings assumes a collected dog was paid
// in full at its snapshotted total. Booked value is every
// appointment that date at its snapshot, collected or not — the
// day as promised, against takings as banked. Uncollected is
// every dog that date not yet collected (booked through ready),
// with ready dogs counted separately because those are the ones
// waiting in a crate. Attention reuses day 3's clock flags for
// that date at `now`. Busiest groomer is the most booked minutes
// (not most dogs — the cap lesson again); a tie goes to the
// groomer listed first in services.js, and an empty day has no
// busiest groomer. An unknown status still counts in the total
// and uncollected, just not in countsByStatus; an unknown
// groomer counts everywhere except the groomer rows. Junk input
// summarises as an empty day rather than throwing. The input is
// never mutated, and board filters never narrow this — the
// summary is the whole day, not the current view.
export function daySummary(appointments, date, now = new Date()) {
  const day = (Array.isArray(appointments) ? appointments : []).filter(
    (appointment) => appointment && appointment.date === date,
  );
  const countsByStatus = Object.fromEntries(
    STATUS_FLOW.map((status) => [status, 0]),
  );
  for (const appointment of day) {
    if (appointment.status in countsByStatus) {
      countsByStatus[appointment.status] += 1;
    }
  }
  const groomers = GROOMERS.map((groomer) => {
    const load = groomerDayLoad(day, date, groomer.id);
    return {
      groomerId: groomer.id,
      name: groomer.name,
      count: load.count,
      bookedMinutes: load.bookedMinutes,
      maxMinutes: load.maxMinutes,
      remainingMinutes: load.remainingMinutes,
      capUsedPercent:
        load.maxMinutes > 0
          ? Math.round((load.bookedMinutes / load.maxMinutes) * 100)
          : 0,
    };
  });
  const busiestGroomer = groomers.reduce(
    (busiest, groomer) =>
      groomer.bookedMinutes > 0 &&
      (!busiest || groomer.bookedMinutes > busiest.bookedMinutes)
        ? groomer
        : busiest,
    null,
  );
  const sumCents = (list) =>
    list.reduce(
      (sum, appointment) => sum + appointmentTotalCents(appointment),
      0,
    );
  const collected = day.filter(
    (appointment) => appointment.status === 'collected',
  );
  const realCollected = collected.filter(
    (appointment) => !isDemoAppointment(appointment),
  );
  const demoCollected = collected.filter(isDemoAppointment);
  const uncollected = day.filter(
    (appointment) => appointment.status !== 'collected',
  );
  const takingsCents = sumCents(realCollected);
  const attention = attentionAppointments(day, now);
  return {
    date: typeof date === 'string' ? date : '',
    total: day.length,
    countsByStatus,
    groomers,
    busiestGroomer,
    collectedCount: collected.length,
    realCollectedCount: realCollected.length,
    demoCollectedCount: demoCollected.length,
    takingsCents,
    demoTakingsCents: sumCents(demoCollected),
    totalCollectedCents: sumCents(collected),
    gstIncludedInTakingsCents: gstIncludedCents(takingsCents),
    realBookedValueCents: sumCents(
      day.filter((appointment) => !isDemoAppointment(appointment)),
    ),
    demoBookedValueCents: sumCents(day.filter(isDemoAppointment)),
    uncollectedCount: uncollected.length,
    uncollectedRealValueCents: sumCents(
      uncollected.filter(
        (appointment) => !isDemoAppointment(appointment),
      ),
    ),
    uncollectedDemoValueCents: sumCents(
      uncollected.filter(isDemoAppointment),
    ),
    readyNotCollectedCount: countsByStatus.ready,
    attentionCount: attention.length,
    attentionDogNames: attention.map(
      (entry) => entry.appointment.dogName,
    ),
  };
}
