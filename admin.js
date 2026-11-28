const STORAGE_KEYS = {
  reservations: "thefox.reservations",
  events: "thefox.events",
};

const defaultMenu = [
  { id: "eggs-benedict", category: "Brunch Favorites", name: "Eggs Benedict", description: "Poached eggs, hollandaise, smoked ham.", price: 490, featured: true },
  { id: "avocado-toast", category: "Brunch Favorites", name: "Avocado Toast", description: "Avocado, sourdough, herbs, lemon oil.", price: 450, featured: false },
  { id: "french-toast", category: "Brunch Favorites", name: "French Toast", description: "Berries, honey, brioche, vanilla cream.", price: 550, featured: true },
  { id: "fox-breakfast", category: "Brunch Favorites", name: "Fox Breakfast Plate", description: "Sausages, fried eggs, avocado, feta cheese.", price: 550, featured: false },
  { id: "mimosa", category: "Cocktails & Spritz", name: "Mimosa", description: "Prosecco and fresh orange juice.", price: 390, featured: false },
  { id: "aperol-spritz", category: "Cocktails & Spritz", name: "Aperol Spritz", description: "Aperol, prosecco, soda, orange.", price: 490, featured: true },
  { id: "smoking-fox", category: "Cocktails & Spritz", name: "Smoking Fox", description: "London Dry Gin, Aperol, orange, honey.", price: 590, featured: true },
  { id: "espresso-martini", category: "Cocktails & Spritz", name: "Espresso Martini", description: "Vodka, coffee liqueur, espresso.", price: 690, featured: false },
  { id: "negroni", category: "Cocktails & Spritz", name: "Negroni", description: "Gin, bitter, vermouth rosso.", price: 650, featured: false },
  { id: "hugo-spritz", category: "Cocktails & Spritz", name: "Hugo Spritz", description: "Elderflower, prosecco, mint, soda.", price: 490, featured: false },
  { id: "freddo-cappuccino", category: "Coffee & Soft Drinks", name: "Freddo Cappuccino", description: "Chilled espresso, milk foam, cocoa.", price: 220, featured: false },
  { id: "fresh-orange", category: "Coffee & Soft Drinks", name: "Fresh Orange Juice", description: "Pressed to order.", price: 280, featured: false },
  { id: "house-red", category: "Wine & Spirits", name: "House Red Wine", description: "Smooth glass pour for dinner and lounge nights.", price: 450, featured: false },
  { id: "gin-tonic", category: "Wine & Spirits", name: "Premium Gin Tonic", description: "Botanical gin, tonic, citrus peel.", price: 620, featured: true },
];

const form = document.querySelector("#menuForm");
const rows = document.querySelector("#adminMenuRows");
const search = document.querySelector("#menuSearch");
const menuMessage = document.querySelector("#menuMessage");
let menu = [];
let menuReady = false;
let savingMenu = false;
let staffOpen = false;
let staffVersion = 0;
let menuRequest = 0;
let subscriptions = [];

function readStore(key, fallback) {
  try {
    const stored = localStorage.getItem(key);
    if (stored !== null) {
      return JSON.parse(stored);
    }
  } catch {
    // localStorage can fail on restricted file:// contexts.
  }

  try {
    const cookieKey = encodeURIComponent(key);
    const cookie = document.cookie.split("; ").find((entry) => entry.startsWith(`${cookieKey}=`));
    if (cookie) {
      const rawValue = decodeURIComponent(cookie.split("=").slice(1).join("="));
      return JSON.parse(rawValue);
    }
  } catch {
    // Ignore cookie parse errors.
  }

  try {
    const payload = window.name ? JSON.parse(window.name) : {};
    if (payload && Object.prototype.hasOwnProperty.call(payload, key)) {
      return payload[key];
    }
  } catch {
    // Ignore window.name parse errors.
  }

  return fallback;
}

async function changeMenu(mutation) {
  if (!staffOpen || !menuReady || savingMenu) return false;
  savingMenu = true;
  menuMessage.textContent = "";
  renderMenuRows();
  let saved = false;
  try {
    await mutation();
    saved = true;
    await syncCloudMenu();
  } catch {
    if (staffOpen) menuMessage.textContent = "Could not save the menu change. Please try again.";
  } finally {
    savingMenu = false;
    if (staffOpen) renderMenuRows();
  }
  return saved;
}

function resetForm() {
  form.reset();
  form.elements.id.value = "";
  document.querySelector("#formTitle").textContent = "Add Menu Item";
}

