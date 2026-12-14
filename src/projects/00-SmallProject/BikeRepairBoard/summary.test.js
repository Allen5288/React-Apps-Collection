// summary.test.js — tests for the BikeRepairBoard day summary.
// Pure functions, so node --test runs them with no browser and no
// build step: node --test summary.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createJob } from './jobs.js';
import { busiestBenchDay, countsByStatus, daySummary, topService } from './summary.js';

// Booked at 10am local time on the given day, so the local
// calendar date is that day in any timezone the tests run in.
function bookedOn(year, month, day, overrides = {}) {
  const result = createJob(
    {
      customer: 'Sam Lee',
      bike: 'Giant road bike, blue',
      services: ['standard-service'],
      parts: [],
      promisedBy: null,
      ...overrides,
    },
    [],
  );
  assert.equal(result.ok, true, `expected booking to succeed, got ${result.reason}`);
  return {
    ...result.job,
    createdAt: new Date(year, month - 1, day, 10).toISOString(),
  };
}

test('empty board: zeroes everywhere, no NaN average, null leaders', () => {
  const summary = daySummary([], '2026-12-15');
  assert.equal(summary.date, '2026-12-15');
  assert.equal(summary.totalJobs, 0);
  assert.equal(summary.onBoardJobs, 0);
  assert.deepEqual(summary.countsByStatus, {
    booked: 0,
    'in-progress': 0,
    'awaiting-parts': 0,
    ready: 0,
    collected: 0,
  });
  assert.equal(summary.takingsCents, 0);
  assert.equal(summary.averageEstimateCents, 0);
  assert.equal(summary.topService, null);
  assert.equal(summary.busiestBenchDay, null);
});

test('counts by status include awaiting-parts and zero-fill gaps', () => {
  const jobs = [
    { ...bookedOn(2026, 12, 15), id: 1, status: 'booked' },
    { ...bookedOn(2026, 12, 15), id: 2, status: 'awaiting-parts' },
    { ...bookedOn(2026, 12, 15), id: 3, status: 'awaiting-parts' },
    { ...bookedOn(2026, 12, 15), id: 4, status: 'collected' },
  ];
  assert.deepEqual(countsByStatus(jobs), {
    booked: 1,
    'in-progress': 0,
    'awaiting-parts': 2,
    ready: 0,
    collected: 1,
  });
  const summary = daySummary(jobs, '2026-12-15');
  assert.equal(summary.totalJobs, 4);
  assert.equal(summary.onBoardJobs, 3);
});

test('takings are collected jobs only; outstanding is the rest', () => {
  const collected = { ...bookedOn(2026, 12, 14), id: 1, status: 'collected' };
  const ready = {
    ...bookedOn(2026, 12, 15, { services: ['gear-service'] }),
    id: 2,
    status: 'ready',
  };
  const summary = daySummary([collected, ready], '2026-12-15');
  assert.equal(summary.takingsCents, 8900); // standard service
  assert.equal(summary.collectedJobs, 1);
  assert.equal(summary.outstandingEstimateCents, 3500); // gear tune
});

test('booked today counts by booking date, with its estimate total', () => {
  const yesterday = { ...bookedOn(2026, 12, 14), id: 1 };
  const todayA = { ...bookedOn(2026, 12, 15), id: 2 };
  const todayB = {
    ...bookedOn(2026, 12, 15, {
      services: ['puncture-repair'],
      parts: [{ partId: 'inner-tube-700c', qty: 1 }],
    }),
    id: 3,
  };
  const summary = daySummary([yesterday, todayA, todayB], '2026-12-15');
  assert.equal(summary.bookedToday, 2);
  assert.equal(summary.bookedTodayEstimateCents, 8900 + 2000 + 1200);
});

test('average estimate rounds to the nearest cent across all jobs', () => {
  const a = { ...bookedOn(2026, 12, 15), id: 1 }; // 8900
  const b = {
    ...bookedOn(2026, 12, 15, { services: ['safety-check'] }),
    id: 2,
    status: 'collected',
  }; // 2500
  // (8900 + 2500) / 2 = 5700 exactly.
  assert.equal(daySummary([a, b], '2026-12-15').averageEstimateCents, 5700);
  const c = {
    ...bookedOn(2026, 12, 15, { services: ['puncture-repair'] }),
    id: 3,
  }; // 2000; (8900 + 2500 + 2000) / 3 = 4466.67 -> 4467
  assert.equal(daySummary([a, b, c], '2026-12-15').averageEstimateCents, 4467);
});

