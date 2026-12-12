// jobs.test.js — tests for the BikeRepairBoard job rules.
// Pure functions, so node --test runs them with no browser and no
// build step: node --test jobs.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createJob,
  advanceJob,
  holdJob,
  resumeJob,
  cancelJob,
  editJob,
  isOverdue,
  overdueJobs,
  workshopQueue,
  collectedRevenueCents,
  jobTotal,
  jobMinutes,
  formatPriceCents,
  STATUS_FLOW,
} from './jobs.js';

function bookJob(overrides = {}) {
  const result = createJob(
    {
      customer: 'Sam Lee',
      phone: '0412 345 678',
      bike: 'Giant road bike, blue',
      services: ['standard-service'],
      parts: [{ partId: 'brake-pads-pair', qty: 2 }],
      promisedBy: '2026-12-12',
      ...overrides,
    },
    overrides.jobs || [],
  );
  assert.equal(result.ok, true, `expected booking to succeed, got ${result.reason}`);
  return result.job;
}

// Standard Service 8900c + 2 x brake pads (1800c) = 12500c exactly.
// Integer cents, so there is no 124.9999999 to round away.
test('estimate is exact cents: standard service + 2 brake pads = 12500', () => {
  const job = bookJob();
  assert.equal(job.estimate_cents, 12500);
  assert.equal(jobTotal(job), 12500);
  assert.equal(formatPriceCents(job.estimate_cents), '$125.00');
});

test('service and part lines snapshot the price list at booking time', () => {
  const job = bookJob();
  assert.deepEqual(job.services, [
    { serviceId: 'standard-service', name: 'Standard Service', price_cents: 8900, minutes: 60 },
  ]);
  assert.deepEqual(job.parts, [
    { partId: 'brake-pads-pair', name: 'Brake Pads (pair)', price_cents: 1800, qty: 2 },
  ]);
  assert.equal(jobMinutes(job), 60);
});

test('job ids increment from the highest id on the board', () => {
  const first = bookJob({ jobs: [] });
  const second = bookJob({ jobs: [first] });
  assert.equal(first.id, 1);
  assert.equal(second.id, 2);
});

test('customer and bike are required, and trimmed', () => {
  assert.deepEqual(createJob({ customer: '  ', bike: 'Trek', services: ['gear-service'] }, []).reason, 'missing-customer');
  assert.deepEqual(createJob({ customer: 'Sam', bike: '', services: ['gear-service'] }, []).reason, 'missing-bike');
  const job = bookJob({ customer: '  Sam Lee  ', bike: '  Giant  ' });
  assert.equal(job.customer, 'Sam Lee');
  assert.equal(job.bike, 'Giant');
});

test('at least one service is required, and it must be on the list', () => {
  assert.equal(createJob({ customer: 'Sam', bike: 'Trek', services: [] }, []).reason, 'empty-services');
  assert.equal(createJob({ customer: 'Sam', bike: 'Trek', services: ['wheel-rebuild'] }, []).reason, 'unknown-service');
});

test('parts must be on the list, with a whole quantity above zero', () => {
  assert.equal(
    createJob({ customer: 'Sam', bike: 'Trek', services: ['gear-service'], parts: [{ partId: 'saddle', qty: 1 }] }, []).reason,
    'unknown-part',
  );
  for (const qty of [0, -1, 1.5, '2']) {
    assert.equal(
      createJob({ customer: 'Sam', bike: 'Trek', services: ['gear-service'], parts: [{ partId: 'chain-8spd', qty }] }, []).reason,
      'invalid-part-qty',
    );
  }
});

test('a job with no parts is fine, and parts default to none', () => {
  const job = bookJob({ parts: [] });
  assert.deepEqual(job.parts, []);
  assert.equal(job.estimate_cents, 8900);
});

test('an unparseable promised date is rejected, a missing one is null', () => {
  assert.equal(
    createJob({ customer: 'Sam', bike: 'Trek', services: ['gear-service'], promisedBy: 'next Tuesday' }, []).reason,
    'invalid-promised-date',
  );
  const job = bookJob({ promisedBy: null });
  assert.equal(job.promisedBy, null);
});

test('advance walks the flow booked -> in-progress -> ready -> collected', () => {
  let jobs = [bookJob()];
  for (const expected of ['in-progress', 'ready', 'collected']) {
    const result = advanceJob(jobs, 1);
    assert.equal(result.ok, true);
    jobs = result.jobs;
    assert.equal(jobs[0].status, expected);
  }
  assert.equal(advanceJob(jobs, 1).reason, 'already-collected');
  assert.equal(advanceJob(jobs, 99).reason, 'unknown-job');
});

