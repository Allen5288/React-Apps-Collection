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
  completedRevenueCents,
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
import { loadOrders, saveOrders } from './storage.js';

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
  const [orders, setOrders] = useState(() =>
    loadOrders(typeof window !== 'undefined' ? window.localStorage : null),
  );
  const [message, setMessage] = useState('');
  const [saveFailed, setSaveFailed] = useState(false);
  // Board filters. Deliberately not persisted — see the header.
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterFulfilment, setFilterFulfilment] = useState('all');
  const [filterDate, setFilterDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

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
  }

  function clearFilters() {
    setFilterStatus('all');
    setFilterFulfilment('all');
    setFilterDate('');
    setSearchQuery('');
  }

  // The live quote, from the same pure functions the order itself
  // will use, so the number under the form is the number charged.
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

  function submitOrder() {
    const addOns = Object.entries(addOnQuantities)
      .filter(([, addOnQty]) => addOnQty > 0)
      .map(([addOnId, addOnQty]) => ({ addOnId, qty: addOnQty }));
    const result = createOrder(
      {
        customer,
        phone,
        recipient,
        arrangementId,
        qty,
        addOns,
        fulfilment,
        deliveryZoneId: fulfilment === 'delivery' ? deliveryZoneId : undefined,
        deliveryDate,
        message: cardMessage,
      },
      orders,
    );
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
    setMessage(successText);
  }

  const board = orderBoard(orders);
  const filterCriteria = {
    status: filterStatus,
    fulfilment: filterFulfilment,
    date: filterDate,
    query: searchQuery,
  };
  const visibleBoard = filterOrders(board, filterCriteria);
  const filtering = hasActiveFilter(filterCriteria);
  const takings = completedRevenueCents(orders);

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

      <h3>Take an order</h3>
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
      </p>

      <button type="button" onClick={submitOrder}>
        Place order
      </button>

      <h3>Order board ({board.length} on the board)</h3>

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
          {visibleBoard.map((order) => (
            <li key={order.id}>
              <strong>#{order.id} — {order.recipient}</strong> (from {order.customer}
              {order.phone && <>, {order.phone}</>}) — {STATUS_LABELS[order.status]} —{' '}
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
              {(order.status === 'new' || order.status === 'arranging') && (
                <button
                  type="button"
                  onClick={() => apply(cancelOrder, order.id, `Order #${order.id} cancelled.`)}
                >
                  Cancel
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <p>
        Takings from completed orders: {formatPriceCents(takings)} (
        {orders.filter((order) => order.status === 'completed').length} completed)
      </p>
    </div>
  );
}
