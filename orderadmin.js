const list = document.querySelector("#ordersList");
const dateInput = document.querySelector("#ordersDate");
const refresh = document.querySelector("#refreshOrders");
const feedback = document.querySelector("#ordersFeedback");
const livePill = document.querySelector("#livePill");
const sound = document.querySelector("#orderSound");
const orderFilters = document.querySelector("#orderFilters");

const statuses = { new: "New", accepted: "Accepted", denied: "Declined" };
const dateKeyFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Tirane", year: "numeric", month: "2-digit", day: "2-digit",
});
const timeFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Tirane", hour: "2-digit", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
function todayKey() {
  const parts = Object.fromEntries(dateKeyFormat.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

let selectedDate = todayKey();
let followToday = true;
let filter = "all";
let orders = [];
let loaded = false;
let loading = false;
let open = false;
let subscription;
let timer;
let requestVersion = 0;
let audio;
let audioEnabled = false;
const updating = new Set();

function renderOrders() {
  const previousAction = document.activeElement?.closest("[data-order-action]");
  const previousId = previousAction?.dataset.id;
  const previousStatus = previousAction?.dataset.orderAction;

  dateInput.value = selectedDate;
  document.querySelector("#selectedDateTitle").textContent = dayFormat.format(new Date(`${selectedDate}T12:00:00Z`));
  const accepted = orders.filter((order) => order.status === "accepted");
  document.querySelector("#statOrders").textContent = loaded ? orders.length : "—";
  document.querySelector("#statPending").textContent = loaded ? orders.filter((order) => order.status === "new").length : "—";
  document.querySelector("#statAccepted").textContent = loaded ? accepted.length : "—";
  document.querySelector("#statRevenue").textContent = loaded ? deliveryMoney(accepted.reduce((sum, order) => sum + order.total, 0)) : "—";

  const visible = orders.filter((order) => filter === "all" || order.status === filter)
    .sort((first, second) => Number(second.status === "new") - Number(first.status === "new"));
  if (!visible.length) {
    const empty = loading && !loaded ? "Loading orders…" : !loaded ? ""
      : orders.length ? "No orders match this status." : "No orders for this date.";
    list.innerHTML = empty ? `<p class="delivery-empty">${empty}</p>` : "";
    if (previousAction) orderFilters.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    return;
  }

  list.innerHTML = visible.map((order) => {
    const customer = order.customer;
    const status = Object.hasOwn(statuses, order.status) ? order.status : "new";
    const phone = String(customer.phone || "").replace(/[^+\d]/g, "");
    const id = escapeDeliveryText(order.id);
    const saving = updating.has(order.id) ? "disabled" : "";
    const cardPayment = order.paymentMethod === "card";
    return `
      <article class="admin-card" data-order-id="${id}" tabindex="-1">
        <header class="admin-card-header">
          <div>
            <div class="order-id">#${escapeDeliveryText(deliveryOrderReference(order.id))} · ${timeFormat.format(new Date(order.createdAt))}</div>
            <h3>${escapeDeliveryText(customer.name || "Guest")}</h3>
          </div>
          <span class="status-pill status-${status}">${statuses[status]}</span>
        </header>
        <div class="order-contact">
          <p><i data-lucide="map-pin"></i><span>${escapeDeliveryText(customer.address || "Address unavailable")}</span></p>
          ${phone ? `<a href="tel:${phone}"><i data-lucide="phone"></i><span>${escapeDeliveryText(customer.phone)}</span></a>`
            : `<p><i data-lucide="phone"></i><span>${escapeDeliveryText(customer.phone || "Phone unavailable")}</span></p>`}
          <p class="order-payment"><i data-lucide="${cardPayment ? "credit-card" : "banknote"}"></i>
            <strong>${cardPayment ? "Card on delivery" : "Cash on delivery"}</strong></p>
          ${customer.notes ? `<p class="order-note"><i data-lucide="sticky-note"></i><span><strong>Order notes</strong><br />${escapeDeliveryText(customer.notes)}</span></p>` : ""}
        </div>
        <ul class="admin-order-lines">
          ${order.items.map((item) => `
            <li><span><b>${escapeDeliveryText(item.quantity)}×</b> ${escapeDeliveryText(item.name)}</span>
            <strong>${deliveryMoney(item.price * item.quantity)}</strong></li>`).join("")}
          <li class="admin-order-total"><span>Total including delivery</span><strong>${deliveryMoney(order.total)}</strong></li>
        </ul>
        ${order.status === "new" ? `
          <footer class="admin-order-actions">
            <button class="delivery-button secondary decline-button" data-order-action="denied" data-id="${id}" type="button" ${saving}>Decline</button>
            <button class="delivery-button accept-button" data-order-action="accepted" data-id="${id}" type="button" ${saving}>
              <i data-lucide="check"></i>Accept order
            </button>
          </footer>` : ""}
      </article>`;
  }).join("");

  if (previousAction) {
    const card = [...list.children].find((entry) => entry.dataset.orderId === previousId);
    (card?.querySelector(`[data-order-action="${previousStatus}"]:not(:disabled)`) ?? card ??
      orderFilters.querySelector('[aria-pressed="true"]'))?.focus({ preventScroll: true });
  }
  window.lucide?.createIcons();
}

async function loadOrders() {
  if (!open) return;
  if (followToday && selectedDate !== todayKey()) {
    selectedDate = todayKey();
    loaded = false;
    orders = [];
  }
  const version = ++requestVersion;
  loading = true;
  refresh.disabled = true;
  if (!loaded) renderOrders();
  try {
    const latest = await window.thefoxCloud.getOrders(selectedDate);
    if (version !== requestVersion) return;
    orders = latest;
    loaded = true;
    if (feedback.dataset.loadError) feedback.textContent = "";
    delete feedback.dataset.loadError;
  } catch {
    if (version !== requestVersion) return;
    feedback.textContent = loaded ? "Refresh failed. Showing the last loaded orders." : "Orders could not be loaded. Try refreshing.";
    feedback.dataset.loadError = "true";
  } finally {
    if (version === requestVersion) {
      loading = false;
      refresh.disabled = false;
      renderOrders();
    }
  }
}

function chooseDate(date, isToday = false) {
  followToday = isToday;
  if (date !== selectedDate) {
    selectedDate = date;
    orders = [];
    loaded = false;
    feedback.textContent = "";
  }
  loadOrders();
}

list.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-order-action]");
  if (!button || updating.has(button.dataset.id)) return;
  const { id, orderAction } = button.dataset;
  updating.add(id);
  feedback.textContent = "";
  delete feedback.dataset.loadError;
  renderOrders();
  try {
    const updated = await window.thefoxCloud.updateOrderStatus(id, orderAction);
    if (!open) return;
    if (!updated) feedback.textContent = "This order was already handled. The queue has been refreshed.";
    await loadOrders();
  } catch {
    if (open) feedback.textContent = "Could not update the order. Refresh and try again.";
  } finally {
    updating.delete(id);
    if (open) renderOrders();
  }
});

