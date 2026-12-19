// FloristOrderBoard.jsx — the order board screen for the florist case.
//
// The florist takes an order (customer, recipient, arrangement,
// add-ons, pickup or delivery, date), the order joins the board,
// and the board shows it moving through new -> arranging -> ready
// -> completed. The component holds no order rules itself — it
// calls catalogue.js / orders.js for everything, including the
// live quote under the form, so the rules stay testable without
// rendering anything (see the tests). State is kept in one place
// (orders) and the takings are derived from it, so the screen can
// never disagree with the board about what the shop has taken.
//
// The board can be narrowed with the filters in filters.js —
// status, pickup/delivery, one exact date, and a search over
// customer, recipient and order number. The filter controls are
// plain component state and are never saved: a refresh always
// opens on the full board, so an order can never look missing
// because yesterday's filter is still on. Filtering narrows the
// orderBoard order, it never reshuffles it, and the takings are
// still counted from every completed order, filtered or not.
// Wired into src/App.js at /floristOrderBoard.
//
// An order that is still new or arranging can be edited: the Edit
// button loads it back into the same form, and saving runs the
// rules in editing.js — unchanged lines keep their quoted prices,
// a changed line is re-quoted from the price list, and a ready or
// completed order cannot be edited at all. Orders due today and
// overdue orders are flagged on their cards and counted above the
// board, so the morning glance answers "what must go out, and
// what is already late?" before anyone reads a date.
//
// A first visit — nothing ever stored under the board's key —
// opens on the demo orders in seedDemo.js, spread across every
// status with one overdue and three due today, so the board can
// be tried straight away. The seed is not written to storage
// until something changes, so an untouched demo reloads fresh
// with dates relative to the new day; clearing it saves an empty
// board, and a stored board (empty or not) is never seeded over.
// "Try demo orders" loads the demo onto an emptied board on
// purpose, and "Clear demo orders" removes only the seeded
// orders, never a real one.
//
// Under the board, the day summary (summary.js) derives the close
// of day glance from the same orders list: orders per status,
// due-today and overdue counts, takings from completed orders
// split into real and demo, the pickup/delivery mix with its
// zones and free deliveries, and the top arrangement by units.
// It is filtered by nothing — like the takings before it, it
// always covers every order the board holds.
//
// Orders persist in localStorage under one versioned key, so a
// refresh mid-arrangement does not wipe the board. The load/save
// helpers live in storage.js (same shape as BikeRepairBoard's
// storage.js): a corrupt entry loads as an empty board and is
// left in place, a malformed stored order is dropped, and a
// failed save returns false instead of throwing — the screen
// warns about it rather than losing the order silently.
import { useEffect, useRef, useState } from 'react';
import {
  ARRANGEMENTS,
  ADD_ONS,
  DELIVERY_ZONES,
  getArrangement,
  getAddOn,
  getDeliveryZone,
  FREE_DELIVERY_THRESHOLD_CENTS,
  SAME_DAY_DELIVERY_CUTOFF_HOUR,
} from './catalogue.js';
import {
  createOrder,
  advanceOrder,
  cancelOrder,
  orderBoard,
  deliveryFeeCents,
  localDateString,
  formatPriceCents,
  orderStems,
  STATUS_FLOW,
  STATUS_LABELS,
} from './orders.js';
import {
  filterOrders,
  hasActiveFilter,
  FILTER_STATUSES,
  FILTER_FULFILMENTS,
} from './filters.js';
import { canEditOrder, editOrder, orderDueFlag, dueCounts } from './editing.js';
import { loadOrders, saveOrders, hasStoredOrders } from './storage.js';
import { seedDemoOrders, clearDemoOrders, isDemoOrder } from './seedDemo.js';
import { daySummary } from './summary.js';

