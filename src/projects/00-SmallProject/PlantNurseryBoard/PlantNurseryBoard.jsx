// PlantNurseryBoard.jsx — the pickup-order board screen for the
// plant nursery case.
//
// The counter takes a pickup order (customer, plant quantities,
// extras, pickup date and window), the order joins the board, and
// the board shows it moving placed -> picking -> ready ->
// collected, grouped by stage with the earliest pickup first. The
// component holds no order rules itself — it calls catalogue.js /
// orders.js for everything, including the live quote under the
// form, stock left per plant, and plants already promised for the
// chosen pickup date, so the rules stay testable without
// rendering anything (see orders.test.js).
//
// Prices are GST-inclusive AUD: the total shown is the total
// paid, with the GST component inside it stated for the receipt.
// Stock is shared across orders and some plants need lead time,
// so the form shows both before the order is taken.
//
// Day 2: the route is wired in src/App.js (/plantNurseryBoard)
// and orders persist in localStorage via storage.js, so a
// refresh mid-morning does not wipe the board. A failed save
// (storage full or blocked) keeps the order on screen and warns
// that it is not saved, instead of losing it silently.
//
// Day 3: a still-placed order can be changed (the form loads it
// back in) or cancelled, freeing its stock and bench places
// straight away; once picking starts those buttons go away.
// Orders whose pickup window has passed without collection, and
// ready orders still waiting past their window, are flagged at
// the top of the board and on their card. Flags are derived from
// the clock on each render, never stored.
import { useEffect, useRef, useState } from 'react';
import { EXTRAS, PICKUP_WINDOWS, PLANTS } from './catalogue.js';
import {
  advanceOrder,
  attentionFlags,
  attentionOrders,
  boardGroups,
  canAdvance,
  canChangeOrCancel,
  cancelOrder,
  changeOrder,
  createOrder,
  formatPriceCents,
  formatWaitMinutes,
  gstIncludedCents,
  localDateString,
  orderPlantCount,
  orderTotalCents,
  pickupDayLoad,
  quoteOrder,
  stockRemaining,
  STATUS_LABELS,
} from './orders.js';
import { loadOrders, saveOrders } from './storage.js';

const REASON_MESSAGES = {
  missing_customer: 'Add the customer name first.',
  empty_order: 'Add at least one plant to the order.',
  unknown_plant: 'One of those plants is not on the list.',
  invalid_quantity: 'Quantities must be whole numbers of at least 1.',
  over_max_per_order:
    'That is more of one plant than a single order may reserve — see the per-order maximum beside each plant.',
  unknown_extra: 'One of those extras is not on the list.',
  unknown_pickup_window: 'Pick a pickup window.',
  invalid_date: 'Pick a valid pickup date.',
  date_in_past: 'That pickup date has already passed — pick today or later.',
  pickup_window_passed:
    'That pickup window has already started today — pick a later window, or tomorrow.',
  lead_time:
    'One of those plants needs lead time before it can be collected — pick the earliest pickup date shown, or later.',
  insufficient_stock:
    'There is not enough stock left for one of those plants — see the stock left beside each plant.',
  picking_day_full:
    'The picking bench is full for that pickup date — offer another date.',
  already_collected: 'That order has already been collected.',
  not_found: 'That order is no longer on the board.',
  not_placed:
    'That order has moved past placed, so it can no longer be changed or cancelled from the board.',
};

const NEXT_STEP = {
  placed: 'Start picking',
  picking: 'Mark ready',
  ready: 'Mark collected',
};

function flagMessage(flag) {
  if (flag.kind === 'ready_not_collected') {
    return (
      `Ready and still waiting — pickup window passed ` +
      `${formatWaitMinutes(flag.minutesWaiting)} ago, not collected yet.`
    );
  }
  return (
    `Pickup window passed ${formatWaitMinutes(flag.minutesLate)} ago ` +
    `and the order is not ready or collected yet.`
  );
}

function refusalMessage(result) {
  const detail =
    result.reason === 'lead_time'
      ? ` Earliest pickup for this order is ${result.earliestPickupDate}.`
      : result.reason === 'insufficient_stock'
        ? ` Only ${result.available} left of that plant.`
        : result.reason === 'picking_day_full'
          ? ` Only ${result.remainingPlants} plant places left that day.`
          : '';
  return (
    (REASON_MESSAGES[result.reason] ?? 'That order was refused.') + detail
  );
}

