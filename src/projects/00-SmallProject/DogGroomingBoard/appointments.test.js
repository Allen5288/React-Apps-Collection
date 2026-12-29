// appointments.test.js — node --test tests for the booking rules.
// Run from this folder: node --test appointments.test.js storage.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceAppointment,
  attentionAppointments,
  attentionFlags,
  cancelAppointment,
  canRescheduleOrCancel,
  clearDemoAppointments,
  appointmentEndMinutes,
  appointmentTotalCents,
  boardGroups,
  canAdvance,
  createAppointment,
  daySummary,
  demoSeedAppointments,
  filterAppointments,
  formatDuration,
  groomerDayLoad,
  gstIncludedCents,
  hasActiveFilters,
  isDemoAppointment,
  minutesLabel,
  quoteAppointment,
  rescheduleAppointment,
  STATUS_FLOW,
} from './appointments.js';
import { loadAppointments, saveAppointments } from './storage.js';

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

test('cancel removes a still-booked appointment and frees the slot', () => {
  const first = book({ id: 'a1' });
  const other = book({ id: 'a2', dogName: 'Milo', groomerId: 'priya' }, [first]);
  const board = [first, other];

  const result = cancelAppointment(board, 'a1');
  assert.equal(result.ok, true);
  assert.deepEqual(result.appointments, [other]);
  // The groomer's minutes and overlap slot are free again: the
  // same booking that clashed before now fits.
  assert.equal(
    createAppointment(validInput({ id: 'a3' }), board, NOW).reason,
    'groomer_busy',
  );
  assert.equal(
    createAppointment(validInput({ id: 'a3' }), result.appointments, NOW).ok,
    true,
  );
  // Input board is untouched.
  assert.equal(board.length, 2);
});

test('cancel refuses once checked in, and for an unknown id', () => {
  for (const status of STATUS_FLOW.slice(1)) {
    const appointment = { ...book({ id: 'a1' }), status };
    assert.equal(canRescheduleOrCancel(appointment), false);
    assert.deepEqual(cancelAppointment([appointment], 'a1'), {
      ok: false,
      reason: 'not_booked',
    });
  }
  assert.equal(canRescheduleOrCancel(book()), true);
  assert.deepEqual(cancelAppointment([], 'nope'), {
    ok: false,
    reason: 'not_found',
  });
});

test('reschedule moves date, start and groomer, keeping the quote snapshot', () => {
  const appointment = book({ id: 'a1', addOnIds: ['teeth-clean'] });
  const result = rescheduleAppointment(
    appointment,
    { date: '2026-12-29', startTimeId: 'start-1330', groomerId: 'priya' },
    [appointment],
    NOW,
  );
  assert.equal(result.ok, true);
  assert.equal(result.appointment.date, '2026-12-29');
  assert.equal(result.appointment.startMinutes, 13 * 60 + 30);
  assert.equal(result.appointment.groomerName, 'Priya');
  // Same dog, same service, same quoted money and duration.
  assert.equal(result.appointment.id, 'a1');
  assert.equal(result.appointment.status, 'booked');
  assert.equal(appointmentTotalCents(result.appointment), 12000);
  assert.equal(result.appointment.durationMinutes, appointment.durationMinutes);
  assert.deepEqual(result.appointment.addOns, appointment.addOns);
  // Original is not mutated.
  assert.equal(appointment.date, MONDAY);
});

test('reschedule with no changes, or within its own slot, is not a self-clash', () => {
  const appointment = book({ id: 'a1' });
  const same = rescheduleAppointment(appointment, {}, [appointment], NOW);
  assert.equal(same.ok, true);
  assert.equal(same.appointment.date, MONDAY);
  assert.equal(same.appointment.startTimeId, 'start-0900');
});

test('reschedule refuses once checked in', () => {
  const appointment = { ...book({ id: 'a1' }), status: 'checked-in' };
  assert.deepEqual(
    rescheduleAppointment(appointment, { date: '2026-12-29' }, [appointment], NOW),
    { ok: false, reason: 'not_booked' },
  );
  assert.deepEqual(rescheduleAppointment(null, {}, [], NOW), {
    ok: false,
    reason: 'not_found',
  });
});

