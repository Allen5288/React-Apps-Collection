// services.js — the salon's service menu.
// Prices in AUD, durations in minutes. The consult is free ($0)
// because it is a 30-minute chat, not a treatment — charging for
// it would stop people booking the thing that leads to the paid
// work. IDs are stable strings (not array indexes) so a booking
// keeps meaning the same service even if the menu is reordered.
export const SERVICES = [
  { id: 'haircut', name: 'Haircut', durationMinutes: 45, priceAud: 65 },
  { id: 'colour', name: 'Colour', durationMinutes: 120, priceAud: 180 },
  { id: 'consult', name: 'Consultation', durationMinutes: 30, priceAud: 0 },
];

export function getService(serviceId) {
  return SERVICES.find((service) => service.id === serviceId) || null;
}

// A booking's end time is start + the service's duration — the
// salon never books back-to-back without the buffer the duration
// already includes, so this is the only place the maths lives.
export function endTimeFor(serviceId, startTime) {
  const service = getService(serviceId);
  if (!service) return null;
  const [hours, minutes] = startTime.split(':').map(Number);
  const end = hours * 60 + minutes + service.durationMinutes;
  const endHours = String(Math.floor(end / 60)).padStart(2, '0');
  const endMinutes = String(end % 60).padStart(2, '0');
  return `${endHours}:${endMinutes}`;
}
