// booking.test.js — run: node --test src/projects/00-SmallProject/SalonBooking/booking.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBooking, createBooking, cancelBooking } from './booking.js';

const EMPTY = [];

test('a valid booking is created with id 1', () => {
  const result = createBooking(
    { serviceId: 'haircut', date: '2026-12-02', time: '10:00', customerName: 'Norah', phone: '0490 659 162' },
    EMPTY,
  );
  assert.equal(result.ok, true);
  assert.equal(result.booking.id, 1);
  assert.equal(result.bookings.length, 1);
});

test('an unknown service is rejected', () => {
  const result = validateBooking(
    { serviceId: 'massage', date: '2026-12-02', time: '10:00', customerName: 'Norah', phone: '0490 659 162' },
    EMPTY,
  );
  assert.deepEqual(result, { ok: false, reason: 'unknown-service' });
});

test('a bad date is rejected', () => {
  const result = validateBooking(
    { serviceId: 'haircut', date: 'not-a-date', time: '10:00', customerName: 'Norah', phone: '0490 659 162' },
    EMPTY,
  );
  assert.equal(result.reason, 'invalid-date');
});

test('a colour at 16:00 is rejected — it would run past closing', () => {
  const result = validateBooking(
    { serviceId: 'colour', date: '2026-12-02', time: '16:00', customerName: 'Norah', phone: '0490 659 162' },
    EMPTY,
  );
  assert.equal(result.reason, 'slot-unavailable');
});

test('a taken slot is rejected', () => {
  const bookings = [{ id: 1, serviceId: 'haircut', date: '2026-12-02', time: '10:00', customerName: 'A', phone: '0400 000 000' }];
  const result = validateBooking(
    { serviceId: 'haircut', date: '2026-12-02', time: '10:00', customerName: 'Norah', phone: '0490 659 162' },
    bookings,
  );
  assert.equal(result.reason, 'slot-unavailable');
});

test('a missing name is rejected', () => {
  const result = validateBooking(
    { serviceId: 'haircut', date: '2026-12-02', time: '10:00', customerName: ' ', phone: '0490 659 162' },
    EMPTY,
  );
  assert.equal(result.reason, 'name-required');
});

test('a missing phone is rejected', () => {
  const result = validateBooking(
    { serviceId: 'haircut', date: '2026-12-02', time: '10:00', customerName: 'Norah', phone: '' },
    EMPTY,
  );
  assert.equal(result.reason, 'phone-required');
});

test('createBooking does not change the old bookings array', () => {
  const before = [];
  createBooking(
    { serviceId: 'haircut', date: '2026-12-02', time: '10:00', customerName: 'Norah', phone: '0490 659 162' },
    before,
  );
  assert.equal(before.length, 0);
});

test('cancelling frees the slot for a new booking', () => {
  const created = createBooking(
    { serviceId: 'haircut', date: '2026-12-02', time: '10:00', customerName: 'Norah', phone: '0490 659 162' },
    EMPTY,
  );
  const cancelled = cancelBooking(1, created.bookings);
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.bookings.length, 0);
  const again = validateBooking(
    { serviceId: 'haircut', date: '2026-12-02', time: '10:00', customerName: 'Kaidan', phone: '0490 659 162' },
    cancelled.bookings,
  );
  assert.equal(again.ok, true);
});

test('cancelling a missing booking fails cleanly', () => {
  assert.deepEqual(cancelBooking(99, EMPTY), { ok: false, reason: 'booking-not-found' });
});
