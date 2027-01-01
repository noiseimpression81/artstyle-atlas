import {
  watchAuth,
  loginAtlas,
  logoutAtlas,
  watchArtstyles,
  createArtstyle,
  seedArtstyles,
  appendStyleImages,
  removeStyleImage,
  updateArtstyle,
  removeArtstyle,
  uploadImagesToCloudinary,
  MAX_STYLE_IMAGES
} from "./firebase-atlas.js";
import { openArtBibleEntryModal, setArtBibleQuery } from "./art-bible.js";

const STARTER_ARTSTYLES = [
  {
    id: "painterly-oil",
    title: "Painterly Oil",
    genre: "Painterly",
    tags: ["visible brushstrokes", "soft edges", "analog"],
    notes: "Simplified shapes, strong color temperatures in the shadows, and reduced detail in the background.",
    images: []
  },
  {
    id: "industrial-scifi",
    title: "Industrial Sci-Fi",
    genre: "Sci-Fi",
    tags: ["minimalist", "matte metal", "dark"],
    notes: "Reduced geometry, fine labels, high-contrast accent lighting, and functional silhouettes.",
    images: []
  },
  {
    id: "ink-lineart",
    title: "Organic Lineart",
    genre: "Lineart",
    tags: ["black and white", "variable line weight", "clean"],
    notes: "Quiet areas paired with precise, organic contour lines and restrained use of hatching.",
    images: []
  },
  {
    id: "cel-shaded",
    title: "Graphic Cel-Shading",
    genre: "Graphic",
    tags: ["hard shadows", "flat colors", "stylized"],
    notes: "Clear value separation in 2–3 steps, bold silhouettes, ideal for readable action compositions.",
    images: []
  }
];

const MAX_COMPARE_IMAGES = 10;

const state = {
  items: [],
  activeView: "artstyles",
  activeGenre: "All",
  activeTag: "All",
  query: "",
  selectedImages: [],
  currentUser: null,
  activeDetailId: null,
  activeEditId: null,
  hasLoadedOnce: false
};

const uploadingIds = new Set();

const els = {
  viewNav: document.querySelector(".view-nav"),
  artBibleRoot: document.getElementById("artBibleRoot"),
  gallery: document.getElementById("gallery"),
  genreFilters: document.getElementById("genreFilters"),
  tagFilters: document.getElementById("tagFilters"),
  searchInput: document.getElementById("searchInput"),
  searchOpenBtn: document.getElementById("searchOpenBtn"),
  searchModal: document.getElementById("searchModal"),
  searchForm: document.getElementById("searchForm"),
  closeSearchBtn: document.getElementById("closeSearchBtn"),
  closeSearchBackdrop: document.getElementById("closeSearchBackdrop"),
  statusBar: document.getElementById("statusBar"),

  loginOpenBtn: document.getElementById("loginOpenBtn"),
  logoutBtn: document.getElementById("logoutBtn"),
  addStyleBtn: document.getElementById("addStyleBtn"),

  compareToggleBtn: document.getElementById("compareToggleBtn"),
  compareModal: document.getElementById("compareModal"),
  compareGrid: document.getElementById("compareGrid"),
  clearCompareBtn: document.getElementById("clearCompareBtn"),
  closeModalBtn: document.getElementById("closeModalBtn"),
  closeModalBackdrop: document.getElementById("closeModalBackdrop"),

  loginModal: document.getElementById("loginModal"),
  loginForm: document.getElementById("loginForm"),
  closeLoginBtn: document.getElementById("closeLoginBtn"),
  closeLoginBackdrop: document.getElementById("closeLoginBackdrop"),

  addStyleModal: document.getElementById("addStyleModal"),
  addStyleForm: document.getElementById("addStyleForm"),
  closeAddBtn: document.getElementById("closeAddBtn"),
  closeAddBackdrop: document.getElementById("closeAddBackdrop"),

  editStyleModal: document.getElementById("editStyleModal"),
  editStyleForm: document.getElementById("editStyleForm"),
  closeEditBtn: document.getElementById("closeEditBtn"),
  closeEditBackdrop: document.getElementById("closeEditBackdrop"),

  detailModal: document.getElementById("detailModal"),
  detailTitle: document.getElementById("detailTitle"),
  detailMeta: document.getElementById("detailMeta"),
  detailStrip: document.getElementById("detailStrip"),
  detailDropZone: document.getElementById("detailDropZone"),
  detailFileInput: document.getElementById("detailFileInput"),
  deleteStyleBtn: document.getElementById("deleteStyleBtn"),
  closeDetailBtn: document.getElementById("closeDetailBtn"),
  closeDetailBackdrop: document.getElementById("closeDetailBackdrop"),

  lightboxModal: document.getElementById("lightboxModal"),
  lightboxImg: document.getElementById("lightboxImg"),
  closeLightboxBtn: document.getElementById("closeLightboxBtn"),
  closeLightboxBackdrop: document.getElementById("closeLightboxBackdrop")
};

