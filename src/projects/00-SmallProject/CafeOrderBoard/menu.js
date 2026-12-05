// menu.js — the cafe menu for CafeOrderBoard.
//
// The menu is a plain list of items; the order rules in orders.js
// look prices up here, so a price change flows into every total
// without touching the maths. The prices are invented for this
// fictional cafe — they are not a real cafe's prices.
//
// MONEY RULE: every price is in CENTS, as an integer. All maths in
// this case is integer arithmetic on cents, so $5.50 + $7.50 is
// exactly 1300 cents and never 12.9999999. Dollars appear only at
// the edge, when a price is shown on screen (see formatPriceCents
// in orders.js), and are never stored or added.
export const MENU = [
  { id: 'flat-white', name: 'Flat White', price_cents: 550, category: 'coffee' },
  { id: 'oat-latte', name: 'Oat Latte', price_cents: 600, category: 'coffee' },
  { id: 'long-black', name: 'Long Black', price_cents: 500, category: 'coffee' },
  { id: 'chai-latte', name: 'Chai Latte', price_cents: 650, category: 'coffee' },
  { id: 'smashed-avo', name: 'Smashed Avocado on Sourdough', price_cents: 1800, category: 'food' },
  { id: 'bacon-egg-roll', name: 'Bacon & Egg Roll', price_cents: 1400, category: 'food' },
  { id: 'banana-bread', name: 'Banana Bread', price_cents: 750, category: 'food' },
  { id: 'ham-cheese-croissant', name: 'Ham & Cheese Croissant', price_cents: 950, category: 'food' },
];

export function getMenuItem(id) {
  return MENU.find((item) => item.id === id) || null;
}
