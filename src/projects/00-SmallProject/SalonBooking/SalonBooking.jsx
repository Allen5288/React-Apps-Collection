// SalonBooking.jsx — the booking screen for the salon case.
// A customer picks a service, a date, and a free slot, enters a
// name and phone, and books. The component holds no booking rules
// itself — it calls booking.js / slots.js for everything, so the
// rules stay testable without rendering anything (see the tests).
// State is kept in one place (bookings) and the slot list is
// derived from it, so the screen can never show a slot as free
// that the rules say is taken. Bookings persist in localStorage
// (storage.js, commit 2): closing the tab no longer wipes the book.
import { useEffect, useMemo, useRef, useState } from 'react';
import { SERVICES } from './services.js';
import { availableSlots } from './slots.js';
import { createBooking, cancelBooking } from './booking.js';
import { loadBookings, saveBookings } from './storage.js';

const REASONS = {
  'unknown-service': 'That service is not on the menu.',
  'invalid-date': 'Pick a valid date.',
  'slot-unavailable': 'That slot is taken or does not fit before closing — pick another.',
  'name-required': 'Please enter your name.',
  'phone-required': 'Please enter a phone number so the salon can confirm.',
};

export default function SalonBooking() {
  const [serviceId, setServiceId] = useState('haircut');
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

  const slots = useMemo(
    () => (date ? availableSlots(serviceId, date, bookings) : []),
    [serviceId, date, bookings],
  );

  const service = SERVICES.find((item) => item.id === serviceId);

  function handleBook(event) {
    event.preventDefault();
    const result = createBooking(
      { serviceId, date, time, customerName, phone },
      bookings,
    );
    if (!result.ok) {
      setMessage(REASONS[result.reason] || 'Booking failed.');
      return;
    }
    setBookings(result.bookings);
    setTime('');
    setMessage(
      `Booked: ${service.name} on ${date} at ${time} for ${customerName}.`,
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
              {booking.date} {booking.time} — {booking.customerName} ({booking.serviceId})
              <button type="button" onClick={() => handleCancel(booking.id)}>Cancel</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
