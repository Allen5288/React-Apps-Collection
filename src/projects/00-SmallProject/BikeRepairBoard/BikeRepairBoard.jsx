// BikeRepairBoard.jsx — the repair board screen for the bike shop case.
//
// The mechanic books a job (customer, bike, services, parts, promised
// date), the job joins the board, and the board shows it moving
// through booked -> in-progress -> ready -> collected. A job in
// progress can be put on hold while a part is ordered, and resumed
// when the part arrives. The component holds no job rules itself —
// it calls services.js / jobs.js for everything, so the rules stay
// testable without rendering anything (see the tests). State is kept
// in one place (jobs) and the takings are derived from it, so the
// screen can never disagree with the board about what the day has
// taken.
//
// Jobs persist in localStorage under one versioned key, so a refresh
// mid-service does not wipe the board. The load/save helpers live in
// storage.js (same shape as CafeOrderBoard's storage.js): a corrupt
// entry loads as an empty board and is left in place, a malformed
// stored job is dropped, and a failed save returns false instead of
// throwing — the screen warns about it rather than losing the job
// silently.
//
// "Try demo jobs" (seedDemo.js) loads six sample jobs across every
// status, so the board can be shown and tried without booking six
// jobs by hand. Loading twice never duplicates, and "Clear demo
// jobs" removes only the seeded ones, never a real job.
//
// The board can be narrowed with a status filter and a search box
// (customer, bike or job number) — the filters live in filters.js as
// pure functions, and the screen only holds the two filter values as
// state. Wired into src/App.js at /bikeRepairBoard.
//
// The day summary at the bottom (summary.js) is derived from the
// same jobs list: jobs per status, booked today, takings from
// collected jobs, the value still on the board, average estimate,
// overdue/due-today counts, bench minutes, top service and the
// busiest booking day. No collected-at time is stored, so takings
// cover every collected job on record, not only today's.
//
// A booked or in-progress job can be edited: the booking form is
// reused in edit mode (editingId set), and saving keeps the same id
// and status with the estimate recomputed. Jobs whose promised date
// has passed while unfinished are flagged overdue, with a count by
// the board heading and a badge on the job.
import { useEffect, useRef, useState } from 'react';
import { SERVICES, PARTS } from './services.js';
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
  formatPriceCents,
  jobMinutes,
  STATUS_FLOW,
  STATUS_LABELS,
} from './jobs.js';
import { filterJobs, FILTER_STATUSES } from './filters.js';
import { loadJobs, saveJobs } from './storage.js';
import { seedDemoJobs, clearDemoJobs, isDemoJob } from './seedDemo.js';
import { daySummary, SUMMARY_STATUSES } from './summary.js';

const REASON_MESSAGES = {
  'missing-customer': 'Add the customer name first.',
  'missing-bike': 'Add the bike first.',
  'empty-services': 'Pick at least one service.',
  'unknown-service': 'That service is not on the price list.',
  'unknown-part': 'That part is not on the price list.',
  'invalid-part-qty': 'Part quantities must be whole numbers above zero.',
  'invalid-promised-date': 'The promised date does not parse.',
  'unknown-job': 'That job is no longer on the board.',
  'on-hold': 'That job is waiting for a part — resume it first.',
  'already-collected': 'That bike has already left the shop.',
  'cannot-hold': 'Only a job in progress can be put on hold.',
  'not-on-hold': 'That job is not waiting for a part.',
  'cannot-cancel': 'A ready or collected job cannot be cancelled.',
  'cannot-edit': 'Only a booked or in-progress job can be edited.',
};

const NEXT_STEP = {
  booked: 'Start work',
  'in-progress': 'Mark ready',
  ready: 'Mark collected',
};