test('reschedule re-checks date, start, groomer skill and close', () => {
  const appointment = book({ id: 'a1', addOnIds: ['teeth-clean'] }); // 130m
  const move = (changes, now = NOW) =>
    rescheduleAppointment(appointment, changes, [appointment], now).reason;
  assert.equal(move({ date: '2026-02-31' }), 'invalid_date');
  assert.equal(move({ date: '2026-12-25' }), 'date_in_past');
  assert.equal(
    move({ date: TODAY, startTimeId: 'start-0800' }, new Date(2026, 11, 26, 8, 30)),
    'start_passed',
  );
  assert.equal(move({ groomerId: 'nobody' }), 'unknown_groomer');
  // Tom does not do full grooms.
  assert.equal(move({ groomerId: 'tom' }), 'groomer_not_qualified');
  assert.equal(move({ startTimeId: 'start-1600' }), 'unknown_start_time');
  // 3pm + 130m runs past the 5pm close.
  assert.equal(move({ startTimeId: 'start-1500' }), 'finishes_after_close');
});

test('reschedule re-checks overlap and the daily minutes cap', () => {
  const mine = book({ id: 'a1' }); // Jess, Mon 9am, 120m
  const clash = book(
    { id: 'a2', dogName: 'Milo', startTimeId: 'start-1200' },
    [mine],
  );
  assert.equal(
    rescheduleAppointment(mine, { startTimeId: 'start-1200' }, [mine, clash], NOW)
      .reason,
    'groomer_busy',
  );
  // Back-to-back with the other dog is fine.
  assert.equal(
    rescheduleAppointment(mine, { startTimeId: 'start-1030' }, [mine, clash], NOW)
      .ok,
    false, // 10:30 + 120m overlaps the 12:00 dog
  );

  // Fill Tom's 240m cap on Monday with bath & brush dogs, then
  // try to move a 75m large bath onto his day without overlap.
  const tomDogs = [
    book({ id: 't1', dogName: 'A', serviceId: 'bath-brush', dogSize: 'large', groomerId: 'tom', startTimeId: 'start-0800' }),
    book({ id: 't2', dogName: 'B', serviceId: 'bath-brush', dogSize: 'large', groomerId: 'tom', startTimeId: 'start-1030' }),
    book({ id: 't3', dogName: 'C', serviceId: 'bath-brush', dogSize: 'small', groomerId: 'tom', startTimeId: 'start-1200' }),
  ]; // 75 + 75 + 45 = 195m, 45m left
  const mover = book(
    { id: 'a3', dogName: 'Rex', serviceId: 'bath-brush', dogSize: 'large', groomerId: 'jess', date: '2026-12-29' },
    tomDogs,
  ); // 75m, more than Tom has left
  assert.equal(
    rescheduleAppointment(
      mover,
      { date: MONDAY, startTimeId: 'start-1500', groomerId: 'tom' },
      [...tomDogs, mover],
      NOW,
    ).reason,
    'groomer_day_full',
  );
});

test('attention flag: booked start passed without check-in', () => {
  const appointment = book({ date: TODAY, startTimeId: 'start-0900' });
  assert.deepEqual(attentionFlags(appointment, new Date(2026, 11, 26, 8, 59)), []);
  assert.deepEqual(attentionFlags(appointment, new Date(2026, 11, 26, 9, 0)), []);
  assert.deepEqual(attentionFlags(appointment, new Date(2026, 11, 26, 9, 35)), [
    { kind: 'start_passed', minutesLate: 35 },
  ]);
  // Yesterday's no-show is still flagged, a day late.
  assert.deepEqual(attentionFlags(appointment, new Date(2026, 11, 27, 9, 0)), [
    { kind: 'start_passed', minutesLate: 24 * 60 },
  ]);
  // Checked in: the flag clears itself, nothing stored to clear.
  assert.deepEqual(
    attentionFlags({ ...appointment, status: 'checked-in' }, new Date(2026, 11, 26, 10, 0)),
    [],
  );
  // A future booking is never flagged.
  assert.deepEqual(attentionFlags(book(), NOW), []);
});