function setStatus(msg) {
  if (els.statusBar) els.statusBar.textContent = msg;
}

function isAuthenticatedUser(user) {
  return Boolean(user && !user.isAnonymous);
}

function showModal(el) {
  el?.classList.remove("hidden");
}

function hideModal(el) {
  el?.classList.add("hidden");
}

function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function makePlaceholder(title, genre) {
  const safeTitle = escapeHtml(title || "Style");
  const safeGenre = escapeHtml((genre || "Reference").toUpperCase());
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
      <rect width="640" height="400" fill="#141820"/>
      <rect x="24" y="24" width="592" height="352" fill="none" stroke="#2a2f3a" stroke-width="2"/>
      <text x="50%" y="48%" dominant-baseline="middle" text-anchor="middle" fill="#eceff4" font-family="sans-serif" font-size="28" font-weight="600">${safeTitle}</text>
      <text x="50%" y="58%" dominant-baseline="middle" text-anchor="middle" fill="#9aa3b2" font-family="sans-serif" font-size="16" letter-spacing="2">${safeGenre}</text>
    </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function normalizeImages(item) {
  if (Array.isArray(item.images) && item.images.length) {
    return item.images.map((img) => (typeof img === "string" ? { url: img } : img));
  }
  if (item.image) return [{ url: item.image }];
  return [];
}

function getImageIdentity(image) {
  return image.publicId || image.url;
}

function getSelectedImage(styleId, imageIdentity) {
  const item = state.items.find((style) => style.id === styleId);
  if (!item) return null;
  const image = normalizeImages(item).find((candidate) => getImageIdentity(candidate) === imageIdentity);
  return image ? { item, image } : null;
}

function renderCardMedia(item) {
  const imgs = normalizeImages(item);
  if (!imgs.length) {
    return `<img class="card-image" src="${makePlaceholder(item.title, item.genre)}" alt="${escapeHtml(item.title)}" loading="lazy" />`;
  }
  const previewCount = imgs.length === 1 ? 1 : imgs.length >= 4 ? 4 : 2;
  const thumbs = imgs.slice(0, previewCount);
  return `
    <div class="card-thumbs count-${thumbs.length}">
      ${thumbs
        .map(
          (img) =>
            `<img class="card-image" src="${escapeHtml(img.url)}" alt="${escapeHtml(item.title)}" loading="lazy" />`
        )
        .join("")}
    </div>`;
}

function renderFilters() {
  if (!els.genreFilters) return;
  const genres = ["All", ...new Set(state.items.map((i) => i.genre).filter(Boolean))];
  if (!genres.includes(state.activeGenre)) state.activeGenre = "All";

  els.genreFilters.innerHTML = genres
    .map(
      (g) => `
      <button class="filter-btn ${state.activeGenre === g ? "active" : ""}" data-genre="${escapeHtml(g)}" type="button">
        ${escapeHtml(g)}
      </button>`
    )
    .join("");
}

function renderTagFilters() {
  if (!els.tagFilters) return;
  const filters = ["All", "Traditional", "Digital"];
  els.tagFilters.innerHTML = filters
    .map(
      (tag) => `
      <button class="filter-btn ${state.activeTag === tag ? "active" : ""}" data-tag="${tag.toLowerCase()}" type="button">
        ${tag}
      </button>`
    )
    .join("");
}

function getFilteredItems() {
  const q = state.query.trim().toLowerCase();
  return state.items.filter((item) => {
    const matchGenre = state.activeGenre === "All" || item.genre === state.activeGenre;
    const matchTag =
      state.activeTag === "All" ||
      (item.tags || []).some((tag) => String(tag).toLowerCase().includes(state.activeTag.toLowerCase()));
    if (!matchGenre || !matchTag) return false;
    if (!q) return true;
    const haystack = [item.title, item.genre, item.notes, ...(item.tags || [])]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

function renderGallery() {
  if (!els.gallery) return;
  const filtered = getFilteredItems();

  if (!filtered.length && state.hasLoadedOnce) {
    const canSeed = isAuthenticatedUser(state.currentUser) && state.items.length === 0;
    const hasActiveFilters =
      state.activeGenre !== "All" || state.activeTag !== "All" || Boolean(state.query.trim());
    els.gallery.innerHTML = `
      <div class="empty-state">
        <p>${canSeed ? "Firestore is empty." : "No matching styles found."}</p>
        ${
          canSeed
            ? `<button id="seedStarterBtn" class="btn btn-primary" type="button">Add 4 starter styles</button>`
            : hasActiveFilters
              ? `<button id="resetFiltersBtn" class="btn btn-secondary" type="button">Reset filters</button>`
            : ""
        }
      </div>`;
    document.getElementById("resetFiltersBtn")?.addEventListener("click", () => {
      state.activeGenre = "All";
      state.activeTag = "All";
      state.query = "";
      if (els.searchInput) els.searchInput.value = "";
      renderFilters();
      renderTagFilters();
      renderGallery();
    });
    document.getElementById("seedStarterBtn")?.addEventListener("click", async () => {
      setStatus("Adding starter styles...");
      await seedArtstyles(STARTER_ARTSTYLES);
      setStatus("Starter styles added");
      setTimeout(() => setStatus(""), 2500);
    });
    updateCompareButton();
    return;
  }

  els.gallery.innerHTML = filtered
    .map((item) => {
      const imageCount = normalizeImages(item).length;
      const tagsHtml = (item.tags || [])
        .map((t) => `<span class="tag">${escapeHtml(t)}</span>`)
        .join("");

      return `
        <article class="card" data-id="${escapeHtml(item.id)}">
          ${renderCardMedia(item)}
          <div class="card-body">
            <div class="card-header">
              <h2 class="card-title">${escapeHtml(item.title)}</h2>
              <span class="genre-badge">${escapeHtml(item.genre || "Style")}</span>
            </div>
            <div class="card-meta">${imageCount}/${MAX_STYLE_IMAGES}</div>
            <p class="card-notes">${escapeHtml(item.notes || "")}</p>
            <div class="tags">${tagsHtml}</div>
            ${
              isAuthenticatedUser(state.currentUser)
                ? `<div class="card-actions"><button class="filter-btn edit-style-btn" type="button">Edit</button></div>`
                : ""
            }
          </div>
        </article>`;
    })
    .join("");

  updateCompareButton();
}

function toggleImageSelection(styleId, imageIdentity) {
  const key = `${styleId}::${imageIdentity}`;
  const idx = state.selectedImages.findIndex((selection) => selection.key === key);
  if (idx >= 0) {
    state.selectedImages.splice(idx, 1);
  } else if (state.selectedImages.length < MAX_COMPARE_IMAGES) {
    state.selectedImages.push({ key, styleId, imageIdentity });
  } else {
    setStatus(`You can select up to ${MAX_COMPARE_IMAGES} images.`);
    return;
  }
  updateCompareButton();
  if (state.activeDetailId === styleId) renderDetail(styleId);
}

function updateCompareButton() {
  if (!els.compareToggleBtn) return;
  const n = state.selectedImages.length;
  els.compareToggleBtn.textContent = `Compare (${n}/${MAX_COMPARE_IMAGES})`;
  els.compareToggleBtn.disabled = n === 0;
  if (els.clearCompareBtn) els.clearCompareBtn.disabled = n === 0;
}

function renderCompareModal() {
  if (!els.compareGrid) return;
  const selected = state.selectedImages
    .map((selection) => {
      const result = getSelectedImage(selection.styleId, selection.imageIdentity);
      return result ? { ...result, key: selection.key } : null;
    })
    .filter(Boolean);

  els.compareGrid.innerHTML = selected.length
    ? selected
        .map(
          ({ item, image, key }) => `
        <article class="selected-reference">
          <div class="selected-reference-header">
            <h3>${escapeHtml(item.title)}</h3>
            <button class="btn btn-secondary" type="button" data-remove-reference="${escapeHtml(key)}">Remove</button>
          </div>
          <img
            class="selected-reference-image"
            src="${escapeHtml(image.url)}"
            alt="${escapeHtml(item.title)}"
            data-full="${escapeHtml(image.url)}"
          />
        </article>`
        )
        .join("")
    : `<p class="empty-state">No images selected.</p>`;
}

function openCompareModal() {
  if (!state.selectedImages.length) return;
  renderCompareModal();
  showModal(els.compareModal);
}

function openDetail(id) {
  state.activeDetailId = id;
  els.deleteStyleBtn?.classList.toggle("hidden", !isAuthenticatedUser(state.currentUser));
  renderDetail(id);
  showModal(els.detailModal);
}

function openEdit(id) {
  if (!isAuthenticatedUser(state.currentUser)) return;
  const item = state.items.find((style) => style.id === id);
  if (!item || !els.editStyleForm) return;

  state.activeEditId = id;
  const fields = els.editStyleForm.elements;
  fields.namedItem("title").value = item.title || "";
  fields.namedItem("genre").value = item.genre || "";
  fields.namedItem("notes").value = item.notes || "";
  fields.namedItem("tags").value = (item.tags || []).join(", ");
  showModal(els.editStyleModal);
}

function renderDetail(id) {
  const item = state.items.find((s) => s.id === id);
  if (!item) return;
  const imgs = normalizeImages(item);

  if (els.detailTitle) els.detailTitle.textContent = item.title;
  if (els.detailMeta) els.detailMeta.textContent = item.notes || "";
  if (els.detailStrip) {
    els.detailStrip.innerHTML = imgs.length
      ? imgs
          .map((img) => {
            const imageIdentity = getImageIdentity(img);
            const key = `${item.id}::${imageIdentity}`;
            const isSelected = state.selectedImages.some((selection) => selection.key === key);
            const atLimit = state.selectedImages.length >= MAX_COMPARE_IMAGES;
            return `
              <div class="detail-reference ${isSelected ? "selected" : ""}">
                <img src="${escapeHtml(img.url)}" alt="${escapeHtml(item.title)}" data-full="${escapeHtml(img.url)}" />
                <div class="detail-reference-actions">
                  <button
                    class="btn btn-secondary reference-select-btn"
                    type="button"
                    data-select-reference="${escapeHtml(imageIdentity)}"
                    aria-pressed="${isSelected}"
                    ${!isSelected && atLimit ? "disabled" : ""}
                  >${isSelected ? "Selected" : "Select for compare"}</button>
                  ${
                    isAuthenticatedUser(state.currentUser)
                      ? `<button class="btn btn-secondary reference-remove-btn" type="button" data-remove-style-image="${escapeHtml(imageIdentity)}">Remove from folder</button>`
                      : ""
                  }
                </div>
              </div>`;
          })
          .join("")
      : `<p class="card-notes">No references uploaded yet.</p>`;
  }
}

async function handleBatchUpload(styleId, files) {
  if (!isAuthenticatedUser(state.currentUser)) {
    setStatus("Please sign in to upload images.");
    showModal(els.loginModal);
    return;
  }
  if (uploadingIds.has(styleId)) return;

  const item = state.items.find((style) => style.id === styleId);
  if (!item) return;
  const remainingSlots = MAX_STYLE_IMAGES - normalizeImages(item).length;
  if (remainingSlots <= 0) {
    setStatus(`This style already has the maximum of ${MAX_STYLE_IMAGES} images.`);
    return;
  }

  const validFiles = Array.from(files || []).filter((f) => f.type.startsWith("image/"));
  if (!validFiles.length) return;
  if (validFiles.length > remainingSlots) {
    setStatus(`Only ${remainingSlots} more images can be added to this style.`);
    return;
  }

  uploadingIds.add(styleId);
  try {
    setStatus(`Converting to WebP and uploading (0/${validFiles.length})...`);
    const uploaded = await uploadImagesToCloudinary(validFiles, (done, total) => {
      setStatus(`Upload ${done}/${total}...`);
    });
    await appendStyleImages(styleId, uploaded);
    setStatus(`${uploaded.length} ${uploaded.length === 1 ? "image" : "images"} saved`);
  } catch (err) {
    console.error(err);
    setStatus("Upload failed");
  } finally {
    uploadingIds.delete(styleId);
    setTimeout(() => setStatus(""), 3000);
  }
}

// Events
els.viewNav?.addEventListener("click", (event) => {
  const button = event.target.closest("[data-view]");
  if (!button) return;

  state.activeView = button.dataset.view;
  els.viewNav.querySelectorAll("[data-view]").forEach((navButton) => {
    navButton.classList.toggle("active", navButton === button);
  });

  const isArtBible = state.activeView === "artbible";
  els.gallery?.classList.toggle("hidden", isArtBible);
  els.artBibleRoot?.classList.toggle("hidden", !isArtBible);
  els.genreFilters?.parentElement?.classList.toggle("hidden", isArtBible);
  document.querySelector(".controls")?.classList.toggle("hidden", isArtBible);
  if (els.addStyleBtn) {
    els.addStyleBtn.textContent = isArtBible ? "+ Entry" : "+ Style";
  }

  history.replaceState(null, "", isArtBible ? "#art-bible" : "#artstyle-atlas");

  if (isArtBible) {
    els.searchInput.value = state.query;
  } else {
    renderGallery();
  }
});

els.genreFilters?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-genre]");
  if (!btn) return;
  state.activeGenre = btn.dataset.genre;
  renderFilters();
  renderGallery();
});

els.tagFilters?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-tag]");
  if (!btn) return;
  state.activeTag = btn.dataset.tag === "all" ? "All" : btn.textContent.trim();
  renderTagFilters();
  renderGallery();
});

