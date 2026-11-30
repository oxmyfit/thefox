const cartKey = "thefox.checkout";
const menuGrid = document.querySelector("#menuGrid");
const filters = document.querySelector("#menuFilters");
const search = document.querySelector("#menuSearch");
const retryMenu = document.querySelector("#retryMenu");
const form = document.querySelector("#orderForm");
const paymentOptions = document.querySelector("#paymentOptions");
const submitOrder = document.querySelector("#submitOrder");
const orderMessage = document.querySelector("#orderMessage");
const receipt = document.querySelector("#orderReceipt");
const checkout = document.querySelector("#checkout");
const dialog = document.querySelector("#cartDialog");
const mobileView = window.matchMedia("(max-width: 980px)");
const cartItems = document.querySelector("#cartItems");
const icons = () => window.lucide?.createIcons();

let menu = [];
let menuState = "loadingMenu";
let activeCategory = null;
let submitting = false;
let pendingOrder;
let orderError = "";
let lastReceipt;
let menuVersion = 0;
let cartOpener;
let cart = readCart();

function readCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(cartKey));
    return Array.isArray(saved) ? saved.filter((item) =>
      typeof item?.id === "string" && typeof item.name === "string" &&
      Number.isFinite(item.price) && item.price >= 0 &&
      Number.isInteger(item.quantity) && item.quantity > 0,
    ).map((item) => ({ ...item, quantity: Math.min(item.quantity, DELIVERY_MAX_QUANTITY) })) : [];
  } catch {
    return [];
  }
}

function saveCart() {
  try { localStorage.setItem(cartKey, JSON.stringify(cart)); } catch { /* This tab still holds the cart. */ }
}

function cartTotal() {
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  return { subtotal, total: subtotal + (cart.length ? DELIVERY_FEE : 0) };
}

async function loadMenu() {
  const version = ++menuVersion;
  try {
    const latest = await window.thefoxCloud.getMenu();
    if (version !== menuVersion) return;
    menu = latest;
    menuState = "";
    if (!submitting && !pendingOrder) syncCartWithMenu();
  } catch {
    if (version !== menuVersion) return;
    menuState = "menuUnavailable";
  }
  renderMenu();
  renderCart();
}

function syncCartWithMenu() {
  const revised = cart.flatMap((item) => {
    const product = menu.find(({ id }) => id === item.id);
    return product ? [{ id: item.id, name: product.name, price: product.price, quantity: item.quantity }] : [];
  });
  if (JSON.stringify(revised) !== JSON.stringify(cart)) {
    cart = revised;
    saveCart();
    if (!pendingOrder) orderError = "cartUpdated";
  }
}

function renderMenu() {
  const categories = [...new Set(menu.map((item) => item.category))];
  if (!categories.includes(activeCategory)) activeCategory = null;

  const previousCategory = document.activeElement?.closest("#menuFilters button");
  filters.innerHTML = menuState || !categories.length ? "" : [null, ...categories].map((category, index) => `
    <button type="button" data-index="${index}" aria-pressed="${category === activeCategory}">
      ${escapeDeliveryText(category === null ? theFoxText("all") : theFoxMenuCategory(category))}
    </button>`).join("");
  if (previousCategory) filters.children[previousCategory.dataset.index]?.focus({ preventScroll: true });

  const normalizeSearch = (text) => text.toLocaleLowerCase().normalize("NFD").replace(/\p{Mark}/gu, "");
  const query = normalizeSearch(search.value.trim());
  const shown = menu.filter((item) => (activeCategory === null || item.category === activeCategory) &&
    normalizeSearch(`${item.name} ${item.description} ${item.category} ${theFoxMenuCategory(item.category)}`).includes(query));
  const empty = menuState || (!menu.length ? "menuEmpty" : "noMatches");
  retryMenu.hidden = menuState !== "menuUnavailable";
  document.querySelector("#menuStatus").textContent = menuState || !shown.length ? theFoxText(empty) : "";
  if (menuState || !shown.length) {
    menuGrid.innerHTML = `<p class="delivery-empty">${theFoxText(empty)}</p>`;
    return;
  }

  const previousItem = document.activeElement?.dataset.add;
  menuGrid.innerHTML = categories.filter((category) => shown.some((item) => item.category === category)).map((category) => `
    <section class="catalog-category">
      <h3>${escapeDeliveryText(theFoxMenuCategory(category))}</h3>
      <div class="delivery-grid">
        ${shown.filter((item) => item.category === category).map((item) => `
          <article class="delivery-card">
            <div class="menu-item-content">
              ${menuPhotoMarkup(item)}
              <div>
                <div class="dish-heading">
                  <h4>${escapeDeliveryText(item.name)}</h4>
                  ${item.featured ? `<span class="dish-featured">${theFoxText("featured")}</span>` : ""}
                </div>
                ${item.description ? `<p>${escapeDeliveryText(item.description)}</p>` : ""}
              </div>
            </div>
            <div class="dish-controls">
              <strong>${deliveryMoney(item.price)}</strong>
              <button class="dish-add" type="button" data-add="${escapeDeliveryText(item.id)}"
                aria-label="${escapeDeliveryText(`${theFoxText("addItem")} ${item.name}`)}">
                <i data-lucide="plus"></i><span>${theFoxText("addItem")}</span>
              </button>
            </div>
          </article>`).join("")}
      </div>
    </section>`).join("");

  [...menuGrid.querySelectorAll("button[data-add]")].find((button) => button.dataset.add === previousItem)?.focus({ preventScroll: true });
  icons();
}