function renderMenuRows() {
  const term = search.value.trim().toLowerCase();
  form.querySelector("button[type=submit]").disabled = !menuReady || savingMenu;
  document.querySelector("#resetMenu").disabled = !menuReady || savingMenu;
  document.querySelector("#exportMenu").disabled = !menuReady;
  const visible = menu.filter((item) => {
    const haystack = `${escapeDeliveryText(item.name)} ${escapeDeliveryText(item.category)} ${escapeDeliveryText(item.description)}`.toLowerCase();
    return haystack.includes(term);
  });

  rows.innerHTML = visible.length ? visible
    .map(
      (item) => `
        <tr>
          <td>
            <strong>${escapeDeliveryText(item.name)}</strong><br />
            <span>${escapeDeliveryText(item.description)}</span>
          </td>
          <td>${escapeDeliveryText(item.category)}</td>
          <td>${Number(item.price).toLocaleString("en-US")} ALL</td>
          <td>${item.featured ? '<span class="badge">Featured</span>' : "Standard"}</td>
          <td>
            <div class="table-actions">
              <button class="mini-button" type="button" data-edit="${escapeDeliveryText(item.id)}" title="Edit ${escapeDeliveryText(item.name)}" aria-label="Edit ${escapeDeliveryText(item.name)}">
                <i data-lucide="pencil"></i>
              </button>
              <button class="mini-button danger" type="button" data-delete="${escapeDeliveryText(item.id)}" ${savingMenu ? "disabled" : ""} title="Delete ${escapeDeliveryText(item.name)}" aria-label="Delete ${escapeDeliveryText(item.name)}">
                <i data-lucide="trash-2"></i>
              </button>
            </div>
          </td>
        </tr>
      `,
    )
    .join("") : `<tr><td colspan="5">${menuReady ? "No matching menu items." : "Menu unavailable."}</td></tr>`;

  window.lucide?.createIcons();
}

let selectedReservationDate = new Date().toISOString().slice(0, 10);

function formatReservationDate(value) {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric" });
}

async function renderRequests() {
  const version = staffVersion;

  let reservations = [];
  let events = [];

  if (window.thefoxCloud) {
    try {
      reservations = await window.thefoxCloud.getReservations();
      events = await window.thefoxCloud.getEventInquiries();
    } catch (error) {
      console.warn("Could not load cloud requests.", error);
    }
  }

  if (!reservations.length) {
    reservations = readStore(STORAGE_KEYS.reservations, []);
  }
  if (!events.length) {
    events = readStore(STORAGE_KEYS.events, []);
  }

  if (!staffOpen || version !== staffVersion) return;

  const datedReservations = reservations.filter((item) => item.reservation_date === selectedReservationDate);
  const datedEvents = events.filter((item) => (item.event_date || getCreatedDate(item.created_at)) === selectedReservationDate);

  const reservationTarget = document.querySelector("#reservationRows");
  const eventTarget = document.querySelector("#eventRows");

  document.querySelector("#reservationDateTitle").textContent = formatReservationDate(selectedReservationDate);
  document.querySelector("#reservationDate").value = selectedReservationDate;
  document.querySelector("#reservationStatCount").textContent = datedReservations.length;
  document.querySelector("#reservationStatGuests").textContent = datedReservations.reduce((sum, item) => sum + Number(item.guests || 0), 0);
  document.querySelector("#reservationStatAccepted").textContent = datedReservations.filter((item) => item.status === "accepted").length;
  document.querySelector("#reservationStatPending").textContent = datedReservations.filter((item) => item.status === "new" || !item.status).length;

  reservationTarget.innerHTML = datedReservations.length
    ? datedReservations.map((item) => `
        <div class="request-item">
          <div class="request-item-header">
            <strong>${escapeDeliveryText(item.customer_name || item.name)}</strong>
            <span class="status-pill status-${escapeDeliveryText(item.status || "new")}">${escapeDeliveryText(item.status || "new")}</span>
          </div>
          <span>${escapeDeliveryText(item.reservation_time || item.time || "")} — ${escapeDeliveryText(item.guests || 0)} guests</span>
          <span>${escapeDeliveryText(item.email || "")} ${escapeDeliveryText(item.phone || "")}</span>
          <div class="order-actions">
            <button class="accept-order" type="button" data-reservation-action="accepted" data-reservation-id="${escapeDeliveryText(item.id)}">Accept</button>
            <button class="deny-order" type="button" data-reservation-action="denied" data-reservation-id="${escapeDeliveryText(item.id)}">Deny</button>
          </div>
        </div>`).join("")
    : '<p class="empty-state">No reservations for this date.</p>';

  eventTarget.innerHTML = datedEvents.length
    ? datedEvents.map((item) => `
        <div class="request-item">
          <strong>${escapeDeliveryText(item.customer_name || item.name)}</strong>
          <span>${escapeDeliveryText(item.event_date || item.date || "")} — ${escapeDeliveryText(item.guests || 0)} guests</span>
          <span>${escapeDeliveryText(item.email || "")} ${escapeDeliveryText(item.phone || "")}</span>
        </div>`).join("")
    : '<p class="empty-state">No event inquiries for this date.</p>';

  reservationTarget.querySelectorAll("[data-reservation-action]").forEach((button) => {
    button.addEventListener("click", async () => {
      const id = button.dataset.reservationId;
      const status = button.dataset.reservationAction;
      if (window.thefoxCloud) {
        try {
          await window.thefoxCloud.updateReservationStatus(id, status);
        } catch (error) {
          console.error("Could not update reservation.", error);
        }
      }
      renderAll();
    });
  });
}

function getCreatedDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

async function renderAll() {
  if (!staffOpen) return;
  renderMenuRows();
  await renderRequests();
}

async function syncCloudMenu() {
  if (!staffOpen) return;
  const request = ++menuRequest;
  try {
    const latest = await window.thefoxCloud.getMenu();
    if (request !== menuRequest) return;
    menu = latest;
    menuReady = true;
    if (menuMessage.dataset.loadError) menuMessage.textContent = "";
    delete menuMessage.dataset.loadError;
  } catch {
    if (request !== menuRequest) return;
    menuMessage.textContent = "Could not load the delivery menu. Reload to try again.";
    menuMessage.dataset.loadError = "true";
  }
  renderMenuRows();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());
  const id = data.id || crypto.randomUUID();
  const item = {
    id,
    name: data.name.trim(),
    description: data.description.trim(),
    category: data.category,
    price: Number(data.price),
    featured: data.featured === "on",
  };
  if (!item.name) {
    menuMessage.textContent = "Enter a name for this menu item.";
    form.elements.name.focus();
    return;
  }
  const existing = menu.find((entry) => entry.id === id);
  const position = existing?.position ?? (menu.length ? menu[0].position - 1 : 0);
  if (await changeMenu(() => window.thefoxCloud.saveMenuItem(item, position, Boolean(data.id)))) resetForm();
});

rows.addEventListener("click", (event) => {
  const editButton = event.target.closest("[data-edit]");
  const deleteButton = event.target.closest("[data-delete]");

  if (editButton) {
    const item = menu.find((entry) => entry.id === editButton.dataset.edit);
    if (!item) return;
    form.elements.id.value = item.id;
    form.elements.name.value = item.name;
    form.elements.description.value = item.description;
    form.elements.category.value = item.category;
    form.elements.price.value = item.price;
    form.elements.featured.checked = item.featured;
    document.querySelector("#formTitle").textContent = "Edit Menu Item";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (deleteButton) {
    changeMenu(() => window.thefoxCloud.deleteMenuItem(deleteButton.dataset.delete));
  }
});

search.addEventListener("input", renderMenuRows);
document.querySelector("#clearForm").addEventListener("click", resetForm);
document.querySelector("#resetMenu").addEventListener("click", async () => {
  if (await changeMenu(() => window.thefoxCloud.saveMenu(defaultMenu))) resetForm();
});
document.querySelector("#exportMenu").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(menu, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "thefox-menu.json";
  link.click();
  URL.revokeObjectURL(url);
});
document.querySelector("#todayReservations")?.addEventListener("click", () => {
  selectedReservationDate = new Date().toISOString().slice(0, 10);
  renderAll();
});
document.querySelector("#reservationDate")?.addEventListener("change", (event) => {
  if (!event.target.value) return;
  selectedReservationDate = event.target.value;
  renderAll();
});

connectStaffDashboard({
  onOpen() {
    staffOpen = true;
    renderAll();
    syncCloudMenu();
    subscriptions = [
      window.thefoxCloud.subscribe("menu_items", syncCloudMenu),
      window.thefoxCloud.subscribe("reservations", renderRequests),
      window.thefoxCloud.subscribe("event_inquiries", renderRequests),
    ];
  },
  onClose() {
    staffOpen = false;
    ++staffVersion;
    ++menuRequest;
    subscriptions.forEach((subscription) => window.thefoxSupabase.removeChannel(subscription));
    menu = [];
    menuReady = false;
    menuMessage.textContent = "";
    ["#adminMenuRows", "#reservationRows", "#eventRows"].forEach((selector) => {
      document.querySelector(selector).replaceChildren();
    });
    resetForm();
  },
});
window.lucide?.createIcons();
