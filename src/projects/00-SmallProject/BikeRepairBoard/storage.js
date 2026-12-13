// storage.js — localStorage persistence for BikeRepairBoard jobs.
//
// The jobs live in the browser's localStorage under one versioned
// key, so closing the tab (or the browser) no longer wipes the
// workshop board. The key is the same one the screen used inline
// on days 1-3, so jobs already saved in a browser survive the
// move into this module. The functions take the storage object as
// an argument instead of reaching for window.localStorage
// themselves — that keeps them testable with node --test (no DOM)
// and honest about what they need. This is the same shape as
// CafeOrderBoard's storage.js, so the two cases can be compared
// side by side.
//
// Three rules, all about not losing the shop's jobs:
// - A corrupt entry loads as an empty list, never a crash — the
//   screen must open even when the stored JSON is broken. Loading
//   never writes, so a corrupt entry is left in place for the
//   operator to inspect instead of being silently overwritten.
// - Only well-formed jobs are kept: an object with a numeric id,
//   a customer and a bike, a non-empty services list of proper
//   snapshot lines, a parts list of proper snapshot lines, a
//   status the board knows (including awaiting-parts, which is
//   not in STATUS_FLOW), and an estimate that matches its lines
//   (see jobs.js). A stored entry that fails any of those is
//   dropped, not allowed to break the queue order, the overdue
//   flag or the takings downstream. Duplicate ids keep the first
//   job only — two jobs with one id would edit and cancel
//   together. A job the rules created always passes, so a real
//   job is never dropped.
// - A failed save returns false instead of throwing —
//   localStorage can be full or unavailable (private mode), and a
//   job the mechanic just booked must not disappear into an
//   uncaught error. The component shows the job either way and
//   warns that it is not saved; the return value is there so the
//   warning can be shown.
import { STATUS_LABELS, jobTotal } from './jobs.js';

export const STORAGE_KEY = 'bike-repair-board-v1';

function isValidJob(job) {
  if (!job || typeof job !== 'object') return false;
  if (!Number.isInteger(job.id) || job.id <= 0) return false;
  if (typeof job.customer !== 'string' || !job.customer.trim()) return false;
  if (typeof job.bike !== 'string' || !job.bike.trim()) return false;
  if (typeof job.phone !== 'string') return false;
  if (!Array.isArray(job.services) || job.services.length === 0) return false;
  for (const line of job.services) {
    if (!line || typeof line !== 'object') return false;
    if (typeof line.serviceId !== 'string' || typeof line.name !== 'string') return false;
    if (!Number.isInteger(line.price_cents) || line.price_cents < 0) return false;
    if (!Number.isInteger(line.minutes) || line.minutes < 0) return false;
  }
  if (!Array.isArray(job.parts)) return false;
  for (const line of job.parts) {
    if (!line || typeof line !== 'object') return false;
    if (typeof line.partId !== 'string' || typeof line.name !== 'string') return false;
    if (!Number.isInteger(line.price_cents) || line.price_cents < 0) return false;
    if (!Number.isInteger(line.qty) || line.qty <= 0) return false;
  }
  // STATUS_LABELS, not STATUS_FLOW: awaiting-parts is a real
  // status on the board but sits off the main flow.
  if (!Object.prototype.hasOwnProperty.call(STATUS_LABELS, job.status)) return false;
  if (!Number.isInteger(job.estimate_cents) || job.estimate_cents < 0) return false;
  // The stored estimate must agree with its lines — a hand-edited
  // or half-written entry is corrupt, not a job.
  if (job.estimate_cents !== jobTotal(job)) return false;
  if (
    job.promisedBy !== null &&
    (typeof job.promisedBy !== 'string' || Number.isNaN(Date.parse(job.promisedBy)))
  ) {
    return false;
  }
  if (typeof job.createdAt !== 'string' || Number.isNaN(Date.parse(job.createdAt))) {
    return false;
  }
  if (job.demo !== undefined && typeof job.demo !== 'boolean') return false;
  return true;
}

export function loadJobs(storage) {
  if (!storage) return [];
  let raw;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return [];
  }
  if (raw === null || raw === undefined) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Corrupt JSON: empty list, and no write — the stored value is
    // left alone so it can be inspected, not destroyed.
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const seenIds = new Set();
  return parsed.filter((job) => {
    if (!isValidJob(job) || seenIds.has(job.id)) return false;
    seenIds.add(job.id);
    return true;
  });
}

export function saveJobs(storage, jobs) {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(jobs));
    return true;
  } catch {
    // Full, blocked, or unavailable storage: report it, do not throw.
    return false;
  }
}
