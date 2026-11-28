// checkout.test.js — tests for checkout.js (commit 4 of 5).
// Run: node --test checkout.test.js (no dependencies).
import test from "node:test";
import assert from "node:assert/strict";
import { PRODUCTS } from "./products.js";
import {
  addToCart,
  createCart,
} from "./cart.js";
import {
  applyOrderToStock,
  createOrder,
  defaultPickupDate,
  latestPickupDate,
  validateCheckoutForm,
} from "./checkout.js";

const NOW = new Date(2026, 10, 29, 10, 0, 0); // Sun 29 Nov 2026, local
const CUSTOMER = { name: "Alex Chen", phone: "0400 000 000", pickupDate: "2026-11-30" };

function cartWith(productId, qty = 1) {
  const product = PRODUCTS.find((p) => p.id === productId);
  return addToCart(createCart(), product, qty).cart;
}

test("an empty cart cannot check out", () => {
  const result = createOrder(createCart(), PRODUCTS, CUSTOMER, { now: NOW, idSuffix: "AAAA" });
  assert.equal(result.ok, false);
  assert.equal(result.errors[0].field, "cart");
});

test("a normal order records id, lines, total and pickup date", () => {
  let cart = cartWith("mug-stone", 2);
  cart = addToCart(cart, PRODUCTS.find((p) => p.id === "vase-ceramic")).cart;
  const result = createOrder(cart, PRODUCTS, CUSTOMER, { now: NOW, idSuffix: "7F3K" });
  assert.equal(result.ok, true);
  assert.equal(result.order.id, "PP-20261129-7F3K");
  assert.equal(result.order.status, "reserved");
  assert.equal(result.order.totalAud, 2 * 24 + 29);
  assert.equal(result.order.pickupDate, "2026-11-30");
  assert.deepEqual(result.order.lines, [
    { productId: "mug-stone", name: "Stoneware Mug", priceAud: 24, quantity: 2 },
    { productId: "vase-ceramic", name: "Ceramic Bud Vase", priceAud: 29, quantity: 1 },
  ]);
});

test("checkout decrements stock and leaves the catalogue untouched", () => {
  const cart = cartWith("mirror-arch", 2); // stock 2 — the whole shelf
  const result = createOrder(cart, PRODUCTS, CUSTOMER, { now: NOW, idSuffix: "AAAA" });
  assert.equal(result.ok, true);
  const mirror = result.updatedProducts.find((p) => p.id === "mirror-arch");
  assert.equal(mirror.stock, 0);
  assert.equal(PRODUCTS.find((p) => p.id === "mirror-arch").stock, 2);
  assert.notEqual(result.updatedProducts, PRODUCTS);
});

test("a second checkout for the last item fails with OUT_OF_STOCK", () => {
  const cart = cartWith("mirror-arch", 2);
  const first = createOrder(cart, PRODUCTS, CUSTOMER, { now: NOW, idSuffix: "AAAA" });
  assert.equal(first.ok, true);
  // Another customer holds the same two mirrors in their cart —
  // but the shelf is now empty.
  const second = createOrder(cart, first.updatedProducts, CUSTOMER, {
    now: NOW,
    idSuffix: "BBBB",
  });
  assert.equal(second.ok, false);
  assert.equal(second.errors[0].code, "OUT_OF_STOCK");
  assert.match(second.errors[0].issue, /Arch Wall Mirror/);
});

test("a cart line for a vanished product is an error, not a silent drop", () => {
  const cart = { "gone-product": 1 };
  const result = createOrder(cart, PRODUCTS, CUSTOMER, { now: NOW, idSuffix: "AAAA" });
  assert.equal(result.ok, false);
  assert.match(result.errors[0].issue, /no longer in the catalogue/);
});

test("form: name is required and capped", () => {
  assert.equal(validateCheckoutForm({ ...CUSTOMER, name: " " }, { now: NOW }).ok, false);
  assert.equal(validateCheckoutForm({ ...CUSTOMER, name: "A" }, { now: NOW }).ok, false);
  assert.equal(
    validateCheckoutForm({ ...CUSTOMER, name: "x".repeat(101) }, { now: NOW }).ok,
    false,
  );
  assert.equal(validateCheckoutForm(CUSTOMER, { now: NOW }).ok, true);
});

test("form: phone is optional but must be Australian when given", () => {
  assert.equal(
    validateCheckoutForm({ ...CUSTOMER, phone: "" }, { now: NOW }).ok,
    true,
  );
  assert.equal(
    validateCheckoutForm({ ...CUSTOMER, phone: "+61 400 000 000" }, { now: NOW }).ok,
    true,
  );
  assert.equal(
    validateCheckoutForm({ ...CUSTOMER, phone: "02 9555 1234" }, { now: NOW }).ok,
    true,
  );
  const bad = validateCheckoutForm({ ...CUSTOMER, phone: "123" }, { now: NOW });
  assert.equal(bad.ok, false);
  assert.equal(bad.errors[0].field, "phone");
});

test("form: pickup date must be real, not past, and within 14 days", () => {
  assert.equal(
    validateCheckoutForm({ ...CUSTOMER, pickupDate: "2026-02-30" }, { now: NOW }).ok,
    false,
  );
  assert.equal(
    validateCheckoutForm({ ...CUSTOMER, pickupDate: "2026-11-28" }, { now: NOW }).ok,
    false,
  );
  assert.equal(
    validateCheckoutForm({ ...CUSTOMER, pickupDate: "2026-11-29" }, { now: NOW }).ok,
    true,
  );
  assert.equal(
    validateCheckoutForm({ ...CUSTOMER, pickupDate: "2026-12-13" }, { now: NOW }).ok,
    true,
  );
  assert.equal(
    validateCheckoutForm({ ...CUSTOMER, pickupDate: "2026-12-14" }, { now: NOW }).ok,
    false,
  );
});

test("default pickup date is tomorrow", () => {
  assert.equal(defaultPickupDate(NOW), "2026-11-30");
  assert.equal(latestPickupDate(NOW), "2026-12-13");
});

test("applyOrderToStock only touches ordered lines", () => {
  const order = {
    lines: [{ productId: "mug-stone", quantity: 3 }],
  };
  const updated = applyOrderToStock(PRODUCTS, order);
  assert.equal(updated.find((p) => p.id === "mug-stone").stock, 15);
  assert.equal(updated.find((p) => p.id === "vase-ceramic").stock, 20);
  assert.equal(PRODUCTS.find((p) => p.id === "mug-stone").stock, 18);
});
