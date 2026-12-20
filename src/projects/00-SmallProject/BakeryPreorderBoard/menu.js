// menu.js — the price list and pickup slots for BakeryPreorderBoard.
//
// A neighbourhood bakery takes preorders for pickup: the customer
// picks items from this menu and a pickup time slot, and the board
// shows the order moving new -> baking -> ready -> collected.
//
// Money is integer cents throughout, never floating-point dollars.
// Every price here is GST-inclusive AUD, the way Australian retail
// prices are displayed: the total the customer pays already
// contains the 10% GST, so nothing is added at the till. The GST
// component inside a total is total / 11 (see gstIncludedCents in
// orders.js), shown for the receipt, never charged on top.
//
// Each pickup slot has a daily capacity: the most preorders the
// ovens and the counter can honestly promise for that window on
// one day. Capacity is per slot per date — a full Saturday 8am
// slot says nothing about Sunday. When a slot is full the order
// is refused with a clear reason instead of being promised and
// missed (see createPreorder in orders.js).

export const MENU_ITEMS = [
  { id: 'sourdough-loaf', name: 'Sourdough Loaf', priceCents: 950, category: 'Bread' },
  { id: 'white-tin-loaf', name: 'White Tin Loaf', priceCents: 650, category: 'Bread' },
  { id: 'wholemeal-loaf', name: 'Wholemeal Loaf', priceCents: 700, category: 'Bread' },
  { id: 'croissant', name: 'Butter Croissant', priceCents: 550, category: 'Pastry' },
  { id: 'almond-croissant', name: 'Almond Croissant', priceCents: 750, category: 'Pastry' },
  { id: 'cinnamon-scroll', name: 'Cinnamon Scroll', priceCents: 600, category: 'Pastry' },
  { id: 'sausage-roll', name: 'Sausage Roll', priceCents: 650, category: 'Savoury' },
  { id: 'spinach-feta-roll', name: 'Spinach and Feta Roll', priceCents: 700, category: 'Savoury' },
  { id: 'banana-bread-slice', name: 'Banana Bread Slice', priceCents: 500, category: 'Sweet' },
  { id: 'lamington', name: 'Lamington', priceCents: 450, category: 'Sweet' },
];

// Pickup windows through the trading day. startMinutes is minutes
// after local midnight, used to refuse a slot that has already
// started today. capacity is preorders per day for that slot: the
// morning rush takes fewer promises per window than the quieter
// late morning, because the same bakers are serving the counter.
export const PICKUP_SLOTS = [
  { id: 'slot-0700', label: '7:00–8:00am', startMinutes: 7 * 60, capacity: 10 },
  { id: 'slot-0800', label: '8:00–9:00am', startMinutes: 8 * 60, capacity: 12 },
  { id: 'slot-0900', label: '9:00–10:00am', startMinutes: 9 * 60, capacity: 12 },
  { id: 'slot-1000', label: '10:00–11:00am', startMinutes: 10 * 60, capacity: 14 },
  { id: 'slot-1100', label: '11:00am–12:00pm', startMinutes: 11 * 60, capacity: 14 },
  { id: 'slot-1200', label: '12:00–1:00pm', startMinutes: 12 * 60, capacity: 10 },
  { id: 'slot-1400', label: '2:00–3:00pm', startMinutes: 14 * 60, capacity: 8 },
];

export function getMenuItem(id) {
  return MENU_ITEMS.find((item) => item.id === id) ?? null;
}

export function getPickupSlot(id) {
  return PICKUP_SLOTS.find((slot) => slot.id === id) ?? null;
}