export default function PlantNurseryBoard() {
  const [customerName, setCustomerName] = useState('');
  const [quantities, setQuantities] = useState({});
  const [extraIds, setExtraIds] = useState([]);
  const [pickupDate, setPickupDate] = useState(() =>
    localDateString(new Date()),
  );
  const [pickupWindowId, setPickupWindowId] = useState(PICKUP_WINDOWS[1].id);
  const [notes, setNotes] = useState('');
  const [orders, setOrders] = useState(() =>
    loadOrders(window.localStorage),
  );
  const [editingId, setEditingId] = useState(null);
  const [message, setMessage] = useState('');
  const [saveFailed, setSaveFailed] = useState(false);
  // Skip the first save: the board just loaded from storage, and
  // writing it straight back would overwrite a corrupt entry
  // before anyone could inspect it (see storage.js).
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setSaveFailed(!saveOrders(window.localStorage, orders));
  }, [orders]);

  const lines = PLANTS.filter(
    (plant) => Number(quantities[plant.id]) > 0,
  ).map((plant) => ({
    plantId: plant.id,
    quantity: Number(quantities[plant.id]),
  }));
  // Live quote from the same rules createOrder snapshots. Null
  // while the order is empty or a quantity is not a whole number.
  // While changing an order this quotes today's catalogue; plants
  // and extras already on the order keep their quoted prices when
  // saved (see changeOrder in orders.js).
  const quote = quoteOrder({ lines, extraIds });
  // While changing an order, its own reservation is not counted
  // against the stock and bench figures in the form — changeOrder
  // checks against every other order the same way.
  const otherOrders = editingId
    ? orders.filter((entry) => entry.id !== editingId)
    : orders;
  const load = pickupDayLoad(otherOrders, pickupDate);
  const now = new Date();
  const attention = attentionOrders(orders, now);

  // After placing a new order the pickup date and window stay as
  // chosen, so the next order for the same Saturday window is
  // quick to take; finishing a change resets them to today.
  function resetForm(keepPickup = false) {
    setCustomerName('');
    setQuantities({});
    setExtraIds([]);
    if (!keepPickup) {
      setPickupDate(localDateString(new Date()));
      setPickupWindowId(PICKUP_WINDOWS[1].id);
    }
    setNotes('');
    setEditingId(null);
  }

  function toggleExtra(extraId) {
    setExtraIds((current) =>
      current.includes(extraId)
        ? current.filter((entry) => entry !== extraId)
        : [...current, extraId],
    );
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (editingId) {
      const original = orders.find((entry) => entry.id === editingId);
      const result = changeOrder(
        original,
        { customerName, lines, extraIds, pickupDate, pickupWindowId, notes },
        orders,
      );
      if (!result.ok) {
        setMessage(refusalMessage(result));
        return;
      }
      setOrders((current) =>
        current.map((entry) =>
          entry.id === result.order.id ? result.order : entry,
        ),
      );
      resetForm();
      setMessage(
        `Order changed for ${result.order.customerName}: ` +
          `${orderPlantCount(result.order)} plant` +
          `${orderPlantCount(result.order) === 1 ? '' : 's'} for pickup ` +
          `${result.order.pickupDate} in the ` +
          `${PICKUP_WINDOWS.find((entry) => entry.id === result.order.pickupWindowId)?.label} ` +
          `window, ${formatPriceCents(orderTotalCents(result.order))} ` +
          `(incl. GST).`,
      );
      return;
    }

    const result = createOrder(
      {
        customerName,
        lines,
        extraIds,
        pickupDate,
        pickupWindowId,
        notes,
        id: `order-${Date.now()}`,
      },
      orders,
    );
    if (!result.ok) {
      setMessage(refusalMessage(result));
      return;
    }
    setOrders((current) => [...current, result.order]);
    resetForm(true);
    setMessage(
      `Order placed for ${result.order.customerName}: ` +
        `${orderPlantCount(result.order)} plant` +
        `${orderPlantCount(result.order) === 1 ? '' : 's'} for pickup ` +
        `${result.order.pickupDate} in the ` +
        `${PICKUP_WINDOWS.find((entry) => entry.id === result.order.pickupWindowId)?.label} ` +
        `window, ${formatPriceCents(orderTotalCents(result.order))} ` +
        `(incl. GST).`,
    );
  }

  function handleStartChange(order) {
    setEditingId(order.id);
    setCustomerName(order.customerName);
    setQuantities(
      Object.fromEntries(
        order.lines.map((line) => [line.plantId, String(line.quantity)]),
      ),
    );
    setExtraIds(order.extras.map((extra) => extra.extraId));
    setPickupDate(order.pickupDate);
    setPickupWindowId(order.pickupWindowId);
    setNotes(order.notes);
    setMessage(
      `Changing ${order.customerName}'s order — save the changes, ` +
        `or stop changing to leave it as it was.`,
    );
  }

  function handleCancel(order) {
    const windowLabel =
      PICKUP_WINDOWS.find((entry) => entry.id === order.pickupWindowId)
        ?.label ?? order.pickupWindowId;
    const confirmed = window.confirm(
      `Cancel ${order.customerName}'s order for pickup ` +
        `${order.pickupDate} in the ${windowLabel} window? ` +
        `Its plants and bench places go back for other customers.`,
    );
    if (!confirmed) return;
    const result = cancelOrder(orders, order.id);
    if (!result.ok) {
      setMessage(REASON_MESSAGES[result.reason] ?? 'That order was refused.');
      return;
    }
    setOrders(result.orders);
    if (editingId === order.id) resetForm();
    setMessage(
      `Order cancelled for ${result.cancelled.customerName} — ` +
        `${orderPlantCount(result.cancelled)} plant` +
        `${orderPlantCount(result.cancelled) === 1 ? '' : 's'} and ` +
        `the bench places are free again.`,
    );
  }

  function handleAdvance(order) {
    const result = advanceOrder(order);
    if (!result.ok) {
      setMessage(REASON_MESSAGES[result.reason] ?? 'That order cannot move on.');
      return;
    }
    setOrders((current) =>
      current.map((entry) =>
        entry.id === order.id ? result.order : entry,
      ),
    );
    // An order being changed that starts picking is no longer
    // changeable, so the form lets go of it.
    if (editingId === order.id) resetForm();
    setMessage(
      `${result.order.customerName}'s order is now ` +
        `${STATUS_LABELS[result.order.status].toLowerCase()}.`,
    );
  }

  return (
    <section>
      <h2>Plant Nursery Board</h2>
      <p>
        Reserve plants for pickup, then move the order along the board as it
        is picked, readied and collected. Prices include GST, stock is
        shared across orders, and some plants need a day or two of lead
        time before they can be collected. While an order is still placed
        it can be changed or cancelled; after that, the board flags any
        pickup window that passes without collection.
      </p>

      {attention.length > 0 ? (
        <section>
          <h3>Needs attention ({attention.length})</h3>
          <ul>
            {attention.map(({ order, flags }) => (
              <li key={order.id}>
                <strong>{order.customerName}</strong> — pickup{' '}
                {order.pickupDate},{' '}
                {PICKUP_WINDOWS.find(
                  (entry) => entry.id === order.pickupWindowId,
                )?.label ?? order.pickupWindowId}
                : {flags.map(flagMessage).join(' ')}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <form onSubmit={handleSubmit}>
        {editingId ? (
          <p>
            Changing an order already on the board. Plants and extras
            already on it keep their quoted prices; anything added is
            priced from today's list.{' '}
            <button
              type="button"
              onClick={() => {
                resetForm();
                setMessage('Stopped changing — the order is as it was.');
              }}
            >
              Stop changing
            </button>
          </p>
        ) : null}
        <label>
          Customer
          <input
            value={customerName}
            onChange={(event) => setCustomerName(event.target.value)}
            placeholder="Customer name"
          />
        </label>

        <fieldset>
          <legend>Plants (GST-inclusive)</legend>
          {PLANTS.map((plant) => (
            <div key={plant.id}>
              <label>
                {plant.name} — {formatPriceCents(plant.priceCents)} each,{' '}
                {stockRemaining(otherOrders, plant.id)} of {plant.stock} left,
                max {plant.maxPerOrder} per order
                {plant.readyInDays > 0
                  ? `, ready in ${plant.readyInDays} day${plant.readyInDays === 1 ? '' : 's'}`
                  : ', ready today'}{' '}
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={quantities[plant.id] ?? ''}
                  onChange={(event) =>
                    setQuantities((current) => ({
                      ...current,
                      [plant.id]: event.target.value,
                    }))
                  }
                  placeholder="0"
                />
              </label>
              <p>{plant.description}</p>
            </div>
          ))}
        </fieldset>

        <fieldset>
          <legend>Extras (once per order, GST-inclusive)</legend>
          {EXTRAS.map((extra) => (
            <label key={extra.id}>
              <input
                type="checkbox"
                checked={extraIds.includes(extra.id)}
                onChange={() => toggleExtra(extra.id)}
              />
              {extra.name} — {formatPriceCents(extra.priceCents)}. {extra.description}
            </label>
          ))}
        </fieldset>

        <label>
          Pickup date
          <input
            type="date"
            value={pickupDate}
            onChange={(event) => setPickupDate(event.target.value)}
          />
        </label>
        <label>
          Pickup window
          <select
            value={pickupWindowId}
            onChange={(event) => setPickupWindowId(event.target.value)}
          >
            {PICKUP_WINDOWS.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.label}
              </option>
            ))}
          </select>
        </label>
        <p>
          Picking bench on {pickupDate || 'that date'}:{' '}
          {editingId ? 'other orders have ' : ''}
          {load.plantCount} of {load.maxPlants} plants promised (
          {load.remainingPlants} places left
          {editingId ? ' for this order' : ''}).
        </p>
        <label>
          Notes
          <input
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Gift, leave at side gate, car size..."
          />
        </label>

        {quote ? (
          <p>
            Quote {formatPriceCents(quote.totalCents)} incl. GST (GST
            component {formatPriceCents(gstIncludedCents(quote.totalCents))})
            for {quote.plantCount} plant{quote.plantCount === 1 ? '' : 's'}
            {quote.discountCents > 0
              ? `, including a ${formatPriceCents(quote.discountCents)} bulk discount on the plants`
              : ''}
            .
          </p>
        ) : (
          <p>Add at least one plant to see the quote.</p>
        )}
        <button type="submit">
          {editingId ? 'Save changes' : 'Place pickup order'}
        </button>
      </form>

      {message ? <p role="status">{message}</p> : null}
      {saveFailed ? (
        <p role="alert">
          This browser could not save the board (storage full or blocked).
          Orders stay on screen, but a refresh will lose the latest changes.
        </p>
      ) : null}

      {boardGroups(orders).map((group) => (
        <section key={group.status}>
          <h3>
            {group.label} ({group.orders.length})
          </h3>
          {group.orders.length === 0 ? (
            <p>No orders here yet.</p>
          ) : (
            <ul>
              {group.orders.map((order) => {
                const flags = attentionFlags(order, now);
                return (
                  <li key={order.id}>
                    <strong>{order.customerName}</strong> — pickup{' '}
                    {order.pickupDate},{' '}
                    {PICKUP_WINDOWS.find(
                      (entry) => entry.id === order.pickupWindowId,
                    )?.label ?? order.pickupWindowId}
                    {flags.map((flag) => (
                      <p key={flag.kind} role="alert">
                        {flagMessage(flag)}
                      </p>
                    ))}
                    <ul>
                      {order.lines.map((line) => (
                        <li key={line.plantId}>
                          {line.quantity} x {line.name} (
                          {formatPriceCents(
                            line.unitPriceCents * line.quantity,
                          )}
                          )
                        </li>
                      ))}
                      {order.extras.map((extra) => (
                        <li key={extra.extraId}>
                          {extra.name} ({formatPriceCents(extra.priceCents)})
                        </li>
                      ))}
                    </ul>
                    {order.discountCents > 0 ? (
                      <p>
                        Bulk discount: -
                        {formatPriceCents(order.discountCents)}
                      </p>
                    ) : null}
                    {order.notes ? <p>Notes: {order.notes}</p> : null}
                    Total {formatPriceCents(orderTotalCents(order))} incl. GST{' '}
                    {canAdvance(order) ? (
                      <button
                        type="button"
                        onClick={() => handleAdvance(order)}
                      >
                        {NEXT_STEP[order.status]}
                      </button>
                    ) : null}{' '}
                    {canChangeOrCancel(order) ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleStartChange(order)}
                        >
                          Change order
                        </button>{' '}
                        <button
                          type="button"
                          onClick={() => handleCancel(order)}
                        >
                          Cancel order
                        </button>
                      </>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ))}
    </section>
  );
}
