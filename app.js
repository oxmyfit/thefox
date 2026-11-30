function renderMenu() {
  const menuGrid = document.querySelector("#menuGrid");
  const filters = document.querySelector("#menuFilters");
  const retry = document.querySelector("#retryMenu");
  let menu = [];
  let menuState = "loadingMenu";
  let activeCategory = null;
  let requestVersion = 0;

  function categories() {
    return [null, ...new Set(menu.map((item) => item.category))];
  }

  function paint() {
    const options = categories();
    if (!options.includes(activeCategory)) activeCategory = null;
    retry.hidden = menuState !== "menuUnavailable";
    if (menuState || !menu.length) {
      filters.replaceChildren();
      menuGrid.innerHTML = `<p class="empty-state">${theFoxText(menuState || "menuEmpty")}</p>`;
      return;
    }

    filters.innerHTML = options.map((category, index) => {
      const selected = category === activeCategory;
      const label = category === null ? theFoxText("all") : theFoxMenuCategory(category);
      return `<button class="filter-button ${selected ? "active" : ""}" type="button" data-category-index="${index}" aria-pressed="${selected}">${escapeDeliveryText(label)}</button>`;
    }).join("");

    const visible = activeCategory === null ? menu : menu.filter((item) => item.category === activeCategory);
    menuGrid.innerHTML = visible.map((item) => `
      <article class="menu-card">
        <div class="menu-item-content">
          ${menuPhotoMarkup(item)}
          <div>
            ${item.featured ? `<span class="badge">${theFoxText("featured")}</span>` : ""}
            <h3>${escapeDeliveryText(item.name)}</h3>
            <p>${escapeDeliveryText(item.description)}</p>
          </div>
        </div>
        <span class="price">${deliveryMoney(item.price)}</span>
      </article>`).join("");
  }

  async function loadMenu() {
    const version = ++requestVersion;
    try {
      const latest = await window.thefoxCloud.getMenu();
      if (version !== requestVersion) return;
      menu = latest;
      menuState = "";
    } catch {
      if (version !== requestVersion) return;
      menuState = "menuUnavailable";
    }
    paint();
  }

  filters.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-category-index]");
    if (!button) return;
    const index = Number(button.dataset.categoryIndex);
    activeCategory = categories()[index];
    paint();
    filters.children[index]?.focus({ preventScroll: true });
  });
  retry.addEventListener("click", loadMenu);
  document.addEventListener("thefox:language", paint);
  paint();
  watchTheFoxMenu(loadMenu);
}

function setFormCopy(element, key, detail) {
  element.dataset.i18n = key;
  if (detail === undefined) delete element.dataset.detail;
  else element.dataset.detail = detail;
  applyTheFoxText(element);
}

function wireForms() {
  const reservationForm = document.querySelector("#reservationForm");
  const eventForm = document.querySelector("#eventForm");

  reservationForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(reservationForm).entries());
    const message = document.querySelector("#reservationMessage");
    const submitButton = reservationForm.querySelector("button[type='submit']");

    submitButton.disabled = true;
    setFormCopy(submitButton, "sendingReservation");
    delete message.dataset.i18n;
    message.textContent = "";

    try {
      await window.thefoxCloud.createReservation({
        id: crypto.randomUUID(),
        created_at: new Date().toISOString(),
        customer_name: data.name.trim(),
        email: data.email.trim(),
        phone: data.phone?.trim() || null,
        reservation_date: data.date,
        reservation_time: data.time,
        guests: Number(data.guests),
        status: "new",
      });
      reservationForm.reset();
      setFormCopy(message, "reservationReceived");
    } catch (error) {
      console.error("Supabase reservation submission failed.", error);
      setFormCopy(message, "reservationFailed", error.message || "Please run the Supabase SQL setup and try again.");
    } finally {
      submitButton.disabled = false;
      setFormCopy(submitButton, "findTable");
    }
  });

  eventForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(eventForm).entries());
    const message = document.querySelector("#eventMessage");
    const submitButton = eventForm.querySelector("button[type='submit']");
    submitButton.disabled = true;
    delete message.dataset.i18n;
    message.textContent = "";
    try {
      await window.thefoxCloud.createEventInquiry({
        id: crypto.randomUUID(),
        created_at: new Date().toISOString(),
        customer_name: data.name.trim(),
        email: data.email.trim(),
        phone: data.phone.trim(),
        event_date: data.date,
        guests: Number(data.guests),
        status: "new",
      });
    } catch (error) {
      console.error("Supabase event inquiry submission failed.", error);
      setFormCopy(message, "eventFailed", error.message || "Please run the Supabase SQL setup and try again.");
      return;
    } finally {
      submitButton.disabled = false;
    }

    eventForm.reset();
    setFormCopy(message, "eventReceived");
  });
}

function wireHero() {
  const slides = [...document.querySelectorAll(".hero-slide")];
  const dots = [...document.querySelectorAll(".dot")];
  if (!slides.length) return;
  let current = 0;

  function show(index) {
    current = index % slides.length;
    slides.forEach((slide, idx) => slide.classList.toggle("active", idx === current));
    dots.forEach((dot, idx) => dot.classList.toggle("active", idx === current));
  }

  dots.forEach((dot) => dot.addEventListener("click", () => show(Number(dot.dataset.slide))));
  setInterval(() => show(current + 1), 5500);
}

function wireMobileMenu() {
  const header = document.querySelector(".site-header");
  const toggle = document.querySelector(".mobile-menu-toggle");
  const nav = document.querySelector("#primaryNav");
  if (!header || !toggle || !nav) return;

  function setOpen(isOpen) {
    header.classList.toggle("menu-open", isOpen);
    toggle.setAttribute("aria-expanded", String(isOpen));
  }

  toggle.addEventListener("click", () => {
    setOpen(!header.classList.contains("menu-open"));
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && header.classList.contains("menu-open")) {
      setOpen(false);
      toggle.focus();
    }
  });

  nav.addEventListener("click", (event) => {
    if (event.target.closest("a")) setOpen(false);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  renderMenu();
  wireForms();
  wireHero();
  wireMobileMenu();
  window.lucide?.createIcons();
});
