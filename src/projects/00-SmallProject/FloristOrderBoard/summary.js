// summary.js — the day summary for FloristOrderBoard. Pure
// functions over the orders array (no React, no localStorage), so
// the numbers can be tested with node --test — the same shape as
// orders.js, filters.js, editing.js and seedDemo.js.
//
// At close the shop wants one glance: how many orders sit in each
// stage, what the takings are, how the work splits between pickup
// and delivery (and which zones the van covers), and which
// arrangement is selling. Every number here is derived from the
// orders list the board already holds, so the summary can never
// disagree with the board above it.
//
// Scope, stated plainly: the summary covers every order the board
// currently holds. Status counts, the delivery mix and the top
// arrangement count all of them; the takings count completed
// orders only (the flowers that actually left the shop), split
// into real and demo so a seeded board never inflates the day's
// money; due-today and overdue count orders still on the board.
// Orders carry no completion timestamp and completed orders are
// never archived away, so the takings are "all completed orders
// still held", not strictly one calendar day's sales — see the
// README's honest limits.
//
// Money stays in integer cents (see catalogue.js) and totals are
// recomputed from each order's lines via orders.js, never read
// from a stored total, so the summary matches the quote and the
// takings line it replaces.
import {
  STATUS_FLOW,
  orderTotal,
  orderSubtotal,
  deliveryFeeCents,
  localDateString,
} from './orders.js';
import { dueCounts } from './editing.js';
import { isDemoOrder } from './seedDemo.js';

// The top arrangement by units ordered. Quantity decides, because
// two posies are more bench work and more stock than one wreath;
// ties go to the arrangement on more orders, then to the name
// that sorts first, so the answer never depends on list order.
// Returns null when there are no orders. The name and id come from
// the order lines themselves (snapshots), so a discontinued
// arrangement can still be the top seller of the orders held.
function topArrangement(orders) {
  const byId = new Map();
  for (const order of orders) {
    const line = order.arrangement;
    const entry = byId.get(line.arrangementId) || {
      arrangementId: line.arrangementId,
      name: line.name,
      units: 0,
      orders: 0,
    };
    entry.units += line.qty;
    entry.orders += 1;
    byId.set(line.arrangementId, entry);
  }
  let top = null;
  for (const entry of byId.values()) {
    if (
      top === null ||
      entry.units > top.units ||
      (entry.units === top.units && entry.orders > top.orders) ||
      (entry.units === top.units &&
        entry.orders === top.orders &&
        entry.name < top.name)
    ) {
      top = entry;
    }
  }
  return top;
}

// The day summary for the orders the board holds. `now` is
// injectable so the due-today / overdue counts can be tested
// against a pinned clock, like the date rules in orders.js.
//
// Returns {
//   date,              // the shop's local today, YYYY-MM-DD
//   totalOrders,       // every order held
//   onBoard,           // new + arranging + ready
//   byStatus,          // { new, arranging, ready, completed }
//   dueToday, overdue, // board orders only, from editing.js
//   completedCount,
//   takingsCents,      // completed orders only, fees included
//   takingsRealCents,  //   of which real orders
//   takingsDemoCents,  //   of which demo orders
//   averageCompletedCents, // takings per completed order, rounded
//                          // to the nearest cent; 0 when none
//   fulfilment,        // { pickup, delivery } over all orders
//   deliveryZones,     // [{ zoneId, name, orders }] for delivery
//                      // orders, busiest zone first, name on a tie
//   freeDeliveryOrders,// delivery orders whose fee came to zero
//   deliveryFeesCents, // fees charged across all delivery orders
//   topArrangement,    // { arrangementId, name, units, orders }
//                      // or null when there are no orders
// }
// The input list is never mutated.
export function daySummary(orders, now = new Date()) {
  const byStatus = Object.fromEntries(STATUS_FLOW.map((status) => [status, 0]));
  const fulfilment = { pickup: 0, delivery: 0 };
  const zones = new Map();
  let takingsCents = 0;
  let takingsRealCents = 0;
  let takingsDemoCents = 0;
  let freeDeliveryOrders = 0;
  let deliveryFeesCents = 0;

  for (const order of orders) {
    if (Object.hasOwn(byStatus, order.status)) byStatus[order.status] += 1;
    if (Object.hasOwn(fulfilment, order.fulfilment)) {
      fulfilment[order.fulfilment] += 1;
    }

    if (order.fulfilment === 'delivery' && order.deliveryZone) {
      const zone = order.deliveryZone;
      const entry = zones.get(zone.zoneId) || {
        zoneId: zone.zoneId,
        name: zone.name,
        orders: 0,
      };
      entry.orders += 1;
      zones.set(zone.zoneId, entry);
      // The fee actually charged, recomputed from the lines and
      // the zone snapshot — the same rule the quote used, so a
      // free-delivery order is counted by the threshold it met,
      // not by a stored fee that could disagree.
      const fee = deliveryFeeCents(orderSubtotal(order), zone);
      deliveryFeesCents += fee;
      if (fee === 0) freeDeliveryOrders += 1;
    }

    if (order.status === 'completed') {
      const total = orderTotal(order);
      takingsCents += total;
      if (isDemoOrder(order)) takingsDemoCents += total;
      else takingsRealCents += total;
    }
  }

  const { dueToday, overdue } = dueCounts(orders, now);
  const completedCount = byStatus.completed;

  return {
    date: localDateString(now),
    totalOrders: orders.length,
    onBoard: byStatus.new + byStatus.arranging + byStatus.ready,
    byStatus,
    dueToday,
    overdue,
    completedCount,
    takingsCents,
    takingsRealCents,
    takingsDemoCents,
    averageCompletedCents:
      completedCount === 0 ? 0 : Math.round(takingsCents / completedCount),
    fulfilment,
    deliveryZones: [...zones.values()].sort(
      (a, b) => b.orders - a.orders || (a.name < b.name ? -1 : 1),
    ),
    freeDeliveryOrders,
    deliveryFeesCents,
    topArrangement: topArrangement(orders),
  };
}