els.searchOpenBtn?.addEventListener("click", () => {
  if (els.searchInput) els.searchInput.value = state.query;
  showModal(els.searchModal);
  els.searchInput?.focus();
});

els.closeSearchBtn?.addEventListener("click", () => hideModal(els.searchModal));
els.closeSearchBackdrop?.addEventListener("click", () => hideModal(els.searchModal));

els.searchForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  state.query = els.searchInput?.value || "";
  hideModal(els.searchModal);
  if (state.activeView === "artbible") {
    setArtBibleQuery(state.query);
  } else {
    renderGallery();
  }
});

els.gallery?.addEventListener("click", (e) => {
  if (state.activeView !== "artstyles") return;
  const card = e.target.closest("[data-id]");
  if (!card) return;
  const id = card.dataset.id;

  if (e.target.closest(".edit-style-btn")) {
    openEdit(id);
    return;
  }
  openDetail(id);
});

els.detailStrip?.addEventListener("click", (e) => {
  const removeButton = e.target.closest("[data-remove-style-image]");
  if (removeButton) {
    if (!isAuthenticatedUser(state.currentUser) || !state.activeDetailId) return;
    if (!window.confirm("Remove this image from the style? The file will remain in Cloudinary.")) return;
    removeButton.disabled = true;
    removeStyleImage(state.activeDetailId, removeButton.dataset.removeStyleImage).then(
      () => setStatus("Image removed from style"),
      (err) => {
        console.error(err);
        setStatus("Could not remove image");
        removeButton.disabled = false;
      }
    );
    return;
  }

  const button = e.target.closest("[data-select-reference]");
  if (!button || !state.activeDetailId) return;
  toggleImageSelection(state.activeDetailId, button.dataset.selectReference);
});

