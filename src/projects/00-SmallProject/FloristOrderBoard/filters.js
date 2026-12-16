// filters.js — the board filters and search for FloristOrderBoard.
// Pure functions over the orders array (no React, no localStorage),
// so they can be tested with node --test — the same shape as
// orders.js, and the same filter shape as BikeRepairBoard's
// filters.js, so the cases can be compared side by side.
//
// The board can get long before a busy weekend, and the questions
// asked of it are always the same: what is ready for the van
// (status), what is pickup and what is delivery (fulfilment),
// what has to go out on a given day (date), and where is one
// customer's order (search). The search matches the three things
// said at the counter or on the phone — the customer's name, the
// recipient's name (often a different person), or the order
// number, typed with or without the '#' so "#12" and "12" both
// find order 12. Name matching is a case-insensitive substring;
// the order number must match exactly, so searching "1" does not
// drag in orders 10–19. An empty search, 'all' status/fulfilment
// and an empty date each mean "no filter", so clearing the
// controls restores the full board. Every filter applies together:
// an order must pass all of them to be shown.
//
// The input list is never mutated and the order it arrives in is
// kept — the caller passes the orderBoard order in, and the
// filtered board comes back in that same order, so filtering can
// narrow the board but never reshuffle it.

// The status dropdown options: 'all' plus the three statuses that
// appear on the board. Completed orders are off the board (they
// count in the takings only), so 'completed' is not a board
// filter — filterOrders itself still accepts any status string
// for a list that has one.
export const FILTER_STATUSES = ['all', 'new', 'arranging', 'ready'];

// The fulfilment dropdown options: 'all', or one side of the
// counter — pickups waiting for collection, deliveries for the
// van run.
export const FILTER_FULFILMENTS = ['all', 'pickup', 'delivery'];

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Narrows an order list by status, fulfilment, date and search
// text. `status` and `fulfilment` are 'all' for no filter; an
// unknown value matches nothing, rather than silently showing the
// whole board. `date` is one exact delivery/pickup day as
// YYYY-MM-DD ('' for no date filter); a malformed date also
// matches nothing, so a broken control fails closed instead of
// showing orders for the wrong day. `query` is matched
// case-insensitively against customer and recipient, and exactly
// against the order id (with an optional leading '#').
export function filterOrders(
  orders,
  { status = 'all', fulfilment = 'all', date = '', query = '' } = {},
) {
  const needle = String(query || '')
    .trim()
    .toLowerCase()
    .replace(/^#/, '');
  const wantedDate = String(date || '').trim();
  return orders.filter((order) => {
    if (status !== 'all' && order.status !== status) return false;
    if (fulfilment !== 'all' && order.fulfilment !== fulfilment) return false;
    if (wantedDate !== '') {
      if (!DATE_PATTERN.test(wantedDate)) return false;
      if (order.deliveryDate !== wantedDate) return false;
    }
    if (needle === '') return true;
    if (order.customer.toLowerCase().includes(needle)) return true;
    if (order.recipient.toLowerCase().includes(needle)) return true;
    if (String(order.id) === needle) return true;
    return false;
  });
}

// Whether any control is narrowing the board — the screen uses it
// to tell "the board is empty" apart from "nothing matches these
// filters", and to offer the clear-filters button only when
// there is something to clear.
export function hasActiveFilter({
  status = 'all',
  fulfilment = 'all',
  date = '',
  query = '',
} = {}) {
  return (
    status !== 'all' ||
    fulfilment !== 'all' ||
    String(date || '').trim() !== '' ||
    String(query || '').trim() !== ''
  );
}
