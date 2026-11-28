// checkout.js — checkout (reservation for pickup) logic for
// ShopCatalogue, as pure functions.
//
// Commit 4 of 5. Commits 1–3 built a catalogue, a cart, and
// shareable filter URLs — but the cart was a dead end: the
// customer could fill it and never finish. This module closes
// that loop: validate the pickup form, re-check stock at the
// moment of ordering, record the order, and decrement stock.
//
// Scope, stated honestly: this is a reservation for pickup, not
// a payment. There is no payment gateway here and no invented
// payment provider — the customer leaves a name, a phone number
// and a pickup day, the shop holds the items, calls to confirm,
// and takes payment at pickup. The order record is the honest
// part: id, lines, total, pickup date, and the stock that was
// actually taken off the shelf.
//
// The component owns the order state; this module owns the rules,
// so the rules can be tested without rendering anything (run:
// node --test checkout.test.js).
//
// Rules:
// - Stock is re-checked at checkout, not just at add-to-cart:
//   two customers can hold the last arch mirror in their carts,
//   but only the first checkout gets it. The second gets a named
//   error (OUT_OF_STOCK), not a silent short-shipment.
// - A cart line whose product vanished from the catalogue is an
//   error (PRODUCT_UNAVAILABLE), not a dropped line — dropping it
//   silently would charge the customer for less than they asked
//   for without telling them.
// - Nothing here mutates its inputs: createOrder returns a new
//   products array with stock decremented, and PRODUCTS stays
//   untouched (the component holds the decremented array in state).
// - The order id is human-readable on purpose — PP-20261129-7F3K
//   is something the shop can read over the phone. The random
//   suffix only has to be unique enough for one small shop's day,
//   not globally unique; the date + suffix pair is the key.

export const MAX_PICKUP_DAYS_AHEAD = 14;

const AU_PHONE = /^(\+61|0)(4\d{8}|[2378]\d{8})$/;

function toDateString(date) {
  // Local YYYY-MM-DD (not toISOString, which is UTC and can be
  // yesterday in Sydney). A pickup date is a local date.
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function todayString(now = new Date()) {
  return toDateString(now);
}

export function defaultPickupDate(now = new Date()) {
  // Tomorrow: the shop needs a day to pick and hold the items.
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return toDateString(tomorrow);
}

export function latestPickupDate(now = new Date()) {
  // The last day the shop will hold items for (see validation).
  const latest = new Date(now);
  latest.setDate(latest.getDate() + MAX_PICKUP_DAYS_AHEAD);
  return toDateString(latest);
}

function parseDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  // Reject rollovers: 2026-02-30 parses as 2026-03-02.
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function validateCheckoutForm(form, { now = new Date() } = {}) {
  // Returns { ok: true, value } or { ok: false, errors } — one
  // { field, issue } per bad field, the same shape the cart
  // rules use, so the component renders them the same way.
  const errors = [];
  const name = typeof form.name === "string" ? form.name.trim() : "";
  if (name.length < 2 || name.length > 100) {
    errors.push({
      field: "name",
      issue: "name must be 2–100 characters",
    });
  }
  const phone =
    typeof form.phone === "string" ? form.phone.replace(/[\s-]/g, "") : "";
  if (phone !== "" && !AU_PHONE.test(phone)) {
    errors.push({
      field: "phone",
      issue: "phone must be an Australian number, e.g. 0400 000 000",
    });
  }
  const pickup = parseDate(form.pickupDate);
  if (!pickup) {
    errors.push({
      field: "pickupDate",
      issue: "pickup date must be a real date, YYYY-MM-DD",
    });
  } else {
    const today = startOfDay(now);
    const latest = new Date(today);
    latest.setDate(latest.getDate() + MAX_PICKUP_DAYS_AHEAD);
    if (pickup < today) {
      errors.push({
        field: "pickupDate",
        issue: "pickup date must not be in the past",
      });
    } else if (pickup > latest) {
      errors.push({
        field: "pickupDate",
        issue: `pickup date must be within ${MAX_PICKUP_DAYS_AHEAD} days — the shop only holds items for two weeks`,
      });
    }
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: { name, phone, pickupDate: form.pickupDate } };
}

export function applyOrderToStock(products, order) {
  // New array, stock decremented per order line; the input array
  // and its product objects are not mutated.
  const byId = new Map(order.lines.map((line) => [line.productId, line.quantity]));
  return products.map((product) =>
    byId.has(product.id)
      ? { ...product, stock: product.stock - byId.get(product.id) }
      : product,
  );
}

function makeOrderId(now, idSuffix) {
  const suffix =
    idSuffix ??
    Array.from({ length: 4 }, () =>
      "ABCDEFGHJKMNPQRSTUVWXYZ23456789".charAt(
        Math.floor(Math.random() * 31),
      ),
    ).join("");
  return `PP-${toDateString(now).replaceAll("-", "")}-${suffix}`;
}

export function createOrder(
  cart,
  products,
  customer,
  { now = new Date(), idSuffix } = {},
) {
  // Returns { ok: true, order, updatedProducts } or
  // { ok: false, errors }. The customer must already be validated
  // (see validateCheckoutForm) — this function checks the cart
  // against the stock as it is right now.
  const entries = Object.entries(cart).filter(([, qty]) => qty > 0);
  if (entries.length === 0) {
    return {
      ok: false,
      errors: [{ field: "cart", issue: "cart is empty — add something first" }],
    };
  }
  const errors = [];
  const lines = [];
  for (const [productId, quantity] of entries) {
    const product = products.find((p) => p.id === productId);
    if (!product) {
      errors.push({
        field: "cart",
        issue: `product ${productId} is no longer in the catalogue`,
      });
      continue;
    }
    if (quantity > product.stock) {
      errors.push({
        field: "cart",
        issue: `${product.name}: only ${product.stock} in stock, but the cart holds ${quantity}`,
        code: "OUT_OF_STOCK",
      });
      continue;
    }
    lines.push({
      productId: product.id,
      name: product.name,
      priceAud: product.priceAud,
      quantity,
    });
  }
  if (errors.length > 0) return { ok: false, errors };
  const order = {
    id: makeOrderId(now, idSuffix),
    placedAt: now.toISOString(),
    status: "reserved",
    customer: { name: customer.name, phone: customer.phone },
    pickupDate: customer.pickupDate,
    lines,
    totalAud: lines.reduce(
      (sum, line) => sum + line.priceAud * line.quantity,
      0,
    ),
  };
  return { ok: true, order, updatedProducts: applyOrderToStock(products, order) };
}
