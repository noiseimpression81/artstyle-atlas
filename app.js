const state = {
  items: window.ARTSTYLES || [],
  activeGenre: "Alle",
  query: "",
  selectedIds: []
};

const galleryEl = document.getElementById("gallery");
const genreFiltersEl = document.getElementById("genreFilters");
const searchInputEl = document.getElementById("searchInput");
const countLabelEl = document.getElementById("countLabel");
const compareToggleBtn = document.getElementById("compareToggleBtn");
const compareModal = document.getElementById("compareModal");
const compareGrid = document.getElementById("compareGrid");
const closeModalBtn = document.getElementById("closeModalBtn");
const closeModalBackdrop = document.getElementById("closeModalBackdrop");

function makePlaceholder(title, genre) {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
      <rect width="640" height="400" fill="#141820"/>
      <rect x="24" y="24" width="592" height="352" fill="none" stroke="#2a2f3a" stroke-width="2"/>
      <text x="50%" y="48%" dominant-baseline="middle" text-anchor="middle" fill="#eceff4" font-family="sans-serif" font-size="28" font-weight="600">${title}</text>
      <text x="50%" y="58%" dominant-baseline="middle" text-anchor="middle" fill="#9aa3b2" font-family="sans-serif" font-size="16" letter-spacing="2">${genre.toUpperCase()}</text>
    </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function getImageSrc(item) {
  return item.image ? item.image : makePlaceholder(item.title, item.genre);
}

function renderFilters() {
  const genres = ["Alle", ...new Set(state.items.map((i) => i.genre))];
  genreFiltersEl.innerHTML = genres
    .map(
      (g) => `
      <button class="filter-btn ${state.activeGenre === g ? "active" : ""}" data-genre="${g}">
        ${g}
      </button>`
    )
    .join("");

  genreFiltersEl.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeGenre = btn.dataset.genre;
      renderFilters();
      renderGallery();
    });
  });
}

function getFilteredItems() {
  const q = state.query.trim().toLowerCase();
  return state.items.filter((item) => {
    const matchGenre = state.activeGenre === "Alle" || item.genre === state.activeGenre;
    if (!matchGenre) return false;
    if (!q) return true;
    const haystack = [item.title, item.genre, item.notes, ...(item.tags || [])]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

function renderGallery() {
  const filtered = getFilteredItems();
  countLabelEl.textContent = `${filtered.length} ${filtered.length === 1 ? "Style" : "Styles"}`;

  galleryEl.innerHTML = filtered
    .map((item) => {
      const isSelected = state.selectedIds.includes(item.id);
      const tagsHtml = (item.tags || [])
        .map((t) => `<span class="tag">${t}</span>`)
        .join("");

      return `
        <article class="card ${isSelected ? "selected" : ""}" data-id="${item.id}">
          <img class="card-image" src="${getImageSrc(item)}" alt="${item.title}" loading="lazy" />
          <div class="card-body">
            <div class="card-header">
              <h2 class="card-title">${item.title}</h2>
              <span class="genre-badge">${item.genre}</span>
            </div>
            <p class="card-notes">${item.notes || ""}</p>
            <div class="tags">${tagsHtml}</div>
          </div>
        </article>`;
    })
    .join("");

  galleryEl.querySelectorAll(".card").forEach((card) => {
    card.addEventListener("click", () => toggleSelection(card.dataset.id));
  });
}

function toggleSelection(id) {
  const idx = state.selectedIds.indexOf(id);
  if (idx >= 0) {
    state.selectedIds.splice(idx, 1);
  } else if (state.selectedIds.length < 2) {
    state.selectedIds.push(id);
  } else {
    state.selectedIds.shift();
    state.selectedIds.push(id);
  }
  updateCompareButton();
  renderGallery();
}

function updateCompareButton() {
  const n = state.selectedIds.length;
  compareToggleBtn.textContent = `Vergleichen (${n}/2)`;
  compareToggleBtn.disabled = n < 2;
}

function openCompareModal() {
  const selected = state.selectedIds
    .map((id) => state.items.find((i) => i.id === id))
    .filter(Boolean);

  compareGrid.innerHTML = selected
    .map(
      (item) => `
      <div class="card" style="cursor: default;">
        <img class="card-image" src="${getImageSrc(item)}" alt="${item.title}" />
        <div class="card-body">
          <div class="card-header">
            <h3 class="card-title">${item.title}</h3>
            <span class="genre-badge">${item.genre}</span>
          </div>
          <p class="card-notes">${item.notes || ""}</p>
          <div class="tags">
            ${(item.tags || []).map((t) => `<span class="tag">${t}</span>`).join("")}
          </div>
        </div>
      </div>`
    )
    .join("");

  compareModal.classList.remove("hidden");
}

function closeCompareModal() {
  compareModal.classList.add("hidden");
}

searchInputEl.addEventListener("input", (e) => {
  state.query = e.target.value;
  renderGallery();
});

compareToggleBtn.addEventListener("click", openCompareModal);
closeModalBtn.addEventListener("click", closeCompareModal);
closeModalBackdrop.addEventListener("click", closeCompareModal);

// Service Worker für Offline & App-Updates registrieren
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}

renderFilters();
renderGallery();
updateCompareButton();