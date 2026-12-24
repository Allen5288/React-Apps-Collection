// BakeryPreorderBoard.jsx — the preorder board screen for the
// bakery case.
//
// The counter takes a preorder (customer, items from the menu,
// pickup date and time slot), the order joins the board, and the
// board shows it moving through new -> baking -> ready ->
// collected, grouped by stage with the earliest pickup first.
// The component holds no order rules itself — it calls menu.js /
// orders.js for everything, including the live total under the
// form and the places left in each slot, so the rules stay
// testable without rendering anything (see orders.test.js).
//
// Prices are GST-inclusive AUD: the total shown is the total
// paid, with the GST component inside it stated for the receipt.
//
// Day 2: the route is wired in src/App.js (/bakeryPreorderBoard)
// and orders persist in localStorage via storage.js, so a
// refresh mid-morning does not wipe the board. A failed save
// (storage full or blocked) keeps the order on screen and warns
// that it is not saved, instead of losing it silently.
//
// Day 3: a still-new preorder can be edited (loaded back into
// the form) or cancelled, which frees its slot place; once
// baking starts both are refused by orders.js. Orders due
// today, due in the open window, or overdue uncollected are
// flagged on the card and counted in a banner.
//
// Day 4: a first visit (nothing ever stored) loads demo seed
// orders across every status, so the board can be seen working
// straight away; a stored board, even an empty one, is never
// re-seeded. Status / pickup-date / customer-name filters narrow
// the board view only — slot places, flags and storage still see
// every order.
//
// Day 5: a day summary panel for one pickup date (today by
// default) — orders per status, units and loaves promised, the
// bake list of what is still to bake, takings from collected
// orders with demo orders split out, the busiest pickup slot
// and how many orders are still uncollected. It reads every
// order for the date, never the filtered view, so narrowing
// the board cannot shrink the day's numbers.
import { useEffect, useRef, useState } from 'react';
import { MENU_ITEMS, PICKUP_SLOTS, getPickupSlot } from './menu.js';
import {
  createPreorder,
  editPreorder,
  cancelPreorder,
  canEdit,
  canCancel,
  pickupFlag,
  pickupFlagCounts,
  demoSeedOrders,
  filterOrders,
  hasActiveFilters,
  daySummary,
  PICKUP_FLAG_LABELS,
  advanceOrder,
  canAdvance,
  boardGroups,
  slotUsage,
  orderTotalCents,
  gstIncludedCents,
  formatPriceCents,
  localDateString,
  STATUS_LABELS,
} from './orders.js';
import { loadOrders, saveOrders, hasStoredOrders } from './storage.js';

const REASON_MESSAGES = {
  missing_customer: 'Add the customer name first.',
  invalid_date: 'Pick a valid pickup date.',
  date_in_past: 'That date has already passed — pick today or later.',
  unknown_slot: 'Pick a pickup time slot.',
  slot_started:
    'That pickup slot has already started today — pick a later slot, or tomorrow.',
  empty_items: 'Add at least one item from the menu.',
  unknown_item: 'One of those items is not on the menu.',
  invalid_quantity: 'Quantities must be whole numbers.',
  slot_full:
    'That pickup slot is full for the day — offer the next slot with room.',
  already_collected: 'That order has already been collected.',
  not_editable:
    'That order is already baking or beyond — it can no longer be changed.',
  not_cancellable:
    'That order is already baking or beyond — it can no longer be cancelled.',
  order_not_found: 'That order is no longer on the board.',
};

const NEXT_STEP = {
  new: 'Start baking',
  baking: 'Mark ready',
  ready: 'Mark collected',
};

