// services.js — the price list, dog sizes, groomers and start
// times for DogGroomingBoard.
//
// A neighbourhood dog grooming salon takes appointments: an owner
// books a dog in for a service with a named groomer at a start
// time, and the board shows the dog moving booked -> checked in
// -> grooming -> ready -> collected.
//
// Money is integer cents throughout, never floating-point dollars.
// Every price here is GST-inclusive AUD, the way Australian retail
// prices are displayed: the total the owner pays already contains
// the 10% GST, so nothing is added at the till. The GST component
// inside a total is total / 11 (see gstIncludedCents in
// appointments.js), shown for the receipt, never charged on top.
//
// A bigger dog is more work, so size changes both halves of a
// booking: the service price is scaled by the size percentage
// (rounded to the nearest $5, the way a salon price list reads)
// and the appointment runs longer. Add-ons are flat price and
// flat minutes — teeth are teeth whatever the dog weighs. A nail
// trim on its own is the exception: sizeSensitive is false, so it
// costs and takes the same for every dog.
//
// Each groomer has skills (not everyone does a full clip or a
// puppy's first groom) and a daily cap in grooming minutes, not
// dog count: four large full grooms are a heavier day than eight
// nail trims, and the cap has to see that difference. Tom is
// part-time, so his cap is lower. Overlap and the daily cap are
// enforced in appointments.js.

export const SERVICES = [
  {
    id: 'bath-brush',
    name: 'Bath & Brush',
    basePriceCents: 4500,
    baseMinutes: 45,
    sizeSensitive: true,
    description: 'Wash, blow-dry, brush-out, ear clean.',
  },
  {
    id: 'full-groom',
    name: 'Full Groom',
    basePriceCents: 8500,
    baseMinutes: 105,
    sizeSensitive: true,
    description: 'Bath, clip or scissor cut, nails and ears included.',
  },
  {
    id: 'deshed',
    name: 'De-shed Treatment',
    basePriceCents: 7000,
    baseMinutes: 75,
    sizeSensitive: true,
    description: 'De-shedding wash and undercoat removal for double coats.',
  },
  {
    id: 'puppy-intro',
    name: 'Puppy Intro Groom',
    basePriceCents: 4000,
    baseMinutes: 40,
    sizeSensitive: true,
    description:
      'A gentle first groom for puppies aged 3 to 6 months: short ' +
      'bath, light tidy, nails, lots of breaks.',
  },
  {
    id: 'nail-trim',
    name: 'Nail Trim',
    basePriceCents: 2000,
    baseMinutes: 15,
    sizeSensitive: false,
    description: 'Nails only, in and out. Same price for every size.',
  },
];

// Optional extras on top of a service. includedIn lists the
// services that already cover the extra, so the board can refuse
// to charge twice for the same nails.
export const ADD_ONS = [
  {
    id: 'nail-trim-addon',
    name: 'Nail Trim',
    priceCents: 1500,
    minutes: 10,
    includedIn: ['full-groom', 'puppy-intro'],
  },
  {
    id: 'teeth-clean',
    name: 'Teeth Clean',
    priceCents: 1500,
    minutes: 10,
    includedIn: [],
  },
  {
    id: 'flea-bath',
    name: 'Flea Bath',
    priceCents: 1200,
    minutes: 10,
    includedIn: [],
  },
  {
    id: 'de-matting',
    name: 'De-matting',
    priceCents: 2500,
    minutes: 20,
    includedIn: [],
  },
];

// pricePercent scales a size-sensitive service price (100 = the
// small-dog base price); extraMinutes stretches its duration.
export const DOG_SIZES = [
  {
    id: 'small',
    label: 'Small (up to 10kg)',
    pricePercent: 100,
    extraMinutes: 0,
  },
  {
    id: 'medium',
    label: 'Medium (11-25kg)',
    pricePercent: 125,
    extraMinutes: 15,
  },
  {
    id: 'large',
    label: 'Large (26-40kg)',
    pricePercent: 150,
    extraMinutes: 30,
  },
  {
    id: 'xlarge',
    label: 'Extra large (over 40kg)',
    pricePercent: 180,
    extraMinutes: 45,
  },
];

export const GROOMERS = [
  {
    id: 'jess',
    name: 'Jess',
    skills: ['bath-brush', 'full-groom', 'deshed', 'puppy-intro', 'nail-trim'],
    maxMinutesPerDay: 420,
  },
  {
    id: 'priya',
    name: 'Priya',
    skills: ['bath-brush', 'full-groom', 'puppy-intro', 'nail-trim'],
    maxMinutesPerDay: 420,
  },
  {
    id: 'tom',
    name: 'Tom (part-time)',
    skills: ['bath-brush', 'deshed', 'nail-trim'],
    maxMinutesPerDay: 240,
  },
];

// Dogs can start at these times; the appointment then runs for
// its full duration, which may span the next start time for the
// same groomer — the overlap rule, not the start list, is what
// stops double-booking. Nothing may run past close.
export const START_TIMES = [
  { id: 'start-0800', label: '8:00am', startMinutes: 8 * 60 },
  { id: 'start-0900', label: '9:00am', startMinutes: 9 * 60 },
  { id: 'start-1030', label: '10:30am', startMinutes: 10 * 60 + 30 },
  { id: 'start-1200', label: '12:00pm', startMinutes: 12 * 60 },
  { id: 'start-1330', label: '1:30pm', startMinutes: 13 * 60 + 30 },
  { id: 'start-1500', label: '3:00pm', startMinutes: 15 * 60 },
];

export const CLOSE_MINUTES = 17 * 60;

export function getService(id) {
  return SERVICES.find((service) => service.id === id) ?? null;
}

export function getAddOn(id) {
  return ADD_ONS.find((addOn) => addOn.id === id) ?? null;
}

export function getDogSize(id) {
  return DOG_SIZES.find((size) => size.id === id) ?? null;
}

export function getGroomer(id) {
  return GROOMERS.find((groomer) => groomer.id === id) ?? null;
}

export function getStartTime(id) {
  return START_TIMES.find((start) => start.id === id) ?? null;
}
