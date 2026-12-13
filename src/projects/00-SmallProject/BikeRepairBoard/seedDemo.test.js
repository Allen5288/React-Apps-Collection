// seedDemo.test.js — tests for the BikeRepairBoard demo seed
// (seedDemo.js). Times are pinned with a fixed `now`, so the
// booked and promised dates are deterministic:
// node --test seedDemo.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  seedDemoJobs,
  clearDemoJobs,
  isDemoJob,
  DEMO_SEED,
} from './seedDemo.js';
import {
  createJob,
  collectedRevenueCents,
  overdueJobs,
  workshopQueue,
} from './jobs.js';
import { loadJobs, saveJobs } from './storage.js';

const NOW = new Date('2026-12-14T09:00:00.000Z');

function jobIds(jobs) {
  return jobs.map((job) => job.id);
}

function makeRealJob(jobs = []) {
  const created = createJob(
    { customer: 'Real Customer', bike: 'Trek', services: ['gear-service'] },
    jobs,
  );
  assert.equal(created.ok, true, `expected booking to succeed, got ${created.reason}`);
  return created.job;
}

test('seeding an empty board adds six demo jobs, one per seed entry', () => {
  const result = seedDemoJobs([], NOW);
  assert.equal(result.added, 6);
  assert.deepEqual(result.skipped, []);
  assert.equal(result.jobs.length, 6);
  assert.deepEqual(jobIds(result.jobs), [1, 2, 3, 4, 5, 6]);
  assert.equal(result.jobs.every(isDemoJob), true);
});

test('seeded jobs have the planned statuses, oldest first', () => {
  const { jobs } = seedDemoJobs([], NOW);
  assert.deepEqual(
    jobs.map((job) => job.status),
    ['collected', 'ready', 'in-progress', 'awaiting-parts', 'booked', 'booked'],
  );
});

test('seeded jobs have the planned estimates in cents', () => {
  const { jobs } = seedDemoJobs([], NOW);
  // Puncture repair + tube = 2000 + 1200 = 3200.
  // Standard service + 11-speed chain = 8900 + 4500 = 13400.
  // Full service + tyre = 14900 + 4500 = 19400.
  // E-bike diagnostic + gear cable = 5500 + 900 = 6400.
  // Brake + gear service + pads = 4500 + 3500 + 1800 = 9800.
  // Safety check = 2500.
  assert.deepEqual(
    jobs.map((job) => job.estimate_cents),
    [3200, 13400, 19400, 6400, 9800, 2500],
  );
});

test('seeded jobs are booked minutes ago, relative to now', () => {
  const { jobs } = seedDemoJobs([], NOW);
  assert.deepEqual(
    jobs.map((job) => job.createdAt),
    [
      '2026-12-14T04:00:00.000Z',
      '2026-12-14T05:00:00.000Z',
      '2026-12-14T06:00:00.000Z',
      '2026-12-14T07:00:00.000Z',
      '2026-12-14T08:00:00.000Z',
      '2026-12-14T08:30:00.000Z',
    ],
  );
});

test('promised dates are relative to today, one already passed', () => {
  const { jobs } = seedDemoJobs([], NOW);
  assert.deepEqual(
    jobs.map((job) => job.promisedBy),
    ['2026-12-14', '2026-12-14', '2026-12-15', '2026-12-13', '2026-12-16', '2026-12-17'],
  );
  // Only the awaiting-parts job is overdue: promised yesterday
  // and unfinished. The ready and collected jobs never are.
  assert.deepEqual(
    overdueJobs(jobs, '2026-12-14').map((job) => job.id),
    [4],
  );
});

test('only the collected seed counts in the takings', () => {
  const { jobs } = seedDemoJobs([], NOW);
  assert.equal(collectedRevenueCents(jobs), 3200);
});

test('the seeded board queues ready first and leaves collected off', () => {
  const { jobs } = seedDemoJobs([], NOW);
  assert.deepEqual(
    workshopQueue(jobs).map((job) => job.id),
    [2, 3, 4, 5, 6],
  );
});

test('seeding twice never duplicates — every entry is skipped', () => {
  const first = seedDemoJobs([], NOW);
  const second = seedDemoJobs(first.jobs, NOW);
  assert.equal(second.added, 0);
  assert.equal(second.jobs.length, 6);
  assert.equal(second.skipped.length, 6);
  assert.equal(
    second.skipped.every((entry) => entry.reason === 'already-seeded'),
    true,
  );
});

test('seeding keeps real jobs and continues their ids', () => {
  const real = makeRealJob();
  const result = seedDemoJobs([real], NOW);
  assert.equal(result.added, 6);
  assert.equal(result.jobs.length, 7);
  assert.equal(result.jobs[0].id, 1);
  assert.equal(isDemoJob(result.jobs[0]), false);
  assert.deepEqual(jobIds(result.jobs.slice(1)), [2, 3, 4, 5, 6, 7]);
});

test('clearDemoJobs removes only the demo jobs', () => {
  const real = makeRealJob();
  const seeded = seedDemoJobs([real], NOW);
  const cleared = clearDemoJobs(seeded.jobs);
  assert.equal(cleared.removed, 6);
  assert.deepEqual(cleared.jobs, [real]);
});

test('clearDemoJobs on a board with no demo jobs removes nothing', () => {
  const real = makeRealJob();
  const cleared = clearDemoJobs([real]);
  assert.equal(cleared.removed, 0);
  assert.deepEqual(cleared.jobs, [real]);
  assert.deepEqual(clearDemoJobs([]), { jobs: [], removed: 0 });
});

test('seedDemoJobs does not mutate the input array', () => {
  const real = makeRealJob();
  const before = JSON.stringify([real]);
  const result = seedDemoJobs([real], NOW);
  assert.equal(JSON.stringify([real]), before);
  assert.notEqual(result.jobs, [real]);
});

test('clearDemoJobs does not mutate the input array', () => {
  const seeded = seedDemoJobs([], NOW).jobs;
  const before = JSON.stringify(seeded);
  const cleared = clearDemoJobs(seeded);
  assert.equal(JSON.stringify(seeded), before);
  assert.notEqual(cleared.jobs, seeded);
});

test('isDemoJob is false for real jobs and non-jobs', () => {
  assert.equal(isDemoJob(makeRealJob()), false);
  assert.equal(isDemoJob(null), false);
  assert.equal(isDemoJob({}), false);
  assert.equal(isDemoJob({ demo: false }), false);
});

test('the seed plan covers every status on the board', () => {
  const statuses = new Set(DEMO_SEED.map((entry) => entry.status));
  assert.deepEqual(
    [...statuses].sort(),
    ['awaiting-parts', 'booked', 'collected', 'in-progress', 'ready'],
  );
});

test('seeded jobs survive a save/load round-trip, demo flag included', () => {
  const { jobs } = seedDemoJobs([], NOW);
  const store = {};
  const storage = {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => {
      store[key] = value;
    },
  };
  assert.equal(saveJobs(storage, jobs), true);
  assert.deepEqual(loadJobs(storage), jobs);
});
