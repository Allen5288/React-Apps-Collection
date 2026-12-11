// filters.js — the workshop filters and search for BikeRepairBoard.
// Pure functions over the jobs array (no React, no localStorage), so
// they can be tested with node --test — the same shape as jobs.js.
//
// The board can get long on a busy day, and the mechanic at the
// counter does not want to scroll it to find one bike. The status
// filter narrows the board to one stage of the flow (or 'all'), and
// the search finds a job by customer name, by bike, or by job
// number — the three things a customer actually says at the counter
// ("I'm Sam", "the blue Giant", "job 12"). A search matches on a
// case-insensitive substring of the customer or bike, or on the job
// id exactly (typed with or without the '#', so "#12" and "12" both
// find job 12). An empty search matches everything, so clearing the
// box restores the full board. The input list is never mutated and
// the order it arrives in is kept — the caller passes the
// workshopQueue order in, and the filtered board comes back in that
// same order.

// The dropdown options: 'all' plus the four statuses that appear on
// the board. Collected jobs are off the board (they count in the
// takings only), so 'collected' is not a board filter — filterJobs
// itself still accepts any status string for a list that has one.
export const FILTER_STATUSES = [
  'all',
  'booked',
  'in-progress',
  'awaiting-parts',
  'ready',
];

// Narrows a job list by status and search text. `status` is one of
// FILTER_STATUSES ('all' means no status filter); an unknown status
// matches nothing, rather than silently showing the whole board.
// `query` is matched case-insensitively against customer and bike,
// and exactly against the job id (with an optional leading '#').
// Both filters apply together: a job must pass the status filter
// AND the search to be shown.
export function filterJobs(jobs, { status = 'all', query = '' } = {}) {
  const needle = String(query || '')
    .trim()
    .toLowerCase()
    .replace(/^#/, '');
  return jobs.filter((job) => {
    if (status !== 'all' && job.status !== status) return false;
    if (needle === '') return true;
    if (job.customer.toLowerCase().includes(needle)) return true;
    if (job.bike.toLowerCase().includes(needle)) return true;
    if (String(job.id) === needle) return true;
    return false;
  });
}