const REASON_MESSAGES = {
  'missing-customer': 'Add the customer name first.',
  'unknown-arrangement': 'Pick an arrangement from the list.',
  'invalid-qty': 'The arrangement quantity must be a whole number above zero.',
  'unknown-add-on': 'That add-on is not on the price list.',
  'invalid-add-on-qty': 'Add-on quantities must be whole numbers above zero.',
  'unknown-fulfilment': 'Pick pickup or delivery.',
  'unknown-delivery-zone': 'Pick a delivery zone.',
  'invalid-delivery-date': 'Pick a valid date.',
  'delivery-date-in-past': 'That date has already passed — pick today or later.',
  'same-day-cutoff-passed': `Same-day delivery closes at ${SAME_DAY_DELIVERY_CUTOFF_HOUR}:00 — pick tomorrow, or switch to pickup.`,
  'order-not-found': 'That order is no longer on the board.',
  'already-completed': 'Those flowers have already left the shop.',
  'cannot-cancel': 'A ready or completed order cannot be cancelled — the flowers are cut.',
  'cannot-edit': 'A ready or completed order cannot be edited — the flowers are cut.',
};

const NEXT_STEP = {
  new: 'Start arranging',
  arranging: 'Mark ready',
  ready: 'Mark completed',
};

const FULFILMENT_LABELS = {
  all: 'Pickup and delivery',
  pickup: 'Pickup only',
  delivery: 'Delivery only',
};

const DUE_FLAG_LABELS = {
  'due-today': 'Due today',
  overdue: 'Overdue',
};

// The board as the screen opens: whatever was stored, or — only
// when nothing has ever been stored — the demo seed. A stored
// empty board (the demo was cleared, or every real order was
// cancelled) opens empty, exactly as left.
function loadInitialBoard() {
  const storage = typeof window !== 'undefined' ? window.localStorage : null;
  const stored = loadOrders(storage);
  if (stored.length === 0 && !hasStoredOrders(storage)) {
    const seeded = seedDemoOrders(stored);
    if (seeded.added > 0) return { orders: seeded.orders, seeded: true };
  }
  return { orders: stored, seeded: false };
}

