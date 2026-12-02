// stylists.test.js — run: node --test src/projects/00-SmallProject/SalonBooking/stylists.test.js
// Dates used below: 2026-12-02 is a Wednesday, 2026-12-03 a Thursday,
// 2026-12-06 a Sunday, 2026-12-07 a Monday. Zoe is off Wednesdays,
// Mia is off Sundays, Ava is off Mondays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STYLIST, getStylist, isStylistOff, stylistsForService } from './stylists.js';
import { availableSlots } from './slots.js';

test('each stylist offers two services — and only those two', () => {
  assert.deepEqual(getStylist('mia').services, ['haircut', 'colour']);
  assert.deepEqual(getStylist('ava').services, ['haircut', 'consult']);
  assert.deepEqual(getStylist('zoe').services, ['colour', 'consult']);
});

test('an unknown stylist is null', () => {
  assert.equal(getStylist('sam'), null);
  assert.equal(STYLIST.length, 3);
});

test('days off: Zoe is off Wednesdays, Mia is off Sundays, Ava is off Mondays', () => {
  assert.equal(isStylistOff(getStylist('zoe'), '2026-12-02'), true); // Wednesday
  assert.equal(isStylistOff(getStylist('zoe'), '2026-12-03'), false);
  assert.equal(isStylistOff(getStylist('mia'), '2026-12-06'), true); // Sunday
  assert.equal(isStylistOff(getStylist('mia'), '2026-12-02'), false);
  assert.equal(isStylistOff(getStylist('ava'), '2026-12-07'), true); // Monday
});

test('stylistsForService filters by service and by day off', () => {
  // Wednesday: Zoe is off, so colour has only Mia and consult has only Ava.
  assert.deepEqual(stylistsForService('colour', '2026-12-02').map((item) => item.id), ['mia']);
  assert.deepEqual(stylistsForService('consult', '2026-12-02').map((item) => item.id), ['ava']);
  assert.deepEqual(stylistsForService('haircut', '2026-12-02').map((item) => item.id), ['mia', 'ava']);
  // Thursday: everyone is in, so colour has Mia and Zoe.
  assert.deepEqual(stylistsForService('colour', '2026-12-03').map((item) => item.id), ['mia', 'zoe']);
});

test('an off stylist has no slots', () => {
  assert.deepEqual(availableSlots('colour', '2026-12-02', [], 'zoe'), []);
  assert.deepEqual(availableSlots('haircut', '2026-12-06', [], 'mia'), []);
});

test('the same slot can be free for one stylist and taken for another', () => {
  const bookings = [{ id: 1, serviceId: 'haircut', date: '2026-12-02', time: '10:00', stylistId: 'mia', customerName: 'A', phone: '0400 000 000' }];
  assert.ok(!availableSlots('haircut', '2026-12-02', bookings, 'mia').includes('10:00'));
  assert.ok(availableSlots('haircut', '2026-12-02', bookings, 'ava').includes('10:00'));
});

test('a booking made before stylists existed blocks every stylist', () => {
  // Bookings from commits 1–2 have no stylistId. They must keep
  // blocking the slot for everyone — otherwise a slot the screen
  // shows as free could already be taken.
  const bookings = [{ id: 1, serviceId: 'haircut', date: '2026-12-02', time: '10:00', customerName: 'A', phone: '0400 000 000' }];
  assert.ok(!availableSlots('haircut', '2026-12-02', bookings, 'mia').includes('10:00'));
  assert.ok(!availableSlots('haircut', '2026-12-02', bookings, 'ava').includes('10:00'));
});

test('without a stylist, the old rule still applies — any booking blocks the slot', () => {
  const bookings = [{ id: 1, serviceId: 'haircut', date: '2026-12-02', time: '10:00', stylistId: 'mia', customerName: 'A', phone: '0400 000 000' }];
  assert.ok(!availableSlots('haircut', '2026-12-02', bookings).includes('10:00'));
});
