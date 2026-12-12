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
// A booked or in-progress job can be EDITED — services and parts
// change, the id, status and created date do not, and the estimate
// is recomputed from the new lines. Once a job is awaiting parts,
// ready or collected it can no longer be edited: the parts are
// ordered, the work is done, or the bike has left. A job whose
// promised date has passed while the work is unfinished is OVERDUE;
// due today is not overdue, and ready/collected jobs never are.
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

// Snapshot lines for a set of service ids and part quantities, from
// the price list as it stands now. Shared by createJob and editJob
// so snapshotting exists in exactly one place.
function buildLines(services, parts) {
  const serviceLines = services.map((serviceId) => {
    const service = getService(serviceId);
    return {
      serviceId: service.id,
      name: service.name,
      price_cents: service.price_cents,
      minutes: service.minutes,
    };
  });
  const partLines = (parts || []).map((part) => {
    const cataloguePart = getPart(part.partId);
    return {
      partId: cataloguePart.id,
      name: cataloguePart.name,
      price_cents: cataloguePart.price_cents,
      qty: part.qty,
    };
  });
  return { serviceLines, partLines };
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
  const { serviceLines, partLines } = buildLines(services, parts);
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

// Edits a booked or in-progress job. Changes merge over the existing
// job: an omitted field keeps its current value, while
// promisedBy: '' (or null) and phone: '' clear those fields. The
// merged values go through the same validation as a new booking, so
// the named reasons match and a failed edit leaves the list
// untouched. If services/parts are omitted the original snapshot
// lines are kept — a phone-only edit must not re-price the job from
// today's price list; if they are provided, lines are re-snapshotted.
// Id, status and createdAt never change; the estimate is recomputed.
export function editJob(jobs, id, changes = {}) {
  const job = findJob(jobs, id);
  if (!job) return { ok: false, reason: 'unknown-job' };
  if (job.status !== 'booked' && job.status !== 'in-progress') {
    return { ok: false, reason: 'cannot-edit' };
  }
  const merged = {
    customer: changes.customer !== undefined ? changes.customer : job.customer,
    phone: changes.phone !== undefined ? changes.phone : job.phone,
    bike: changes.bike !== undefined ? changes.bike : job.bike,
    services:
      changes.services !== undefined
        ? changes.services
        : job.services.map((line) => line.serviceId),
    parts:
      changes.parts !== undefined
        ? changes.parts
        : job.parts.map((line) => ({ partId: line.partId, qty: line.qty })),
    promisedBy:
      changes.promisedBy !== undefined ? changes.promisedBy : job.promisedBy,
  };
  const validation = validateJob(merged);
  if (!validation.ok) return validation;
  const lines =
    changes.services !== undefined || changes.parts !== undefined
      ? buildLines(merged.services, merged.parts)
      : { serviceLines: job.services, partLines: job.parts };
  const edited = {
    ...job,
    customer: merged.customer.trim(),
    phone: merged.phone ? merged.phone.trim() : '',
    bike: merged.bike.trim(),
    services: lines.serviceLines,
    parts: lines.partLines,
    promisedBy: merged.promisedBy || null,
  };
  edited.estimate_cents = jobTotal(edited);
  return {
    ok: true,
    jobs: jobs.map((item) => (item.id === id ? edited : item)),
  };
}

function todayString(today) {
  if (typeof today === 'string') return today.slice(0, 10);
  const date = today instanceof Date ? today : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Overdue means the promised date is before today and the work is
// not finished. Calendar dates are compared as YYYY-MM-DD strings —
// Date.parse on that shape is UTC midnight, which would flag a job
// a day early in Sydney. Due today is not overdue; ready and
// collected jobs never are.
export function isOverdue(job, today = new Date()) {
  if (!job.promisedBy) return false;
  if (job.status === 'ready' || job.status === 'collected') return false;
  return String(job.promisedBy).slice(0, 10) < todayString(today);
}

// The overdue jobs, in the order they arrive.
export function overdueJobs(jobs, today = new Date()) {
  return jobs.filter((job) => isOverdue(job, today));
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