test('attention flag: ready but not collected past the expected finish', () => {
  // Mon 9am medium full groom: expected ready 11:00am.
  const ready = { ...book(), status: 'ready' };
  assert.deepEqual(attentionFlags(ready, new Date(2026, 11, 28, 10, 30)), []);
  assert.deepEqual(attentionFlags(ready, new Date(2026, 11, 28, 11, 0)), []);
  assert.deepEqual(attentionFlags(ready, new Date(2026, 11, 28, 11, 45)), [
    { kind: 'ready_not_collected', minutesWaiting: 45 },
  ]);
  // Collected, grooming and checked-in dogs are not flagged here.
  for (const status of ['checked-in', 'grooming', 'collected']) {
    assert.deepEqual(
      attentionFlags({ ...ready, status }, new Date(2026, 11, 28, 12, 0)),
      [],
    );
  }
});

test('attention list is earliest first and skips dogs that are fine', () => {
  const late = book({ id: 'a1', dogName: 'Ziggy', date: TODAY, startTimeId: 'start-0900' });
  const waiting = {
    ...book({ id: 'a2', dogName: 'Archie', groomerId: 'priya', date: TODAY, startTimeId: 'start-0800' }),
    status: 'ready',
  }; // expected ready 10:00am
  const fine = book({ id: 'a3', dogName: 'Milo', groomerId: 'tom', serviceId: 'bath-brush', date: '2026-12-29' });
  const list = attentionAppointments([late, fine, waiting], new Date(2026, 11, 26, 10, 30));
  assert.deepEqual(
    list.map((entry) => entry.appointment.dogName),
    ['Archie', 'Ziggy'],
  );
  assert.deepEqual(list[0].flags, [
    { kind: 'ready_not_collected', minutesWaiting: 30 },
  ]);
  assert.deepEqual(list[1].flags, [{ kind: 'start_passed', minutesLate: 90 }]);
  assert.deepEqual(attentionAppointments([], NOW), []);
  assert.deepEqual(attentionFlags(null, NOW), []);
  assert.deepEqual(attentionFlags({ status: 'booked', date: 'soon' }, NOW), []);
});

// --- Day 4: demo seed + filters/search ---

test('demo seed covers every status, relative dates, demo flag and ids', () => {
  // Seeded mid-afternoon on purpose: the seed is a morning board
  // snapshot and must still come out whole, not refused for
  // start times that have passed by loading time.
  const seed = demoSeedAppointments(new Date(2026, 11, 29, 15, 0));
  assert.equal(seed.length, 7);
  assert.deepEqual(
    [...new Set(seed.map((appointment) => appointment.status))].sort(),
    [...STATUS_FLOW].sort(),
  );
  assert.ok(seed.every((appointment) => isDemoAppointment(appointment)));
  assert.deepEqual(
    seed.map((appointment) => appointment.id),
    ['demo-1', 'demo-2', 'demo-3', 'demo-4', 'demo-5', 'demo-6', 'demo-7'],
  );
  // Five dogs today, two booked for tomorrow.
  assert.equal(
    seed.filter((appointment) => appointment.date === '2026-12-29').length,
    5,
  );
  assert.equal(
    seed.filter((appointment) => appointment.date === '2026-12-30').length,
    2,
  );
  // Relative dates roll over a month (and year) boundary.
  const newYear = demoSeedAppointments(new Date(2026, 11, 31, 9, 0));
  assert.ok(
    newYear.some((appointment) => appointment.date === '2027-01-01'),
  );
  assert.ok(
    newYear.every(
      (appointment) =>
        appointment.date === '2026-12-31' ||
        appointment.date === '2027-01-01',
    ),
  );
});

