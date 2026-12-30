// catalogue.js — the plant list, extras and pickup windows for
// PlantNurseryBoard.
//
// A neighbourhood plant nursery takes pickup orders ahead of the
// weekend rush: a customer reserves plants from a small, real
// stock list, picks a pickup date and window, and the board shows
// the order moving placed -> picking -> ready -> collected.
//
// Money is integer cents throughout, never floating-point dollars.
// Every price here is GST-inclusive AUD, the way Australian retail
// prices are displayed: the total the customer pays already
// contains the 10% GST, so nothing is added at the till. The GST
// component inside a total is total / 11 (see gstIncludedCents in
// orders.js), shown for the receipt, never charged on top.
//
// Two facts about a plant drive the booking rules in orders.js.
// Stock is finite and shared: once the last lemon tree is reserved
// it is gone, however many people ask. And some plants need lead
// time — a fruit tree is brought in from the growing yard, so it
// cannot be promised for this afternoon. maxPerOrder stops one
// order clearing a line the nursery wants spread across customers.

export const PLANTS = [
  {
    id: 'lemon-tree',
    name: 'Lemon Tree (Meyer, 200mm pot)',
    priceCents: 4500,
    stock: 12,
    maxPerOrder: 4,
    readyInDays: 2,
    description: 'Grafted Meyer lemon, fruiting size. Full sun, sheltered spot.',
  },
  {
    id: 'tomato-seedling',
    name: 'Tomato Seedling (punnet of 6)',
    priceCents: 900,
    stock: 60,
    maxPerOrder: 10,
    readyInDays: 0,
    description: 'Roma seedlings ready to plant out. Full sun, stake as they grow.',
  },
  {
    id: 'basil-pot',
    name: 'Basil Pot (140mm)',
    priceCents: 1200,
    stock: 40,
    maxPerOrder: 6,
    readyInDays: 0,
    description: 'Sweet basil for the kitchen bench or garden bed. Pinch tips often.',
  },
  {
    id: 'monstera',
    name: 'Monstera (250mm pot)',
    priceCents: 5500,
    stock: 8,
    maxPerOrder: 2,
    readyInDays: 1,
    description: 'Indoor statement plant. Bright indirect light, water when dry.',
  },
  {
    id: 'lavender',
    name: 'Lavender (140mm pot)',
    priceCents: 1500,
    stock: 36,
    maxPerOrder: 8,
    readyInDays: 0,
    description: 'English lavender for borders and pots. Full sun, free-draining soil.',
  },
  {
    id: 'native-grass',
    name: 'Native Grass (Lomandra, 140mm)',
    priceCents: 1400,
    stock: 48,
    maxPerOrder: 12,
    readyInDays: 1,
    description: 'Hardy lomandra for edging and erosion control. Low water once settled.',
  },
];

// Optional extras, charged once per order rather than per plant:
// one bag of mix and one gift wrap serve the whole pickup.
export const EXTRAS = [
  {
    id: 'potting-mix',
    name: 'Premium Potting Mix (25L bag)',
    priceCents: 1800,
    description: 'One bag per order, loaded at pickup.',
  },
  {
    id: 'gift-wrap',
    name: 'Gift Wrap and Card',
    priceCents: 800,
    description: 'Hessian wrap and a blank card, written at the counter.',
  },
  {
    id: 'plant-food',
    name: 'Slow-Release Plant Food (500g)',
    priceCents: 1100,
    description: 'One tub per order, suits pots and garden beds.',
  },
];

// Customers collect in a named window so the picking bench can
// stage orders through the day instead of all at opening.
export const PICKUP_WINDOWS = [
  { id: 'pickup-0900', label: '9:00am', startMinutes: 9 * 60 },
  { id: 'pickup-1100', label: '11:00am', startMinutes: 11 * 60 },
  { id: 'pickup-1300', label: '1:00pm', startMinutes: 13 * 60 },
  { id: 'pickup-1500', label: '3:00pm', startMinutes: 15 * 60 },
];

// The picking bench stages a limited number of plants per pickup
// date. The cap counts plants, not orders: one order of twelve
// grasses is more bench work than three orders of one basil.
export const MAX_PLANTS_PER_PICKUP_DAY = 40;

// Orders of this many plants or more get a bulk discount on the
// plant subtotal (extras are not discounted).
export const BULK_DISCOUNT_MIN_PLANTS = 10;
export const BULK_DISCOUNT_PERCENT = 10;

export function getPlant(id) {
  return PLANTS.find((plant) => plant.id === id) ?? null;
}

export function getExtra(id) {
  return EXTRAS.find((extra) => extra.id === id) ?? null;
}

export function getPickupWindow(id) {
  return PICKUP_WINDOWS.find((window) => window.id === id) ?? null;
}
