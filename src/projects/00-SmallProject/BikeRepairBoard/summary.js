// summary.js — day summary stats for BikeRepairBoard, pure like
// jobs.js / filters.js: no React, no localStorage, tested with
// node --test.
//
// Honest limits of the data: a job records when it was BOOKED
// (createdAt) but not when it was collected, so "takings" is every
// collected job on record, not strictly today's collections, and
// "busiest bench day" groups bench minutes by booking date — the
// day the work arrived — not by the day it was done. Money stays
// in integer cents; the average estimate is rounded to the nearest
// cent and is 0 when there are no jobs, never NaN.
import { isOverdue, jobMinutes, jobTotal } from './jobs.js';

export const SUMMARY_STATUSES = [
  'booked',
  'in-progress',
  'awaiting-parts',
  'ready',
  'collected',
];

function pad(n) {
  return String(n).padStart(2, '0');
}

// Local YYYY-MM-DD, matching the overdue rule in jobs.js: a Sydney
// shop's "today" is the local calendar day, not the UTC one.
function localDateString(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function todayString(today) {
  if (typeof today === 'string') return today.slice(0, 10);
  return localDateString(today instanceof Date ? today : new Date());
}

// The local calendar date a job was booked, or null when createdAt
// does not parse (such a job still counts in totals, just not in
// any date-based stat).
function bookedDate(job) {
  const created = new Date(job.createdAt);
  return Number.isNaN(created.getTime()) ? null : localDateString(created);
}

// Jobs per status, every status present (zero when none) so the
// screen can render the full list without checking for gaps.
export function countsByStatus(jobs) {
  const counts = Object.fromEntries(SUMMARY_STATUSES.map((status) => [status, 0]));
  for (const job of jobs) {
    if (Object.hasOwn(counts, job.status)) counts[job.status] += 1;
  }
  return counts;
}

// The most-booked service across all jobs, by service line count.
// Ties break by name so the result never depends on job order.
// Null when there are no jobs.
export function topService(jobs) {
  const byId = new Map();
  for (const job of jobs) {
    for (const line of job.services) {
      const entry = byId.get(line.serviceId) || {
        serviceId: line.serviceId,
        name: line.name,
        count: 0,
      };
      entry.count += 1;
      byId.set(line.serviceId, entry);
    }
  }
  const ranked = [...byId.values()].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name),
  );
  return ranked[0] || null;
}

// The booking date with the most bench minutes booked. Ties go to
// the earliest date. Null when no job has a parseable createdAt.
export function busiestBenchDay(jobs) {
  const byDate = new Map();
  for (const job of jobs) {
    const date = bookedDate(job);
    if (!date) continue;
    const entry = byDate.get(date) || { date, jobs: 0, benchMinutes: 0 };
    entry.jobs += 1;
    entry.benchMinutes += jobMinutes(job);
    byDate.set(date, entry);
  }
  const ranked = [...byDate.values()].sort(
    (a, b) => b.benchMinutes - a.benchMinutes || (a.date < b.date ? -1 : 1),
  );
  return ranked[0] || null;
}

// One snapshot for the close-of-day screen. Estimates are
// recomputed from lines (jobTotal), never trusted from storage.
export function daySummary(jobs, today = new Date()) {
  const date = todayString(today);
  const counts = countsByStatus(jobs);
  const onBoard = jobs.filter((job) => job.status !== 'collected');
  const bookedToday = jobs.filter((job) => bookedDate(job) === date);
  const totalEstimateCents = jobs.reduce((sum, job) => sum + jobTotal(job), 0);
  return {
    date,
    totalJobs: jobs.length,
    onBoardJobs: onBoard.length,
    countsByStatus: counts,
    bookedToday: bookedToday.length,
    bookedTodayEstimateCents: bookedToday.reduce(
      (sum, job) => sum + jobTotal(job),
      0,
    ),
    // Collected jobs only — every collection on record, since no
    // collected-at time is stored (see header).
    takingsCents: jobs
      .filter((job) => job.status === 'collected')
      .reduce((sum, job) => sum + jobTotal(job), 0),
    collectedJobs: counts.collected,
    // Work still in the shop: what the board is worth if every
    // unfinished job is finished and collected.
    outstandingEstimateCents: onBoard.reduce((sum, job) => sum + jobTotal(job), 0),
    averageEstimateCents:
      jobs.length === 0 ? 0 : Math.round(totalEstimateCents / jobs.length),
    overdueJobs: jobs.filter((job) => isOverdue(job, date)).length,
    dueTodayJobs: jobs.filter(
      (job) =>
        job.promisedBy &&
        String(job.promisedBy).slice(0, 10) === date &&
        job.status !== 'ready' &&
        job.status !== 'collected',
    ).length,
    benchMinutesOnBoard: onBoard.reduce((sum, job) => sum + jobMinutes(job), 0),
    topService: topService(jobs),
    busiestBenchDay: busiestBenchDay(jobs),
  };
}