function changeQuantity(id, delta) {
  if (submitting || pendingOrder) return;
  let item = cart.find((entry) => entry.id === id);
  if (!item && delta > 0) {
    if (cart.length >= DELIVERY_MAX_ITEMS) {
      orderError = "tooManyItems";
      renderCart();
      document.querySelector("#cartAnnouncement").textContent = theFoxText(orderError);
      return;
    }
    const product = menu.find((entry) => entry.id === id);
    if (!product) return;
    item = { id, name: product.name, price: product.price, quantity: 0 };
    cart.push(item);
  }
  if (!item || item.quantity + delta > DELIVERY_MAX_QUANTITY) return;
  item.quantity += delta;
  if (!item.quantity) cart = cart.filter((entry) => entry !== item);
  receipt.hidden = true;
  orderError = "";
  saveCart();
  renderCart();
  document.querySelector("#cartAnnouncement").textContent = delta > 0
    ? `${theFoxText("dishAdded")}: ${item.name} (${item.quantity})`
    : `${item.name}: ${item.quantity}`;
}

function renderCart() {
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  const { subtotal, total } = cartTotal();
  document.querySelector("#cartCount").textContent = `${count} ${theFoxText(count === 1 ? "item" : "items")}`;
  document.querySelector("#headerCount").textContent = count;
  document.querySelector("#mobileCount").textContent = count;
  document.querySelector("#mobileTotal").textContent = deliveryMoney(total);
  document.querySelector("#mobileCartBar").hidden = !count;
  document.querySelector("#checkoutDetails").hidden = !count;
  document.querySelector("#subtotal").textContent = deliveryMoney(subtotal);
  document.querySelector("#deliveryFee").textContent = deliveryMoney(DELIVERY_FEE);
  document.querySelector("#heroFee").textContent = deliveryMoney(DELIVERY_FEE);
  document.querySelector("#total").textContent = deliveryMoney(total);
  form.hidden = !count && !pendingOrder;
  submitOrder.disabled = submitting || Boolean(menuState && !pendingOrder);
  submitOrder.dataset.i18n = submitting ? "sendingOrder" : "placeOrder";
  submitOrder.textContent = theFoxText(submitOrder.dataset.i18n);
  const messageKey = orderError || (menuState === "menuUnavailable" && !pendingOrder ? menuState : "");
  orderMessage.textContent = messageKey ? theFoxText(messageKey) : "";
  paymentOptions.disabled = submitting || Boolean(pendingOrder);
  form.querySelectorAll("input, textarea").forEach((field) => { field.readOnly = submitting || Boolean(pendingOrder); });
  menuGrid.querySelectorAll("[data-add]").forEach((button) => { button.disabled = submitting || Boolean(pendingOrder); });

  const previous = document.activeElement;
  const previousControl = cartItems.contains(previous) && previous.dataset.change;
  const previousId = previous?.dataset.id;
  const disabled = submitting || pendingOrder ? "disabled" : "";
  cartItems.innerHTML = cart.length ? cart.map((item) => `
    <div class="cart-item">
      <div><strong>${escapeDeliveryText(item.name)}</strong><span>${deliveryMoney(item.price * item.quantity)}</span></div>
      <div class="qty-controls">
        <button type="button" data-change="-1" data-id="${escapeDeliveryText(item.id)}" ${disabled}
          aria-label="${escapeDeliveryText(`${theFoxText("removeItem")} ${item.name}`)}">−</button>
        <span>${item.quantity}</span>
        <button type="button" data-change="1" data-id="${escapeDeliveryText(item.id)}" ${disabled || (item.quantity >= DELIVERY_MAX_QUANTITY ? "disabled" : "")}
          aria-label="${escapeDeliveryText(`${theFoxText("addItem")} ${item.name}`)}">+</button>
      </div>
    </div>`).join("") : `<p class="empty-cart">${theFoxText("cartEmpty")}</p>`;
  if (previousControl) {
    const controls = [...cartItems.querySelectorAll("button:not(:disabled)")];
    (controls.find((button) => button.dataset.id === previousId && button.dataset.change === previousControl)
      ?? controls.find((button) => button.dataset.id === previousId)
      ?? controls[0] ?? checkout).focus({ preventScroll: true });
  }

  if (lastReceipt) {
    const payment = theFoxText(lastReceipt.paymentMethod === "card" ? "cardOnDelivery" : "cash");
    document.querySelector("#receiptDetails").textContent =
      `${theFoxText("orderReference")} #${lastReceipt.reference} · ${deliveryMoney(lastReceipt.total)} · ${payment}`;
  }
}

