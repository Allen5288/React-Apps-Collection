// DogGroomingBoard.jsx — the appointment board screen for the
// dog grooming case.
//
// The counter books a dog in (owner, dog and size, service and
// add-ons, groomer, date and start time), the appointment joins
// the board, and the board shows the dog moving through booked
// -> checked in -> grooming -> ready -> collected, grouped by
// stage with the earliest appointment first. The component holds
// no booking rules itself — it calls services.js /
// appointments.js for everything, including the live quote under
// the form and each groomer's booked minutes for the chosen
// date, so the rules stay testable without rendering anything
// (see appointments.test.js).
//
// Prices are GST-inclusive AUD: the total shown is the total
// paid, with the GST component inside it stated for the receipt.
// A bigger dog costs more and takes longer; the quote shows
// both before the booking is taken.
//
// Day 2: the route is wired in src/App.js (/dogGroomingBoard)
// and appointments persist in localStorage via storage.js, so a
// refresh mid-morning does not wipe the board. A failed save
// (storage full or blocked) keeps the appointment on screen and
// warns that it is not saved, instead of losing it silently.
//
// Day 3: a still-booked appointment can be rescheduled (date,
// start time, groomer) or cancelled from the board; once a dog
// is checked in those buttons go away. Dogs needing the counter
// are flagged in place — start time passed without check-in, or
// ready past the expected finish but not collected — with a
// count at the top of the board. The flags are worked out from
// the clock on each render, never stored.
//
// Day 4: a first visit (nothing ever stored) loads demo seed
// appointments across every status, labelled demo and clearable
// without touching real bookings; a stored board — even an
// empty one — is never re-seeded. Board filters and search
// (status, date, groomer, dog or owner name) narrow what is
// shown; they are a view only and never change load, flags or
// what is stored.
//
// Day 5: a day summary for a chosen date — counts per status,
// each groomer's booked minutes against their cap, collected
// takings with demo appointments split out, busiest groomer and
// the uncollected count. It always covers the whole day; the
// board filters above it never narrow the numbers.
import { useEffect, useRef, useState } from 'react';
import {
  ADD_ONS,
  DOG_SIZES,
  GROOMERS,
  SERVICES,
  START_TIMES,
  getGroomer,
  getService,
} from './services.js';
import {
  advanceAppointment,
  appointmentEndMinutes,
  appointmentTotalCents,
  attentionAppointments,
  attentionFlags,
  boardGroups,
  cancelAppointment,
  canAdvance,
  canRescheduleOrCancel,
  clearDemoAppointments,
  createAppointment,
  daySummary,
  demoSeedAppointments,
  filterAppointments,
  formatDuration,
  formatPriceCents,
  groomerDayLoad,
  gstIncludedCents,
  hasActiveFilters,
  isDemoAppointment,
  localDateString,
  minutesLabel,
  quoteAppointment,
  rescheduleAppointment,
  STATUS_LABELS,
} from './appointments.js';
import {
  hasStoredAppointments,
  loadAppointments,
  saveAppointments,
} from './storage.js';

const REASON_MESSAGES = {
  missing_owner: 'Add the owner name first.',
  missing_dog: "Add the dog's name first.",
  invalid_date: 'Pick a valid appointment date.',
  date_in_past: 'That date has already passed — pick today or later.',
  unknown_service: 'Pick a service.',
  unknown_size: "Pick the dog's size.",
  missing_puppy_age: 'A puppy intro needs the puppy age in months.',
  puppy_too_young:
    'That puppy is under 3 months — too young for a salon groom yet.',
  puppy_too_old:
    'That dog has outgrown the puppy intro — book a bath or full groom instead.',
  unknown_addon: 'One of those add-ons is not on the price list.',
  addon_included:
    'That add-on is already included in the service — no need to charge for it twice.',
  unknown_groomer: 'Pick a groomer.',
  groomer_not_qualified:
    'That groomer does not do this service — pick another groomer.',
  unknown_start_time: 'Pick a start time.',
  start_passed:
    'That start time has already passed today — pick a later start, or tomorrow.',
  finishes_after_close:
    'That groom would run past the 5pm close — pick an earlier start.',
  groomer_busy:
    'That groomer already has a dog at that time — pick another start or groomer.',
  groomer_day_full:
    "That groomer's day is full — their booked grooming minutes are at the cap. Offer another groomer or another day.",
  already_collected: 'That dog has already been collected.',
  not_found: 'That appointment is no longer on the board.',
  not_booked:
    'That dog has already been checked in, so the appointment can no longer be moved or cancelled.',
};

