(() => {
  const DB_NAME = "orange-gallery-db";
  const DB_VERSION = 1;
  const STORE_PHOTOS = "photos";
  const CONTACT_KEY = "orange-gallery-contact";

  // DOM elements
  const fileInput = document.getElementById("fileInput");
  const uploadTriggerBtn = document.getElementById("uploadTriggerBtn");
  const emptyUploadBtn = document.getElementById("emptyUploadBtn");
  const emptyState = document.getElementById("emptyState");
  const gallerySection = document.getElementById("gallerySection");
  const galleryGrid = document.getElementById("galleryGrid");
  const dragOverlay = document.getElementById("dragOverlay");

  const contactTriggerBtn = document.getElementById("contactTriggerBtn");
  const footerContactBtn = document.getElementById("footerContactBtn");
  const contactModal = document.getElementById("contactModal");
  const closeContactBtn = document.getElementById("closeContactBtn");
  const doneContactBtn = document.getElementById("doneContactBtn");
  const contactView = document.getElementById("contactView");
  const contactDisplay = document.getElementById("contactDisplay");
  const editContactBtn = document.getElementById("editContactBtn");
  const contactForm = document.getElementById("contactForm");
  const cancelEditContactBtn = document.getElementById("cancelEditContactBtn");
  const contactNameInput = document.getElementById("contactName");
  const contactEmailInput = document.getElementById("contactEmail");
  const contactPhoneInput = document.getElementById("contactPhone");
  const contactSocialInput = document.getElementById("contactSocial");
  const contactNoteInput = document.getElementById("contactNote");

  const lightboxModal = document.getElementById("lightboxModal");
  const closeLightboxBtn = document.getElementById("closeLightboxBtn");
  const lightboxImg = document.getElementById("lightboxImg");
  const lightboxCaption = document.getElementById("lightboxCaption");

  const toastEl = document.getElementById("toast");
  const toastText = document.getElementById("toastText");
  const toastUndoBtn = document.getElementById("toastUndoBtn");

  // State
  let db = null;
  let memoryPhotos = [];
  let photos = [];
  let lastDeleted = null;
  let toastTimer = null;
  let dragDepth = 0;

  // IndexedDB helpers (falls back cleanly to in-memory if blocked)
  function openDB() {
    return new Promise((resolve) => {
      if (!window.indexedDB) {
        resolve(null);
        return;
      }
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const database = e.target.result;
          if (!database.objectStoreNames.contains(STORE_PHOTOS)) {
            database.createObjectStore(STORE_PHOTOS, { keyPath: "id" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  function dbGetAll() {
    if (!db) return Promise.resolve([...memoryPhotos]);
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_PHOTOS, "readonly");
      const req = tx.objectStore(STORE_PHOTOS).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([...memoryPhotos]);
    });
  }

  function dbPut(photo) {
    if (!db) {
      const idx = memoryPhotos.findIndex((p) => p.id === photo.id);
      if (idx >= 0) memoryPhotos[idx] = photo;
      else memoryPhotos.push(photo);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_PHOTOS, "readwrite");
      tx.objectStore(STORE_PHOTOS).put(photo);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }

  function dbDelete(id) {
    if (!db) {
      memoryPhotos = memoryPhotos.filter((p) => p.id !== id);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_PHOTOS, "readwrite");
      tx.objectStore(STORE_PHOTOS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }

  // Contact storage helpers
  function loadContact() {
    try {
      const raw = localStorage.getItem(CONTACT_KEY);
      if (!raw) return { name: "", email: "", phone: "", social: "", note: "" };
      const parsed = JSON.parse(raw);
      return {
        name: parsed.name || "",
        email: parsed.email || "",
        phone: parsed.phone || "",
        social: parsed.social || "",
        note: parsed.note || ""
      };
    } catch {
      return { name: "", email: "", phone: "", social: "", note: "" };
    }
  }

  function saveContact(info) {
    try {
      localStorage.setItem(CONTACT_KEY, JSON.stringify(info));
    } catch {
      // ignore storage errors
    }
  }

  // Utility helpers
  function createId() {
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
  }

  function formatDate(timestamp) {
    try {
      return new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric"
      }).format(new Date(timestamp));
    } catch {
      return "";
    }
  }

  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  function showToast(message, withUndo = false) {
    clearTimeout(toastTimer);
    toastText.textContent = message;
    toastUndoBtn.hidden = !withUndo;
    toastEl.hidden = false;
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
      if (withUndo) lastDeleted = null;
    }, withUndo ? 5000 : 2400);
  }

  // Render Gallery
  function renderGallery() {
    galleryGrid.innerHTML = "";
    if (photos.length === 0) {
      emptyState.hidden = false;
      gallerySection.hidden = true;
      return;
    }

    emptyState.hidden = true;
    gallerySection.hidden = false;

    const sorted = [...photos].sort((a, b) => b.createdAt - a.createdAt);
    for (const photo of sorted) {
      const card = document.createElement("article");
      card.className = "photo-card";
      card.dataset.id = photo.id;

      // Media
      const media = document.createElement("div");
      media.className = "card-media";

      const imgBtn = document.createElement("button");
      imgBtn.type = "button";
      imgBtn.className = "card-img-btn";
      imgBtn.setAttribute("aria-label", photo.caption ? `View picture: ${photo.caption}` : "View picture");

      const img = document.createElement("img");
      img.src = photo.dataUrl;
      img.alt = photo.caption || photo.name || "Uploaded picture";
      img.loading = "lazy";
      imgBtn.appendChild(img);

      imgBtn.addEventListener("click", () => openLightbox(photo));

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "card-delete";
      deleteBtn.title = "Delete picture";
      deleteBtn.setAttribute("aria-label", "Delete picture");
      deleteBtn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>`;
      deleteBtn.addEventListener("click", () => deletePhoto(photo.id));

      media.appendChild(imgBtn);
      media.appendChild(deleteBtn);

      // Body (description underneath picture)
      const body = document.createElement("div");
      body.className = "card-body";

      const textarea = document.createElement("textarea");
      textarea.className = "caption-input";
      textarea.rows = 2;
      textarea.placeholder = "Write a description...";
      textarea.value = photo.caption || "";
      textarea.setAttribute("aria-label", "Picture description");

      const meta = document.createElement("div");
      meta.className = "card-meta";

      const dateSpan = document.createElement("span");
      dateSpan.textContent = formatDate(photo.createdAt);

      const statusSpan = document.createElement("span");
      statusSpan.className = "save-status";
      statusSpan.textContent = "Saved";

      meta.appendChild(dateSpan);
      meta.appendChild(statusSpan);

      // Auto-grow height and auto-save on input
      const autoResize = () => {
        textarea.style.height = "auto";
        textarea.style.height = Math.max(44, textarea.scrollHeight) + "px";
      };

      let saveTimer = null;
      textarea.addEventListener("input", () => {
        autoResize();
        const value = textarea.value;
        photo.caption = value;
        img.alt = value || photo.name || "Uploaded picture";
        clearTimeout(saveTimer);
        saveTimer = setTimeout(async () => {
          await dbPut(photo);
          statusSpan.classList.add("visible");
          setTimeout(() => statusSpan.classList.remove("visible"), 1400);
        }, 350);
      });

      textarea.addEventListener("blur", async () => {
        clearTimeout(saveTimer);
        await dbPut(photo);
      });

      body.appendChild(textarea);
      body.appendChild(meta);

      card.appendChild(media);
      card.appendChild(body);
      galleryGrid.appendChild(card);

      // Adjust initial textarea height after attached to DOM
      autoResize();
    }
  }

  // Handle uploads
  async function handleFiles(fileList) {
    const imageFiles = Array.from(fileList || []).filter((f) => f.type.startsWith("image/"));
    if (imageFiles.length === 0) {
      showToast("Please choose an image file.");
      return;
    }

    for (const file of imageFiles) {
      try {
        const dataUrl = await readFileAsDataURL(file);
        const photo = {
          id: createId(),
          name: file.name,
          dataUrl,
          caption: "",
          createdAt: Date.now()
        };
        photos.push(photo);
        await dbPut(photo);
      } catch {
        showToast("Could not read one of the selected images.");
      }
    }

    renderGallery();
    showToast(
      imageFiles.length === 1
        ? "Picture uploaded. Write a description underneath it."
        : `${imageFiles.length} pictures uploaded.`
    );

    // Focus the newest card's description input for smooth UX
    const firstCaption = galleryGrid.querySelector(".caption-input");
    if (firstCaption && imageFiles.length === 1) {
      firstCaption.focus();
    }
  }

  async function deletePhoto(id) {
    const target = photos.find((p) => p.id === id);
    if (!target) return;
    lastDeleted = target;
    photos = photos.filter((p) => p.id !== id);
    await dbDelete(id);
    renderGallery();
    showToast("Picture removed", true);
  }

  toastUndoBtn.addEventListener("click", async () => {
    if (!lastDeleted) return;
    photos.push(lastDeleted);
    await dbPut(lastDeleted);
    lastDeleted = null;
    toastEl.hidden = true;
    renderGallery();
  });

  // Upload triggers
  uploadTriggerBtn.addEventListener("click", () => fileInput.click());
  emptyUploadBtn.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", (e) => {
    handleFiles(e.target.files);
    fileInput.value = "";
  });

  // Drag and drop anywhere on window
  window.addEventListener("dragenter", (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files")) {
      dragDepth++;
      dragOverlay.hidden = false;
    }
  });

  window.addEventListener("dragover", (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files")) {
      e.preventDefault();
    }
  });

  window.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) {
      dragOverlay.hidden = true;
    }
  });

  window.addEventListener("drop", (e) => {
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      e.preventDefault();
      dragDepth = 0;
      dragOverlay.hidden = true;
      handleFiles(e.dataTransfer.files);
    }
  });

  // Lightbox
  function openLightbox(photo) {
    lightboxImg.src = photo.dataUrl;
    lightboxImg.alt = photo.caption || photo.name || "Uploaded picture";
    if (photo.caption && photo.caption.trim()) {
      lightboxCaption.textContent = photo.caption;
      lightboxCaption.hidden = false;
    } else {
      lightboxCaption.textContent = "";
      lightboxCaption.hidden = true;
    }
    lightboxModal.hidden = false;
  }

  function closeLightbox() {
    lightboxModal.hidden = true;
    lightboxImg.src = "";
  }

  closeLightboxBtn.addEventListener("click", closeLightbox);
  lightboxModal.addEventListener("click", (e) => {
    if (e.target === lightboxModal) closeLightbox();
  });

  // Contact modal
  function normalizeUrl(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return "https://" + trimmed;
  }

  function createContactRow(label, value, { href = "", copyable = true } = {}) {
    const row = document.createElement("div");
    row.className = "contact-row";

    const content = document.createElement("div");
    content.className = "contact-row-content";

    const labelEl = document.createElement("span");
    labelEl.className = "contact-label";
    labelEl.textContent = label;

    const valueEl = document.createElement("div");
    valueEl.className = "contact-value";

    if (href) {
      const link = document.createElement("a");
      link.href = href;
      link.textContent = value;
      if (/^https?:/i.test(href)) {
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      }
      valueEl.appendChild(link);
    } else {
      valueEl.textContent = value;
    }

    content.appendChild(labelEl);
    content.appendChild(valueEl);
    row.appendChild(content);

    if (copyable) {
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "copy-btn";
      copyBtn.textContent = "Copy";
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(value);
          copyBtn.textContent = "Copied";
          setTimeout(() => (copyBtn.textContent = "Copy"), 1500);
        } catch {
          showToast("Copy is not available in this browser.");
        }
      });
      row.appendChild(copyBtn);
    }

    return row;
  }

  function renderContactView() {
    const info = loadContact();
    contactDisplay.innerHTML = "";

    const hasAny = info.name || info.email || info.phone || info.social || info.note;
    if (!hasAny) {
      const empty = document.createElement("div");
      empty.className = "contact-empty";
      empty.innerHTML = "<p>No contact info added yet. Click <strong>Add Contact Info</strong> to add yours.</p>";
      contactDisplay.appendChild(empty);
      editContactBtn.textContent = "Add Contact Info";
      return;
    }

    editContactBtn.textContent = "Edit Contact Info";
    if (info.name) contactDisplay.appendChild(createContactRow("Name", info.name, { copyable: false }));
    if (info.email) contactDisplay.appendChild(createContactRow("Email", info.email, { href: `mailto:${info.email}` }));
    if (info.phone) contactDisplay.appendChild(createContactRow("Phone", info.phone, { href: `tel:${info.phone.replace(/[^\d+]/g, "")}` }));
    if (info.social) contactDisplay.appendChild(createContactRow("Website / Social", info.social, { href: normalizeUrl(info.social) }));
    if (info.note) contactDisplay.appendChild(createContactRow("Info", info.note, { copyable: false }));
  }

  function openContactModal() {
    contactView.hidden = false;
    contactForm.hidden = true;
    renderContactView();
    contactModal.hidden = false;
  }

  function closeContactModal() {
    contactModal.hidden = true;
  }

  function enterContactEditMode() {
    const info = loadContact();
    contactNameInput.value = info.name;
    contactEmailInput.value = info.email;
    contactPhoneInput.value = info.phone;
    contactSocialInput.value = info.social;
    contactNoteInput.value = info.note;
    contactView.hidden = true;
    contactForm.hidden = false;
    contactNameInput.focus();
  }

  contactTriggerBtn.addEventListener("click", openContactModal);
  footerContactBtn.addEventListener("click", openContactModal);
  closeContactBtn.addEventListener("click", closeContactModal);
  doneContactBtn.addEventListener("click", closeContactModal);
  editContactBtn.addEventListener("click", enterContactEditMode);
  cancelEditContactBtn.addEventListener("click", () => {
    contactForm.hidden = true;
    contactView.hidden = false;
  });

  contactModal.addEventListener("click", (e) => {
    if (e.target === contactModal) closeContactModal();
  });

  contactForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const updated = {
      name: contactNameInput.value.trim(),
      email: contactEmailInput.value.trim(),
      phone: contactPhoneInput.value.trim(),
      social: contactSocialInput.value.trim(),
      note: contactNoteInput.value.trim()
    };
    saveContact(updated);
    contactForm.hidden = true;
    contactView.hidden = false;
    renderContactView();
    showToast("Contact info saved.");
  });

  // Escape closes open modals
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!lightboxModal.hidden) closeLightbox();
      else if (!contactModal.hidden) closeContactModal();
    }
  });

  // Init
  async function init() {
    db = await openDB();
    photos = await dbGetAll();
    renderGallery();
  }

  init();
})();
