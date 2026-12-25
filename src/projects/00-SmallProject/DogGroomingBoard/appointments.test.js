// appointments.test.js — node --test tests for the booking rules.
// Run from this folder: node --test appointments.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceAppointment,
  appointmentEndMinutes,
  appointmentTotalCents,
  boardGroups,
  canAdvance,
  createAppointment,
  formatDuration,
  groomerDayLoad,
  gstIncludedCents,
  minutesLabel,
  quoteAppointment,
  STATUS_FLOW,
} from './appointments.js';

// Fixed "now": Saturday 26 Dec 2026, 7:00am local — before the
// first start time, so same-day bookings are open.
const NOW = new Date(2026, 11, 26, 7, 0);
const TODAY = '2026-12-26';
const MONDAY = '2026-12-28';

function validInput(overrides = {}) {
  return {
    ownerName: 'Sam',
    dogName: 'Biscuit',
    dogSize: 'medium',
    serviceId: 'full-groom',
    addOnIds: [],
    groomerId: 'jess',
    date: MONDAY,
    startTimeId: 'start-0900',
    ...overrides,
  };
}

function book(overrides = {}, existing = []) {
  const result = createAppointment(validInput(overrides), existing, NOW);
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.appointment;
}

test('quote scales price by size, rounded to the nearest $5, and stretches duration', () => {
  // Medium full groom: $85 x 125% = $106.25, quoted as $105.
  const medium = quoteAppointment({
    serviceId: 'full-groom',
    dogSize: 'medium',
  });
  assert.equal(medium.servicePriceCents, 10500);
  assert.equal(medium.durationMinutes, 120);

  // Large bath: $45 x 150% = $67.50, quoted as $70.
  const large = quoteAppointment({ serviceId: 'bath-brush', dogSize: 'large' });
  assert.equal(large.servicePriceCents, 7000);
  assert.equal(large.durationMinutes, 75);

  // Extra-large de-shed: $70 x 180% = $126, quoted as $125.
  const xlarge = quoteAppointment({ serviceId: 'deshed', dogSize: 'xlarge' });
  assert.equal(xlarge.servicePriceCents, 12500);
  assert.equal(xlarge.durationMinutes, 120);
});

test('quote adds flat add-ons and flags ones the service already includes', () => {
  const quote = quoteAppointment({
    serviceId: 'bath-brush',
    dogSize: 'small',
    addOnIds: ['nail-trim-addon', 'teeth-clean', 'teeth-clean'],
  });
  assert.equal(quote.totalCents, 4500 + 1500 + 1500);
  assert.equal(quote.durationMinutes, 45 + 10 + 10);
  assert.deepEqual(quote.includedAddOnIds, []);

  const included = quoteAppointment({
    serviceId: 'full-groom',
    dogSize: 'small',
    addOnIds: ['nail-trim-addon'],
  });
  assert.deepEqual(included.includedAddOnIds, ['nail-trim-addon']);
});

test('a standalone nail trim costs and takes the same for every size', () => {
  const quote = quoteAppointment({
    serviceId: 'nail-trim',
    dogSize: 'xlarge',
  });
  assert.equal(quote.servicePriceCents, 2000);
  assert.equal(quote.durationMinutes, 15);
});

test('quote returns null for unknown service, size or add-on', () => {
  assert.equal(quoteAppointment({ serviceId: 'spa', dogSize: 'small' }), null);
  assert.equal(
    quoteAppointment({ serviceId: 'bath-brush', dogSize: 'huge' }),
    null,
  );
  assert.equal(
    quoteAppointment({
      serviceId: 'bath-brush',
      dogSize: 'small',
      addOnIds: ['massage'],
    }),
    null,
  );
});

test('a valid booking snapshots names and prices and starts as booked', () => {
  const appointment = book({ addOnIds: ['teeth-clean'], notes: ' Nervous ' });
  assert.equal(appointment.status, 'booked');
  assert.equal(appointment.serviceName, 'Full Groom');
  assert.equal(appointment.servicePriceCents, 10500);
  assert.deepEqual(appointment.addOns, [
    {
      addOnId: 'teeth-clean',
      name: 'Teeth Clean',
      priceCents: 1500,
      minutes: 10,
    },
  ]);
  assert.equal(appointmentTotalCents(appointment), 12000);
  assert.equal(appointment.durationMinutes, 130);
  assert.equal(appointmentEndMinutes(appointment), 9 * 60 + 130);
  assert.equal(appointment.notes, 'Nervous');
  assert.equal(appointment.puppyAgeMonths, null);
});