test('overdue and due-today use the promised date and unfinished work', () => {
  const overdue = { ...bookedOn(2026, 12, 12, { promisedBy: '2026-12-14' }), id: 1 };
  const dueToday = {
    ...bookedOn(2026, 12, 15, { promisedBy: '2026-12-15' }),
    id: 2,
    status: 'in-progress',
  };
  const readyLate = {
    ...bookedOn(2026, 12, 12, { promisedBy: '2026-12-14' }),
    id: 3,
    status: 'ready',
  };
  const summary = daySummary([overdue, dueToday, readyLate], '2026-12-15');
  assert.equal(summary.overdueJobs, 1);
  assert.equal(summary.dueTodayJobs, 1);
});

test('bench minutes on board exclude collected jobs', () => {
  const working = { ...bookedOn(2026, 12, 15), id: 1, status: 'in-progress' }; // 60
  const gone = {
    ...bookedOn(2026, 12, 14, { services: ['full-service'] }),
    id: 2,
    status: 'collected',
  }; // 120, off the board
  assert.equal(daySummary([working, gone], '2026-12-15').benchMinutesOnBoard, 60);
});

test('top service counts service lines; ties break by name', () => {
  const jobs = [
    { ...bookedOn(2026, 12, 15, { services: ['wheel-true', 'gear-service'] }), id: 1 },
    { ...bookedOn(2026, 12, 15, { services: ['gear-service'] }), id: 2 },
    { ...bookedOn(2026, 12, 15, { services: ['wheel-true'] }), id: 3 },
  ];
  // Gear Tune and Wheel True both appear twice; Gear Tune wins the tie.
  assert.deepEqual(topService(jobs), {
    serviceId: 'gear-service',
    name: 'Gear Tune',
    count: 2,
  });
  assert.equal(topService([]), null);
});

test('busiest bench day groups minutes by booking date, earliest wins ties', () => {
  const jobs = [
    { ...bookedOn(2026, 12, 14), id: 1 }, // 60 min on the 14th
    { ...bookedOn(2026, 12, 15, { services: ['full-service'] }), id: 2 }, // 120
    { ...bookedOn(2026, 12, 15, { services: ['puncture-repair'] }), id: 3 }, // 20
  ];
  assert.deepEqual(busiestBenchDay(jobs), {
    date: '2026-12-15',
    jobs: 2,
    benchMinutes: 140,
  });
  const tied = [
    { ...bookedOn(2026, 12, 15), id: 1 },
    { ...bookedOn(2026, 12, 14), id: 2 },
  ];
  assert.equal(busiestBenchDay(tied).date, '2026-12-14');
});

test('a job with an unparseable createdAt counts in totals, not date stats', () => {
  const job = { ...bookedOn(2026, 12, 15), id: 1, createdAt: 'not-a-date' };
  const summary = daySummary([job], '2026-12-15');
  assert.equal(summary.totalJobs, 1);
  assert.equal(summary.bookedToday, 0);
  assert.equal(summary.busiestBenchDay, null);
  assert.equal(summary.averageEstimateCents, 8900);
});

test('estimates are recomputed from lines, not the stored estimate', () => {
  const job = {
    ...bookedOn(2026, 12, 15),
    id: 1,
    status: 'collected',
    estimate_cents: 1,
  };
  const summary = daySummary([job], '2026-12-15');
  assert.equal(summary.takingsCents, 8900);
  assert.equal(summary.averageEstimateCents, 8900);
});

test('daySummary does not mutate the input list', () => {
  const jobs = [{ ...bookedOn(2026, 12, 15), id: 1 }];
  const before = JSON.stringify(jobs);
  daySummary(jobs, '2026-12-15');
  assert.equal(JSON.stringify(jobs), before);
});
