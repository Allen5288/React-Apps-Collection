// CafeOrderBoard.jsx — the order board screen for the cafe case.
//
// The counter takes an order (menu items with quantities), the
// order joins the queue, and the board shows it moving through
// new -> preparing -> ready -> collected. The component holds no
// order rules itself — it calls menu.js / orders.js for everything,
// so the rules stay testable without rendering anything (see the
// tests). State is kept in one place (orders) and the day takings
// are derived from it, so the screen can never disagree with the
// board about what the day has taken.
//
// Orders persist in localStorage under one versioned key, so a
// refresh mid-service does not wipe the queue. The load/save
// helpers live in storage.js (same shape as SalonBooking's
// storage.js): a corrupt entry loads as an empty list and is left
// in place, a malformed stored order is dropped, and a failed save
// returns false instead of throwing — the screen warns about it
// rather than losing the order silently.
//
// "Try demo orders" (seedDemo.js) loads six sample orders for a
// busy morning across every status, so the board can be shown and
// tried without taking six orders by hand. Loading twice never
// duplicates, and "Clear demo orders" removes only the seeded
// ones, never a real order.
//
// The queue can be filtered by status and searched by item name
// or order number. Both are derived from orders on every render —
// the stored list is never reordered or trimmed — and the board
// order is ready first, then preparing, then new, then collected,
// oldest first within a status, so the order the counter needs
// next is always at the top.
//
// An order can be edited while it is new or preparing: Edit loads
// its items back into the order builder, and placing the order
// saves the changes instead of creating a new order. A ready
// order can be voided (written off) instead — it can no longer be
// cancelled or edited, because the food is already made.
//
// The kitchen view is a read-only display for the kitchen: only
// preparing and ready orders, preparing first and oldest first,
// with how long each order has been waiting. It has no buttons —
// the counter owns every change, so the kitchen can never
// accidentally edit or cancel an order from the pass.
//
// At close, the day summary (stats.js) answers the questions the
// counter actually asks: what the day took, what is still on the
// board, how big the average order was, when the rush hit, and
// what sold most. Every figure is derived from orders on every
// render, so the summary can never disagree with the board.
import { useEffect, useRef, useState } from 'react';
import { MENU } from './menu.js';
import {
  createOrder,
  advanceOrder,
  cancelOrder,
  editOrder,
  voidOrder,
  orderTotal,
  formatPriceCents,
  filterByStatus,
  searchOrders,
  sortQueue,
  kitchenQueue,
} from './orders.js';

import { daySummary } from './stats.js';
import { loadOrders, saveOrders } from './storage.js';
import { seedDemoOrders, clearDemoOrders, isDemoOrder } from './seedDemo.js';

const REASONS = {
  'empty-order': 'Add at least one item before placing the order.',
  'unknown-menu-item': 'That item is not on the menu.',
  'invalid-qty': 'Quantities must be whole numbers of 1 or more.',
  'order-not-found': 'That order is no longer on the board.',
  'already-collected': 'That order is already collected.',
  'cannot-cancel': 'That order can no longer be cancelled — it is ready or collected.',
  'cannot-edit': 'That order can no longer be edited — it is ready or collected.',
  'cannot-void': 'Only a ready order can be voided — cancel a new or preparing order instead.',
};

const STATUS_FILTERS = ['all', 'new', 'preparing', 'ready', 'collected'];

