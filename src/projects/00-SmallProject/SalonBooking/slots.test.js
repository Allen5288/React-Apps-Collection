// slots.test.js — run: node --test src/projects/00-SmallProject/SalonBooking/slots.test.js
// (from the repo root; the files use ES modules, so the .js files
// are imported directly.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { slotsForService, availableSlots, OPEN_HOURS } from './slots.js';

test('colour cannot start after 15:00 — it would run past 17:00 closing', () => {
  assert.deepEqual(slotsForService('colour'), ['09:00', '10:00', '11:00', '13:00', '14:00', '15:00']);
});

test('haircut can start at 16:00 and finish 16:45', () => {
  assert.ok(slotsForService('haircut').includes('16:00'));
});

test('consult (30 min) can start at 16:00', () => {
  assert.ok(slotsForService('consult').includes('16:00'));
});

test('12:00 is never a start time — lunch break', () => {
  assert.ok(!OPEN_HOURS.includes('12:00'));
});

test('unknown service has no slots', () => {
  assert.deepEqual(slotsForService('massage'), []);
});

test('a booked slot is no longer available, other slots are', () => {
  const bookings = [{ id: 1, serviceId: 'haircut', date: '2026-12-02', time: '10:00' }];
  const slots = availableSlots('haircut', '2026-12-02', bookings);
  assert.ok(!slots.includes('10:00'));
  assert.ok(slots.includes('09:00'));
});

test('a booking on another date does not block the slot', () => {
  const bookings = [{ id: 1, serviceId: 'haircut', date: '2026-12-03', time: '10:00' }];
  assert.ok(availableSlots('haircut', '2026-12-02', bookings).includes('10:00'));
});

test('a booking for another service does not block the slot', () => {
  const bookings = [{ id: 1, serviceId: 'colour', date: '2026-12-02', time: '10:00' }];
  assert.ok(availableSlots('haircut', '2026-12-02', bookings).includes('10:00'));
});