export default function BakeryPreorderBoard() {
  const [customer, setCustomer] = useState('');
  const [date, setDate] = useState(() => localDateString(new Date()));
  const [slotId, setSlotId] = useState(PICKUP_SLOTS[1].id);
  const [quantities, setQuantities] = useState({});
  const [orders, setOrders] = useState(() =>
    hasStoredOrders(window.localStorage)
      ? loadOrders(window.localStorage)
      : demoSeedOrders(),
  );
  const [summaryDate, setSummaryDate] = useState(() =>
    localDateString(new Date()),
  );
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterDate, setFilterDate] = useState('');
  const [filterSearch, setFilterSearch] = useState('');
  const [message, setMessage] = useState('');
  const [editingId, setEditingId] = useState(null);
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

  const lines = MENU_ITEMS.map((item) => ({
    itemId: item.id,
    quantity: quantities[item.id] ?? 0,
  })).filter((line) => line.quantity > 0);

  // Live quote from the same menu prices createPreorder snapshots.
  const quoteCents = lines.reduce((sum, line) => {
    const item = MENU_ITEMS.find((entry) => entry.id === line.itemId);
    return sum + item.priceCents * line.quantity;
  }, 0);

  function setQuantity(itemId, value) {
    const quantity = Math.max(0, Math.floor(Number(value) || 0));
    setQuantities((current) => ({ ...current, [itemId]: quantity }));
  }

  function resetForm() {
    setCustomer('');
    setQuantities({});
    setEditingId(null);
  }

  function handleSubmit(event) {
    event.preventDefault();
    const editing = orders.find((entry) => entry.id === editingId);
    const result = editing
      ? editPreorder(editing, { customer, date, slotId, lines }, orders)
      : createPreorder(
          { customer, date, slotId, lines, id: `order-${Date.now()}` },
          orders,
        );
    if (!result.ok) {
      setMessage(REASON_MESSAGES[result.reason] ?? 'That order was refused.');
      return;
    }
    setOrders((current) =>
      editing
        ? current.map((entry) =>
            entry.id === result.order.id ? result.order : entry,
          )
        : [...current, result.order],
    );
    const slot = getPickupSlot(result.order.slotId);
    setMessage(
      `${editing ? 'Preorder updated' : 'Preorder taken'} for ` +
        `${result.order.customer}: ` +
        `${formatPriceCents(orderTotalCents(result.order))} ` +
        `(incl. GST), pickup ${result.order.date} ${slot.label}.`,
    );
    resetForm();
  }

  // Load a still-new order back into the form for editing. The
  // slot picker counts places without this order while editing,
  // matching editPreorder: it does not compete with itself.
  function handleEdit(order) {
    setEditingId(order.id);
    setCustomer(order.customer);
    setDate(order.date);
    setSlotId(order.slotId);
    setQuantities(
      Object.fromEntries(order.lines.map((line) => [line.itemId, line.quantity])),
    );
    setMessage(`Editing ${order.customer}'s preorder — save or cancel the edit.`);
  }

  function handleCancelOrder(order) {
    if (!window.confirm(`Cancel ${order.customer}'s preorder?`)) return;
    const result = cancelPreorder(orders, order.id);
    if (!result.ok) {
      setMessage(REASON_MESSAGES[result.reason] ?? 'That order cannot be cancelled.');
      return;
    }
    setOrders(result.orders);
    if (editingId === order.id) resetForm();
    setMessage(
      `${order.customer}'s preorder is cancelled and its pickup place is free again.`,
    );
  }

  function handleAdvance(order) {
    const result = advanceOrder(order);
    if (!result.ok) {
      setMessage(REASON_MESSAGES[result.reason] ?? 'That order cannot move on.');
      return;
    }
    setOrders((current) =>
      current.map((entry) => (entry.id === order.id ? result.order : entry)),
    );
    setMessage(
      `${result.order.customer} is now ${STATUS_LABELS[result.order.status].toLowerCase()}.`,
    );
  }

  const summary = daySummary(orders, summaryDate);

  const filters = {
    status: filterStatus,
    date: filterDate,
    search: filterSearch,
  };
  const visibleOrders = filterOrders(orders, filters);
  const filtersActive = hasActiveFilters(filters);

  function clearFilters() {
    setFilterStatus('all');
    setFilterDate('');
    setFilterSearch('');
  }

  return (
    <section>
      <h2>Bakery Preorder Board</h2>
      <p>
        Take a preorder for pickup, then move it along the board as it is
        baked, readied and collected. Prices include GST. Each pickup slot
        takes a fixed number of preorders a day — when it is full, offer
        the next slot with room. A preorder can be edited or cancelled
        while it is still new; once it is baking, it is settled.
      </p>

      <form onSubmit={handleSubmit}>
        <label>
          Customer
          <input
            value={customer}
            onChange={(event) => setCustomer(event.target.value)}
            placeholder="Name for pickup"
          />
        </label>
        <label>
          Pickup date
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
        <label>
          Pickup slot
          <select
            value={slotId}
            onChange={(event) => setSlotId(event.target.value)}
          >
            {PICKUP_SLOTS.map((slot) => {
              const usage = slotUsage(
                orders.filter((entry) => entry.id !== editingId),
                date,
                slot.id,
              );
              return (
                <option key={slot.id} value={slot.id}>
                  {slot.label} — {usage.remaining} of {slot.capacity} places
                  left
                </option>
              );
            })}
          </select>
        </label>

        <fieldset>
          <legend>Menu (GST-inclusive)</legend>
          {MENU_ITEMS.map((item) => (
            <label key={item.id}>
              {item.name} — {formatPriceCents(item.priceCents)}
              <input
                type="number"
                min="0"
                step="1"
                value={quantities[item.id] ?? 0}
                onChange={(event) => setQuantity(item.id, event.target.value)}
              />
            </label>
          ))}
        </fieldset>

        <p>
          Total {formatPriceCents(quoteCents)} incl. GST (GST component{' '}
          {formatPriceCents(gstIncludedCents(quoteCents))})
        </p>
        <button type="submit">
          {editingId ? 'Save changes' : 'Take preorder'}
        </button>
        {editingId ? (
          <button type="button" onClick={resetForm}>
            Cancel edit
          </button>
        ) : null}
      </form>

      {message ? <p role="status">{message}</p> : null}
      {saveFailed ? (
        <p role="alert">
          This browser could not save the board (storage full or blocked).
          Orders stay on screen, but a refresh will lose the latest changes.
        </p>
      ) : null}

      {(() => {
        const counts = pickupFlagCounts(orders);
        if (!counts.overdue && !counts.due_now && !counts.due_today) {
          return null;
        }
        return (
          <p role="status">
            Pickup attention: {counts.overdue} overdue, {counts.due_now} due
            now, {counts.due_today} due later today.
          </p>
        );
      })()}

      <fieldset>
        <legend>Day summary</legend>
        <label>
          Pickup date
          <input
            type="date"
            value={summaryDate}
            onChange={(event) => setSummaryDate(event.target.value)}
          />
        </label>
        {summary.totalOrders === 0 ? (
          <p>No preorders for {summaryDate} yet.</p>
        ) : (
          <>
            <p role="status">
              {summary.totalOrders} preorders ({summary.realOrders} real
              {summary.demoOrders
                ? `, ${summary.demoOrders} demo`
                : ''}):{' '}
              {Object.entries(STATUS_LABELS)
                .map(
                  ([status, label]) =>
                    `${summary.byStatus[status]} ${label.toLowerCase()}`,
                )
                .join(', ')}
              . {summary.uncollectedCount} still to collect.
            </p>
            <p>
              {summary.itemCount} items promised, {summary.loafCount} of
              them loaves. Busiest pickup slot:{' '}
              {summary.busiestSlot.label} ({summary.busiestSlot.orders}{' '}
              preorders, {summary.busiestSlot.itemCount} items).
            </p>
            <p>
              Takings collected {formatPriceCents(summary.collectedCents)}{' '}
              incl. GST (GST component{' '}
              {formatPriceCents(summary.collectedGstCents)})
              {summary.demoOrders
                ? ` — ${formatPriceCents(summary.realCollectedCents)} real, ` +
                  `${formatPriceCents(summary.demoCollectedCents)} demo`
                : ''}
              . Still to collect {formatPriceCents(summary.outstandingCents)}.
            </p>
            {summary.bakeList.length ? (
              <>
                <p>Still to bake (new preorders):</p>
                <ul>
                  {summary.bakeList.map((entry) => (
                    <li key={entry.itemId}>
                      {entry.quantity} × {entry.name}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>Nothing left to bake — no new preorders for this date.</p>
            )}
          </>
        )}
      </fieldset>

      <fieldset>
        <legend>Find a preorder</legend>
        <label>
          Customer name
          <input
            value={filterSearch}
            onChange={(event) => setFilterSearch(event.target.value)}
            placeholder="Search by name"
          />
        </label>
        <label>
          Status
          <select
            value={filterStatus}
            onChange={(event) => setFilterStatus(event.target.value)}
          >
            <option value="all">All statuses</option>
            {Object.entries(STATUS_LABELS).map(([status, label]) => (
              <option key={status} value={status}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Pickup date
          <input
            type="date"
            value={filterDate}
            onChange={(event) => setFilterDate(event.target.value)}
          />
        </label>
        {filtersActive ? (
          <button type="button" onClick={clearFilters}>
            Clear filters
          </button>
        ) : null}
        <p role="status">
          Showing {visibleOrders.length} of {orders.length} preorders.
        </p>
      </fieldset>

      {orders.length === 0 ? (
        <p>
          The board is empty.{' '}
          <button type="button" onClick={() => setOrders(demoSeedOrders())}>
            Load demo orders
          </button>
        </p>
      ) : null}
      {filtersActive && visibleOrders.length === 0 && orders.length > 0 ? (
        <p>No preorders match those filters — clear them to see the board.</p>
      ) : null}

      {boardGroups(visibleOrders).map((group) => (
        <section key={group.status}>
          <h3>
            {group.label} ({group.orders.length})
          </h3>
          {group.orders.length === 0 ? (
            <p>{filtersActive ? 'No matching orders here.' : 'No orders here yet.'}</p>
          ) : (
            <ul>
              {group.orders.map((order) => (
                <li key={order.id}>
                  <strong>{order.customer}</strong> — pickup {order.date}{' '}
                  {getPickupSlot(order.slotId)?.label}
                  <ul>
                    {order.lines.map((line) => (
                      <li key={line.itemId}>
                        {line.quantity} × {line.name} (
                        {formatPriceCents(line.priceCents)} each)
                      </li>
                    ))}
                  </ul>
                  Total {formatPriceCents(orderTotalCents(order))} incl. GST
                  {pickupFlag(order) ? (
                    <p>
                      <strong>{PICKUP_FLAG_LABELS[pickupFlag(order)]}</strong>
                    </p>
                  ) : null}
                  {canEdit(order) ? (
                    <button type="button" onClick={() => handleEdit(order)}>
                      Edit
                    </button>
                  ) : null}
                  {canCancel(order) ? (
                    <button
                      type="button"
                      onClick={() => handleCancelOrder(order)}
                    >
                      Cancel preorder
                    </button>
                  ) : null}
                  {canAdvance(order) ? (
                    <button type="button" onClick={() => handleAdvance(order)}>
                      {NEXT_STEP[order.status]}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </section>
  );
}
