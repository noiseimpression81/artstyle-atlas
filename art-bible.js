import {
  watchArtBible,
  watchAuth,
  createArtBibleItem,
  updateArtBibleItem,
  removeArtBibleItem,
  appendArtBibleImages,
  removeArtBibleImage,
  uploadImagesToCloudinary,
  MAX_STYLE_IMAGES
} from "./firebase-atlas.js";

const state = {
  items: [],
  activeCategory: "All",
  query: "",
  currentUser: null,
  activeItemId: null,
  activeEditId: null
};

const uploadingIds = new Set();

const els = {
  root: document.getElementById("artBibleRoot"),
  statusBar: document.getElementById("statusBar"),
  gallery: document.getElementById("gallery")
};

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function isSignedIn(user) {
  return Boolean(user && !user.isAnonymous);
}

function normalizeImages(item) {
  if (Array.isArray(item.images) && item.images.length) {
    return item.images.map((image) => typeof image === "string" ? { url: image } : image);
  }
  return [];
}

function setStatus(message) {
  if (els.statusBar) els.statusBar.textContent = message;
}

async function handleImageUpload(itemId, files) {
  if (!isSignedIn(state.currentUser)) {
    setStatus("Please sign in to upload images.");
    return;
  }
  if (uploadingIds.has(itemId)) return;

  const item = state.items.find((candidate) => candidate.id === itemId);
  if (!item) return;

  const validFiles = Array.from(files || []).filter((file) => file.type.startsWith("image/"));
  const remaining = MAX_STYLE_IMAGES - normalizeImages(item).length;
  if (!validFiles.length) return;
  if (remaining <= 0) {
    setStatus(`This entry already has the maximum of ${MAX_STYLE_IMAGES} images.`);
    return;
  }
  if (validFiles.length > remaining) {
    setStatus(`Only ${remaining} more images can be added.`);
    return;
  }

  uploadingIds.add(itemId);
  try {
    setStatus(`Converting to WebP and uploading (0/${validFiles.length})...`);
    const uploaded = await uploadImagesToCloudinary(validFiles, (done, total) => {
      setStatus(`Upload ${done}/${total}...`);
    });
    await appendArtBibleImages(itemId, uploaded);
    setStatus(`${uploaded.length} image${uploaded.length === 1 ? "" : "s"} saved`);
  } catch (error) {
    console.error(error);
    setStatus("Upload failed");
  } finally {
    uploadingIds.delete(itemId);
  }
}

export function setArtBibleQuery(query) {
  state.query = query;
  render();
}

function render() {
  if (!els.root) return;

  const categories = ["All", "Composition", "Lighting", "Color"];
  const query = state.query.trim().toLowerCase();
  const filtered = state.items.filter((item) => {
    const categoryMatch = state.activeCategory === "All" || item.category === state.activeCategory;
    const haystack = [item.title, item.category, item.notes, ...(item.tags || [])].join(" ").toLowerCase();
    return categoryMatch && (!query || haystack.includes(query));
  });

  els.root.innerHTML = `
    <div class="art-bible-toolbar">
      <div class="art-bible-filters" aria-label="Art Bible categories">
        ${categories.map((category) => `
          <button class="filter-btn ${state.activeCategory === category ? "active" : ""}"
            type="button" data-bible-category="${category}">
            ${category}
          </button>
        `).join("")}
      </div>
    </div>
    ${filtered.length
      ? `<div class="art-bible-gallery">
          ${filtered.map((item) => {
            const images = normalizeImages(item);
            const firstImage = images[0];
            return `
              <article class="art-bible-card" data-bible-id="${escapeHtml(item.id)}">
                ${firstImage
                  ? `<img src="${escapeHtml(firstImage.url)}" alt="${escapeHtml(item.title)}" loading="lazy" />`
                  : `<div class="art-bible-placeholder">${escapeHtml(item.title)}</div>`}
                <div class="art-bible-card-body">
                  <div>
                    <span class="genre-badge">${escapeHtml(item.category || "Entry")}</span>
                    <h2>${escapeHtml(item.title)}</h2>
                  </div>
                  <p>${escapeHtml(item.notes || "")}</p>
                  <span class="art-bible-count">${images.length}/${MAX_STYLE_IMAGES} images</span>
                </div>
              </article>`;
          }).join("")}
        </div>`
      : `<div class="empty-state"><p>No Art Bible entries found.</p></div>`}
  `;
}

