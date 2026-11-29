// Tests for orders.js — order history rules, no rendering.
// Run: node --test orders.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ORDERS_STORAGE_KEY,
  MAX_ORDERS_KEPT,
  collectedToday,
  loadOrders,
  markCollected,
  recordOrder,
  saveOrders,
  todaysPickups,
} from "./orders.js";

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
    _data: data,
  };
}

function order(id, pickupDate, status = "reserved") {
  return {
    id,
    placedAt: "2026-11-30T08:00:00.000Z",
    status,
    customer: { name: "Alex Chen", phone: "0400000000" },
    pickupDate,
    lines: [{ productId: "mug-stone", name: "Stoneware Mug", priceAud: 24, quantity: 2 }],
    totalAud: 48,
  };
}

test("recordOrder puts the newest first and caps the history", () => {
  const orders = [];
  for (let i = 0; i < MAX_ORDERS_KEPT + 5; i++) {
    orders.push(order(`PP-20261130-${i}`));
  }
  let history = [];
  for (const o of orders) history = recordOrder(history, o);
  assert.equal(history.length, MAX_ORDERS_KEPT);
  assert.equal(history[0].id, `PP-20261130-${MAX_ORDERS_KEPT + 4}`);
  assert.equal(history.at(-1).id, "PP-20261130-5");
});

test("recordOrder does not mutate the input array", () => {
  const before = [order("PP-20261130-1", "2026-11-30")];
  const after = recordOrder(before, order("PP-20261130-2", "2026-11-30"));
  assert.equal(before.length, 1);
  assert.equal(after.length, 2);
});

test("todaysPickups returns only today's uncollected orders", () => {
  const now = new Date(2026, 10, 30, 9, 0, 0); // 30 Nov 2026, local
  const orders = [
    order("PP-20261130-A", "2026-11-30"),
    order("PP-20261201-B", "2026-12-01"),
    order("PP-20261130-C", "2026-11-30", "collected"),
    order("PP-20261129-D", "2026-11-29"),
  ];
  assert.deepEqual(
    todaysPickups(orders, now).map((o) => o.id),
    ["PP-20261130-A"],
  );
  assert.deepEqual(
    collectedToday(orders, now).map((o) => o.id),
    ["PP-20261130-C"],
  );
});

test("markCollected changes only that order, and returns a new array", () => {
  const orders = [
    order("PP-20261130-A", "2026-11-30"),
    order("PP-20261130-B", "2026-11-30"),
  ];
  const next = markCollected(orders, "PP-20261130-A");
  assert.equal(next[0].status, "collected");
  assert.equal(next[1].status, "reserved");
  assert.equal(orders[0].status, "reserved"); // input untouched
  assert.deepEqual(markCollected(orders, "PP-20261130-Z"), orders);
});

test("loadOrders returns [] for missing, corrupt, or invalid data", () => {
  assert.deepEqual(loadOrders(fakeStorage()), []);
  assert.deepEqual(loadOrders(fakeStorage({ [ORDERS_STORAGE_KEY]: "not json{" })), []);
  assert.deepEqual(loadOrders(fakeStorage({ [ORDERS_STORAGE_KEY]: '"just a string"' })), []);
  const mixed = fakeStorage({
    [ORDERS_STORAGE_KEY]: JSON.stringify([
      order("PP-20261130-A", "2026-11-30"),
      { id: "broken" },
      null,
    ]),
  });
  assert.deepEqual(
    loadOrders(mixed).map((o) => o.id),
    ["PP-20261130-A"],
  );
});

test("saveOrders round-trips through storage, and a failing store returns false", () => {
  const storage = fakeStorage();
  const orders = [order("PP-20261130-A", "2026-11-30")];
  assert.equal(saveOrders(orders, storage), true);
  assert.deepEqual(loadOrders(storage), orders);
  assert.equal(saveOrders(orders, null), false);
  const throwing = {
    getItem: () => null,
    setItem: () => {
      throw new Error("quota exceeded");
    },
  };
  assert.equal(saveOrders(orders, throwing), false);
  assert.deepEqual(loadOrders(throwing), []);
});
