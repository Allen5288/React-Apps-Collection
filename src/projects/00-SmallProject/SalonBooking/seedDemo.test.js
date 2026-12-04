// seedDemo.test.js — run: node --test src/projects/00-SmallProject/SalonBooking/seedDemo.test.js
// No DOM: the seed functions are pure, and the dates are pinned with
// a `from` date, so the weekday maths is deterministic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBooking, validateBooking } from './booking.js';
import {
  DEMO_SEED,
  demoDate,
  isDemoBooking,
  seedDemoBookings,
  clearDemoBookings,
} from './seedDemo.js';

// Saturday 5 Dec 2026: no stylist is off, so every preferred
// stylist is available and the seed lands exactly as written.
const SAT_5_DEC = new Date(2026, 11, 5);
// Sunday 6 Dec 2026: Mia is off, so the haircut falls back to Ava.
const SUN_6_DEC = new Date(2026, 11, 6);

test('seeds three demo bookings into an empty book', () => {
  const result = seedDemoBookings([], SAT_5_DEC);
  assert.equal(result.added, 3);
  assert.equal(result.skipped.length, 0);
  assert.equal(result.bookings.length, 3);
  assert.equal(result.bookings.every(isDemoBooking), true);
});

test('seeded bookings are valid bookings the rules would accept', () => {
  const result = seedDemoBookings([], SAT_5_DEC);
  for (const booking of result.bookings) {
    const others = result.bookings.filter((item) => item.id !== booking.id);
    assert.equal(
      validateBooking(
        {
          serviceId: booking.serviceId,
          stylistId: booking.stylistId,
          date: booking.date,
          time: booking.time,
          customerName: booking.customerName,
          phone: booking.phone,
        },
        others,
      ).ok,
      true,
    );
  }
});

test('the seed covers today and tomorrow with the planned services', () => {
  const result = seedDemoBookings([], SAT_5_DEC);
  assert.deepEqual(
    result.bookings.map((booking) => [
      booking.serviceId,
      booking.date,
      booking.time,
    ]),
    [
      ['haircut', '2026-12-05', '10:00'],
      ['colour', '2026-12-05', '13:00'],
      ['consult', '2026-12-06', '09:00'],
    ],
  );
  assert.equal(result.bookings[0].stylistId, 'mia');
  assert.equal(result.bookings[1].stylistId, 'zoe');
  assert.equal(result.bookings[2].stylistId, 'ava');
});

test('seeding twice never duplicates', () => {
  const first = seedDemoBookings([], SAT_5_DEC);
  const second = seedDemoBookings(first.bookings, SAT_5_DEC);
  assert.equal(second.added, 0);
  assert.equal(second.bookings.length, 3);
  assert.deepEqual(
    second.skipped.map((entry) => entry.reason),
    ['already-seeded', 'already-seeded', 'already-seeded'],
  );
});

test('a real booking in a demo slot wins and that entry is skipped', () => {
  const real = createBooking(
    {
      serviceId: 'haircut',
      stylistId: 'mia',
      date: '2026-12-05',
      time: '10:00',
      customerName: 'Norah',
      phone: '0490 659 162',
    },
    [],
  );
  const result = seedDemoBookings(real.bookings, SAT_5_DEC);
  assert.equal(result.added, 2);
  assert.equal(result.bookings.length, 3);
  // The real booking is untouched — no demo flag, same customer.
  assert.equal(result.bookings[0].customerName, 'Norah');
  assert.equal(result.bookings[0].demo, undefined);
  assert.equal(
    result.skipped.find((entry) => entry.serviceId === 'haircut').reason,
    'slot-unavailable',
  );
});

test('the preferred stylist is swapped when they are off that day', () => {
  // Sunday 6 Dec: Mia is off, so the haircut (today) falls back to
  // Ava; the consult (tomorrow, Monday 7 Dec) falls back to Zoe
  // because Ava is off Mondays.
  const result = seedDemoBookings([], SUN_6_DEC);
  assert.equal(result.added, 3);
  assert.equal(result.bookings[0].date, '2026-12-06');
  assert.equal(result.bookings[0].stylistId, 'ava');
  assert.equal(result.bookings[2].date, '2026-12-07');
  assert.equal(result.bookings[2].stylistId, 'zoe');
});

test('demo ids continue from the bookings already in the book', () => {
  const real = createBooking(
    {
      serviceId: 'haircut',
      date: '2026-12-02',
      time: '10:00',
      customerName: 'Norah',
      phone: '0490 659 162',
    },
    [{ id: 7, serviceId: 'haircut', date: '2026-12-02', time: '09:00' }],
  );
  const result = seedDemoBookings(real.bookings, SAT_5_DEC);
  assert.deepEqual(
    result.bookings.slice(-3).map((booking) => booking.id),
    [9, 10, 11],
  );
});

test('seeding does not change the bookings array it was given', () => {
  const before = [];
  seedDemoBookings(before, SAT_5_DEC);
  assert.equal(before.length, 0);
});

test('clearing removes only the demo bookings', () => {
  const real = createBooking(
    {
      serviceId: 'haircut',
      stylistId: 'mia',
      date: '2026-12-02',
      time: '10:00',
      customerName: 'Norah',
      phone: '0490 659 162',
    },
    [],
  );
  const seeded = seedDemoBookings(real.bookings, SAT_5_DEC);
  assert.equal(seeded.bookings.length, 4);
  const cleared = clearDemoBookings(seeded.bookings);
  assert.equal(cleared.removed, 3);
  assert.deepEqual(cleared.bookings, real.bookings);
});

test('clearing a book with no demo bookings removes nothing', () => {
  const result = clearDemoBookings([
    { id: 1, serviceId: 'haircut', date: '2026-12-02', time: '10:00' },
  ]);
  assert.equal(result.removed, 0);
  assert.equal(result.bookings.length, 1);
});

test('demoDate formats today and tomorrow from a given date', () => {
  assert.equal(demoDate(0, SAT_5_DEC), '2026-12-05');
  assert.equal(demoDate(1, SAT_5_DEC), '2026-12-06');
  // Across a month boundary: 31 Dec + 1 is 1 Jan.
  assert.equal(demoDate(1, new Date(2026, 11, 31)), '2027-01-01');
});

test('the seed has three entries, one per demo booking', () => {
  assert.equal(DEMO_SEED.length, 3);
});
