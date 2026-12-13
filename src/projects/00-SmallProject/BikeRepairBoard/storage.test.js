// storage.test.js — tests for the BikeRepairBoard persistence
// (storage.js). The storage object is injected, so no DOM and no
// real localStorage are needed: node --test storage.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadJobs, saveJobs, STORAGE_KEY } from './storage.js';
import { createJob, advanceJob, holdJob } from './jobs.js';

// A minimal in-memory stand-in for window.localStorage.
function memoryStorage(initial = {}) {
  const store = { ...initial };
  return {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => {
      store[key] = value;
    },
    _store: store,
  };
}

function makeJob(jobs = []) {
  const created = createJob(
    {
      customer: 'Sam Lee',
      phone: '0412 345 678',
      bike: 'Giant road bike, blue',
      services: ['standard-service'],
      parts: [{ partId: 'brake-pads-pair', qty: 2 }],
      promisedBy: '2026-12-16',
    },
    jobs,
  );
  assert.equal(created.ok, true, `expected booking to succeed, got ${created.reason}`);
  return created.job;
}

test('the storage key is the one the screen used inline on days 1-3', () => {
  // Changing the key would strand every job already saved in a
  // browser, so it is pinned here.
  assert.equal(STORAGE_KEY, 'bike-repair-board-v1');
});

test('save then load round-trips the jobs', () => {
  const storage = memoryStorage();
  const jobs = [makeJob()];
  assert.equal(saveJobs(storage, jobs), true);
  assert.deepEqual(loadJobs(storage), jobs);
});

test('load returns [] when nothing is stored', () => {
  assert.deepEqual(loadJobs(memoryStorage()), []);
});

test('load returns [] when storage is missing', () => {
  assert.deepEqual(loadJobs(null), []);
  assert.deepEqual(loadJobs(undefined), []);
});

test('save returns false when storage is missing', () => {
  assert.equal(saveJobs(null, []), false);
  assert.equal(saveJobs(undefined, []), false);
});

test('load returns [] for corrupt JSON and leaves it in place', () => {
  const storage = memoryStorage({ [STORAGE_KEY]: '{not json' });
  assert.deepEqual(loadJobs(storage), []);
  // Loading never writes: the corrupt value is still there to
  // inspect, not silently overwritten.
  assert.equal(storage._store[STORAGE_KEY], '{not json');
});

test('load returns [] when the stored value is not an array', () => {
  const storage = memoryStorage({ [STORAGE_KEY]: '{"id": 1}' });
  assert.deepEqual(loadJobs(storage), []);
});

test('load drops malformed entries and keeps the good ones', () => {
  const good = makeJob();
  const bad = [
    null,
    'a job',
    42,
    { services: [] },
    { ...good, id: '2' },
    { ...good, id: 3, customer: '  ' },
    { ...good, id: 4, bike: '' },
    { ...good, id: 5, phone: 412345678 },
    { ...good, id: 6, services: [] },
    { ...good, id: 7, services: [{ serviceId: 'standard-service', name: 'Standard Service', price_cents: 8900 }] },
    { ...good, id: 8, parts: [{ partId: 'brake-pads-pair', name: 'Brake Pads (pair)', price_cents: 1800, qty: 0 }] },
    { ...good, id: 9, status: 'cancelled' },
    { ...good, id: 10, estimate_cents: 999 },
    { ...good, id: 11, promisedBy: 'next Tuesday' },
    { ...good, id: 12, createdAt: 12345 },
    { ...good, id: 13, demo: 'yes' },
  ];
  const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify([good, ...bad]) });
  assert.deepEqual(loadJobs(storage), [good]);
});

test('load keeps a job with no parts and no promised date', () => {
  const created = createJob(
    { customer: 'Sam Lee', bike: 'Trek', services: ['safety-check'] },
    [],
  );
  const storage = memoryStorage();
  assert.equal(saveJobs(storage, [created.job]), true);
  const loaded = loadJobs(storage);
  assert.equal(loaded.length, 1);
  assert.deepEqual(loaded[0].parts, []);
  assert.equal(loaded[0].promisedBy, null);
});

test('load keeps jobs in every status, including awaiting-parts', () => {
  const first = makeJob();
  let jobs = [first];
  jobs = advanceJob(jobs, first.id).jobs; // in-progress
  jobs = holdJob(jobs, first.id).jobs; // awaiting-parts
  const second = makeJob(jobs);
  jobs = [...jobs, second];
  jobs = advanceJob(jobs, second.id).jobs;
  jobs = advanceJob(jobs, second.id).jobs; // ready
  const storage = memoryStorage();
  assert.equal(saveJobs(storage, jobs), true);
  const loaded = loadJobs(storage);
  assert.deepEqual(
    loaded.map((job) => job.status),
    ['awaiting-parts', 'ready'],
  );
});

test('load keeps only the first job when ids repeat', () => {
  const good = makeJob();
  const duplicate = { ...good, customer: 'Someone Else' };
  const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify([good, duplicate]) });
  assert.deepEqual(loadJobs(storage), [good]);
});

test('load returns [] when getItem throws', () => {
  const storage = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {},
  };
  assert.deepEqual(loadJobs(storage), []);
});

test('save returns false instead of throwing when setItem throws', () => {
  const storage = {
    getItem: () => null,
    setItem: () => {
      throw new Error('full');
    },
  };
  assert.equal(saveJobs(storage, [makeJob()]), false);
});

test('load does not mutate the stored value', () => {
  const jobs = [makeJob()];
  const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify(jobs) });
  const before = storage._store[STORAGE_KEY];
  loadJobs(storage);
  assert.equal(storage._store[STORAGE_KEY], before);
});