test('GST component is one eleventh of the inclusive total', () => {
  assert.equal(gstIncludedCents(11000), 1000);
  assert.equal(gstIncludedCents(12000), 1091);
  assert.equal(gstIncludedCents(0), 0);
});

test('missing owner or dog, bad dates and past dates are refused by name', () => {
  const cases = [
    [{ ownerName: '  ' }, 'missing_owner'],
    [{ dogName: '' }, 'missing_dog'],
    [{ date: '28/12/2026' }, 'invalid_date'],
    [{ date: '2027-02-31' }, 'invalid_date'],
    [{ date: '2026-12-25' }, 'date_in_past'],
    [{ serviceId: 'spa' }, 'unknown_service'],
    [{ dogSize: 'huge' }, 'unknown_size'],
    [{ addOnIds: ['massage'] }, 'unknown_addon'],
    [{ groomerId: 'nobody' }, 'unknown_groomer'],
    [{ startTimeId: 'start-0700' }, 'unknown_start_time'],
  ];
  for (const [overrides, reason] of cases) {
    const result = createAppointment(validInput(overrides), [], NOW);
    assert.deepEqual(result, { ok: false, reason }, JSON.stringify(overrides));
  }
});

test('an add-on the service already includes is refused, not charged twice', () => {
  const result = createAppointment(
    validInput({ addOnIds: ['nail-trim-addon'] }),
    [],
    NOW,
  );
  assert.deepEqual(result, { ok: false, reason: 'addon_included' });
});

test('puppy intro needs an age of 3 to 6 months', () => {
  const puppy = { serviceId: 'puppy-intro', dogSize: 'small' };
  assert.equal(
    createAppointment(validInput(puppy), [], NOW).reason,
    'missing_puppy_age',
  );
  assert.equal(
    createAppointment(validInput({ ...puppy, puppyAgeMonths: 2 }), [], NOW)
      .reason,
    'puppy_too_young',
  );
  assert.equal(
    createAppointment(validInput({ ...puppy, puppyAgeMonths: 9 }), [], NOW)
      .reason,
    'puppy_too_old',
  );
  const appointment = book({ ...puppy, puppyAgeMonths: 4 });
  assert.equal(appointment.puppyAgeMonths, 4);
});

test('a groomer cannot be booked for a service they do not do', () => {
  // Tom does not do full grooms; Priya does not do de-sheds.
  assert.equal(
    createAppointment(validInput({ groomerId: 'tom' }), [], NOW).reason,
    'groomer_not_qualified',
  );
  assert.equal(
    createAppointment(
      validInput({ serviceId: 'deshed', groomerId: 'priya' }),
      [],
      NOW,
    ).reason,
    'groomer_not_qualified',
  );
});

test('a start time that has passed today is refused; a later one today is fine', () => {
  const lateMorning = new Date(2026, 11, 26, 10, 0);
  const passed = createAppointment(
    validInput({ date: TODAY, startTimeId: 'start-0900' }),
    [],
    lateMorning,
  );
  assert.deepEqual(passed, { ok: false, reason: 'start_passed' });

  const later = createAppointment(
    validInput({ date: TODAY, startTimeId: 'start-1200' }),
    [],
    lateMorning,
  );
  assert.equal(later.ok, true);
});

test('nothing may run past the 5pm close, but finishing on close is fine', () => {
  // Extra-large full groom is 150 minutes: 3pm start ends 5:30pm.
  const tooLate = createAppointment(
    validInput({ dogSize: 'xlarge', startTimeId: 'start-1500' }),
    [],
    NOW,
  );
  assert.deepEqual(tooLate, { ok: false, reason: 'finishes_after_close' });

  // Medium full groom is 120 minutes: 3pm start ends exactly 5pm.
  const onClose = book({ startTimeId: 'start-1500' });
  assert.equal(appointmentEndMinutes(onClose), 17 * 60);
});

