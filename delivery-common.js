const DELIVERY_FEE = 50;
const DELIVERY_MAX_QUANTITY = 99;
const DELIVERY_MAX_ITEMS = 100;

function deliveryMoney(value) {
  const locale = document.documentElement.lang === "sq" ? "sq-AL" : "en-GB";
  return `${Number(value).toLocaleString(locale, { maximumFractionDigits: 2 })} ALL`;
}

function menuPriceMarkup(item) {
  return item.priceLabel ? escapeDeliveryText(item.priceLabel) : deliveryMoney(item.price);
}

function escapeDeliveryText(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value ?? "").replace(/[&<>"']/g, (character) => entities[character]);
}

function menuPhotoMarkup(item) {
  return item.imageUrl
    ? `<img class="menu-photo" src="${escapeDeliveryText(item.imageUrl)}" alt="" width="80" height="80" loading="lazy" decoding="async" />`
    : "";
}

document.addEventListener("error", (event) => {
  if (event.target instanceof HTMLImageElement && event.target.classList.contains("menu-photo")) {
    event.target.hidden = true;
  }
}, true);

function deliveryOrderReference(id) {
  // Legacy orders and new orders both use UUIDs.
  return String(id).slice(-8).toUpperCase();
}

function watchTheFoxMenu(refresh) {
  let timer;
  function queueRefresh() {
    clearTimeout(timer);
    timer = setTimeout(refresh, 100);
  }

  function refreshWhenVisible() {
    if (!document.hidden) queueRefresh();
  }

  function refreshRestoredPage(event) {
    if (event.persisted) refreshWhenVisible();
  }

  const subscription = window.thefoxCloud?.subscribe("menu_items", queueRefresh, (status) => {
    if (status === "SUBSCRIBED") queueRefresh();
  });
  document.addEventListener("visibilitychange", refreshWhenVisible);
  window.addEventListener("online", refreshWhenVisible);
  window.addEventListener("pageshow", refreshRestoredPage);
  queueRefresh();

  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", refreshWhenVisible);
    window.removeEventListener("online", refreshWhenVisible);
    window.removeEventListener("pageshow", refreshRestoredPage);
    if (subscription) window.thefoxSupabase.removeChannel(subscription);
  };
}

// Older versions copied customer records into browser storage on both order pages.
try { localStorage.removeItem("thefox.orders"); } catch { /* Storage may be unavailable. */ }
document.cookie = "thefox.orders=; Max-Age=0; path=/; SameSite=Lax";
try {
  const previous = JSON.parse(window.name);
  if (previous && Object.hasOwn(previous, "thefox.orders")) {
    delete previous["thefox.orders"];
    window.name = JSON.stringify(previous);
  }
} catch { /* window.name may contain unrelated data. */ }