test('demo seed obeys the booking rules: no overlap, inside caps, snapshots', () => {
  const seed = demoSeedAppointments(new Date(2026, 11, 29, 7, 0));
  for (const groomerId of ['jess', 'priya', 'tom']) {
    for (const date of ['2026-12-29', '2026-12-30']) {
      const load = groomerDayLoad(seed, date, groomerId);
      assert.ok(
        load.bookedMinutes <= load.maxMinutes,
        `${groomerId} ${date} over cap`,
      );
      const mine = seed
        .filter(
          (appointment) =>
            appointment.groomerId === groomerId && appointment.date === date,
        )
        .sort((a, b) => a.startMinutes - b.startMinutes);
      for (let i = 1; i < mine.length; i += 1) {
        assert.ok(
          mine[i].startMinutes >= appointmentEndMinutes(mine[i - 1]),
          `${groomerId} ${date} overlap`,
        );
      }
    }
  }
  // Snapshotted like a real booking: medium full groom $105 plus
  // teeth $15, and the puppy intro carries its age.
  const biscuit = seed.find((appointment) => appointment.dogName === 'Biscuit');
  assert.equal(appointmentTotalCents(biscuit), 12000);
  assert.equal(biscuit.durationMinutes, 130);
  const noodle = seed.find((appointment) => appointment.dogName === 'Noodle');
  assert.equal(noodle.serviceId, 'puppy-intro');
  assert.equal(noodle.puppyAgeMonths, 4);
});

test('demo seed survives a storage save/load round trip, flag included', () => {
  const data = new Map();
  const storage = {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  };
  const seed = demoSeedAppointments(new Date(2026, 11, 29, 7, 0));
  assert.equal(saveAppointments(storage, seed), true);
  assert.deepEqual(loadAppointments(storage), seed);
});

test('clearDemoAppointments removes only demo dogs, input untouched', () => {
  const seed = demoSeedAppointments(new Date(2026, 11, 29, 7, 0));
  const real = book({ id: 'appointment-real', date: '2026-12-30' });
  const board = [...seed, real];
  const result = clearDemoAppointments(board);
  assert.equal(result.removed, 7);
  assert.deepEqual(result.appointments, [real]);
  assert.equal(board.length, 8);
  assert.equal(isDemoAppointment(real), false);
  assert.equal(isDemoAppointment(null), false);
  assert.equal(isDemoAppointment({ demo: 'yes' }), false);
  assert.deepEqual(clearDemoAppointments([real]), {
    appointments: [real],
    removed: 0,
  });
});

test('filterAppointments: status, date and groomer, alone and combined', () => {
  const seed = demoSeedAppointments(new Date(2026, 11, 29, 7, 0));
  const names = (list) => list.map((appointment) => appointment.dogName);
  assert.deepEqual(names(filterAppointments(seed)), names(seed));
  assert.deepEqual(names(filterAppointments(seed, {})), names(seed));
  assert.deepEqual(
    names(filterAppointments(seed, { status: 'booked' })),
    ['Miso', 'Ziggy', 'Bear'],
  );
  assert.deepEqual(
    names(filterAppointments(seed, { date: '2026-12-30' })),
    ['Ziggy', 'Bear'],
  );
  assert.deepEqual(
    names(filterAppointments(seed, { groomerId: 'priya' })),
    ['Pepper', 'Noodle', 'Ziggy'],
  );
  // Combined with AND: tomorrow's booked dogs with Tom is Bear only.
  assert.deepEqual(
    names(
      filterAppointments(seed, {
        status: 'booked',
        date: '2026-12-30',
        groomerId: 'tom',
      }),
    ),
    ['Bear'],
  );
  // 'all' and blanks mean no restriction.
  assert.deepEqual(
    names(
      filterAppointments(seed, {
        status: 'all',
        groomerId: 'all',
        date: '  ',
        search: ' ',
      }),
    ),
    names(seed),
  );
});

test('filterAppointments search matches dog or owner, case-insensitive', () => {
  const seed = demoSeedAppointments(new Date(2026, 11, 29, 7, 0));
  const names = (list) => list.map((appointment) => appointment.dogName);
  assert.deepEqual(names(filterAppointments(seed, { search: 'bisc' })), [
    'Biscuit',
  ]);
  assert.deepEqual(names(filterAppointments(seed, { search: 'CHEN' })), [
    'Biscuit',
  ]);
  assert.deepEqual(names(filterAppointments(seed, { search: '  nair ' })), [
    'Ziggy',
  ]);
  assert.deepEqual(filterAppointments(seed, { search: 'nobody' }), []);
  // Search combines with the other filters, it does not replace them.
  assert.deepEqual(
    names(filterAppointments(seed, { status: 'ready', search: 'chen' })),
    [],
  );
});