test('one groomer grooms one dog at a time, back-to-back is fine', () => {
  const first = book({ dogSize: 'large' }); // 9:00 + 135m, ends 11:15am
  const overlapping = createAppointment(
    validInput({
      dogName: 'Pepper',
      serviceId: 'bath-brush',
      startTimeId: 'start-1030',
    }),
    [first],
    NOW,
  );
  assert.deepEqual(overlapping, { ok: false, reason: 'groomer_busy' });

  // A different groomer at the same time is fine.
  const otherGroomer = book(
    { dogName: 'Pepper', groomerId: 'priya', startTimeId: 'start-1030' },
    [first],
  );
  assert.equal(otherGroomer.groomerId, 'priya');

  // Starting exactly when the previous dog finishes is fine, and
  // a collected dog still holds its time.
  const collected = {
    ...first,
    status: 'collected',
    startMinutes: 9 * 60,
    durationMinutes: 90,
  };
  const backToBack = book({ startTimeId: 'start-1030' }, [collected]);
  assert.equal(backToBack.startMinutes, 10 * 60 + 30);
  const intoCollected = createAppointment(
    validInput({ startTimeId: 'start-0900' }),
    [collected],
    NOW,
  );
  assert.equal(intoCollected.reason, 'groomer_busy');
});

test('the daily cap counts grooming minutes, not dog count', () => {
  // Tom is part-time: 240 minutes a day. 180 already booked
  // leaves 60, so a 75-minute de-shed does not fit...
  const busyMorning = {
    id: 'existing-1',
    groomerId: 'tom',
    date: MONDAY,
    startMinutes: 8 * 60,
    durationMinutes: 180,
    status: 'booked',
  };
  const tooMuch = createAppointment(
    validInput({
      serviceId: 'deshed',
      dogSize: 'small',
      groomerId: 'tom',
      startTimeId: 'start-1500',
    }),
    [busyMorning],
    NOW,
  );
  assert.deepEqual(tooMuch, { ok: false, reason: 'groomer_day_full' });

  // ...but a 15-minute nail trim still does.
  const fits = book(
    {
      serviceId: 'nail-trim',
      dogSize: 'large',
      groomerId: 'tom',
      startTimeId: 'start-1500',
    },
    [busyMorning],
  );
  assert.equal(fits.durationMinutes, 15);

  assert.deepEqual(groomerDayLoad([busyMorning], MONDAY, 'tom'), {
    count: 1,
    bookedMinutes: 180,
    maxMinutes: 240,
    remainingMinutes: 60,
  });
  assert.deepEqual(groomerDayLoad([busyMorning], MONDAY, 'nobody'), {
    count: 0,
    bookedMinutes: 0,
    maxMinutes: 0,
    remainingMinutes: 0,
  });
});

test('advance moves one step at a time and refuses at collected', () => {
  let appointment = book();
  for (const expected of STATUS_FLOW.slice(1)) {
    assert.equal(canAdvance(appointment), true);
    const result = advanceAppointment(appointment);
    assert.equal(result.ok, true);
    assert.equal(result.appointment.status, expected);
    assert.notEqual(result.appointment, appointment);
    appointment = result.appointment;
  }
  assert.equal(canAdvance(appointment), false);
  assert.deepEqual(advanceAppointment(appointment), {
    ok: false,
    reason: 'already_collected',
  });
});

test('board groups by stage, earliest first, keeping empty stages', () => {
  const late = book({ dogName: 'Ziggy', startTimeId: 'start-1200' });
  const early = book(
    { dogName: 'Archie', startTimeId: 'start-0800' },
    [late],
  );
  const grooming = { ...book({ dogName: 'Milo', groomerId: 'priya' }), status: 'grooming' };
  const input = [late, grooming, early];
  const groups = boardGroups(input);

  assert.deepEqual(
    groups.map((group) => group.status),
    STATUS_FLOW,
  );
  assert.deepEqual(
    groups[0].appointments.map((appointment) => appointment.dogName),
    ['Archie', 'Ziggy'],
  );
  assert.deepEqual(
    groups[2].appointments.map((appointment) => appointment.dogName),
    ['Milo'],
  );
  assert.equal(groups[4].appointments.length, 0);
  // Input order is untouched.
  assert.deepEqual(
    input.map((appointment) => appointment.dogName),
    ['Ziggy', 'Milo', 'Archie'],
  );
});

test('duration and clock labels read the way the counter says them', () => {
  assert.equal(formatDuration(15), '15m');
  assert.equal(formatDuration(120), '2h');
  assert.equal(formatDuration(135), '2h 15m');
  assert.equal(minutesLabel(8 * 60), '8:00am');
  assert.equal(minutesLabel(12 * 60), '12:00pm');
  assert.equal(minutesLabel(17 * 60), '5:00pm');
});