async function placeOrder(event) {
  event.preventDefault();
  if (submitting || (!pendingOrder && (!cart.length || menuState))) return;
  if (!pendingOrder) {
    const fields = new FormData(form);
    const paymentMethod = fields.get("paymentMethod") === "card" ? "card" : "cash";
    fields.delete("paymentMethod");
    const customer = Object.fromEntries([...fields].map(([key, value]) => [key, value.trim()]));
    if (!customer.name || !customer.address || !/^[+\d() .-]+$/.test(customer.phone) || customer.phone.replace(/\D/g, "").length < 7) {
      orderError = "checkDetails";
      renderCart();
      orderMessage.scrollIntoView({ block: "nearest" });
      return;
    }
    pendingOrder = {
      id: crypto.randomUUID(),
      items: cart.map(({ id, price, quantity }) => ({ id, price, quantity })),
      total: cartTotal().total,
      paymentMethod,
      customer,
    };
  }

  submitting = true;
  orderError = "";
  renderCart();
  try {
    const sent = await window.thefoxCloud.createOrder(pendingOrder);
    lastReceipt = { reference: deliveryOrderReference(sent.id), total: sent.total, paymentMethod: pendingOrder.paymentMethod };
    pendingOrder = undefined;
    cart = [];
    saveCart();
    form.reset();
    receipt.hidden = false;
    if (dialog.open) dialog.close();
    receipt.focus({ preventScroll: true });
    receipt.scrollIntoView({ block: "center" });
  } catch (error) {
    if (error.code === "P0001" && error.message === "menu_changed") {
      pendingOrder = undefined;
      orderError = "cartUpdated";
      await loadMenu();
    } else {
      if (error.code === "P0001") pendingOrder = undefined;
      orderError = "orderError";
    }
    orderMessage.scrollIntoView({ block: "nearest" });
  } finally {
    submitting = false;
    if (!pendingOrder && !menuState) syncCartWithMenu();
    renderCart();
  }
}

function wireCart() {
  function placeCheckout() {
    if (mobileView.matches) {
      dialog.append(checkout);
    } else {
      if (dialog.open) dialog.close();
      document.querySelector(".delivery-layout").append(checkout);
    }
  }

  document.querySelectorAll(".header-cart, #mobileCartButton").forEach((opener) => {
    opener.addEventListener("click", (event) => {
      if (!mobileView.matches) return;
      event.preventDefault();
      cartOpener = opener;
      dialog.showModal();
    });
  });

  document.querySelector("#closeCartButton").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog && (event.clientY < dialog.getBoundingClientRect().top)) dialog.close();
  });
  dialog.addEventListener("close", () => {
    if (!receipt.hidden || !mobileView.matches) return;
    const fallback = document.querySelector(".header-cart");
    (cartOpener?.getClientRects().length ? cartOpener : fallback).focus();
  });

  mobileView.addEventListener("change", placeCheckout);
  placeCheckout();
}

filters.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-index]");
  if (!button) return;
  activeCategory = [null, ...new Set(menu.map((item) => item.category))][Number(button.dataset.index)];
  renderMenu();
  renderCart();
});
menuGrid.addEventListener("click", (event) => {
  const button = event.target.closest("[data-add]");
  if (button) changeQuantity(button.dataset.add, 1);
});
cartItems.addEventListener("click", (event) => {
  const button = event.target.closest("[data-change]");
  if (button) changeQuantity(button.dataset.id, Number(button.dataset.change));
});
search.addEventListener("input", () => {
  renderMenu();
  renderCart();
});
retryMenu.addEventListener("click", loadMenu);
form.addEventListener("submit", placeOrder);
document.addEventListener("thefox:language", () => {
  renderMenu();
  renderCart();
});
wireCart();
renderMenu();
renderCart();
watchTheFoxMenu(loadMenu);
icons();
