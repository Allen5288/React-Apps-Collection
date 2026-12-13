// seedDemo.js — demo jobs for the BikeRepairBoard screen.
//
// "Try demo jobs" loads six realistic jobs for a busy workshop
// day — spread across the board (one collected, one ready, one
// in progress, one awaiting parts, two booked) — so the screen
// can be shown, filtered, searched, edited and advanced without
// booking six jobs by hand first. One job is promised yesterday
// and still unfinished, so the overdue flag shows too. "Clear
// demo jobs" removes only those seeded jobs, never a real one.
//
// The seed is built through createJob, advanceJob and holdJob
// (jobs.js), so a demo job is only ever a job the normal rules
// would accept: the services and parts are real price-list
// entries, the estimate is recomputed from the snapshot lines,
// and the status is reached by walking the flow (the
// awaiting-parts job is advanced, then held, exactly as the
// mechanic would do it). Seeded jobs carry `demo: true`, which
// is how clearing finds them and how the screen knows one is
// already there.
//
// Two rules, both about not surprising the workshop:
// - Seeding twice never duplicates: an entry is skipped when a
//   demo job for the same customer, bike and lines is already
//   on the board. The button can be pressed as often as anyone
//   likes.
// - Seeding never changes the jobs it was given: a new array is
//   returned, the old one is untouched (same shape as jobs.js).
//   A real job is never touched, whatever it holds.
//
// Times are relative to now (minutesAgo, promisedInDays), so
// the demo stays plausible whenever it is pressed — a fixed
// promised date would stop being overdue the day after it was
// written. Pass a `now` date in tests to pin the times.
import { createJob, advanceJob, holdJob, STATUS_FLOW } from './jobs.js';

// One entry per demo job: who, which bike, the services and
// parts, the status it should be in, how many minutes ago it
// was booked, and the promised date as a day offset from today
// (negative means the promise has already passed). The board
// order in the seed is the day as it happened, oldest first.
export const DEMO_SEED = [
  {
    customer: 'Ava Nguyen',
    phone: '0412 000 001',
    bike: 'Trek FX hybrid, silver',
    services: ['puncture-repair'],
    parts: [{ partId: 'inner-tube-700c', qty: 1 }],
    status: 'collected',
    minutesAgo: 300,
    promisedInDays: 0,
  },
  {
    customer: 'Sam Patel',
    phone: '0412 000 002',
    bike: 'Merida road bike, red',
    services: ['standard-service'],
    parts: [{ partId: 'chain-11spd', qty: 1 }],
    status: 'ready',
    minutesAgo: 240,
    promisedInDays: 0,
  },
  {
    customer: 'Noah Williams',
    phone: '0412 000 003',
    bike: 'Specialized mountain bike, black',
    services: ['full-service'],
    parts: [{ partId: 'tyre-700x28', qty: 1 }],
    status: 'in-progress',
    minutesAgo: 180,
    promisedInDays: 1,
  },
  {
    customer: 'Emma Brown',
    phone: '0412 000 004',
    bike: 'Norco e-bike, blue',
    services: ['ebike-diagnostic'],
    parts: [{ partId: 'gear-cable', qty: 1 }],
    status: 'awaiting-parts',
    minutesAgo: 120,
    promisedInDays: -1,
  },
  {
    customer: 'Oliver Smith',
    phone: '0412 000 005',
    bike: 'Giant commuter, green',
    services: ['brake-service', 'gear-service'],
    parts: [{ partId: 'brake-pads-pair', qty: 1 }],
    status: 'booked',
    minutesAgo: 60,
    promisedInDays: 2,
  },
  {
    customer: 'Isla Taylor',
    phone: '0412 000 006',
    bike: 'Reid city bike, cream',
    services: ['safety-check'],
    parts: [],
    status: 'booked',
    minutesAgo: 30,
    promisedInDays: 3,
  },
];

export function isDemoJob(job) {
  return Boolean(job && job.demo === true);
}

// A job as one string — the dedupe key. The lines are sorted
// first, so the same job built in a different order still
// matches. Works for a seed entry (service ids, part ids) and
// for a stored job (snapshot lines) alike.
function jobSignature({ customer, bike, services, parts }) {
  const serviceIds = services
    .map((line) => (typeof line === 'string' ? line : line.serviceId))
    .sort()
    .join(',');
  const partLines = [...parts]
    .sort((a, b) => (a.partId < b.partId ? -1 : a.partId > b.partId ? 1 : 0))
    .map((line) => `${line.partId}:${line.qty}`)
    .join(',');
  return `${customer}|${bike}|${serviceIds}|${partLines}`;
}

// The promised date for a seed entry: today plus the offset, as
// a YYYY-MM-DD string, the shape the booking form produces.
function promisedDate(now, promisedInDays) {
  const date = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + promisedInDays),
  );
  return date.toISOString().slice(0, 10);
}

// Load the demo jobs onto the board. Returns
// { jobs, added, skipped }: `added` is how many went in,
// `skipped` lists the entries that did not, with the reason
// ('already-seeded', or the jobs.js reason such as
// 'unknown-service' if the price list ever drops a seeded
// service).
export function seedDemoJobs(jobs, now = new Date()) {
  let current = jobs;
  let added = 0;
  const skipped = [];
  for (const entry of DEMO_SEED) {
    const signature = jobSignature(entry);
    if (
      current.some((job) => isDemoJob(job) && jobSignature(job) === signature)
    ) {
      skipped.push({ ...entry, reason: 'already-seeded' });
      continue;
    }
    const created = createJob(
      {
        customer: entry.customer,
        phone: entry.phone,
        bike: entry.bike,
        services: entry.services,
        parts: entry.parts,
        promisedBy: promisedDate(now, entry.promisedInDays),
      },
      current,
    );
    if (!created.ok) {
      skipped.push({ ...entry, reason: created.reason });
      continue;
    }
    // Walk the status flow to the seeded status. Awaiting parts
    // is off the flow: advance to in-progress, then hold, the
    // same two steps the mechanic takes. Then set the booked
    // time so the board order looks like a real day. A collected
    // job is the only one that counts in the takings — exactly
    // one seed is collected, so the takings after seeding are
    // that job alone.
    let board = [...current, created.job];
    const steps =
      entry.status === 'awaiting-parts'
        ? STATUS_FLOW.indexOf('in-progress')
        : STATUS_FLOW.indexOf(entry.status);
    let ok = true;
    for (let i = 0; i < steps; i += 1) {
      const advanced = advanceJob(board, created.job.id);
      if (!advanced.ok) {
        ok = false;
        break;
      }
      board = advanced.jobs;
    }
    if (ok && entry.status === 'awaiting-parts') {
      const held = holdJob(board, created.job.id);
      if (!held.ok) {
        ok = false;
      } else {
        board = held.jobs;
      }
    }
    if (!ok) {
      skipped.push({ ...entry, reason: 'cannot-advance' });
      continue;
    }
    const seeded = {
      ...board.find((job) => job.id === created.job.id),
      createdAt: new Date(now.getTime() - entry.minutesAgo * 60000).toISOString(),
      demo: true,
    };
    current = board.map((job) => (job.id === seeded.id ? seeded : job));
    added += 1;
  }
  return { jobs: current, added, skipped };
}

// Remove only the seeded jobs. Returns { jobs, removed } —
// real jobs are never touched.
export function clearDemoJobs(jobs) {
  const remaining = jobs.filter((job) => !isDemoJob(job));
  return { jobs: remaining, removed: jobs.length - remaining.length };
}
