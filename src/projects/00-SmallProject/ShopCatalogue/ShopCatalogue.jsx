import { useEffect, useMemo, useState } from "react";
import { CATEGORIES, PRODUCTS } from "./products";
import {
  addToCart,
  cartCount,
  cartItems,
  cartTotal,
  createCart,
  removeFromCart,
  setQuantity,
} from "./cart";
import { buildSearch, DEFAULT_FILTERS, parseFilters } from "./filters";
import {
  createOrder,
  defaultPickupDate,
  latestPickupDate,
  MAX_PICKUP_DAYS_AHEAD,
  todayString,
  validateCheckoutForm,
} from "./checkout";
import {
  collectedToday,
  loadOrders,
  markCollected,
  recordOrder,
  saveOrders,
  todaysPickups,
} from "./orders";

// ShopCatalogue — searchable, filterable product catalogue for a
// small homewares shop. Commit 5 of 5: order history.
//
// The one rule from commit 1, applied again: state holds the
// choices, everything else is derived. The cart itself is state
// ({ productId: quantity }); the cart lines and the total are
// derived from the cart with useMemo, so the total can never
// disagree with what the customer added. The list is still derived
// from the filters, exactly as before, and the filters still live
// in the URL (commit 3).
//
// New in this commit: the cart has somewhere to go. The customer
// leaves a name, a phone number and a pickup day, and the shop
// gets an order record — id, lines, total, pickup date — while
// the stock those lines took comes off the shelf. The stock the
// catalogue shows is now state too (initialised from PRODUCTS):
// after an order, the shelf the next customer sees is the shelf
// as it actually is, not the catalogue as it was printed.
//
// Scope, stated honestly: this is a reservation for pickup, not
// a payment. No payment is taken here and no payment provider is
// involved — the shop calls the customer to confirm and takes
// payment at pickup. What the customer gets is a real order
// number they can quote, and what the shop gets is a real record
// of what to hold for whom, and when.
//
// New in this commit: the order does not vanish after checkout.
// Every placed order is kept in localStorage on this device, and
// the shop sees today's pickups at a glance — who is coming, what
// to hold, and what was already collected. The history is a
// single-device record, not a backend (see orders.js), and the
// pickup list is derived from it, never stored separately, so the
// two can never disagree.
export default function ShopCatalogue() {
  // Initial filters come from the URL, so a shared link opens on
  // the view the sender saw. The window guard keeps this safe
  // outside a browser (tests, server rendering). Parsed once —
  // the four states below all read from this one object.
  const [initialFilters] = useState(() =>
    typeof window === "undefined"
      ? DEFAULT_FILTERS
      : parseFilters(window.location.search, CATEGORIES),
  );
  const [query, setQuery] = useState(initialFilters.query);
  const [category, setCategory] = useState(initialFilters.category);
  const [maxPrice, setMaxPrice] = useState(initialFilters.maxPrice);
  const [sort, setSort] = useState(initialFilters.sort);
  const [cart, setCart] = useState(createCart);
  const [copied, setCopied] = useState(false);
  // Stock is state from here on: checkout decrements it, and the
  // catalogue re-renders from the decremented shelf. PRODUCTS is
  // the starting shelf, never mutated.
  const [products, setProducts] = useState(PRODUCTS);
  const [order, setOrder] = useState(null);
  // Order history, loaded once from localStorage on this device.
  // The list is the shop's day sheet; the pickup list below is
  // derived from it, never stored separately.
  const [orders, setOrders] = useState(() => loadOrders());
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pickupDate, setPickupDate] = useState(() => defaultPickupDate());
  const [formErrors, setFormErrors] = useState([]);

  // Write the filters to the URL, debounced: a history entry is
  // pushed once the user pauses (400 ms), not once per keystroke or
  // slider tick. Parameters at their defaults are left out, so the
  // plain catalogue URL stays clean. The write is skipped when the
  // URL already matches, which is what stops the effect looping
  // with the popstate handler below.
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const search = buildSearch({ query, category, maxPrice, sort });
    if (search === window.location.search) return undefined;
    const timer = setTimeout(() => {
      if (buildSearch({ query, category, maxPrice, sort }) === window.location.search) {
        return; // something else already wrote this URL (e.g. back button)
      }
      window.history.pushState(
        null,
        "",
        search ? `${window.location.pathname}${search}` : window.location.pathname,
      );
    }, 400);
    return () => clearTimeout(timer);
  }, [query, category, maxPrice, sort]);

  // Back / forward: read the URL back into state.
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onPopState = () => {
      const next = parseFilters(window.location.search, CATEGORIES);
      setQuery(next.query);
      setCategory(next.category);
      setMaxPrice(next.maxPrice);
      setSort(next.sort);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = products.filter((p) => {
      if (category !== "All" && p.category !== category) return false;
      if (p.priceAud > maxPrice) return false;
      if (needle && !`${p.name} ${p.description}`.toLowerCase().includes(needle)) return false;
      return true;
    });
    const by = {
      name: (a, b) => a.name.localeCompare(b.name),
      "price-asc": (a, b) => a.priceAud - b.priceAud,
      "price-desc": (a, b) => b.priceAud - a.priceAud,
    };
    return [...list].sort(by[sort]);
  }, [query, category, maxPrice, sort, products]);

  // Derived, never stored: the lines to render and the total.
  const items = useMemo(() => cartItems(cart, products), [cart, products]);
  const total = useMemo(() => cartTotal(items), [items]);
  const count = cartCount(cart);

  const handleAdd = (product) => {
    setCart((prev) => addToCart(prev, product).cart);
  };

  const handleReset = () => {
    setQuery(DEFAULT_FILTERS.query);
    setCategory(DEFAULT_FILTERS.category);
    setMaxPrice(DEFAULT_FILTERS.maxPrice);
    setSort(DEFAULT_FILTERS.sort);
  };

  const handleCopyLink = async () => {
    if (typeof window === "undefined" || !navigator.clipboard) {
      setCopied("copy-unavailable");
      return;
    }
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied("copy-unavailable");
    }
  };

  const handleCheckout = (event) => {
    event.preventDefault();
    // Validate the form first: a bad phone number is a no-show
    // nobody can prevent, and a past pickup date is a hold the
    // shop cannot keep. Then create the order, which re-checks
    // stock as it is right now — the last arch mirror can only
    // be sold once, even if two customers hold it in their carts.
    const checked = validateCheckoutForm({ name, phone, pickupDate });
    if (!checked.ok) {
      setFormErrors(checked.errors);
      return;
    }
    const placed = createOrder(cart, products, checked.value);
    if (!placed.ok) {
      setFormErrors(placed.errors);
      return;
    }
    setProducts(placed.updatedProducts);
    setOrder(placed.order);
    // Keep the order: newest first, capped at 50 (see orders.js).
    // A storage failure is swallowed — the order still stands, it
    // just is not kept for the day sheet.
    setOrders((prev) => {
      const next = recordOrder(prev, placed.order);
      saveOrders(next);
      return next;
    });
    setCart(createCart());
    setFormErrors([]);
  };

  // Derived, never stored: today's pickups and today's collections.
  const pickupsToday = todaysPickups(orders);
  const collected = collectedToday(orders);

  const handleCollected = (orderId) => {
    setOrders((prev) => {
      const next = markCollected(prev, orderId);
      saveOrders(next);
      return next;
    });
  };

  const handleNewOrder = () => {
    setOrder(null);
    setName("");
    setPhone("");
    setPickupDate(defaultPickupDate());
    setFormErrors([]);
  };

  const errorFor = (field) =>
    formErrors.find((error) => error.field === field)?.issue;

  const isDefaultView =
    query === "" && category === "All" && maxPrice === 200 && sort === "name";

  return (
    <div>
      <h2>Ponds &amp; Pine — Shop Catalogue</h2>

      <label>
        Search{" "}
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search mugs, lamps…"
          aria-label="Search products"
        />
      </label>

      <label>
        Category{" "}
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </label>

      <label>
        Max price ${maxPrice}{" "}
        <input
          type="range"
          min="20"
          max="200"
          step="10"
          value={maxPrice}
          onChange={(e) => setMaxPrice(Number(e.target.value))}
          aria-label="Maximum price"
        />
      </label>

      <label>
        Sort{" "}
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort order">
          <option value="name">Name A–Z</option>
          <option value="price-asc">Price: low to high</option>
          <option value="price-desc">Price: high to low</option>
        </select>
      </label>

      <button type="button" onClick={handleReset} disabled={isDefaultView}>
        Clear filters
      </button>{" "}
      <button type="button" onClick={handleCopyLink}>
        Copy link to this view
      </button>
      {copied === true ? <span> Link copied.</span> : null}
      {copied === "copy-unavailable" ? (
        <span> Copy did not work — copy the address bar URL instead.</span>
      ) : null}

      <p>
        {filtered.length} of {products.length} products
      </p>

      {filtered.length === 0 ? (
        <p>No products match — try a wider price range or a different search.</p>
      ) : (
        <ul>
          {filtered.map((p) => {
            const inCart = cart[p.id] || 0;
            const atCap = inCart >= p.stock;
            return (
              <li key={p.id}>
                <strong>{p.name}</strong> — ${p.priceAud} · {p.category} ·{" "}
                {p.stock > 0 ? `${p.stock} in stock` : "out of stock"}
                <br />
                {p.description}
                <br />
                <button
                  type="button"
                  onClick={() => handleAdd(p)}
                  disabled={p.stock === 0 || atCap}
                >
                  {p.stock === 0
                    ? "Out of stock"
                    : atCap
                      ? `In cart (${inCart} — all ${p.stock} in stock)`
                      : inCart > 0
                        ? `Add another (${inCart} in cart)`
                        : "Add to cart"}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <h3>Your cart ({count} {count === 1 ? "item" : "items"})</h3>
      {order ? (
        <>
          <p>
            <strong>Order {order.id} reserved for pickup on {order.pickupDate}.</strong>
          </p>
          <ul>
            {order.lines.map((line) => (
              <li key={line.productId}>
                {line.name} — {line.quantity} × ${line.priceAud} = ${line.priceAud * line.quantity}
              </li>
            ))}
          </ul>
          <p>
            <strong>Total to pay at pickup: ${order.totalAud}</strong>
          </p>
          <p>
            Thanks, {order.customer.name} — the shop will call
            {order.customer.phone ? ` ${order.customer.phone}` : " you"} to confirm.
            Please quote order {order.id} when you collect it.
          </p>
          <button type="button" onClick={handleNewOrder}>
            Start a new order
          </button>
        </>
      ) : items.length === 0 ? (
        <p>Your cart is empty — add something from the catalogue above.</p>
      ) : (
        <>
          <ul>
            {items.map(({ product, quantity }) => (
              <li key={product.id}>
                <strong>{product.name}</strong> — ${product.priceAud} each
                <br />
                <button
                  type="button"
                  aria-label={`Decrease quantity of ${product.name}`}
                  onClick={() =>
                    setCart((prev) => setQuantity(prev, product, quantity - 1).cart)
                  }
                >
                  −
                </button>{" "}
                {quantity}{" "}
                <button
                  type="button"
                  aria-label={`Increase quantity of ${product.name}`}
                  disabled={quantity >= product.stock}
                  onClick={() =>
                    setCart((prev) => setQuantity(prev, product, quantity + 1).cart)
                  }
                >
                  +
                </button>{" "}
                = ${product.priceAud * quantity}
                <br />
                <button
                  type="button"
                  onClick={() => setCart((prev) => removeFromCart(prev, product.id).cart)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <p>
            <strong>Total: ${total}</strong>
          </p>
          <form onSubmit={handleCheckout}>
            <p>
              Reserve for pickup — no payment is taken here. The shop
              holds your items, calls you to confirm, and you pay when
              you collect them.
            </p>
            <label>
              Your name{" "}
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Chen"
                aria-label="Your name"
              />
            </label>
            {errorFor("name") ? <p>{errorFor("name")}</p> : null}
            <label>
              Phone{" "}
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0400 000 000"
                aria-label="Phone number"
              />
            </label>
            {errorFor("phone") ? <p>{errorFor("phone")}</p> : null}
            <label>
              Pickup day (within {MAX_PICKUP_DAYS_AHEAD} days){" "}
              <input
                type="date"
                value={pickupDate}
                min={todayString()}
                max={latestPickupDate()}
                onChange={(e) => setPickupDate(e.target.value)}
                aria-label="Pickup day"
              />
            </label>
            {errorFor("pickupDate") ? <p>{errorFor("pickupDate")}</p> : null}
            {errorFor("cart") ? <p>{errorFor("cart")}</p> : null}
            <button type="submit">
              Place reservation — ${total} to pay at pickup
            </button>
          </form>
        </>
      )}
      <h3>Today&apos;s pickups ({pickupsToday.length})</h3>
      {pickupsToday.length === 0 ? (
        <p>No pickups due today — orders for today will appear here.</p>
      ) : (
        <ul>
          {pickupsToday.map((pickup) => (
            <li key={pickup.id}>
              <strong>{pickup.id}</strong> — {pickup.customer.name}
              {pickup.customer.phone ? ` (${pickup.customer.phone})` : ""} —{" "}
              {pickup.lines.map((line) => `${line.quantity} × ${line.name}`).join(", ")} —{" "}
              ${pickup.totalAud} to pay at pickup
              <br />
              <button type="button" onClick={() => handleCollected(pickup.id)}>
                Mark collected
              </button>
            </li>
          ))}
        </ul>
      )}
      {collected.length > 0 ? (
        <p>
          Collected today ({collected.length}):{" "}
          {collected.map((pickup) => pickup.id).join(", ")}
        </p>
      ) : null}
      <p>
        {orders.length} {orders.length === 1 ? "order" : "orders"} kept on
        this device — the newest 50 at most.
      </p>
    </div>
  );
}
