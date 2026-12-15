// catalogue.js — the price lists for FloristOrderBoard.
//
// A florist order is built from one arrangement (a bouquet, posy or
// plant, ordered in quantities) plus optional add-ons (a card, a
// vase, chocolates). Delivery is priced by zone, and free once the
// flowers and add-ons reach a threshold. The order rules in
// orders.js look prices up here, so a price change flows into every
// new order without touching the maths. The prices are invented for
// this fictional florist — they are not a real shop's prices.
//
// MONEY RULE: every price is in CENTS, as an integer. All maths in
// this case is integer arithmetic on cents, so $85.00 + $12.00 is
// exactly 9700 cents and never 96.9999999. Dollars appear only at
// the edge, when a price is shown on screen (see formatPriceCents
// in orders.js), and are never stored or added.
export const ARRANGEMENTS = [
  { id: 'seasonal-posy', name: 'Seasonal Posy', price_cents: 5500, stems: 12 },
  { id: 'classic-bouquet', name: 'Classic Bouquet', price_cents: 8500, stems: 20 },
  { id: 'premium-bouquet', name: 'Premium Bouquet', price_cents: 12500, stems: 30 },
  { id: 'native-bunch', name: 'Native Bunch', price_cents: 7000, stems: 15 },
  { id: 'rose-dozen', name: 'Dozen Roses', price_cents: 9900, stems: 12 },
  { id: 'orchid-plant', name: 'Orchid Plant', price_cents: 6500, stems: 1 },
  { id: 'sympathy-wreath', name: 'Sympathy Wreath', price_cents: 11000, stems: 25 },
  { id: 'table-centrepiece', name: 'Table Centrepiece', price_cents: 9500, stems: 18 },
];

export const ADD_ONS = [
  { id: 'gift-card', name: 'Gift Card (handwritten)', price_cents: 500 },
  { id: 'glass-vase', name: 'Glass Vase', price_cents: 2500 },
  { id: 'chocolates', name: 'Chocolates (box)', price_cents: 2200 },
  { id: 'scented-candle', name: 'Scented Candle', price_cents: 2800 },
  { id: 'balloon', name: 'Balloon', price_cents: 1200 },
  { id: 'plant-food', name: 'Plant Food', price_cents: 800 },
];

// Delivery is priced by how far the van has to go. Pickup is always
// free and needs no zone.
export const DELIVERY_ZONES = [
  { id: 'local', name: 'Local (same suburb)', fee_cents: 1200 },
  { id: 'metro', name: 'Metro', fee_cents: 1800 },
  { id: 'outer', name: 'Outer suburbs', fee_cents: 2500 },
];

// Orders whose flowers + add-ons reach this subtotal get free
// delivery, whatever the zone. The threshold is on the subtotal
// before the fee, so the fee never pushes an order over its own
// free-delivery line.
export const FREE_DELIVERY_THRESHOLD_CENTS = 12000;

// Same-day delivery closes at 2pm: the van run is planned after
// that, so a delivery for today placed at or after the cut-off is
// refused with a named reason. Same-day pickup stays open — the
// customer does the travelling.
export const SAME_DAY_DELIVERY_CUTOFF_HOUR = 14;

export function getArrangement(id) {
  return ARRANGEMENTS.find((arrangement) => arrangement.id === id) || null;
}

export function getAddOn(id) {
  return ADD_ONS.find((addOn) => addOn.id === id) || null;
}

export function getDeliveryZone(id) {
  return DELIVERY_ZONES.find((zone) => zone.id === id) || null;
}