els.compareGrid?.addEventListener("click", (e) => {
  const button = e.target.closest("[data-remove-reference]");
  if (!button) return;
  state.selectedImages = state.selectedImages.filter(
    (selection) => selection.key !== button.dataset.removeReference
  );
  updateCompareButton();
  renderCompareModal();
  if (state.activeDetailId) renderDetail(state.activeDetailId);
});

els.gallery?.addEventListener("dragover", (e) => {
  if (!isAuthenticatedUser(state.currentUser)) return;
  const card = e.target.closest("[data-id]");
  if (!card) return;
  e.preventDefault();
  card.classList.add("drag-over");
});

els.gallery?.addEventListener("dragleave", (e) => {
  e.target.closest("[data-id]")?.classList.remove("drag-over");
});

els.gallery?.addEventListener("drop", async (e) => {
  const card = e.target.closest("[data-id]");
  card?.classList.remove("drag-over");
  if (!card) return;
  e.preventDefault();
  await handleBatchUpload(card.dataset.id, e.dataTransfer?.files);
});

els.compareToggleBtn?.addEventListener("click", openCompareModal);
els.clearCompareBtn?.addEventListener("click", () => {
  state.selectedImages = [];
  updateCompareButton();
  renderCompareModal();
  if (state.activeDetailId) renderDetail(state.activeDetailId);
});
els.closeModalBtn?.addEventListener("click", () => hideModal(els.compareModal));
els.closeModalBackdrop?.addEventListener("click", () => hideModal(els.compareModal));