export default function FloristOrderBoard() {
  const [customer, setCustomer] = useState('');
  const [phone, setPhone] = useState('');
  const [recipient, setRecipient] = useState('');
  const [arrangementId, setArrangementId] = useState(ARRANGEMENTS[0].id);
  const [qty, setQty] = useState(1);
  const [addOnQuantities, setAddOnQuantities] = useState({});
  const [fulfilment, setFulfilment] = useState('delivery');
  const [deliveryZoneId, setDeliveryZoneId] = useState(DELIVERY_ZONES[0].id);
  const [deliveryDate, setDeliveryDate] = useState(() => localDateString(new Date()));
  const [cardMessage, setCardMessage] = useState('');
  const [initialBoard] = useState(loadInitialBoard);
  const [orders, setOrders] = useState(initialBoard.orders);
  const [message, setMessage] = useState(
    initialBoard.seeded
      ? 'Demo orders loaded so you can try the board — clear them with ' +
          '"Clear demo orders" when you are done. Your own orders are never touched.'
      : '',
  );
  const [saveFailed, setSaveFailed] = useState(false);
  // Board filters. Deliberately not persisted — see the header.
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterFulfilment, setFilterFulfilment] = useState('all');
  const [filterDate, setFilterDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  // The order loaded into the form for editing, or null when the
  // form is taking a new order. Not persisted: a refresh always
  // opens on a blank order form.
  const [editingId, setEditingId] = useState(null);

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
      setSaveFailed(!saveOrders(window.localStorage, orders));
    }
  }, [orders]);

  function setAddOnQty(addOnId, value) {
    const nextQty = value === '' ? 0 : Number(value);
    setAddOnQuantities((current) => ({ ...current, [addOnId]: nextQty }));
  }

  function clearForm() {
    setCustomer('');
    setPhone('');
    setRecipient('');
    setQty(1);
    setAddOnQuantities({});
    setCardMessage('');
    setEditingId(null);
  }

  function clearFilters() {
    setFilterStatus('all');
    setFilterFulfilment('all');
    setFilterDate('');
    setSearchQuery('');
  }

  // Loads an order back into the form. The form fields are the
  // order's own values, so saving without touching anything is a
  // no-op edit at the quoted prices.
  function startEdit(order) {
    setEditingId(order.id);
    setCustomer(order.customer);
    setPhone(order.phone);
    setRecipient(order.recipient);
    setArrangementId(order.arrangement.arrangementId);
    setQty(order.arrangement.qty);
    setAddOnQuantities(
      Object.fromEntries(order.addOns.map((line) => [line.addOnId, line.qty])),
    );
    setFulfilment(order.fulfilment);
    if (order.deliveryZone) setDeliveryZoneId(order.deliveryZone.zoneId);
    setDeliveryDate(order.deliveryDate);
    setCardMessage(order.message);
    setMessage(
      `Editing order #${order.id} — unchanged items keep their quoted prices.`,
    );
  }

  function cancelEdit() {
    clearForm();
    setMessage('Edit cancelled — the order is unchanged.');
  }

  // The live quote, from the same pure functions the order itself
  // will use, so the number under the form is the number charged.
  // While editing, the quote is priced from today's price list;
  // lines left unchanged keep their quoted prices on save, so the
  // saved total can differ from this quote after a price change.
  const arrangement = getArrangement(arrangementId);
  const quoteQty = Number.isInteger(qty) && qty > 0 ? qty : 0;
  const quoteSubtotal =
    (arrangement ? arrangement.price_cents * quoteQty : 0) +
    Object.entries(addOnQuantities).reduce((sum, [addOnId, addOnQty]) => {
      const addOn = getAddOn(addOnId);
      return addOn && addOnQty > 0 ? sum + addOn.price_cents * addOnQty : sum;
    }, 0);
  const quoteZone =
    fulfilment === 'delivery' ? getDeliveryZone(deliveryZoneId) : null;
  const quoteFee = deliveryFeeCents(quoteSubtotal, quoteZone);
  const freeDelivery =
    fulfilment === 'delivery' &&
    quoteSubtotal >= FREE_DELIVERY_THRESHOLD_CENTS;

  function formInput() {
    return {
      customer,
      phone,
      recipient,
      arrangementId,
      qty,
      addOns: Object.entries(addOnQuantities)
        .filter(([, addOnQty]) => addOnQty > 0)
        .map(([addOnId, addOnQty]) => ({ addOnId, qty: addOnQty })),
      fulfilment,
      deliveryZoneId: fulfilment === 'delivery' ? deliveryZoneId : undefined,
      deliveryDate,
      message: cardMessage,
    };
  }

  function submitOrder() {
    if (editingId !== null) {
      const result = editOrder(orders, editingId, formInput());
      if (!result.ok) {
        setMessage(REASON_MESSAGES[result.reason] || 'That order could not be edited.');
        return;
      }
      setOrders(result.orders);
      clearForm();
      setMessage(
        `Order #${result.order.id} updated for ${result.order.recipient} — ` +
          `${formatPriceCents(result.order.total_cents)} ` +
          `(${result.order.fulfilment} ${result.order.deliveryDate}).`,
      );
      return;
    }
    const result = createOrder(formInput(), orders);
    if (!result.ok) {
      setMessage(REASON_MESSAGES[result.reason] || 'That order could not be placed.');
      return;
    }
    setOrders(result.orders);
    clearForm();
    setMessage(
      `Order #${result.order.id} placed for ${result.order.recipient} — ` +
        `${formatPriceCents(result.order.total_cents)} ` +
        `(${result.order.fulfilment} ${result.order.deliveryDate}).`,
    );
  }

  function apply(action, id, successText) {
    const result = action(orders, id);
    if (!result.ok) {
      setMessage(REASON_MESSAGES[result.reason] || 'That did not work.');
      return;
    }
    setOrders(result.orders);
    // Cancelling (or advancing past editing) the order that is
    // loaded in the form ends the edit — there is nothing left
    // to save it onto.
    if (id === editingId) {
      const stillThere = result.orders.find((order) => order.id === id);
      if (!stillThere || !canEditOrder(stillThere)) clearForm();
    }
    setMessage(successText);
  }

  // Demo data (seedDemo.js): loading only ever fills an empty
  // board, and clearing removes only the seeded orders.
  function handleLoadDemo() {
    const result = seedDemoOrders(orders);
    if (result.added === 0) {
      setMessage('Demo orders load only onto an empty board.');
      return;
    }
    setOrders(result.orders);
    setMessage(
      `Loaded ${result.added} demo orders across every status — clear them with "Clear demo orders" when you are done.`,
    );
  }

  function handleClearDemo() {
    const result = clearDemoOrders(orders);
    if (result.removed === 0) {
      setMessage('No demo orders to clear.');
      return;
    }
    // Clearing the order loaded in the form ends the edit, the
    // same as cancelling it would.
    if (editingId !== null && !result.orders.some((order) => order.id === editingId)) {
      clearForm();
    }
    setOrders(result.orders);
    setMessage(
      `Cleared ${result.removed} demo order${result.removed === 1 ? '' : 's'} — your other orders are untouched.`,
    );
  }

  const hasDemoOrders = orders.some(isDemoOrder);
  const board = orderBoard(orders);
  const filterCriteria = {
    status: filterStatus,
    fulfilment: filterFulfilment,
    date: filterDate,
    query: searchQuery,
  };
  const visibleBoard = filterOrders(board, filterCriteria);
  const filtering = hasActiveFilter(filterCriteria);
  const now = new Date();
  const due = dueCounts(orders, now);
  // The day summary covers every order held, filtered or not —
  // the filters narrow the board, never the day's numbers.
  const summary = daySummary(orders, now);

  return (
    <div>
      <h2>Florist Order Board</h2>
      <p>
        Take a flower order, watch it move through new, arranging, ready
        and completed — and see what the shop has taken from the orders
        that already left. Delivery is free over{' '}
        {formatPriceCents(FREE_DELIVERY_THRESHOLD_CENTS)}, and same-day
        delivery closes at {SAME_DAY_DELIVERY_CUTOFF_HOUR}:00.
      </p>

      {message && <p>{message}</p>}
      {saveFailed && (
        <p>Warning: the board could not be saved — orders will be lost if this tab closes.</p>
      )}

      <h3>{editingId !== null ? `Edit order #${editingId}` : 'Take an order'}</h3>
      <label>
        Customer
        <input value={customer} onChange={(event) => setCustomer(event.target.value)} />
      </label>
      <label>
        Phone (optional)
        <input value={phone} onChange={(event) => setPhone(event.target.value)} />
      </label>
      <label>
        Recipient (optional, defaults to customer)
        <input value={recipient} onChange={(event) => setRecipient(event.target.value)} />
      </label>
      <label>
        Arrangement
        <select
          value={arrangementId}
          onChange={(event) => setArrangementId(event.target.value)}
        >
          {ARRANGEMENTS.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name} — {formatPriceCents(option.price_cents)} ({option.stems} stems)
            </option>
          ))}
        </select>
      </label>
      <label>
        Quantity
        <input
          type="number"
          min="1"
          value={qty}
          onChange={(event) => setQty(Number(event.target.value))}
        />
      </label>

      <fieldset>
        <legend>Add-ons (optional)</legend>
        {ADD_ONS.map((addOn) => (
          <label key={addOn.id}>
            {addOn.name} — {formatPriceCents(addOn.price_cents)}
            <input
              type="number"
              min="0"
              value={addOnQuantities[addOn.id] || ''}
              onChange={(event) => setAddOnQty(addOn.id, event.target.value)}
            />
          </label>
        ))}
      </fieldset>

      <label>
        Pickup or delivery
        <select
          value={fulfilment}
          onChange={(event) => setFulfilment(event.target.value)}
        >
          <option value="delivery">Delivery</option>
          <option value="pickup">Pickup</option>
        </select>
      </label>
      {fulfilment === 'delivery' && (
        <label>
          Delivery zone
          <select
            value={deliveryZoneId}
            onChange={(event) => setDeliveryZoneId(event.target.value)}
          >
            {DELIVERY_ZONES.map((zone) => (
              <option key={zone.id} value={zone.id}>
                {zone.name} — {formatPriceCents(zone.fee_cents)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {fulfilment === 'delivery' ? 'Delivery date' : 'Pickup date'}
        <input
          type="date"
          value={deliveryDate}
          onChange={(event) => setDeliveryDate(event.target.value)}
        />
      </label>
      <label>
        Card message (optional)
        <input
          value={cardMessage}
          onChange={(event) => setCardMessage(event.target.value)}
          placeholder="e.g. Happy birthday!"
        />
      </label>

      <p>
        Quote: {formatPriceCents(quoteSubtotal)} of flowers and add-ons
        {fulfilment === 'delivery' &&
          (freeDelivery
            ? ' + free delivery'
            : ` + ${formatPriceCents(quoteFee)} delivery`)}{' '}
        = {formatPriceCents(quoteSubtotal + quoteFee)}
        {editingId !== null &&
          ' (priced from today\u2019s list — unchanged items keep their quoted prices on save)'}
      </p>

      <button type="button" onClick={submitOrder}>
        {editingId !== null ? 'Save changes' : 'Place order'}
      </button>
      {editingId !== null && (
        <button type="button" onClick={cancelEdit}>
          Cancel edit
        </button>
      )}

      <h3>Order board ({board.length} on the board)</h3>
      <div>
        {orders.length === 0 && (
          <button type="button" onClick={handleLoadDemo}>
            Try demo orders
          </button>
        )}
        {hasDemoOrders && (
          <button type="button" onClick={handleClearDemo}>
            Clear demo orders
          </button>
        )}
      </div>
      {(due.dueToday > 0 || due.overdue > 0) && (
        <p>
          {due.overdue > 0 &&
            `${due.overdue} overdue${due.dueToday > 0 ? ', ' : ''}`}
          {due.dueToday > 0 && `${due.dueToday} due today`}
          {' — these go first.'}
        </p>
      )}

      <fieldset>
        <legend>Find an order</legend>
        <label>
          Status
          <select
            value={filterStatus}
            onChange={(event) => setFilterStatus(event.target.value)}
          >
            {FILTER_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status === 'all' ? 'All statuses' : STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Pickup or delivery
          <select
            value={filterFulfilment}
            onChange={(event) => setFilterFulfilment(event.target.value)}
          >
            {FILTER_FULFILMENTS.map((option) => (
              <option key={option} value={option}>
                {FULFILMENT_LABELS[option]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Delivery/pickup date
          <input
            type="date"
            value={filterDate}
            onChange={(event) => setFilterDate(event.target.value)}
          />
        </label>
        <button
          type="button"
          onClick={() => setFilterDate(localDateString(new Date()))}
        >
          Today
        </button>
        <label>
          Search customer, recipient or order number
          <input
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="e.g. Ruby, or #12"
          />
        </label>
        {filtering && (
          <button type="button" onClick={clearFilters}>
            Clear filters
          </button>
        )}
      </fieldset>

      {filtering && (
        <p>
          Showing {visibleBoard.length} of {board.length} orders on the
          board.
        </p>
      )}

      {board.length === 0 ? (
        <p>No orders on the board yet — take the first one above.</p>
      ) : visibleBoard.length === 0 ? (
        <p>
          No orders match these filters — the board itself still has{' '}
          {board.length} {board.length === 1 ? 'order' : 'orders'} on it.
        </p>
      ) : (
        <ul>
          {visibleBoard.map((order) => {
            const dueFlag = orderDueFlag(order, now);
            return (
              <li key={order.id}>
                <strong>#{order.id} — {order.recipient}</strong> (from {order.customer}
                {order.phone && <>, {order.phone}</>}) — {STATUS_LABELS[order.status]}
                {isDemoOrder(order) && ' (demo)'}
                {dueFlag && <> — <strong>{DUE_FLAG_LABELS[dueFlag]}</strong></>}
                {' — '}
                {formatPriceCents(order.total_cents)} ({orderStems(order)} stems)
                <br />
                {order.arrangement.name} x{order.arrangement.qty}
                {order.addOns.length > 0 && (
                  <>; add-ons: {order.addOns.map((line) => `${line.name} x${line.qty}`).join(', ')}</>
                )}
                <br />
                {order.fulfilment === 'delivery'
                  ? `Delivery ${order.deliveryDate} (${order.deliveryZone.name}, fee ${formatPriceCents(order.delivery_fee_cents)})`
                  : `Pickup ${order.deliveryDate}`}
                {order.message && <> — card: “{order.message}”</>}
                <br />
                {NEXT_STEP[order.status] && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextStatus =
                        STATUS_FLOW[STATUS_FLOW.indexOf(order.status) + 1];
                      apply(
                        advanceOrder,
                        order.id,
                        `Order #${order.id} moved to ${STATUS_LABELS[nextStatus]}.`,
                      );
                    }}
                  >
                    {NEXT_STEP[order.status]}
                  </button>
                )}
                {canEditOrder(order) && (
                  <button type="button" onClick={() => startEdit(order)}>
                    Edit
                  </button>
                )}
                {(order.status === 'new' || order.status === 'arranging') && (
                  <button
                    type="button"
                    onClick={() => apply(cancelOrder, order.id, `Order #${order.id} cancelled.`)}
                  >
                    Cancel
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <h3>Day summary</h3>
      {summary.totalOrders === 0 ? (
        <p>No orders yet — the summary fills in as orders are taken.</p>
      ) : (
        <ul>
          <li>
            Orders: {summary.byStatus.new} new, {summary.byStatus.arranging}{' '}
            arranging, {summary.byStatus.ready} ready,{' '}
            {summary.byStatus.completed} completed ({summary.totalOrders} in
            all, {summary.onBoard} still on the board)
          </li>
          <li>
            Due today: {summary.dueToday}; overdue: {summary.overdue}
          </li>
          <li>
            Takings from completed orders:{' '}
            {formatPriceCents(summary.takingsCents)} ({summary.completedCount}{' '}
            completed
            {summary.completedCount > 0 &&
              `, averaging ${formatPriceCents(summary.averageCompletedCents)}`}
            )
            {summary.takingsDemoCents > 0 &&
              ` — of which ${formatPriceCents(summary.takingsRealCents)} real ` +
                `and ${formatPriceCents(summary.takingsDemoCents)} demo`}
          </li>
          <li>
            Delivery mix: {summary.fulfilment.pickup} pickup,{' '}
            {summary.fulfilment.delivery} delivery
            {summary.deliveryZones.length > 0 &&
              ` (${summary.deliveryZones
                .map((zone) => `${zone.name}: ${zone.orders}`)
                .join(', ')})`}
            {summary.fulfilment.delivery > 0 &&
              ` — ${summary.freeDeliveryOrders} free ` +
                `${summary.freeDeliveryOrders === 1 ? 'delivery' : 'deliveries'}, ` +
                `${formatPriceCents(summary.deliveryFeesCents)} in delivery fees`}
          </li>
          <li>
            Top arrangement:{' '}
            {summary.topArrangement
              ? `${summary.topArrangement.name} — ${summary.topArrangement.units} ` +
                `${summary.topArrangement.units === 1 ? 'unit' : 'units'} across ` +
                `${summary.topArrangement.orders} ` +
                `${summary.topArrangement.orders === 1 ? 'order' : 'orders'}`
              : 'none yet'}
          </li>
        </ul>
      )}
    </div>
  );
}
