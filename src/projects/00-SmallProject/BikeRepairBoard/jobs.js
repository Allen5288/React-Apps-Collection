// jobs.js — the job rules for BikeRepairBoard, with no UI and no
// network. Kept pure (plain functions, no React) so the rules can
// be tested with node --test and reused by any front end — the same
// shape as the CafeOrderBoard case in this repo, so the two cases
// can be compared side by side.
//
// A job is { id, customer, phone, bike, services, parts,
// estimate_cents, status, promisedBy, createdAt }. Service lines
// are snapshots of the price list at booking time — { serviceId,
// name, price_cents, minutes } — and part lines are { partId, name,
// price_cents, qty }, so a later price change never rewrites what
// a customer was quoted. Money is in CENTS everywhere (see
// services.js); estimates are integer sums, never float maths.
//
// The status flow is one way: booked -> in-progress -> ready ->
// collected. Collected is terminal: the bike has left the shop and
// the job can no longer move or be cancelled. A cancelled job is
// removed from the list (there is no "cancelled" status to show on
// the board), and only a booked, in-progress or awaiting-parts job
// can be cancelled — once a job is ready the work is done and the
// sale stands.
//
// A job in progress can be put ON HOLD when a part has to be
// ordered: its status becomes awaiting-parts, and it cannot advance
// until it is resumed back to in-progress. The hold is the only
// branch off the main flow, and it is explicit — a job on hold is
// never silently advanced past the part it is waiting for.
//
// The workshop view shows only the jobs the shop still has to act
// on: ready first (bikes waiting at the counter), then in-progress,
// then awaiting-parts, then booked, oldest first within a status.
// Collected jobs are off the board; they count towards the takings
// only.
//
// Every failure returns a named reason, not a thrown error, so the
// UI can show the right message for each one instead of a generic
// "something went wrong". The job list is treated as immutable: a
// new array is returned, the old one is untouched, so React state
// updates stay predictable.
import { getService, getPart } from './services.js';

export const STATUS_FLOW = ['booked', 'in-progress', 'ready', 'collected'];

export const STATUS_LABELS = {
  booked: 'Booked',
  'in-progress': 'In progress',
  'awaiting-parts': 'Awaiting parts',
  ready: 'Ready',
  collected: 'Collected',
};