els.loginOpenBtn?.addEventListener("click", () => showModal(els.loginModal));
els.closeLoginBtn?.addEventListener("click", () => hideModal(els.loginModal));
els.closeLoginBackdrop?.addEventListener("click", () => hideModal(els.loginModal));

els.loginForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    setStatus("Signing in...");
    await loginAtlas(e.target.email.value.trim(), e.target.password.value);
    e.target.reset();
    hideModal(els.loginModal);
    setStatus("");
  } catch (err) {
    console.error(err);
    setStatus("Sign-in failed");
  }
});

els.logoutBtn?.addEventListener("click", () => logoutAtlas());

els.addStyleBtn?.addEventListener("click", () => {
  if (state.activeView === "artbible") {
    openArtBibleEntryModal();
  } else {
    showModal(els.addStyleModal);
  }
});
els.closeAddBtn?.addEventListener("click", () => hideModal(els.addStyleModal));
els.closeAddBackdrop?.addEventListener("click", () => hideModal(els.addStyleModal));

els.addStyleForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isAuthenticatedUser(state.currentUser)) return;
  const fields = e.currentTarget.elements;
  const title = fields.namedItem("title").value.trim();
  const genre = fields.namedItem("genre").value.trim();
  const notes = fields.namedItem("notes")?.value.trim() || "";
  const tags = (fields.namedItem("tags")?.value || "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  if (!title) return;

  await createArtstyle({ title, genre, tags, notes });
  e.target.reset();
  hideModal(els.addStyleModal);
  setStatus(`"${title}" created`);
});