function openEntryModal(item = null) {
  const editing = Boolean(item);
  const existing = editing ? item : null;
  const modal = document.createElement("div");
  modal.className = "modal";
  modal.innerHTML = `
    <div class="modal-backdrop" data-bible-close="entry"></div>
    <div class="modal-content art-bible-modal">
      <div class="modal-header">
        <h2>${editing ? "Edit Art Bible Entry" : "New Art Bible Entry"}</h2>
        <button class="btn btn-secondary" type="button" data-bible-close="entry">Close</button>
      </div>
      <form id="bibleEntryForm" class="stack">
        <input name="title" type="text" placeholder="Title" value="${escapeHtml(existing?.title || "")}" required />
        <select name="category" class="bible-select" required>
          ${["Composition", "Lighting", "Color"].map((category) =>
            `<option ${existing?.category === category ? "selected" : ""}>${category}</option>`
          ).join("")}
        </select>
        <textarea name="notes" placeholder="Notes or explanation">${escapeHtml(existing?.notes || "")}</textarea>
        <input name="tags" type="text" placeholder="Tags (comma-separated)" value="${escapeHtml((existing?.tags || []).join(", "))}" />
        <button class="btn btn-primary" type="submit">${editing ? "Save changes" : "Create"}</button>
      </form>
    </div>`;
  document.body.appendChild(modal);

  modal.querySelectorAll("[data-bible-close]").forEach((button) => {
    button.addEventListener("click", () => modal.remove());
  });

  modal.querySelector("#bibleEntryForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const fields = event.currentTarget.elements;
    const payload = {
      title: fields.namedItem("title").value.trim(),
      category: fields.namedItem("category").value,
      notes: fields.namedItem("notes").value.trim(),
      tags: fields.namedItem("tags").value.split(",").map((tag) => tag.trim()).filter(Boolean)
    };
    if (!payload.title) return;
    if (!isSignedIn(state.currentUser)) {
      setStatus("Please sign in to create an Art Bible entry.");
      return;
    }

    const submitButton = event.currentTarget.querySelector('[type="submit"]');
    submitButton.disabled = true;
    try {
      if (editing) {
        setStatus("Saving Art Bible entry...");
        await updateArtBibleItem(existing.id, payload);
        setStatus(`"${payload.title}" updated`);
      } else {
        setStatus("Creating Art Bible entry...");
        await createArtBibleItem(payload);
        setStatus(`"${payload.title}" created`);
      }
      modal.remove();
    } catch (error) {
      console.error(error);
      setStatus(error?.message || (editing ? "Could not save changes" : "Could not create entry"));
      submitButton.disabled = false;
    }
  });
}

export function openArtBibleEntryModal() {
  openEntryModal();
}