orderFilters.addEventListener("click", (event) => {
  const button = event.target.closest("[data-status]");
  if (!button) return;
  filter = button.dataset.status;
  orderFilters.querySelectorAll("button").forEach((entry) => entry.setAttribute("aria-pressed", entry === button));
  renderOrders();
});
dateInput.addEventListener("change", () => {
  if (dateInput.value) chooseDate(dateInput.value);
});
document.querySelector("#todayOrders").addEventListener("click", () => chooseDate(todayKey(), true));
refresh.addEventListener("click", loadOrders);

sound.addEventListener("click", async () => {
  if (!audioEnabled) {
    try {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      await audio.resume();
    } catch {
      feedback.textContent = "Sound alerts are unavailable in this browser.";
      return;
    }
  }
  audioEnabled = !audioEnabled;
  sound.setAttribute("aria-pressed", audioEnabled);
  sound.querySelector("span").textContent = audioEnabled ? "Sound on" : "Sound off";
});

function playOrderSound() {
  if (!audioEnabled || audio?.state !== "running") return;
  for (const [index, frequency] of [740, 980].entries()) {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const start = audio.currentTime + index * 0.13;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.11, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.17);
  }
}

connectStaffDashboard({
  onOpen() {
    open = true;
    loadOrders();
    subscription = window.thefoxCloud.subscribe("orders", (payload) => {
      loadOrders();
      if (payload.eventType === "INSERT") playOrderSound();
    }, (status) => {
      if (!open) return;
      livePill.textContent = status === "SUBSCRIBED" ? "Live updates" : "Periodic refresh";
      livePill.classList.toggle("is-live", status === "SUBSCRIBED");
      if (status === "SUBSCRIBED") loadOrders();
    });
    timer = setInterval(() => {
      if (!document.hidden && !loading) loadOrders();
    }, 30000);
  },
  onClose() {
    open = false;
    ++requestVersion;
    clearInterval(timer);
    if (subscription) window.thefoxSupabase.removeChannel(subscription);
    audioEnabled = false;
    sound.setAttribute("aria-pressed", "false");
    sound.querySelector("span").textContent = "Sound off";
    livePill.textContent = "Connecting";
    livePill.classList.remove("is-live");
    feedback.textContent = "";
    loading = false;
    loaded = false;
    orders = [];
    updating.clear();
    list.replaceChildren();
  },
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) loadOrders();
});
window.lucide?.createIcons();