els.closeEditBtn?.addEventListener("click", () => {
  state.activeEditId = null;
  hideModal(els.editStyleModal);
});
els.closeEditBackdrop?.addEventListener("click", () => {
  state.activeEditId = null;
  hideModal(els.editStyleModal);
});

els.editStyleForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isAuthenticatedUser(state.currentUser) || !state.activeEditId) return;

  const fields = e.currentTarget.elements;
  const title = fields.namedItem("title").value.trim();
  if (!title) return;
  const genre = fields.namedItem("genre").value.trim();
  const notes = fields.namedItem("notes").value.trim();
  const tags = fields.namedItem("tags").value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);

  try {
    setStatus("Saving changes...");
    await updateArtstyle(state.activeEditId, { title, genre, tags, notes });
    hideModal(els.editStyleModal);
    state.activeEditId = null;
    setStatus(`"${title}" updated`);
  } catch (err) {
    console.error(err);
    setStatus("Could not save changes");
  }
});

els.closeDetailBtn?.addEventListener("click", () => {
  state.activeDetailId = null;
  hideModal(els.detailModal);
});
els.closeDetailBackdrop?.addEventListener("click", () => {
  state.activeDetailId = null;
  hideModal(els.detailModal);
});

els.detailFileInput?.addEventListener("change", async (e) => {
  if (!state.activeDetailId) return;
  await handleBatchUpload(state.activeDetailId, e.target.files);
  e.target.value = "";
});