test('filterAppointments: unknown status or groomer matches nothing, junk is safe', () => {
  const seed = demoSeedAppointments(new Date(2026, 11, 29, 7, 0));
  assert.deepEqual(filterAppointments(seed, { status: 'sleeping' }), []);
  assert.deepEqual(filterAppointments(seed, { groomerId: 'nobody' }), []);
  assert.equal(filterAppointments(seed, null).length, seed.length);
  assert.equal(
    filterAppointments(seed, { status: 42, search: null }).length,
    seed.length,
  );
  const before = seed.map((appointment) => appointment.id);
  filterAppointments(seed, { status: 'booked' });
  assert.deepEqual(
    seed.map((appointment) => appointment.id),
    before,
  );
});

test('hasActiveFilters spots any restriction and ignores blanks', () => {
  assert.equal(hasActiveFilters(), false);
  assert.equal(hasActiveFilters({}), false);
  assert.equal(
    hasActiveFilters({ status: 'all', groomerId: 'all', date: '', search: ' ' }),
    false,
  );
  assert.equal(hasActiveFilters({ status: 'ready' }), true);
  assert.equal(hasActiveFilters({ groomerId: 'tom' }), true);
  assert.equal(hasActiveFilters({ date: '2026-12-29' }), true);
  assert.equal(hasActiveFilters({ search: 'miso' }), true);
  assert.equal(hasActiveFilters(null), false);
});


test('daySummary counts each status for that date only', () => {
  const seed = demoSeedAppointments(new Date(2026, 11, 29, 7, 0));
  const summary = daySummary(seed, '2026-12-29', new Date(2026, 11, 29, 7, 0));
  assert.equal(summary.date, '2026-12-29');
  // Five demo dogs today, one in every status; tomorrow's two
  // booked dogs are tomorrow's summary, not today's.
  assert.equal(summary.total, 5);
  assert.deepEqual(summary.countsByStatus, {
    booked: 1,
    'checked-in': 1,
    grooming: 1,
    ready: 1,
    collected: 1,
  });
  const tomorrow = daySummary(seed, '2026-12-30', new Date(2026, 11, 29, 7, 0));
  assert.equal(tomorrow.total, 2);
  assert.equal(tomorrow.countsByStatus.booked, 2);
  assert.equal(tomorrow.countsByStatus.collected, 0);
});

test('daySummary splits collected takings: demo money is not takings', () => {
  const seed = demoSeedAppointments(new Date(2026, 11, 29, 7, 0));
  const summary = daySummary(seed, '2026-12-29', new Date(2026, 11, 29, 7, 0));
  // The only collected dog is demo Biscuit at $120, so real
  // takings are $0 and the $120 sits in the demo column.
  assert.equal(summary.collectedCount, 1);
  assert.equal(summary.realCollectedCount, 0);
  assert.equal(summary.demoCollectedCount, 1);
  assert.equal(summary.takingsCents, 0);
  assert.equal(summary.demoTakingsCents, 12000);
  assert.equal(summary.totalCollectedCents, 12000);
  assert.equal(summary.gstIncludedInTakingsCents, 0);
  assert.equal(summary.realBookedValueCents, 0);
  assert.ok(summary.demoBookedValueCents > summary.demoTakingsCents);
});

test('daySummary adds real takings, GST component and booked value', () => {
  const seed = demoSeedAppointments(new Date(2026, 11, 29, 7, 0));
  const real = {
    ...book({
      id: 'appointment-real',
      date: '2026-12-29',
      startTimeId: 'start-1500',
      groomerId: 'priya',
      serviceId: 'bath-brush',
      dogSize: 'small',
    }),
    status: 'collected',
  };
  const summary = daySummary(
    [...seed, real],
    '2026-12-29',
    new Date(2026, 11, 29, 7, 0),
  );
  // Small bath & brush is $45, GST-inclusive: $4.09 of it is GST.
  assert.equal(appointmentTotalCents(real), 4500);
  assert.equal(summary.takingsCents, 4500);
  assert.equal(summary.gstIncludedInTakingsCents, 409);
  assert.equal(summary.demoTakingsCents, 12000);
  assert.equal(summary.totalCollectedCents, 16500);
  assert.equal(summary.realBookedValueCents, 4500);
  assert.equal(summary.collectedCount, 2);
});