test('a job on hold cannot advance until it is resumed', () => {
  let jobs = [bookJob()];
  jobs = advanceJob(jobs, 1).jobs; // in-progress
  jobs = holdJob(jobs, 1).jobs; // awaiting-parts
  assert.equal(advanceJob(jobs, 1).reason, 'on-hold');
  const resumed = resumeJob(jobs, 1);
  assert.equal(resumed.ok, true);
  assert.equal(resumed.jobs[0].status, 'in-progress');
  assert.equal(advanceJob(resumed.jobs, 1).jobs[0].status, 'ready');
});

test('hold only works from in-progress, resume only from awaiting-parts', () => {
  const jobs = [bookJob()]; // booked
  assert.equal(holdJob(jobs, 1).reason, 'cannot-hold');
  assert.equal(resumeJob(jobs, 1).reason, 'not-on-hold');
  assert.equal(holdJob(jobs, 99).reason, 'unknown-job');
});

test('cancel works while booked, in-progress or on hold — not once ready', () => {
  let jobs = [bookJob()];
  assert.equal(cancelJob(jobs, 1).jobs.length, 0);
  jobs = [bookJob()];
  jobs = advanceJob(jobs, 1).jobs; // in-progress
  assert.equal(cancelJob(jobs, 1).ok, true);
  jobs = [bookJob()];
  jobs = advanceJob(jobs, 1).jobs;
  jobs = holdJob(jobs, 1).jobs; // awaiting-parts
  assert.equal(cancelJob(jobs, 1).ok, true);
  jobs = [bookJob()];
  jobs = advanceJob(jobs, 1).jobs;
  jobs = advanceJob(jobs, 1).jobs; // ready
  assert.equal(cancelJob(jobs, 1).reason, 'cannot-cancel');
  assert.equal(cancelJob(jobs, 99).reason, 'unknown-job');
});

test('job functions never mutate the input list', () => {
  const jobs = [bookJob()];
  const before = JSON.stringify(jobs);
  advanceJob(jobs, 1);
  holdJob(advanceJob(jobs, 1).jobs, 1);
  cancelJob(jobs, 1);
  assert.equal(JSON.stringify(jobs), before);
});

test('workshop queue is ready first, then in-progress, awaiting-parts, booked', () => {
  const ready = { ...bookJob({ customer: 'Ready' }), id: 1, status: 'ready', createdAt: '2026-12-11T09:00:00.000Z' };
  const progress = { ...bookJob({ customer: 'Working' }), id: 2, status: 'in-progress', createdAt: '2026-12-11T08:00:00.000Z' };
  const held = { ...bookJob({ customer: 'Held' }), id: 3, status: 'awaiting-parts', createdAt: '2026-12-11T07:00:00.000Z' };
  const booked = { ...bookJob({ customer: 'Booked' }), id: 4, status: 'booked', createdAt: '2026-12-11T06:00:00.000Z' };
  const collected = { ...bookJob({ customer: 'Gone' }), id: 5, status: 'collected', createdAt: '2026-12-11T05:00:00.000Z' };
  const queue = workshopQueue([booked, collected, held, progress, ready]);
  assert.deepEqual(queue.map((job) => job.id), [1, 2, 3, 4]);
});

test('workshop queue is oldest first within a status', () => {
  const older = { ...bookJob({ customer: 'Older' }), id: 1, status: 'booked', createdAt: '2026-12-11T07:00:00.000Z' };
  const newer = { ...bookJob({ customer: 'Newer' }), id: 2, status: 'booked', createdAt: '2026-12-11T09:00:00.000Z' };
  assert.deepEqual(workshopQueue([newer, older]).map((job) => job.id), [1, 2]);
});

test('takings count collected jobs only', () => {
  const collected = { ...bookJob(), id: 1, status: 'collected', estimate_cents: 12500 };
  const ready = { ...bookJob(), id: 2, status: 'ready', estimate_cents: 8900 };
  assert.equal(collectedRevenueCents([collected, ready]), 12500);
  assert.equal(collectedRevenueCents([]), 0);
});

test('status flow has four steps in order', () => {
  assert.deepEqual(STATUS_FLOW, ['booked', 'in-progress', 'ready', 'collected']);
});

test('jobTotal recomputes from the lines, not the stored estimate', () => {
  const job = bookJob();
  const tampered = { ...job, estimate_cents: 1 };
  assert.equal(jobTotal(tampered), 12500);
});

test('labour minutes add up across services', () => {
  const job = bookJob({ services: ['standard-service', 'wheel-true'] });
  assert.equal(jobMinutes(job), 90);
  assert.equal(job.estimate_cents, 8900 + 3000 + 3600);
});

test('edit a booked job: same id/status/createdAt, estimate recomputed', () => {
  const job = bookJob();
  const result = editJob([job], 1, {
    services: ['full-service'],
    parts: [{ partId: 'chain-11spd', qty: 1 }],
  });
  assert.equal(result.ok, true);
  const edited = result.jobs[0];
  assert.equal(edited.id, job.id);
  assert.equal(edited.status, 'booked');
  assert.equal(edited.createdAt, job.createdAt);
  assert.equal(edited.estimate_cents, 14900 + 4500);
});

