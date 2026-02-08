const store = window.ConstellationStore;
const state = {
  data: store.getData(),
  query: "",
  types: new Set(),
  providers: new Set(["chatgpt", "claude"]),
  folders: new Set()
};

const dom = {
  searchInput: document.getElementById("sourceSearchInput"),
  typeFilters: document.getElementById("typeFilters"),
  folderFilters: document.getElementById("sourceFolderFilters"),
  providerButtons: document.querySelectorAll("[data-provider-toggle]"),
  sourceGrid: document.getElementById("sourceGrid"),
  sourceStats: document.getElementById("sourceStats"),
  addSourceBtn: document.getElementById("addSourceBtn"),
  sourceDialog: document.getElementById("sourceDialog"),
  sourceForm: document.getElementById("sourceForm"),
  cancelSourceBtn: document.getElementById("cancelSourceBtn"),
  sourceThreadSelect: document.getElementById("sourceThreadSelect")
};

init();

function init() {
  bindEvents();
  hydrateFilters();
  render();
  store.syncNow().catch(() => null);
}

function bindEvents() {
  window.addEventListener("constellation:data-updated", () => {
    state.data = store.getData();
    hydrateFilters();
    render();
  });

  dom.searchInput.addEventListener("input", (event) => {
    state.query = event.target.value.trim().toLowerCase();
    render();
  });

  dom.providerButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const provider = button.dataset.providerToggle;
      if (state.providers.has(provider)) state.providers.delete(provider);
      else state.providers.add(provider);
      if (!state.providers.size) state.providers = new Set(["chatgpt", "claude"]);
      syncProviderButtons();
      render();
    });
  });

  dom.addSourceBtn.addEventListener("click", () => dom.sourceDialog.showModal());
  dom.cancelSourceBtn.addEventListener("click", () => dom.sourceDialog.close());

  dom.sourceForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const payload = new FormData(dom.sourceForm);
    const threadId = String(payload.get("threadId"));
    const thread = state.data.threads.find((item) => item.id === threadId);
    if (!thread) return;

    thread.sources.push({
      type: String(payload.get("type")).trim().toLowerCase(),
      title: String(payload.get("title")).trim()
    });
    thread.updatedAt = new Date().toISOString();
    store.saveData(state.data);
    store.addActivity(`Source added to "${thread.title}".`, "source");
    dom.sourceDialog.close();
    dom.sourceForm.reset();
    hydrateFilters();
    render();
  });
}

function hydrateFilters() {
  const sourceItems = flattenSources();
  const types = [...new Set(sourceItems.map((source) => source.type))].sort();
  const folders = [...new Set(state.data.threads.map((thread) => thread.folder))].sort();

  dom.typeFilters.innerHTML = "";
  dom.folderFilters.innerHTML = "";

  types.forEach((type) => dom.typeFilters.append(makeToggle(type, state.types, render)));
  folders.forEach((folder) => dom.folderFilters.append(makeToggle(folder, state.folders, render)));

  dom.sourceThreadSelect.innerHTML = state.data.threads
    .map((thread) => `<option value="${thread.id}">${thread.title}</option>`)
    .join("");

  syncProviderButtons();
}

function render() {
  renderStats();
  renderSources();
  refreshFilterClasses();
}

function renderStats() {
  const filtered = getFilteredSources();
  const countByType = filtered.reduce((acc, item) => {
    acc[item.type] = (acc[item.type] || 0) + 1;
    return acc;
  }, {});

  const cards = [
    { label: "Source Items", value: filtered.length },
    { label: "Source Types", value: Object.keys(countByType).length },
    { label: "Threads Referenced", value: new Set(filtered.map((item) => item.threadId)).size }
  ];

  dom.sourceStats.innerHTML = "";
  cards.forEach((item) => {
    const card = document.createElement("article");
    card.className = "stat-card";
    card.innerHTML = `<p class="label">${item.label}</p><p class="value">${item.value}</p>`;
    dom.sourceStats.append(card);
  });
}

function renderSources() {
  const items = getFilteredSources();
  dom.sourceGrid.innerHTML = "";

  if (!items.length) {
    dom.sourceGrid.innerHTML = `<p class="empty-state">No sources match your filters.</p>`;
    return;
  }

  items.forEach((item) => {
    const card = document.createElement("article");
    card.className = "source-card";
    card.innerHTML = `
      <div class="source-card-head">
        <span class="eyebrow">${item.type.toUpperCase()}</span>
        <span class="eyebrow">${store.normalizeProvider(item.provider)}</span>
      </div>
      <h3>${item.title}</h3>
      <p class="summary">${item.threadTitle}</p>
      <div class="thread-card-meta">
        <span>${item.folder}</span>
        <span>${store.formatRelative(item.updatedAt)}</span>
      </div>
    `;
    dom.sourceGrid.append(card);
  });
}

function getFilteredSources() {
  return flattenSources().filter((item) => {
    if (!state.providers.has(item.provider)) return false;
    if (state.types.size && !state.types.has(item.type)) return false;
    if (state.folders.size && !state.folders.has(item.folder)) return false;
    if (!state.query) return true;
    const text = `${item.title} ${item.threadTitle} ${item.folder} ${item.type}`.toLowerCase();
    return text.includes(state.query);
  });
}

function flattenSources() {
  return state.data.threads.flatMap((thread) =>
    (Array.isArray(thread.sources) ? thread.sources : []).map((source) => ({
      ...source,
      threadId: thread.id,
      threadTitle: thread.title,
      provider: thread.provider,
      folder: thread.folder,
      updatedAt: thread.updatedAt
    }))
  );
}

function makeToggle(label, setRef, onChange) {
  const node = document.createElement("button");
  node.type = "button";
  node.className = `toggle ${setRef.has(label) ? "is-active" : ""}`;
  node.dataset.toggleValue = label;
  node.textContent = label;
  node.addEventListener("click", () => {
    if (setRef.has(label)) setRef.delete(label);
    else setRef.add(label);
    onChange();
  });
  return node;
}

function syncProviderButtons() {
  dom.providerButtons.forEach((button) => {
    const provider = button.dataset.providerToggle;
    button.classList.toggle("is-active", state.providers.has(provider));
  });
}

function refreshFilterClasses() {
  dom.typeFilters.querySelectorAll(".toggle").forEach((node) => {
    node.classList.toggle("is-active", state.types.has(node.dataset.toggleValue));
  });
  dom.folderFilters.querySelectorAll(".toggle").forEach((node) => {
    node.classList.toggle("is-active", state.folders.has(node.dataset.toggleValue));
  });
}