const FLAG_MESSAGES = {
  start_passed: (flag) =>
    `Needs attention: start time passed ${formatDuration(flag.minutesLate)} ago without check-in.`,
  ready_not_collected: (flag) =>
    `Needs attention: ready and waiting ${formatDuration(flag.minutesWaiting)} past the expected finish — the owner may need a call.`,
};

const NEXT_STEP = {
  booked: 'Check in',
  'checked-in': 'Start grooming',
  grooming: 'Mark ready',
  ready: 'Mark collected',
};

export default function DogGroomingBoard() {
  const [ownerName, setOwnerName] = useState('');
  const [dogName, setDogName] = useState('');
  const [dogSize, setDogSize] = useState(DOG_SIZES[1].id);
  const [serviceId, setServiceId] = useState(SERVICES[1].id);
  const [puppyAgeMonths, setPuppyAgeMonths] = useState('');
  const [addOnIds, setAddOnIds] = useState([]);
  const [groomerId, setGroomerId] = useState(GROOMERS[0].id);
  const [date, setDate] = useState(() => localDateString(new Date()));
  const [startTimeId, setStartTimeId] = useState(START_TIMES[1].id);
  const [notes, setNotes] = useState('');
  const [appointments, setAppointments] = useState(() =>
    hasStoredAppointments(window.localStorage)
      ? loadAppointments(window.localStorage)
      : demoSeedAppointments(),
  );
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterDate, setFilterDate] = useState('');
  const [filterGroomerId, setFilterGroomerId] = useState('all');
  const [filterSearch, setFilterSearch] = useState('');
  const [summaryDate, setSummaryDate] = useState(() =>
    localDateString(new Date()),
  );
  const [message, setMessage] = useState('');
  const [saveFailed, setSaveFailed] = useState(false);
  // The appointment being rescheduled, with its draft diary slot.
  // Only one at a time: the counter moves one dog, then the next.
  const [editingId, setEditingId] = useState(null);
  const [editDate, setEditDate] = useState('');
  const [editStartTimeId, setEditStartTimeId] = useState('');
  const [editGroomerId, setEditGroomerId] = useState('');
  // Skip the first save: the board just loaded from storage, and
  // writing it straight back would overwrite a corrupt entry
  // before anyone could inspect it (see storage.js).
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setSaveFailed(!saveAppointments(window.localStorage, appointments));
  }, [appointments]);

  // Live quote from the same rules createAppointment snapshots.
  const quote = quoteAppointment({ serviceId, dogSize, addOnIds });
  const start = START_TIMES.find((entry) => entry.id === startTimeId);
  const filters = {
    status: filterStatus,
    date: filterDate,
    groomerId: filterGroomerId,
    search: filterSearch,
  };
  const filtersActive = hasActiveFilters(filters);
  const visibleAppointments = filterAppointments(appointments, filters);
  const hasDemoAppointments = appointments.some(isDemoAppointment);
  const summary = daySummary(appointments, summaryDate, new Date());

  function clearFilters() {
    setFilterStatus('all');
    setFilterDate('');
    setFilterGroomerId('all');
    setFilterSearch('');
  }

  function handleClearDemo() {
    const result = clearDemoAppointments(appointments);
    setAppointments(result.appointments);
    setEditingId(null);
    setMessage(
      `Cleared ${result.removed} demo appointment` +
        `${result.removed === 1 ? '' : 's'}. Real bookings are untouched.`,
    );
  }

  function toggleAddOn(addOnId) {
    setAddOnIds((current) =>
      current.includes(addOnId)
        ? current.filter((entry) => entry !== addOnId)
        : [...current, addOnId],
    );
  }

  function handleSubmit(event) {
    event.preventDefault();
    const result = createAppointment(
      {
        ownerName,
        dogName,
        dogSize,
        serviceId,
        puppyAgeMonths:
          puppyAgeMonths === '' ? undefined : Number(puppyAgeMonths),
        addOnIds,
        groomerId,
        date,
        startTimeId,
        notes,
        id: `appointment-${Date.now()}`,
      },
      appointments,
    );
    if (!result.ok) {
      setMessage(
        REASON_MESSAGES[result.reason] ?? 'That booking was refused.',
      );
      return;
    }
    setAppointments((current) => [...current, result.appointment]);
    setOwnerName('');
    setDogName('');
    setAddOnIds([]);
    setNotes('');
    setMessage(
      `Booked ${result.appointment.dogName} (${result.appointment.ownerName}) ` +
        `for a ${result.appointment.serviceName.toLowerCase()} with ` +
        `${getGroomer(result.appointment.groomerId).name} on ` +
        `${result.appointment.date} at ` +
        `${minutesLabel(result.appointment.startMinutes)}, ready about ` +
        `${minutesLabel(appointmentEndMinutes(result.appointment))}: ` +
        `${formatPriceCents(appointmentTotalCents(result.appointment))} ` +
        `(incl. GST).`,
    );
  }

  function handleCancel(appointment) {
    if (
      !window.confirm(
        `Cancel ${appointment.dogName}'s appointment on ${appointment.date} ` +
          `at ${minutesLabel(appointment.startMinutes)}? ` +
          'This frees the groomer for another dog.',
      )
    ) {
      return;
    }
    const result = cancelAppointment(appointments, appointment.id);
    if (!result.ok) {
      setMessage(
        REASON_MESSAGES[result.reason] ?? 'That appointment cannot be cancelled.',
      );
      return;
    }
    setAppointments(result.appointments);
    if (editingId === appointment.id) setEditingId(null);
    setMessage(
      `Cancelled ${appointment.dogName} (${appointment.ownerName}) on ` +
        `${appointment.date} at ${minutesLabel(appointment.startMinutes)}.`,
    );
  }

  function startReschedule(appointment) {
    setEditingId(appointment.id);
    setEditDate(appointment.date);
    setEditStartTimeId(appointment.startTimeId);
    setEditGroomerId(appointment.groomerId);
  }

  function handleReschedule(event, appointment) {
    event.preventDefault();
    const result = rescheduleAppointment(
      appointment,
      { date: editDate, startTimeId: editStartTimeId, groomerId: editGroomerId },
      appointments,
    );
    if (!result.ok) {
      setMessage(
        REASON_MESSAGES[result.reason] ?? 'That move was refused.',
      );
      return;
    }
    setAppointments((current) =>
      current.map((entry) =>
        entry.id === appointment.id ? result.appointment : entry,
      ),
    );
    setEditingId(null);
    setMessage(
      `Moved ${result.appointment.dogName} to ${result.appointment.date} ` +
        `at ${minutesLabel(result.appointment.startMinutes)} with ` +
        `${result.appointment.groomerName}, ready about ` +
        `${minutesLabel(appointmentEndMinutes(result.appointment))}. ` +
        'The quoted price is unchanged.',
    );
  }

  function handleAdvance(appointment) {
    const result = advanceAppointment(appointment);
    if (!result.ok) {
      setMessage(
        REASON_MESSAGES[result.reason] ?? 'That dog cannot move on.',
      );
      return;
    }
    setAppointments((current) =>
      current.map((entry) =>
        entry.id === appointment.id ? result.appointment : entry,
      ),
    );
    setMessage(
      `${result.appointment.dogName} is now ` +
        `${STATUS_LABELS[result.appointment.status].toLowerCase()}.`,
    );
  }

  return (
    <section>
      <h2>Dog Grooming Board</h2>
      <p>
        Book a dog in with a groomer, then move it along the board as it is
        checked in, groomed, readied and collected. Prices include GST and
        scale with the dog's size, and so does the time booked — a groomer
        grooms one dog at a time, up to a daily cap of grooming minutes.
      </p>

      <form onSubmit={handleSubmit}>
        <label>
          Owner
          <input
            value={ownerName}
            onChange={(event) => setOwnerName(event.target.value)}
            placeholder="Owner name"
          />
        </label>
        <label>
          Dog
          <input
            value={dogName}
            onChange={(event) => setDogName(event.target.value)}
            placeholder="Dog's name"
          />
        </label>
        <label>
          Dog size
          <select
            value={dogSize}
            onChange={(event) => setDogSize(event.target.value)}
          >
            {DOG_SIZES.map((size) => (
              <option key={size.id} value={size.id}>
                {size.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Service
          <select
            value={serviceId}
            onChange={(event) => setServiceId(event.target.value)}
          >
            {SERVICES.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name} — from {formatPriceCents(service.basePriceCents)}{' '}
                (small dog), {formatDuration(service.baseMinutes)}
              </option>
            ))}
          </select>
        </label>
        <p>{getService(serviceId)?.description}</p>
        {serviceId === 'puppy-intro' ? (
          <label>
            Puppy age (months, 3 to 6)
            <input
              type="number"
              min="0"
              step="1"
              value={puppyAgeMonths}
              onChange={(event) => setPuppyAgeMonths(event.target.value)}
            />
          </label>
        ) : null}

        <fieldset>
          <legend>Add-ons (GST-inclusive)</legend>
          {ADD_ONS.map((addOn) => (
            <label key={addOn.id}>
              <input
                type="checkbox"
                checked={addOnIds.includes(addOn.id)}
                onChange={() => toggleAddOn(addOn.id)}
              />
              {addOn.name} — {formatPriceCents(addOn.priceCents)},{' '}
              {formatDuration(addOn.minutes)}
              {addOn.includedIn.includes(serviceId)
                ? ' (already included in this service)'
                : ''}
            </label>
          ))}
        </fieldset>

        <label>
          Groomer
          <select
            value={groomerId}
            onChange={(event) => setGroomerId(event.target.value)}
          >
            {GROOMERS.map((groomer) => {
              const load = groomerDayLoad(appointments, date, groomer.id);
              return (
                <option key={groomer.id} value={groomer.id}>
                  {groomer.name} — {formatDuration(load.remainingMinutes)} of{' '}
                  {formatDuration(load.maxMinutes)} left on {date}
                  {groomer.skills.includes(serviceId)
                    ? ''
                    : ' (does not do this service)'}
                </option>
              );
            })}
          </select>
        </label>
        <label>
          Date
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
        <label>
          Start time
          <select
            value={startTimeId}
            onChange={(event) => setStartTimeId(event.target.value)}
          >
            {START_TIMES.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Notes
          <input
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Nervous, skin condition, style wanted..."
          />
        </label>

        {quote ? (
          <p>
            Quote {formatPriceCents(quote.totalCents)} incl. GST (GST
            component {formatPriceCents(gstIncludedCents(quote.totalCents))}),
            takes about {formatDuration(quote.durationMinutes)}
            {start
              ? `, ready about ${minutesLabel(start.startMinutes + quote.durationMinutes)}`
              : ''}
            .
            {quote.includedAddOnIds.length > 0
              ? ' One add-on is already included in this service and will be refused.'
              : ''}
          </p>
        ) : null}
        <button type="submit">Book appointment</button>
      </form>

      {message ? <p role="status">{message}</p> : null}
      {saveFailed ? (
        <p role="alert">
          This browser could not save the board (storage full or blocked).
          Appointments stay on screen, but a refresh will lose the latest
          changes.
        </p>
      ) : null}

      {(() => {
        const needing = attentionAppointments(appointments, new Date());
        return needing.length > 0 ? (
          <p role="alert">
            {needing.length} dog{needing.length === 1 ? '' : 's'} need
            {needing.length === 1 ? 's' : ''} attention:{' '}
            {needing
              .map((entry) => entry.appointment.dogName)
              .join(', ')}
            . They are flagged on the board below.
          </p>
        ) : null;
      })()}

      <fieldset>
        <legend>Find a dog</legend>
        <label>
          Status
          <select
            value={filterStatus}
            onChange={(event) => setFilterStatus(event.target.value)}
          >
            <option value="all">All statuses</option>
            {Object.entries(STATUS_LABELS).map(([status, label]) => (
              <option key={status} value={status}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Date
          <input
            type="date"
            value={filterDate}
            onChange={(event) => setFilterDate(event.target.value)}
          />
        </label>
        <label>
          Groomer
          <select
            value={filterGroomerId}
            onChange={(event) => setFilterGroomerId(event.target.value)}
          >
            <option value="all">All groomers</option>
            {GROOMERS.map((groomer) => (
              <option key={groomer.id} value={groomer.id}>
                {groomer.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Dog or owner
          <input
            value={filterSearch}
            onChange={(event) => setFilterSearch(event.target.value)}
            placeholder="Search dog or owner name"
          />
        </label>
        {filtersActive ? (
          <button type="button" onClick={clearFilters}>
            Clear filters
          </button>
        ) : null}
        <p role="status">
          Showing {visibleAppointments.length} of {appointments.length}{' '}
          appointments.
        </p>
      </fieldset>

      {hasDemoAppointments ? (
        <p>
          Demo appointments are labelled (demo) on the board.{' '}
          <button type="button" onClick={handleClearDemo}>
            Clear demo appointments
          </button>
        </p>
      ) : null}
      {appointments.length === 0 ? (
        <p>
          The board is empty.{' '}
          <button
            type="button"
            onClick={() => setAppointments(demoSeedAppointments())}
          >
            Load demo appointments
          </button>
        </p>
      ) : null}
      {filtersActive &&
      visibleAppointments.length === 0 &&
      appointments.length > 0 ? (
        <p>No appointments match those filters — clear them to see the board.</p>
      ) : null}

      <section>
        <h3>Day summary</h3>
        <label>
          Summary date{' '}
          <input
            type="date"
            value={summaryDate}
            onChange={(event) => setSummaryDate(event.target.value)}
          />
        </label>
        <p>
          {summary.total} appointment{summary.total === 1 ? '' : 's'} on{' '}
          {summaryDate || 'that date'} — the whole day, whatever the
          filters above are showing.
        </p>
        <ul>
          {Object.entries(STATUS_LABELS).map(([status, label]) => (
            <li key={status}>
              {label}: {summary.countsByStatus[status]}
            </li>
          ))}
        </ul>
        <ul>
          {summary.groomers.map((groomer) => (
            <li key={groomer.groomerId}>
              {groomer.name}: {groomer.count} dog
              {groomer.count === 1 ? '' : 's'},{' '}
              {formatDuration(groomer.bookedMinutes)} booked of{' '}
              {formatDuration(groomer.maxMinutes)} cap (
              {groomer.capUsedPercent}%),{' '}
              {formatDuration(groomer.remainingMinutes)} left
            </li>
          ))}
        </ul>
        <p>
          Takings from collected dogs: {formatPriceCents(summary.takingsCents)}{' '}
          from {summary.realCollectedCount} real appointment
          {summary.realCollectedCount === 1 ? '' : 's'} (GST included:{' '}
          {formatPriceCents(summary.gstIncludedInTakingsCents)}).
          {summary.demoCollectedCount > 0
            ? ` Demo collected: ${formatPriceCents(summary.demoTakingsCents)} from ${summary.demoCollectedCount} demo appointment${summary.demoCollectedCount === 1 ? '' : 's'} — not counted in takings.`
            : ''}
        </p>
        <p>
          Booked value for the day: {formatPriceCents(summary.realBookedValueCents)}{' '}
          real
          {summary.demoBookedValueCents > 0
            ? ` plus ${formatPriceCents(summary.demoBookedValueCents)} demo`
            : ''}
          . Still to collect: {summary.uncollectedCount} dog
          {summary.uncollectedCount === 1 ? '' : 's'} (
          {summary.readyNotCollectedCount} ready and waiting), worth{' '}
          {formatPriceCents(summary.uncollectedRealValueCents)} real
          {summary.uncollectedDemoValueCents > 0
            ? ` plus ${formatPriceCents(summary.uncollectedDemoValueCents)} demo`
            : ''}
          .
        </p>
        <p>
          {summary.busiestGroomer
            ? `Busiest groomer: ${summary.busiestGroomer.name} with ${formatDuration(summary.busiestGroomer.bookedMinutes)} booked.`
            : 'No groomer has a dog booked that day yet.'}{' '}
          {summary.attentionCount > 0
            ? `Needs attention that day: ${summary.attentionDogNames.join(', ')}.`
            : 'Nothing needs attention that day.'}
        </p>
      </section>

      {boardGroups(visibleAppointments).map((group) => (
        <section key={group.status}>
          <h3>
            {group.label} ({group.appointments.length})
          </h3>
          {group.appointments.length === 0 ? (
            <p>{filtersActive ? 'No matching dogs here.' : 'No dogs here yet.'}</p>
          ) : (
            <ul>
              {group.appointments.map((appointment) => (
                <li key={appointment.id}>
                  <strong>{appointment.dogName}</strong> ({appointment.ownerName}
                  ){isDemoAppointment(appointment) ? ' (demo)' : ''} —{' '}
                  {appointment.serviceName},{' '}
                  {DOG_SIZES.find((size) => size.id === appointment.dogSize)
                    ?.label ?? appointment.dogSize}
                  , with {appointment.groomerName}, {appointment.date}{' '}
                  {minutesLabel(appointment.startMinutes)}–
                  {minutesLabel(appointmentEndMinutes(appointment))}
                  {appointment.addOns.length > 0 ? (
                    <ul>
                      {appointment.addOns.map((addOn) => (
                        <li key={addOn.addOnId}>
                          {addOn.name} ({formatPriceCents(addOn.priceCents)})
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {appointment.notes ? <p>Notes: {appointment.notes}</p> : null}
                  Total {formatPriceCents(appointmentTotalCents(appointment))}{' '}
                  incl. GST
                  {attentionFlags(appointment, new Date()).map((flag) => (
                    <p key={flag.kind} role="alert">
                      <strong>{FLAG_MESSAGES[flag.kind](flag)}</strong>
                    </p>
                  ))}
                  {canAdvance(appointment) ? (
                    <button
                      type="button"
                      onClick={() => handleAdvance(appointment)}
                    >
                      {NEXT_STEP[appointment.status]}
                    </button>
                  ) : null}
                  {canRescheduleOrCancel(appointment) ? (
                    <>
                      <button
                        type="button"
                        onClick={() => startReschedule(appointment)}
                      >
                        Reschedule
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancel(appointment)}
                      >
                        Cancel appointment
                      </button>
                    </>
                  ) : null}
                  {editingId === appointment.id ? (
                    <form
                      onSubmit={(event) =>
                        handleReschedule(event, appointment)
                      }
                    >
                      <label>
                        New date
                        <input
                          type="date"
                          value={editDate}
                          onChange={(event) => setEditDate(event.target.value)}
                        />
                      </label>
                      <label>
                        New start time
                        <select
                          value={editStartTimeId}
                          onChange={(event) =>
                            setEditStartTimeId(event.target.value)
                          }
                        >
                          {START_TIMES.map((entry) => (
                            <option key={entry.id} value={entry.id}>
                              {entry.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Groomer
                        <select
                          value={editGroomerId}
                          onChange={(event) =>
                            setEditGroomerId(event.target.value)
                          }
                        >
                          {GROOMERS.map((groomer) => (
                            <option key={groomer.id} value={groomer.id}>
                              {groomer.name}
                              {groomer.skills.includes(appointment.serviceId)
                                ? ''
                                : ' (does not do this service)'}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button type="submit">Save new time</button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                      >
                        Keep original time
                      </button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </section>
  );
}