test('edit an in-progress job succeeds', () => {
  const jobs = advanceJob([bookJob()], 1).jobs;
  const result = editJob(jobs, 1, { services: ['standard-service', 'wheel-true'] });
  assert.equal(result.ok, true);
  assert.equal(result.jobs[0].status, 'in-progress');
  assert.equal(result.jobs[0].estimate_cents, 8900 + 3000 + 3600);
});

test('awaiting-parts, ready and collected jobs cannot be edited', () => {
  let jobs = advanceJob([bookJob()], 1).jobs;
  jobs = holdJob(jobs, 1).jobs;
  assert.equal(editJob(jobs, 1, { phone: '0400' }).reason, 'cannot-edit');
  jobs = resumeJob(jobs, 1).jobs;
  jobs = advanceJob(jobs, 1).jobs; // ready
  assert.equal(editJob(jobs, 1, { phone: '0400' }).reason, 'cannot-edit');
  jobs = advanceJob(jobs, 1).jobs; // collected
  assert.equal(editJob(jobs, 1, { phone: '0400' }).reason, 'cannot-edit');
});

test('editing an unknown job returns unknown-job', () => {
  assert.equal(editJob([bookJob()], 99, { phone: '0400' }).reason, 'unknown-job');
});

test('invalid edits return the booking reasons and leave the list unchanged', () => {
  const jobs = [bookJob()];
  const before = JSON.stringify(jobs);
  assert.equal(editJob(jobs, 1, { services: [] }).reason, 'empty-services');
  assert.equal(editJob(jobs, 1, { parts: [{ partId: 'saddle', qty: 1 }] }).reason, 'unknown-part');
  assert.equal(editJob(jobs, 1, { parts: [{ partId: 'chain-8spd', qty: 0 }] }).reason, 'invalid-part-qty');
  assert.equal(editJob(jobs, 1, { customer: '  ' }).reason, 'missing-customer');
  assert.equal(JSON.stringify(jobs), before);
});

test('a partial edit keeps the other fields and the original price snapshots', () => {
  const job = bookJob();
  const result = editJob([job], 1, { phone: '0400 111 222' });
  assert.equal(result.ok, true);
  const edited = result.jobs[0];
  assert.equal(edited.phone, '0400 111 222');
  assert.equal(edited.customer, job.customer);
  assert.equal(edited.bike, job.bike);
  assert.equal(edited.promisedBy, job.promisedBy);
  assert.deepEqual(edited.services, job.services);
  assert.deepEqual(edited.parts, job.parts);
  assert.equal(edited.estimate_cents, 12500);
});

test('promised date and phone can be cleared by an edit', () => {
  const job = bookJob();
  const cleared = editJob([job], 1, { promisedBy: '', phone: '' });
  assert.equal(cleared.ok, true);
  assert.equal(cleared.jobs[0].promisedBy, null);
  assert.equal(cleared.jobs[0].phone, '');
  const clearedNull = editJob([job], 1, { promisedBy: null });
  assert.equal(clearedNull.jobs[0].promisedBy, null);
});

test('editJob does not mutate the input list or job', () => {
  const jobs = [bookJob()];
  const before = JSON.stringify(jobs);
  editJob(jobs, 1, { services: ['full-service'], parts: [] });
  assert.equal(JSON.stringify(jobs), before);
});

test('overdue: promised before today and unfinished; due today is not overdue', () => {
  const base = bookJob({ promisedBy: '2026-12-12' });
  for (const status of ['booked', 'in-progress', 'awaiting-parts']) {
    assert.equal(isOverdue({ ...base, status }, '2026-12-13'), true);
  }
  assert.equal(isOverdue(base, '2026-12-12'), false); // due today
  assert.equal(isOverdue(base, '2026-12-11'), false); // due tomorrow
  assert.equal(isOverdue({ ...base, promisedBy: null }, '2026-12-13'), false);
});

test('ready and collected jobs are never overdue', () => {
  const base = bookJob({ promisedBy: '2026-12-01' });
  assert.equal(isOverdue({ ...base, status: 'ready' }, '2026-12-13'), false);
  assert.equal(isOverdue({ ...base, status: 'collected' }, '2026-12-13'), false);
});

test('overdueJobs returns only overdue unfinished jobs, in order', () => {
  const late1 = { ...bookJob({ promisedBy: '2026-12-10' }), id: 1 };
  const due = { ...bookJob({ promisedBy: '2026-12-13' }), id: 2 };
  const lateReady = { ...bookJob({ promisedBy: '2026-12-09' }), id: 3, status: 'ready' };
  const late2 = { ...bookJob({ promisedBy: '2026-12-11' }), id: 4, status: 'in-progress' };
  assert.deepEqual(
    overdueJobs([late1, due, lateReady, late2], '2026-12-13').map((job) => job.id),
    [1, 4],
  );
});