// Formats a cents amount for the screen only — the only place
// dollars appear. The stored value stays in cents.
export function formatPriceCents(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

// The estimate for a job, in cents, from its lines. Recomputed
// from the lines rather than trusting a stored estimate, so the
// two can never disagree.
export function jobTotal(job) {
  const services = job.services.reduce((sum, line) => sum + line.price_cents, 0);
  const parts = job.parts.reduce((sum, line) => sum + line.price_cents * line.qty, 0);
  return services + parts;
}

// Total labour minutes for a job, from its service lines — the
// workshop's rough guide to how long the job ties up a bench.
export function jobMinutes(job) {
  return job.services.reduce((sum, line) => sum + line.minutes, 0);
}

function validateJob({ customer, bike, services, parts, promisedBy }) {
  if (!customer || !customer.trim()) {
    return { ok: false, reason: 'missing-customer' };
  }
  if (!bike || !bike.trim()) {
    return { ok: false, reason: 'missing-bike' };
  }
  if (!Array.isArray(services) || services.length === 0) {
    return { ok: false, reason: 'empty-services' };
  }
  for (const serviceId of services) {
    if (!getService(serviceId)) {
      return { ok: false, reason: 'unknown-service' };
    }
  }
  if (parts !== undefined && parts !== null) {
    if (!Array.isArray(parts)) {
      return { ok: false, reason: 'invalid-parts' };
    }
    for (const part of parts) {
      if (!part || !getPart(part.partId)) {
        return { ok: false, reason: 'unknown-part' };
      }
      if (!Number.isInteger(part.qty) || part.qty <= 0) {
        return { ok: false, reason: 'invalid-part-qty' };
      }
    }
  }
  if (promisedBy !== undefined && promisedBy !== null && promisedBy !== '') {
    if (Number.isNaN(Date.parse(promisedBy))) {
      return { ok: false, reason: 'invalid-promised-date' };
    }
  }
  return { ok: true };
}

// Creates the job (with an id) when valid, otherwise returns the
// validation failure unchanged — the caller checks `ok` and never
// has to catch. Service and part lines are snapshots of the price
// list at booking time.
export function createJob(
  { customer, phone, bike, services, parts = [], promisedBy = null },
  jobs,
) {
  const validation = validateJob({ customer, bike, services, parts, promisedBy });
  if (!validation.ok) return validation;
  const nextId = jobs.reduce((max, job) => Math.max(max, job.id), 0) + 1;
  const serviceLines = services.map((serviceId) => {
    const service = getService(serviceId);
    return {
      serviceId: service.id,
      name: service.name,
      price_cents: service.price_cents,
      minutes: service.minutes,
    };
  });
  const partLines = parts.map((part) => {
    const cataloguePart = getPart(part.partId);
    return {
      partId: cataloguePart.id,
      name: cataloguePart.name,
      price_cents: cataloguePart.price_cents,
      qty: part.qty,
    };
  });
  const job = {
    id: nextId,
    customer: customer.trim(),
    phone: phone ? phone.trim() : '',
    bike: bike.trim(),
    services: serviceLines,
    parts: partLines,
    estimate_cents: 0,
    status: 'booked',
    promisedBy: promisedBy || null,
    createdAt: new Date().toISOString(),
  };
  job.estimate_cents = jobTotal(job);
  return { ok: true, job };
}

function findJob(jobs, id) {
  return jobs.find((job) => job.id === id) || null;
}

// Moves a job one step along the main flow. A job on hold cannot
// advance — it must be resumed first — and a collected job is
// terminal.
export function advanceJob(jobs, id) {
  const job = findJob(jobs, id);
  if (!job) return { ok: false, reason: 'unknown-job' };
  if (job.status === 'awaiting-parts') {
    return { ok: false, reason: 'on-hold' };
  }
  if (job.status === 'collected') {
    return { ok: false, reason: 'already-collected' };
  }
  const next = STATUS_FLOW[STATUS_FLOW.indexOf(job.status) + 1];
  return {
    ok: true,
    jobs: jobs.map((item) => (item.id === id ? { ...item, status: next } : item)),
  };
}

// Puts an in-progress job on hold while a part is ordered. Only
// in-progress jobs can be held — a booked job has not started, and
// a ready job is already done.
export function holdJob(jobs, id) {
  const job = findJob(jobs, id);
  if (!job) return { ok: false, reason: 'unknown-job' };
  if (job.status !== 'in-progress') {
    return { ok: false, reason: 'cannot-hold' };
  }
  return {
    ok: true,
    jobs: jobs.map((item) =>
      item.id === id ? { ...item, status: 'awaiting-parts' } : item,
    ),
  };
}

// Brings a job on hold back to in-progress once the part arrives.
export function resumeJob(jobs, id) {
  const job = findJob(jobs, id);
  if (!job) return { ok: false, reason: 'unknown-job' };
  if (job.status !== 'awaiting-parts') {
    return { ok: false, reason: 'not-on-hold' };
  }
  return {
    ok: true,
    jobs: jobs.map((item) =>
      item.id === id ? { ...item, status: 'in-progress' } : item,
    ),
  };
}

// Cancels a job and removes it from the board. Only a booked,
// in-progress or awaiting-parts job can be cancelled — once a job
// is ready the work is done, and once collected the money is taken.
export function cancelJob(jobs, id) {
  const job = findJob(jobs, id);
  if (!job) return { ok: false, reason: 'unknown-job' };
  if (job.status === 'ready' || job.status === 'collected') {
    return { ok: false, reason: 'cannot-cancel' };
  }
  return { ok: true, jobs: jobs.filter((item) => item.id !== id) };
}

// The workshop board: jobs still in the shop, ready first (bikes
// waiting at the counter), then in-progress, then awaiting-parts,
// then booked, oldest first within a status. Returns a new array;
// the input is untouched.
export function workshopQueue(jobs) {
  const rank = { ready: 0, 'in-progress': 1, 'awaiting-parts': 2, booked: 3 };
  return jobs
    .filter((job) => job.status !== 'collected')
    .sort((a, b) => {
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
      return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
    });
}

// The takings: collected jobs only. A cancelled job has left the
// board, so it never counts.
export function collectedRevenueCents(jobs) {
  return jobs
    .filter((job) => job.status === 'collected')
    .reduce((sum, job) => sum + job.estimate_cents, 0);
}
