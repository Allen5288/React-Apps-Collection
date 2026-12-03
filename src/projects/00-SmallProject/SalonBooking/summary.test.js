// summary.test.js — tests for summary.js (booking summary lines,
// price total, duration total, per-stylist breakdown).
// 2026-12-04 is a Friday, so Mia, Ava and Zoe are all working — no
// day-off edge cases in these fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDate,
  formatPriceAud,
  formatMinutes,
  bookingSummaryLine,
  bookingSummaryLines,
  totalPriceAud,
  totalDurationMinutes,
  breakdownByStylist,
} from './summary.js';

const BOOKINGS = [
  { id: 1, serviceId: 'haircut', stylistId: 'mia', date: '2026-12-04', time: '10:00', customerName: 'Norah', phone: '0490 659 162' },
  { id: 2, serviceId: 'colour', stylistId: 'mia', date: '2026-12-04', time: '13:00', customerName: 'Kaidan', phone: '0490 659 163' },
  { id: 3, serviceId: 'consult', stylistId: 'ava', date: '2026-12-04', time: '09:00', customerName: 'Clare', phone: '0490 659 164' },
];

test('formatDate prints the weekday of the date as written', () => {
  assert.equal(formatDate('2026-12-04'), 'Fri 4 Dec 2026');
  assert.equal(formatDate('2026-12-02'), 'Wed 2 Dec 2026');
});

test('formatDate passes garbage through instead of throwing', () => {
  assert.equal(formatDate(''), '');
  assert.equal(formatDate('not-a-date'), 'not-a-date');
});

test('formatPriceAud formats whole-dollar AUD with no cents', () => {
  assert.equal(formatPriceAud(65), '$65');
  assert.equal(formatPriceAud(245), '$245');
  assert.equal(formatPriceAud(0), '$0');
});

test('formatMinutes uses hours and minutes, not bare minutes', () => {
  assert.equal(formatMinutes(45), '45 min');
  assert.equal(formatMinutes(60), '1h');
  assert.equal(formatMinutes(195), '3h 15m');
});

test('a haircut summary line shows service, stylist, date, start–end and price', () => {
  assert.equal(
    bookingSummaryLine(BOOKINGS[0]),
    'Haircut with Mia — Fri 4 Dec 2026, 10:00–10:45 — $65',
  );
});

test('a colour summary line shows the 120-minute end time and $180', () => {
  assert.equal(
    bookingSummaryLine(BOOKINGS[1]),
    'Colour with Mia — Fri 4 Dec 2026, 13:00–15:00 — $180',
  );
});

test('a free consult shows $0, not a blank price', () => {
  assert.equal(
    bookingSummaryLine(BOOKINGS[2]),
    'Consultation with Ava — Fri 4 Dec 2026, 09:00–09:30 — $0',
  );
});

test('an unknown service still gets a line, with no end time and $0', () => {
  const line = bookingSummaryLine(
    { id: 9, serviceId: 'perm', stylistId: 'mia', date: '2026-12-04', time: '10:00', customerName: 'Norah', phone: '0490 659 162' },
  );
  assert.equal(line, 'Unknown service with Mia — Fri 4 Dec 2026, 10:00 — $0');
});

test('a booking with no stylist says "any stylist"', () => {
  const line = bookingSummaryLine(
    { id: 8, serviceId: 'haircut', stylistId: null, date: '2026-12-04', time: '11:00', customerName: 'Norah', phone: '0490 659 162' },
  );
  assert.equal(line, 'Haircut with any stylist — Fri 4 Dec 2026, 11:00–11:45 — $65');
});

test('summary lines come back one per booking, in booking order', () => {
  const lines = bookingSummaryLines(BOOKINGS);
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^Haircut with Mia/);
  assert.match(lines[1], /^Colour with Mia/);
  assert.match(lines[2], /^Consultation with Ava/);
});

test('price and duration totals add up across bookings', () => {
  assert.equal(totalPriceAud(BOOKINGS), 245);
  assert.equal(totalDurationMinutes(BOOKINGS), 195);
});

test('an empty book totals zero and breaks down to nothing', () => {
  assert.equal(totalPriceAud([]), 0);
  assert.equal(totalDurationMinutes([]), 0);
  assert.deepEqual(bookingSummaryLines([]), []);
  assert.deepEqual(breakdownByStylist([]), []);
});

test('the per-stylist breakdown groups, totals, and sorts by name', () => {
  const breakdown = breakdownByStylist(BOOKINGS);
  assert.deepEqual(breakdown, [
    { stylistId: 'ava', stylistName: 'Ava', count: 1, totalPriceAud: 0, totalMinutes: 30 },
    { stylistId: 'mia', stylistName: 'Mia', count: 2, totalPriceAud: 245, totalMinutes: 165 },
  ]);
});

test('bookings with no stylist group under "any stylist"', () => {
  const breakdown = breakdownByStylist([
    BOOKINGS[0],
    { id: 8, serviceId: 'haircut', stylistId: null, date: '2026-12-04', time: '11:00', customerName: 'Norah', phone: '0490 659 162' },
  ]);
  assert.deepEqual(breakdown, [
    { stylistId: null, stylistName: 'any stylist', count: 1, totalPriceAud: 65, totalMinutes: 45 },
    { stylistId: 'mia', stylistName: 'Mia', count: 1, totalPriceAud: 65, totalMinutes: 45 },
  ]);
});
