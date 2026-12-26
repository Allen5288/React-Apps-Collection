// storage.test.js — persistence rules for DogGroomingBoard.
// Run from this folder: node --test storage.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advanceAppointment, createAppointment } from './appointments.js';
import {
  STORAGE_KEY,
  hasStoredAppointments,
  loadAppointments,
  saveAppointments,
} from './storage.js';

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    data,
  };
}

function sampleAppointment(id = 'appointment-1') {
  const result = createAppointment(
    {
      id,
      ownerName: 'Sam',
      dogName: 'Biscuit',
      dogSize: 'medium',
      serviceId: 'full-groom',
      addOnIds: ['teeth-clean'],
      groomerId: 'jess',
      date: '2026-12-28',
      startTimeId: 'start-0900',
      notes: 'Nervous around dryers.',
    },
    [],
    new Date(2026, 11, 27, 6, 0),
  );
  assert.equal(result.ok, true);
  return result.appointment;
}

test('round trip: saved appointments load back unchanged, any status', () => {
  const storage = fakeStorage();
  const checkedIn = advanceAppointment(sampleAppointment()).appointment;
  assert.equal(saveAppointments(storage, [checkedIn]), true);
  assert.deepEqual(loadAppointments(storage), [checkedIn]);
  assert.equal(hasStoredAppointments(storage), true);
});

test('first visit: nothing stored loads empty and reports not stored', () => {
  const storage = fakeStorage();
  assert.deepEqual(loadAppointments(storage), []);
  assert.equal(hasStoredAppointments(storage), false);
});

test('an explicitly saved empty board is stored, not a first visit', () => {
  const storage = fakeStorage();
  assert.equal(saveAppointments(storage, []), true);
  assert.deepEqual(loadAppointments(storage), []);
  assert.equal(hasStoredAppointments(storage), true);
});

test('corrupt JSON loads empty, counts as stored, and is left untouched', () => {
  const storage = fakeStorage({ [STORAGE_KEY]: '{not json' });
  assert.deepEqual(loadAppointments(storage), []);
  assert.equal(hasStoredAppointments(storage), true);
  assert.equal(storage.data.get(STORAGE_KEY), '{not json');
});

test('non-array JSON loads empty', () => {
  for (const raw of ['{}', '"board"', '42', 'null']) {
    const storage = fakeStorage({ [STORAGE_KEY]: raw });
    assert.deepEqual(loadAppointments(storage), []);
  }
});

test('malformed appointments are dropped, good ones kept', () => {
  const good = sampleAppointment();
  const broken = [
    null,
    'appointment',
    { ...good, id: '' },
    { ...good, id: 'x1', ownerName: ' ' },
    { ...good, id: 'x2', dogName: '' },
    { ...good, id: 'x3', dogSize: 'huge' },
    { ...good, id: 'x4', serviceId: 'spa-day' },
    { ...good, id: 'x5', groomerId: 'nobody' },
    { ...good, id: 'x6', startTimeId: 'start-0700' },
    { ...good, id: 'x7', date: '2027-02-31' },
    { ...good, id: 'x8', date: '28/12/2026' },
    { ...good, id: 'x9', status: 'done' },
    { ...good, id: 'x10', serviceName: '' },
    { ...good, id: 'x11', servicePriceCents: 105.5 },
    { ...good, id: 'x12', servicePriceCents: -100 },
    { ...good, id: 'x13', groomerName: '' },
    // startMinutes disagrees with the start time it claims
    { ...good, id: 'x14', startMinutes: 480 },
    { ...good, id: 'x15', durationMinutes: 0 },
    // would run past the 5pm close
    { ...good, id: 'x16', durationMinutes: 600 },
    { ...good, id: 'x17', puppyAgeMonths: 'four' },
    { ...good, id: 'x18', notes: null },
    { ...good, id: 'x19', addOns: 'teeth-clean' },
    {
      ...good,
      id: 'x20',
      addOns: [
        { addOnId: 'teeth-clean', name: 'Teeth Clean', priceCents: 1500, minutes: 10 },
        { addOnId: 'teeth-clean', name: 'Teeth Clean', priceCents: 1500, minutes: 10 },
      ],
    },
    {
      ...good,
      id: 'x21',
      addOns: [
        { addOnId: 'teeth-clean', name: 'Teeth Clean', priceCents: -1, minutes: 10 },
      ],
    },
  ];
  const storage = fakeStorage({
    [STORAGE_KEY]: JSON.stringify([good, ...broken]),
  });
  assert.deepEqual(loadAppointments(storage), [good]);
});

test('duplicate ids keep the first appointment only', () => {
  const first = sampleAppointment('same-id');
  const second = { ...sampleAppointment('same-id'), dogName: 'Other' };
  const storage = fakeStorage({
    [STORAGE_KEY]: JSON.stringify([first, second]),
  });
  assert.deepEqual(loadAppointments(storage), [first]);
});

test('a failed save returns false instead of throwing', () => {
  const full = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  assert.equal(saveAppointments(full, [sampleAppointment()]), false);
});

test('unreadable storage loads empty and counts as stored', () => {
  const blocked = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {},
  };
  assert.deepEqual(loadAppointments(blocked), []);
  assert.equal(hasStoredAppointments(blocked), true);
});

test('no storage object at all is safe', () => {
  assert.deepEqual(loadAppointments(null), []);
  assert.equal(saveAppointments(null, []), false);
  assert.equal(hasStoredAppointments(null), true);
});