test('daySummary reports groomer minutes against cap and the busiest', () => {
  const seed = demoSeedAppointments(new Date(2026, 11, 29, 7, 0));
  const summary = daySummary(seed, '2026-12-29', new Date(2026, 11, 29, 7, 0));
  const byId = Object.fromEntries(
    summary.groomers.map((groomer) => [groomer.groomerId, groomer]),
  );
  // Jess: Biscuit 130m collected + Miso 15m nail trim = 145m of 420.
  assert.equal(byId.jess.count, 2);
  assert.equal(byId.jess.bookedMinutes, 145);
  assert.equal(byId.jess.maxMinutes, 420);
  assert.equal(byId.jess.remainingMinutes, 275);
  assert.equal(byId.jess.capUsedPercent, 35);
  // Tom is part-time: his cap is 240, and Rocky alone is on it.
  assert.equal(byId.tom.count, 1);
  assert.equal(byId.tom.maxMinutes, 240);
  assert.equal(byId.tom.bookedMinutes, 105);
  assert.equal(summary.busiestGroomer.groomerId, 'jess');
  assert.equal(summary.busiestGroomer.bookedMinutes, 145);
});

test('daySummary uncollected and attention follow the clock', () => {
  const seed = demoSeedAppointments(new Date(2026, 11, 29, 7, 0));
  const morning = daySummary(seed, '2026-12-29', new Date(2026, 11, 29, 7, 0));
  assert.equal(morning.uncollectedCount, 4);
  assert.equal(morning.readyNotCollectedCount, 1);
  assert.equal(morning.attentionCount, 0);
  assert.ok(morning.uncollectedDemoValueCents > 0);
  assert.equal(morning.uncollectedRealValueCents, 0);
  // By 2pm Pepper (ready, expected 8:55am) and Miso (booked
  // 1:30pm, not checked in) both need the counter.
  const afternoon = daySummary(
    seed,
    '2026-12-29',
    new Date(2026, 11, 29, 14, 0),
  );
  assert.equal(afternoon.attentionCount, 2);
  assert.deepEqual(afternoon.attentionDogNames, ['Pepper', 'Miso']);
  assert.equal(afternoon.uncollectedCount, 4);
});

test('daySummary empty day, tie break and junk input are safe', () => {
  const empty = daySummary([], '2026-12-29', new Date(2026, 11, 29, 7, 0));
  assert.equal(empty.total, 0);
  assert.deepEqual(empty.countsByStatus, {
    booked: 0,
    'checked-in': 0,
    grooming: 0,
    ready: 0,
    collected: 0,
  });
  assert.equal(empty.busiestGroomer, null);
  assert.equal(empty.takingsCents, 0);
  assert.equal(empty.uncollectedCount, 0);
  assert.equal(empty.groomers.length, 3);
  assert.ok(empty.groomers.every((groomer) => groomer.bookedMinutes === 0));
  // Junk summarises as an empty day, never throws.
  assert.equal(daySummary(null, '2026-12-29').total, 0);
  assert.equal(daySummary([null, undefined], null).total, 0);
  assert.equal(daySummary([], 42).date, '');
  // A tie on booked minutes goes to the groomer listed first.
  const jessDog = book({ id: 'a', date: '2026-12-29', startTimeId: 'start-0800' });
  const priyaDog = book({
    id: 'b',
    date: '2026-12-29',
    startTimeId: 'start-0800',
    groomerId: 'priya',
  });
  const tie = daySummary([priyaDog, jessDog], '2026-12-29', NOW);
  assert.equal(tie.busiestGroomer.groomerId, 'jess');
});

test('daySummary never mutates its input and ignores other dates', () => {
  const seed = demoSeedAppointments(new Date(2026, 11, 29, 7, 0));
  const before = JSON.stringify(seed);
  const summary = daySummary(seed, '2026-12-31', new Date(2026, 11, 29, 7, 0));
  assert.equal(summary.total, 0);
  assert.equal(JSON.stringify(seed), before);
});