export default function CafeOrderBoard() {
  // The order being built at the counter: [{ menuId, qty }].
  const [builder, setBuilder] = useState([]);
  const [orders, setOrders] = useState(() =>
    loadOrders(typeof window !== 'undefined' ? window.localStorage : null),
  );
  const [message, setMessage] = useState('');
  // Queue view only — filtering and searching never change orders.
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  // Counter or kitchen view. The kitchen view is read-only.
  const [view, setView] = useState('counter');
  // The order being edited, if any: its items are loaded into the
  // builder, and placing the order saves the edit instead of
  // creating a new order. Null while taking a fresh order.
  const [editingOrderId, setEditingOrderId] = useState(null);

  const firstRender = useRef(true);
  // True when the last save failed (storage full or blocked) —
  // the orders are still on screen, but closing the tab would
  // lose them, so the screen says so.
  const [saveFailed, setSaveFailed] = useState(false);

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

  function addToBuilder(menuId) {
    setBuilder((current) => {
      const found = current.find((line) => line.menuId === menuId);
      if (found) {
        return current.map((line) =>
          line.menuId === menuId ? { ...line, qty: line.qty + 1 } : line,
        );
      }
      return [...current, { menuId, qty: 1 }];
    });
  }

  function changeQty(menuId, delta) {
    setBuilder((current) =>
      current
        .map((line) =>
          line.menuId === menuId ? { ...line, qty: line.qty + delta } : line,
        )
        .filter((line) => line.qty > 0),
    );
  }

  function handlePlaceOrder() {
    // Editing: save the changed items onto the existing order
    // instead of creating a new one.
    if (editingOrderId !== null) {
      const result = editOrder(editingOrderId, builder, orders);
      if (!result.ok) {
        setMessage(REASONS[result.reason] || 'Could not save those changes.');
        return;
      }
      setOrders(result.orders);
      setBuilder([]);
      setEditingOrderId(null);
      setMessage(
        `Order #${editingOrderId} updated — ${formatPriceCents(result.order.total_cents)}.`,
      );
      return;
    }
    const result = createOrder({ items: builder }, orders);
    if (!result.ok) {
      setMessage(REASONS[result.reason] || 'Order failed.');
      return;
    }
    setOrders(result.orders);
    setBuilder([]);
    setMessage(
      `Order #${result.order.id} placed — ${formatPriceCents(result.order.total_cents)}.`,
    );
  }

  // Loads a new or preparing order's items into the builder so
  // the counter can change them. The order stays on the board
  // until the edit is saved — cancelling the edit leaves it
  // exactly as it was.
  function handleEdit(orderId) {
    const order = orders.find((found) => found.id === orderId);
    if (!order) {
      setMessage(REASONS['order-not-found']);
      return;
    }
    if (order.status !== 'new' && order.status !== 'preparing') {
      setMessage(REASONS['cannot-edit']);
      return;
    }
    setBuilder(order.items.map((line) => ({ menuId: line.menuId, qty: line.qty })));
    setEditingOrderId(orderId);
    setMessage(`Editing order #${orderId} — change the items, then save.`);
  }

  function handleCancelEdit() {
    setBuilder([]);
    setEditingOrderId(null);
    setMessage('Edit cancelled — the order is unchanged.');
  }

  function handleAdvance(orderId) {
    const result = advanceOrder(orderId, orders);
    if (result.ok) {
      setOrders(result.orders);
      setMessage(`Order #${orderId} is now ${result.order.status}.`);
    } else {
      setMessage(REASONS[result.reason] || 'Could not advance that order.');
    }
  }

  function handleCancel(orderId) {
    const result = cancelOrder(orderId, orders);
    if (result.ok) {
      setOrders(result.orders);
      setMessage(`Order #${orderId} cancelled.`);
    } else {
      setMessage(REASONS[result.reason] || 'Could not cancel that order.');
    }
  }

  // Voids a ready order: the food was made but the sale will not
  // happen, so the staff write it off. Only ready orders can be
  // voided — a new or preparing order is cancelled instead.
  function handleVoid(orderId) {
    const result = voidOrder(orderId, orders);
    if (result.ok) {
      setOrders(result.orders);
      setMessage(`Order #${orderId} voided — written off, it will not count in the takings.`);
    } else {
      setMessage(REASONS[result.reason] || 'Could not void that order.');
    }
  }

  // Demo data: six sample orders for a busy morning
  // (seedDemo.js). Loading twice never duplicates, and clearing
  // removes only the seeded orders — see seedDemo.js.
  function handleLoadDemo() {
    const result = seedDemoOrders(orders);
    setOrders(result.orders);
    if (result.added === 0) {
      setMessage('Demo orders are already on the board.');
    } else {
      setMessage(
        `Loaded ${result.added} demo order${result.added === 1 ? '' : 's'} for a busy morning — clear them with "Clear demo orders" when you are done.`,
      );
    }
  }

  function handleClearDemo() {
    const result = clearDemoOrders(orders);
    setOrders(result.orders);
    setMessage(
      result.removed === 0
        ? 'No demo orders to clear.'
        : `Cleared ${result.removed} demo order${result.removed === 1 ? '' : 's'} — your other orders are untouched.`,
    );
  }

  const hasDemoOrders = orders.some(isDemoOrder);

  const builderTotal = orderTotal({
    items: builder.map((line) => {
      const item = MENU.find((menuItem) => menuItem.id === line.menuId);
      return { price_cents: item ? item.price_cents : 0, qty: line.qty };
    }),
  });

  // What the board shows: filtered by status, searched by item
  // or order number, then put in board order (ready first).
  // Derived from orders on every render — orders itself is never
  // reordered or trimmed by the filter or the search.
  const visibleOrders = sortQueue(
    searchOrders(filterByStatus(orders, statusFilter), searchQuery),
  );

  // What the kitchen sees: only preparing and ready, preparing
  // first and oldest first. Read-only — no buttons, so nothing
  // can be changed from the pass by accident.
  const kitchenOrders = kitchenQueue(orders);

  // The day summary: revenue, counts by status, average order
  // size, busiest hour, top item. Derived from orders on every
  // render, so it can never disagree with the board (see stats.js).
  const summary = daySummary(orders);

  // Whole minutes an order has been waiting, from when it was
  // placed. Computed at render; the board re-renders whenever
  // an order changes.
  function waitingMinutes(order) {
    const waited = Date.now() - new Date(order.createdAt).getTime();
    return Math.max(0, Math.floor(waited / 60000));
  }

  // The busiest hour, as a clock time: "07:00". The hour is UTC,
  // because createdAt is stored as a UTC ISO string (see stats.js).
  function formatHour(hour) {
    return `${String(hour).padStart(2, '0')}:00`;
  }

  return (
    <div>
      <h1>Cafe Order Board</h1>
      <p>Take an order, watch it move through the queue, count the day at close.</p>

      <div role="group" aria-label="Choose counter or kitchen view">
        <button type="button" aria-pressed={view === 'counter'} onClick={() => setView('counter')}>
          Counter view
        </button>
        <button type="button" aria-pressed={view === 'kitchen'} onClick={() => setView('kitchen')}>
          Kitchen view
        </button>
      </div>

      {message && <p aria-live="polite">{message}</p>}

      {saveFailed && (
        <p role="alert">
          Orders could not be saved on this device (storage full or blocked) —
          they will be lost if you close the tab.
        </p>
      )}

      {view === 'kitchen' ? (
        <div>
          <h2>Kitchen</h2>
          <p>Read-only — orders are changed at the counter. Preparing first, oldest first.</p>
          {kitchenOrders.length === 0 ? (
            <p>Nothing to make — no orders are being prepared or waiting.</p>
          ) : (
            <ul>
              {kitchenOrders.map((order) => (
                <li key={order.id}>
                  #{order.id} — {order.status} — waiting {waitingMinutes(order)} min —{' '}
                  {order.items.map((line) => `${line.name} x ${line.qty}`).join(', ')}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div>

      <h2>Menu</h2>
      <ul>
        {MENU.map((item) => (
          <li key={item.id}>
            {item.name} — {formatPriceCents(item.price_cents)} ({item.category})
            <button type="button" onClick={() => addToBuilder(item.id)}>Add</button>
          </li>
        ))}
      </ul>

      <h2>{editingOrderId !== null ? `Editing order #${editingOrderId}` : 'Current order'}</h2>
      {builder.length === 0 ? (
        <p>No items yet — add from the menu.</p>
      ) : (
        <div>
          <ul>
            {builder.map((line) => {
              const item = MENU.find((menuItem) => menuItem.id === line.menuId);
              return (
                <li key={line.menuId}>
                  {item.name} — {formatPriceCents(item.price_cents)} x {line.qty}
                  <button type="button" onClick={() => changeQty(line.menuId, -1)}>-</button>
                  <button type="button" onClick={() => changeQty(line.menuId, 1)}>+</button>
                </li>
              );
            })}
          </ul>
          <p>Total: {formatPriceCents(builderTotal)}</p>
          <button type="button" onClick={handlePlaceOrder}>
            {editingOrderId !== null ? `Save changes to order #${editingOrderId}` : 'Place order'}
          </button>
          {editingOrderId !== null && (
            <button type="button" onClick={handleCancelEdit}>Cancel edit</button>
          )}
        </div>
      )}

      <h2>Order queue</h2>
      <p>Orders are saved on this device — closing the tab keeps the queue.</p>
      <div>
        <button type="button" onClick={handleLoadDemo}>Try demo orders</button>
        {hasDemoOrders && (
          <button type="button" onClick={handleClearDemo}>Clear demo orders</button>
        )}
      </div>
      <div>
        <label htmlFor="cafe-order-search">Search orders</label>
        <input
          id="cafe-order-search"
          type="search"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Item name or order number, e.g. latte or #3"
        />
      </div>
      <div role="group" aria-label="Filter orders by status">
        {STATUS_FILTERS.map((status) => (
          <button
            key={status}
            type="button"
            aria-pressed={statusFilter === status}
            onClick={() => setStatusFilter(status)}
          >
            {status === 'all' ? 'All' : status}
          </button>
        ))}
      </div>
      {orders.length === 0 ? (
        <p>No orders yet.</p>
      ) : visibleOrders.length === 0 ? (
        <p>No orders match that filter or search.</p>
      ) : (
        <div>
          <p>
            Showing {visibleOrders.length} of {orders.length} orders.
          </p>
          <ul>
            {visibleOrders.map((order) => (
              <li key={order.id}>
                #{order.id} — {order.status} —{' '}
                {order.items.map((line) => `${line.name} x ${line.qty}`).join(', ')} —{' '}
                {formatPriceCents(order.total_cents)}
                {order.status !== 'collected' && (
                  <button type="button" onClick={() => handleAdvance(order.id)}>Advance</button>
                )}
                {(order.status === 'new' || order.status === 'preparing') && (
                  <button type="button" onClick={() => handleEdit(order.id)}>Edit</button>
                )}
                {(order.status === 'new' || order.status === 'preparing') && (
                  <button type="button" onClick={() => handleCancel(order.id)}>Cancel</button>
                )}
                {order.status === 'ready' && (
                  <button type="button" onClick={() => handleVoid(order.id)}>Void</button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <h2>Day summary</h2>
      {orders.length === 0 ? (
        <p>No orders yet — the day summary appears once the first order is placed.</p>
      ) : (
        <div>
          <p>
            Takings: {formatPriceCents(summary.revenueCents)} from collected orders
            {' '}({summary.countsByStatus.collected} collected).
          </p>
          <p>
            On the board: {summary.countsByStatus.new} new, {summary.countsByStatus.preparing}{' '}
            preparing, {summary.countsByStatus.ready} ready, {summary.countsByStatus.collected}{' '}
            collected.
          </p>
          <p>
            Average order: {summary.averageItemsPerOrder.toFixed(1)} items
            {' '}({summary.totalOrders} orders).
          </p>
          <p>
            {summary.busiestHour
              ? `Busiest hour (UTC): ${formatHour(summary.busiestHour.hour)} — ${summary.busiestHour.count} orders placed.`
              : 'Busiest hour: no orders yet.'}
          </p>
          <p>
            {summary.topSellingItem
              ? `Top item: ${summary.topSellingItem.name} (${summary.topSellingItem.qty} ordered).`
              : 'Top item: no items ordered yet.'}
          </p>
        </div>
      )}
        </div>
      )}
    </div>
  );
}