export default function BikeRepairBoard() {
  const [customer, setCustomer] = useState('');
  const [phone, setPhone] = useState('');
  const [bike, setBike] = useState('');
  const [promisedBy, setPromisedBy] = useState('');
  const [selectedServices, setSelectedServices] = useState([]);
  const [partQuantities, setPartQuantities] = useState({});
  const [jobs, setJobs] = useState(() =>
    loadJobs(typeof window !== 'undefined' ? window.localStorage : null),
  );
  const [message, setMessage] = useState('');
  const [saveFailed, setSaveFailed] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState(null);

  const firstRender = useRef(true);
  // Save on every change, except the first render: saving the
  // just-loaded list back would overwrite a corrupt entry with an
  // empty one before anyone has had a chance to look at it.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (typeof window !== 'undefined') {
      setSaveFailed(!saveJobs(window.localStorage, jobs));
    }
  }, [jobs]);

  function toggleService(serviceId) {
    setSelectedServices((current) =>
      current.includes(serviceId)
        ? current.filter((id) => id !== serviceId)
        : [...current, serviceId],
    );
  }

  function setPartQty(partId, value) {
    const qty = value === '' ? 0 : Number(value);
    setPartQuantities((current) => ({ ...current, [partId]: qty }));
  }

  function clearForm() {
    setCustomer('');
    setPhone('');
    setBike('');
    setPromisedBy('');
    setSelectedServices([]);
    setPartQuantities({});
    setEditingId(null);
  }

  function startEdit(job) {
    setCustomer(job.customer);
    setPhone(job.phone || '');
    setBike(job.bike);
    setPromisedBy(job.promisedBy || '');
    setSelectedServices(job.services.map((line) => line.serviceId));
    setPartQuantities(
      Object.fromEntries(job.parts.map((line) => [line.partId, line.qty])),
    );
    setEditingId(job.id);
    setMessage(`Editing job #${job.id}.`);
  }

  function submitJob() {
    const parts = Object.entries(partQuantities)
      .filter(([, qty]) => qty > 0)
      .map(([partId, qty]) => ({ partId, qty }));
    if (editingId !== null) {
      const result = editJob(jobs, editingId, {
        customer, phone, bike, services: selectedServices, parts, promisedBy,
      });
      if (!result.ok) {
        setMessage(REASON_MESSAGES[result.reason] || 'That job could not be updated.');
        return;
      }
      const edited = result.jobs.find((job) => job.id === editingId);
      setJobs(result.jobs);
      clearForm();
      setMessage(`Job #${edited.id} updated — estimate ${formatPriceCents(edited.estimate_cents)}.`);
      return;
    }
    const result = createJob(
      { customer, phone, bike, services: selectedServices, parts, promisedBy },
      jobs,
    );
    if (!result.ok) {
      setMessage(REASON_MESSAGES[result.reason] || 'That job could not be booked.');
      return;
    }
    setJobs((current) => [...current, result.job]);
    clearForm();
    setMessage(`Job #${result.job.id} booked — estimate ${formatPriceCents(result.job.estimate_cents)}.`);
  }

  function apply(action, id, successText) {
    const result = action(jobs, id);
    if (!result.ok) {
      setMessage(REASON_MESSAGES[result.reason] || 'That did not work.');
      return;
    }
    setJobs(result.jobs);
    setMessage(successText);
  }

  // Demo data: six sample jobs for a busy workshop day
  // (seedDemo.js). Loading twice never duplicates, and clearing
  // removes only the seeded jobs — see seedDemo.js.
  function handleLoadDemo() {
    const result = seedDemoJobs(jobs);
    setJobs(result.jobs);
    if (result.added === 0) {
      setMessage('Demo jobs are already on the board.');
    } else {
      setMessage(
        `Loaded ${result.added} demo job${result.added === 1 ? '' : 's'} for a busy workshop day — clear them with "Clear demo jobs" when you are done.`,
      );
    }
  }

  function handleClearDemo() {
    const result = clearDemoJobs(jobs);
    setJobs(result.jobs);
    if (editingId !== null && !result.jobs.some((job) => job.id === editingId)) {
      clearForm();
    }
    setMessage(
      result.removed === 0
        ? 'No demo jobs to clear.'
        : `Cleared ${result.removed} demo job${result.removed === 1 ? '' : 's'} — your other jobs are untouched.`,
    );
  }

  const hasDemoJobs = jobs.some(isDemoJob);

  const queue = workshopQueue(jobs);
  const visibleQueue = filterJobs(queue, { status: statusFilter, query: searchQuery });
  const summary = daySummary(jobs);
  const overdue = overdueJobs(jobs);

  return (
    <div>
      <h2>Bike Repair Board</h2>
      <p>
        Book a repair, watch it move through booked, in progress, ready
        and collected — and see what the shop has taken from the bikes
        that already left.
      </p>

      {message && <p>{message}</p>}
      {saveFailed && (
        <p>Warning: the board could not be saved — jobs will be lost if this tab closes.</p>
      )}

      <h3>{editingId !== null ? `Edit job #${editingId}` : 'Book a job'}</h3>
      <label>
        Customer
        <input value={customer} onChange={(event) => setCustomer(event.target.value)} />
      </label>
      <label>
        Phone (optional)
        <input value={phone} onChange={(event) => setPhone(event.target.value)} />
      </label>
      <label>
        Bike
        <input
          value={bike}
          onChange={(event) => setBike(event.target.value)}
          placeholder="e.g. Giant road bike, blue"
        />
      </label>
      <label>
        Promised by (optional)
        <input
          type="date"
          value={promisedBy}
          onChange={(event) => setPromisedBy(event.target.value)}
        />
      </label>

      <fieldset>
        <legend>Services</legend>
        {SERVICES.map((service) => (
          <label key={service.id}>
            <input
              type="checkbox"
              checked={selectedServices.includes(service.id)}
              onChange={() => toggleService(service.id)}
            />
            {service.name} — {formatPriceCents(service.price_cents)} ({service.minutes} min)
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>Parts (optional)</legend>
        {PARTS.map((part) => (
          <label key={part.id}>
            {part.name} — {formatPriceCents(part.price_cents)}
            <input
              type="number"
              min="0"
              value={partQuantities[part.id] || ''}
              onChange={(event) => setPartQty(part.id, event.target.value)}
            />
          </label>
        ))}
      </fieldset>

      <button type="button" onClick={submitJob}>
        {editingId !== null ? 'Save changes' : 'Book job'}
      </button>
      {editingId !== null && (
        <button type="button" onClick={clearForm}>
          Cancel edit
        </button>
      )}

      <div>
        <button type="button" onClick={handleLoadDemo}>Try demo jobs</button>
        {hasDemoJobs && (
          <button type="button" onClick={handleClearDemo}>Clear demo jobs</button>
        )}
      </div>
      <h3>Workshop board ({visibleQueue.length} of {queue.length} on the board){overdue.length > 0 && <> — {overdue.length} overdue</>}</h3>
      <label>
        Show
        <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          {FILTER_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status === 'all' ? 'All statuses' : STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Search
        <input
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Customer, bike or job #"
        />
      </label>
      {queue.length === 0 ? (
        <p>No jobs on the board yet — book the first one above.</p>
      ) : visibleQueue.length === 0 ? (
        <p>No jobs match that filter or search — clear the search or pick another status.</p>
      ) : (
        <ul>
          {visibleQueue.map((job) => (
            <li key={job.id}>
              <strong>#{job.id} — {job.customer}</strong> ({job.bike}) —{' '}
              {STATUS_LABELS[job.status]}{job.demo && <> — demo</>} — estimate{' '}
              {formatPriceCents(job.estimate_cents)} ({jobMinutes(job)} min)
              {job.promisedBy &&
                (isOverdue(job) ? (
                  <> — <strong>Overdue — promised {job.promisedBy}</strong></>
                ) : (
                  <> — promised {job.promisedBy}</>
                ))}
              <br />
              {job.services.map((line) => line.name).join(', ')}
              {job.parts.length > 0 && (
                <>; parts: {job.parts.map((line) => `${line.name} x${line.qty}`).join(', ')}</>
              )}
              <br />
              {job.status !== 'collected' && NEXT_STEP[job.status] && (
                <button
                  type="button"
                  onClick={() => {
                    const nextStatus = STATUS_FLOW[STATUS_FLOW.indexOf(job.status) + 1];
                    apply(advanceJob, job.id, `Job #${job.id} moved to ${STATUS_LABELS[nextStatus]}.`);
                  }}
                >
                  {NEXT_STEP[job.status]}
                </button>
              )}
              {job.status === 'in-progress' && (
                <button
                  type="button"
                  onClick={() => apply(holdJob, job.id, `Job #${job.id} is waiting for a part.`)}
                >
                  Hold for part
                </button>
              )}
              {job.status === 'awaiting-parts' && (
                <button
                  type="button"
                  onClick={() => apply(resumeJob, job.id, `Job #${job.id} is back in progress.`)}
                >
                  Part arrived — resume
                </button>
              )}
              {(job.status === 'booked' || job.status === 'in-progress') && (
                <button type="button" onClick={() => startEdit(job)}>
                  Edit
                </button>
              )}
              {job.status !== 'ready' && (
                <button
                  type="button"
                  onClick={() => apply(cancelJob, job.id, `Job #${job.id} cancelled.`)}
                >
                  Cancel
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <h3>Day summary</h3>
      {summary.totalJobs === 0 ? (
        <p>No jobs yet — the summary fills in as jobs are booked.</p>
      ) : (
        <ul>
          <li>
            Jobs: {summary.totalJobs} in total, {summary.onBoardJobs} still on
            the board ({SUMMARY_STATUSES.map(
              (status) => `${STATUS_LABELS[status]} ${summary.countsByStatus[status]}`,
            ).join(', ')})
          </li>
          <li>
            Booked today: {summary.bookedToday} (
            {formatPriceCents(summary.bookedTodayEstimateCents)} of estimates)
          </li>
          <li>
            Takings from collected jobs: {formatPriceCents(summary.takingsCents)}{' '}
            ({summary.collectedJobs} collected)
          </li>
          <li>
            Still on the board: {formatPriceCents(summary.outstandingEstimateCents)}{' '}
            of estimates, {summary.benchMinutesOnBoard} bench minutes
          </li>
          <li>Average estimate: {formatPriceCents(summary.averageEstimateCents)}</li>
          <li>
            Promised dates: {summary.dueTodayJobs} due today,{' '}
            {summary.overdueJobs} overdue
          </li>
          {summary.topService && (
            <li>
              Top service: {summary.topService.name} ({summary.topService.count}{' '}
              booked)
            </li>
          )}
          {summary.busiestBenchDay && (
            <li>
              Busiest booking day: {summary.busiestBenchDay.date} (
              {summary.busiestBenchDay.jobs} jobs,{' '}
              {summary.busiestBenchDay.benchMinutes} bench minutes)
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
