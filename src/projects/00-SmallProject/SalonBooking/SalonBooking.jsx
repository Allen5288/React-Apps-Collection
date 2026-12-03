// SalonBooking.jsx — the booking screen for the salon case.
// A customer picks a service, a stylist, a date, and a free slot,
// enters a name and phone, and books. The component holds no booking
// rules itself — it calls booking.js / slots.js / stylists.js for
// everything, so the rules stay testable without rendering anything
// (see the tests). State is kept in one place (bookings) and the
// slot list is derived from it, so the screen can never show a slot
// as free that the rules say is taken. Bookings persist in
// localStorage (storage.js, commit 2): closing the tab no longer
// wipes the book. The stylist picker (commit 3) lists only the
// stylists who offer the chosen service and are not off that day.
// The booking summary (commit 4, summary.js) is derived from the
// same bookings list — one line per booking, the total price, the
// total chair time, and a per-stylist breakdown.
import { useEffect, useMemo, useRef, useState } from 'react';
import { SERVICES } from './services.js';
import { getStylist, stylistsForService } from './stylists.js';
import { availableSlots } from './slots.js';
import { createBooking, cancelBooking } from './booking.js';
import { loadBookings, saveBookings } from './storage.js';
import {
  bookingSummaryLines,
  totalPriceAud,
  totalDurationMinutes,
  breakdownByStylist,
  formatPriceAud,
  formatMinutes,
} from './summary.js';

const REASONS = {
  'unknown-service': 'That service is not on the menu.',
  'invalid-date': 'Pick a valid date.',
  'unknown-stylist': 'That stylist does not work here.',
  'stylist-unavailable': 'That stylist does not offer this service on that day — pick another stylist or day.',
  'slot-unavailable': 'That slot is taken or does not fit before closing — pick another.',
  'name-required': 'Please enter your name.',
  'phone-required': 'Please enter a phone number so the salon can confirm.',
};

export default function SalonBooking() {
  const [serviceId, setServiceId] = useState('haircut');
  const [stylistId, setStylistId] = useState('mia');
  const [date, setDate] = useState('2026-12-02');
  const [time, setTime] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  // Bookings load from localStorage on first render, so a refresh
  // keeps the book. A corrupt entry loads as empty (storage.js) and
  // is never overwritten by opening the screen — see the effect
  // below, which skips its first run for exactly that reason.
  const [bookings, setBookings] = useState(() =>
    loadBookings(typeof window !== 'undefined' ? window.localStorage : null),
  );
  const [message, setMessage] = useState('');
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
      saveBookings(window.localStorage, bookings);
    }
  }, [bookings]);

  // Only stylists who offer this service and are not off that day.
  // If the picked stylist drops out of that list (service or date
  // changed), the first available stylist is used instead — the
  // screen never holds a stylist who cannot do the job that day.
  const availableStylists = useMemo(
    () => (date ? stylistsForService(serviceId, date) : []),
    [serviceId, date],
  );
  const effectiveStylistId = availableStylists.some((stylist) => stylist.id === stylistId)
    ? stylistId
    : (availableStylists[0]?.id ?? '');
  const stylist = getStylist(effectiveStylistId);

  const slots = useMemo(
    () => (date && effectiveStylistId ? availableSlots(serviceId, date, bookings, effectiveStylistId) : []),
    [serviceId, date, bookings, effectiveStylistId],
  );

  // The summary is derived from the same bookings list the slot
  // list comes from, so it can never disagree with the book — a
  // booking that is cancelled disappears from the summary with it.
  // The totals are recomputed only when the bookings change.
  const summary = useMemo(
    () => ({
      lines: bookingSummaryLines(bookings),
      totalPrice: totalPriceAud(bookings),
      totalMinutes: totalDurationMinutes(bookings),
      breakdown: breakdownByStylist(bookings),
    }),
    [bookings],
  );

  const service = SERVICES.find((item) => item.id === serviceId);

  function handleBook(event) {
    event.preventDefault();
    const result = createBooking(
      { serviceId, stylistId: effectiveStylistId, date, time, customerName, phone },
      bookings,
    );
    if (!result.ok) {
      setMessage(REASONS[result.reason] || 'Booking failed.');
      return;
    }
    setBookings(result.bookings);
    setTime('');
    setMessage(
      `Booked: ${service.name} with ${stylist ? stylist.name : 'your stylist'} on ${date} at ${time} for ${customerName}.`,
    );
  }

  function handleCancel(bookingId) {
    const result = cancelBooking(bookingId, bookings);
    if (result.ok) {
      setBookings(result.bookings);
      setMessage('Booking cancelled — the slot is free again.');
    }
  }

  return (
    <div>
      <h1>Salon Booking</h1>
      <p>
        {service.name} — {service.durationMinutes} min — $
        {service.priceAud}
      </p>
      <form onSubmit={handleBook}>
        <label>
          Service
          <select value={serviceId} onChange={(event) => { setServiceId(event.target.value); setTime(''); }}>
            {SERVICES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} — ${item.priceAud}
              </option>
            ))}
          </select>
        </label>
        <label>
          Stylist
          <select value={effectiveStylistId} onChange={(event) => { setStylistId(event.target.value); setTime(''); }}>
            {availableStylists.length === 0 ? (
              <option value="">No stylist free that day</option>
            ) : (
              availableStylists.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))
            )}
          </select>
        </label>
        <label>
          Date
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
        <label>
          Time
          <select value={time} onChange={(event) => setTime(event.target.value)}>
            <option value="">Pick a time</option>
            {slots.map((slot) => (
              <option key={slot} value={slot}>{slot}</option>
            ))}
          </select>
        </label>
        <label>
          Name
          <input value={customerName} onChange={(event) => setCustomerName(event.target.value)} />
        </label>
        <label>
          Phone
          <input value={phone} onChange={(event) => setPhone(event.target.value)} />
        </label>
        <button type="submit">Book</button>
      </form>
      {message && <p>{message}</p>}
      <h2>Bookings</h2>
      <p>Bookings are saved on this device — closing the tab keeps them.</p>
      {bookings.length === 0 ? (
        <p>No bookings yet.</p>
      ) : (
        <ul>
          {bookings.map((booking) => (
            <li key={booking.id}>
              {booking.date} {booking.time} — {booking.customerName} ({booking.serviceId} with {getStylist(booking.stylistId)?.name || 'any stylist'})
              <button type="button" onClick={() => handleCancel(booking.id)}>Cancel</button>
            </li>
          ))}
        </ul>
      )}
      <h2>Booking summary</h2>
      {bookings.length === 0 ? (
        <p>No bookings yet — the summary appears once the first booking is made.</p>
      ) : (
        <>
          <ul>
            {summary.lines.map((line, index) => (
              <li key={bookings[index].id}>{line}</li>
            ))}
          </ul>
          <p>
            {bookings.length} {bookings.length === 1 ? 'booking' : 'bookings'} — total{' '}
            {formatPriceAud(summary.totalPrice)} — {formatMinutes(summary.totalMinutes)} in the chair.
          </p>
          <h3>By stylist</h3>
          <ul>
            {summary.breakdown.map((entry) => (
              <li key={entry.stylistId ?? 'any'}>
                {entry.stylistName}: {entry.count} {entry.count === 1 ? 'booking' : 'bookings'} —{' '}
                {formatPriceAud(entry.totalPriceAud)} — {formatMinutes(entry.totalMinutes)}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
