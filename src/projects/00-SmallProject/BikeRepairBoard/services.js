// services.js — the service and parts price lists for BikeRepairBoard.
//
// A bike repair job is built from labour services (fixed price, with
// the typical minutes the job takes) and parts (fixed price each,
// ordered in quantities). The job rules in jobs.js look prices up
// here, so a price change flows into every estimate without touching
// the maths. The prices are invented for this fictional bike shop —
// they are not a real shop's prices.
//
// MONEY RULE: every price is in CENTS, as an integer. All maths in
// this case is integer arithmetic on cents, so $89.00 + $36.00 is
// exactly 12500 cents and never 124.9999999. Dollars appear only at
// the edge, when a price is shown on screen (see formatPriceCents
// in jobs.js), and are never stored or added.
export const SERVICES = [
  { id: 'safety-check', name: 'Safety Check', price_cents: 2500, minutes: 30 },
  { id: 'standard-service', name: 'Standard Service', price_cents: 8900, minutes: 60 },
  { id: 'full-service', name: 'Full Service', price_cents: 14900, minutes: 120 },
  { id: 'brake-service', name: 'Brake Service', price_cents: 4500, minutes: 45 },
  { id: 'gear-service', name: 'Gear Tune', price_cents: 3500, minutes: 30 },
  { id: 'wheel-true', name: 'Wheel True', price_cents: 3000, minutes: 30 },
  { id: 'puncture-repair', name: 'Puncture Repair', price_cents: 2000, minutes: 20 },
  { id: 'ebike-diagnostic', name: 'E-bike Diagnostic', price_cents: 5500, minutes: 45 },
];

export const PARTS = [
  { id: 'inner-tube-700c', name: 'Inner Tube 700c', price_cents: 1200 },
  { id: 'inner-tube-26', name: 'Inner Tube 26"', price_cents: 1000 },
  { id: 'brake-pads-pair', name: 'Brake Pads (pair)', price_cents: 1800 },
  { id: 'chain-8spd', name: 'Chain 8-speed', price_cents: 2500 },
  { id: 'chain-11spd', name: 'Chain 11-speed', price_cents: 4500 },
  { id: 'tyre-700x28', name: 'Tyre 700x28', price_cents: 4500 },
  { id: 'gear-cable', name: 'Gear Cable', price_cents: 900 },
  { id: 'brake-cable', name: 'Brake Cable', price_cents: 900 },
];

export function getService(id) {
  return SERVICES.find((service) => service.id === id) || null;
}

export function getPart(id) {
  return PARTS.find((part) => part.id === id) || null;
}