function openDetail(item) {
  state.activeItemId = item.id;
  const modal = document.createElement("div");
  modal.className = "modal";
  modal.innerHTML = `
    <div class="modal-backdrop" data-bible-close="detail"></div>
    <div class="modal-content art-bible-detail">
      <div class="modal-header art-bible-detail-header">
        <div>
          <span class="genre-badge">${escapeHtml(item.category)}</span>
          <h2>${escapeHtml(item.title)}</h2>
        </div>
        <div class="modal-header-actions">
          ${isSignedIn(state.currentUser)
            ? `<button class="btn btn-secondary" type="button" data-bible-edit="${escapeHtml(item.id)}">Edit</button>
               <button class="btn btn-secondary" type="button" data-bible-delete="${escapeHtml(item.id)}">Delete</button>`
            : ""}
          <button class="btn btn-secondary" type="button" data-bible-close="detail">Close</button>
        </div>
      </div>
      ${item.notes ? `<p class="art-bible-detail-notes">${escapeHtml(item.notes)}</p>` : ""}
      ${isSignedIn(state.currentUser)
        ? `<div class="bible-upload">
             <p>Up to ${MAX_STYLE_IMAGES} images per entry.</p>
             <input type="file" accept="image/*" multiple data-bible-upload />
           </div>`
        : ""}
      <div class="art-bible-detail-grid">
        ${normalizeImages(item).map((image) => `
          <figure>
            <img src="${escapeHtml(image.url)}" alt="${escapeHtml(item.title)}" data-bible-full="${escapeHtml(image.url)}" />
            ${isSignedIn(state.currentUser)
              ? `<button class="btn btn-secondary" type="button" data-bible-remove-image="${escapeHtml(image.publicId || image.url)}">Remove image</button>`
              : ""}
          </figure>
        `).join("") || '<p class="card-notes">No images uploaded yet.</p>'}
      </div>
    </div>`;
  document.body.appendChild(modal);

  modal.querySelectorAll("[data-bible-close]").forEach((button) => {
    button.addEventListener("click", () => modal.remove());
  });

  modal.querySelector("[data-bible-edit]")?.addEventListener("click", () => {
    modal.remove();
    openEntryModal(item);
  });

  modal.querySelector("[data-bible-delete]")?.addEventListener("click", async () => {
    if (!window.confirm("Delete this Art Bible entry?")) return;
    await removeArtBibleItem(item.id);
    modal.remove();
  });

  modal.querySelector("[data-bible-upload]")?.addEventListener("change", async (event) => {
    await handleImageUpload(item.id, event.target.files);
    event.target.value = "";
  });

  modal.querySelectorAll("[data-bible-remove-image]").forEach((button) => {
    button.addEventListener("click", async () => {
      await removeArtBibleImage(item.id, button.dataset.bibleRemoveImage);
      modal.remove();
    });
  });

  modal.querySelectorAll("[data-bible-full]").forEach((image) => {
    image.addEventListener("click", () => {
      const lightbox = document.getElementById("lightboxModal");
      const lightboxImage = document.getElementById("lightboxImg");
      if (lightbox && lightboxImage) {
        lightboxImage.src = image.dataset.bibleFull;
        lightbox.classList.remove("hidden");
      }
    });
  });
}

els.root?.addEventListener("click", (event) => {
  const categoryButton = event.target.closest("[data-bible-category]");
  if (categoryButton) {
    state.activeCategory = categoryButton.dataset.bibleCategory;
    render();
    return;
  }

  if (event.target.closest("#addBibleItemBtn")) {
    openEntryModal();
    return;
  }

  const card = event.target.closest("[data-bible-id]");
  if (card) {
    const item = state.items.find((candidate) => candidate.id === card.dataset.bibleId);
    if (item) openDetail(item);
  }
});

els.root?.addEventListener("dragover", (event) => {
  if (!isSignedIn(state.currentUser)) return;
  const card = event.target.closest("[data-bible-id]");
  if (!card || !event.dataTransfer?.types.includes("Files")) return;
  event.preventDefault();
  card.classList.add("drag-over");
});

els.root?.addEventListener("dragleave", (event) => {
  const card = event.target.closest("[data-bible-id]");
  if (card && !card.contains(event.relatedTarget)) {
    card.classList.remove("drag-over");
  }
});

els.root?.addEventListener("drop", async (event) => {
  const card = event.target.closest("[data-bible-id]");
  card?.classList.remove("drag-over");
  if (!card) return;
  event.preventDefault();
  await handleImageUpload(card.dataset.bibleId, event.dataTransfer?.files);
});

watchAuth((user) => {
  state.currentUser = user;
  render();
});

watchArtBible(
  (items) => {
    state.items = items;
    render();
  },
  (error) => {
    console.error(error);
    setStatus(
      error?.code === "permission-denied"
        ? 'Art Bible sync blocked: Firestore rule for "artbible" is missing.'
        : `Art Bible sync failed${error?.code ? ` (${error.code})` : ""}`
    );
  }
);

render();
