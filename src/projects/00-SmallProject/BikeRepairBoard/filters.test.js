// filters.test.js — tests for the BikeRepairBoard workshop filters
// and search. Pure functions, so node --test runs them with no
// browser and no build step: node --test filters.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createJob } from './jobs.js';
import { filterJobs, FILTER_STATUSES } from './filters.js';

function bookJob(overrides = {}) {
  const result = createJob(
    {
      customer: 'Sam Lee',
      phone: '0412 345 678',
      bike: 'Giant road bike, blue',
      services: ['standard-service'],
      parts: [],
      promisedBy: null,
      ...overrides,
    },
    overrides.jobs || [],
  );
  assert.equal(result.ok, true, `expected booking to succeed, got ${result.reason}`);
  return result.job;
}

// Three jobs on the board: Sam's blue Giant (booked), Priya's red
// Trek (in-progress), Tom's black Cannondale (ready).
function board() {
  const sam = bookJob();
  const priya = bookJob({
    customer: 'Priya Nair',
    bike: 'Trek hybrid, red',
    services: ['gear-service'],
    jobs: [sam],
  });
  const tom = bookJob({
    customer: 'Tom Walsh',
    bike: 'Cannondale road bike, black',
    services: ['puncture-repair'],
    jobs: [sam, priya],
  });
  return [
    { ...sam, id: 1, status: 'booked' },
    { ...priya, id: 2, status: 'in-progress' },
    { ...tom, id: 3, status: 'ready' },
  ];
}

test('no filter and no search shows the whole board', () => {
  const jobs = board();
  assert.deepEqual(filterJobs(jobs).map((job) => job.id), [1, 2, 3]);
  assert.deepEqual(filterJobs(jobs, { status: 'all', query: '' }).map((job) => job.id), [1, 2, 3]);
  assert.deepEqual(filterJobs(jobs, { status: 'all', query: '   ' }).map((job) => job.id), [1, 2, 3]);
});

test('status filter keeps only that stage of the flow', () => {
  const jobs = board();
  assert.deepEqual(filterJobs(jobs, { status: 'booked' }).map((job) => job.id), [1]);
  assert.deepEqual(filterJobs(jobs, { status: 'in-progress' }).map((job) => job.id), [2]);
  assert.deepEqual(filterJobs(jobs, { status: 'ready' }).map((job) => job.id), [3]);
  assert.deepEqual(filterJobs(jobs, { status: 'awaiting-parts' }), []);
  assert.deepEqual(filterJobs(jobs, { status: 'collected' }), []);
});

test('an unknown status matches nothing, not the whole board', () => {
  assert.deepEqual(filterJobs(board(), { status: 'on-the-bench' }), []);
});

test('search finds a job by customer name, case-insensitively', () => {
  const jobs = board();
  assert.deepEqual(filterJobs(jobs, { query: 'sam' }).map((job) => job.id), [1]);
  assert.deepEqual(filterJobs(jobs, { query: 'PRIYA' }).map((job) => job.id), [2]);
  assert.deepEqual(filterJobs(jobs, { query: 'walsh' }).map((job) => job.id), [3]);
  assert.deepEqual(filterJobs(jobs, { query: 'lee' }).map((job) => job.id), [1]);
});

test('search finds a job by bike, case-insensitively', () => {
  const jobs = board();
  assert.deepEqual(filterJobs(jobs, { query: 'giant' }).map((job) => job.id), [1]);
  assert.deepEqual(filterJobs(jobs, { query: 'TREK' }).map((job) => job.id), [2]);
  assert.deepEqual(filterJobs(jobs, { query: 'black' }).map((job) => job.id), [3]);
  assert.deepEqual(filterJobs(jobs, { query: 'road bike' }).map((job) => job.id), [1, 3]);
});

test('search finds a job by number, with or without the hash', () => {
  const jobs = board();
  assert.deepEqual(filterJobs(jobs, { query: '2' }).map((job) => job.id), [2]);
  assert.deepEqual(filterJobs(jobs, { query: '#3' }).map((job) => job.id), [3]);
  assert.deepEqual(filterJobs(jobs, { query: '  #1  ' }).map((job) => job.id), [1]);
});

test('a number that is no job id matches nothing', () => {
  assert.deepEqual(filterJobs(board(), { query: '99' }), []);
  assert.deepEqual(filterJobs(board(), { query: '#99' }), []);
});

test('status filter and search apply together', () => {
  const jobs = board();
  // Both Sam and Tom have "road bike", but only Sam is booked.
  assert.deepEqual(
    filterJobs(jobs, { status: 'booked', query: 'road bike' }).map((job) => job.id),
    [1],
  );
  assert.deepEqual(filterJobs(jobs, { status: 'ready', query: 'sam' }), []);
});

test('filtering keeps the board order and never mutates the input', () => {
  const jobs = board();
  const before = JSON.stringify(jobs);
  const filtered = filterJobs(jobs, { query: 'road bike' });
  assert.deepEqual(filtered.map((job) => job.id), [1, 3]);
  assert.equal(JSON.stringify(jobs), before);
  assert.notEqual(filtered, jobs);
});

test('filter statuses cover the on-board stages plus all', () => {
  assert.deepEqual(FILTER_STATUSES, [
    'all',
    'booked',
    'in-progress',
    'awaiting-parts',
    'ready',
  ]);
});