els.detailDropZone?.addEventListener("dragover", (e) => {
  if (!isAuthenticatedUser(state.currentUser)) return;
  e.preventDefault();
  els.detailDropZone.classList.add("drag-over");
});

els.detailDropZone?.addEventListener("dragleave", () => {
  els.detailDropZone?.classList.remove("drag-over");
});

els.detailDropZone?.addEventListener("drop", async (e) => {
  els.detailDropZone?.classList.remove("drag-over");
  if (!state.activeDetailId) return;
  e.preventDefault();
  await handleBatchUpload(state.activeDetailId, e.dataTransfer?.files);
});

els.deleteStyleBtn?.addEventListener("click", async () => {
  if (!isAuthenticatedUser(state.currentUser) || !state.activeDetailId) return;
  if (!window.confirm("Delete this style from the atlas? Its uploaded images will remain in Cloudinary.")) return;
  await removeArtstyle(state.activeDetailId);
  state.activeDetailId = null;
  hideModal(els.detailModal);
});

document.addEventListener("click", (e) => {
  const img = e.target.closest("img[data-full]");
  if (!img || !els.lightboxImg) return;
  els.lightboxImg.src = img.dataset.full;
  showModal(els.lightboxModal);
});

els.closeLightboxBackdrop?.addEventListener("click", () => hideModal(els.lightboxModal));
els.closeLightboxBtn?.addEventListener("click", () => hideModal(els.lightboxModal));

// Auth- & Firestore-Watcher
watchAuth((user) => {
  state.currentUser = user;
  const signedIn = isAuthenticatedUser(user);
  els.loginOpenBtn?.classList.toggle("hidden", signedIn);
  els.logoutBtn?.classList.toggle("hidden", !user);
  els.addStyleBtn?.classList.toggle("hidden", !signedIn);
  els.detailDropZone?.classList.toggle("hidden", !signedIn);
  els.deleteStyleBtn?.classList.toggle("hidden", !signedIn);
  renderGallery();
});

watchArtstyles(
  (items) => {
    state.items = items;
    state.selectedImages = state.selectedImages.filter((selection) => {
      const item = state.items.find((style) => style.id === selection.styleId);
      return item && normalizeImages(item).some((img) => getImageIdentity(img) === selection.imageIdentity);
    });
    state.hasLoadedOnce = true;
    renderFilters();
    renderTagFilters();
    renderGallery();
    if (state.activeDetailId) renderDetail(state.activeDetailId);
    if (!els.compareModal?.classList.contains("hidden")) renderCompareModal();
  },
  (err) => {
    console.error(err);
    state.hasLoadedOnce = true;
    setStatus("Firestore sync failed");
  }
);

// Service Worker für Offline & App-Updates registrieren
if ("serviceWorker" in navigator) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("sw.js", { updateViaCache: "none" })
      .then((registration) => registration.update())
      .catch(() => {});
  });
}

renderFilters();
renderTagFilters();
renderGallery();
updateCompareButton();

if (window.location.hash === "#art-bible") {
  els.viewNav?.querySelector('[data-view="artbible"]')?.click();
}