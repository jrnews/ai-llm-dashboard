const store = window.ConstellationStore;
const ai = window.ConstellationAI;

const state = {
  data: store.getData(),
  query: "",
  providers: new Set(["chatgpt", "claude"]),
  statuses: new Set(),
  folders: new Set(),
  tags: new Set(),
  sort: "recent",
  selectedId: null
};

const dom = {
  searchInput: document.getElementById("searchInput"),
  statusFilters: document.getElementById("statusFilters"),
  folderFilters: document.getElementById("folderFilters"),
  tagFilters: document.getElementById("tagFilters"),
  savedViews: document.getElementById("savedViews"),
  threadGrid: document.getElementById("threadGrid"),
  promptGrid: document.getElementById("promptGrid"),
  statsRow: document.getElementById("statsRow"),
  sortSelect: document.getElementById("sortSelect"),
  detailEmpty: document.getElementById("detailEmpty"),
  detailContent: document.getElementById("detailContent"),
  detailProvider: document.getElementById("detailProvider"),
  detailTitle: document.getElementById("detailTitle"),
  detailSummary: document.getElementById("detailSummary"),
  detailUpdated: document.getElementById("detailUpdated"),
  detailFolder: document.getElementById("detailFolder"),
  detailTags: document.getElementById("detailTags"),
  detailSources: document.getElementById("detailSources"),
  detailNotes: document.getElementById("detailNotes"),
  archiveBtn: document.getElementById("archiveBtn"),
  clearFiltersBtn: document.getElementById("clearFiltersBtn"),
  saveViewBtn: document.getElementById("saveViewBtn"),
  addThreadBtn: document.getElementById("addThreadBtn"),
  exportBtn: document.getElementById("exportBtn"),
  threadDialog: document.getElementById("threadDialog"),
  threadForm: document.getElementById("threadForm"),
  cancelThreadBtn: document.getElementById("cancelThreadBtn"),
  openChatgptBtn: document.getElementById("openChatgptBtn"),
  openClaudeBtn: document.getElementById("openClaudeBtn"),
  copyBriefBtn: document.getElementById("copyBriefBtn"),
  generateDraftBtn: document.getElementById("generateDraftBtn"),
  copyDraftBtn: document.getElementById("copyDraftBtn"),
  draftStatus: document.getElementById("draftStatus"),
  draftOutput: document.getElementById("draftOutput")
};

bootstrap();

function bootstrap() {
  hydrateFilterControls();
  bindEvents();
  render();
  store.syncNow().catch(() => null);
}

function bindEvents() {
  window.addEventListener("constellation:data-updated", () => {
    state.data = store.getData();
    hydrateFilterControls();
    render();
  });

  dom.searchInput.addEventListener("input", (event) => {
    state.query = event.target.value.trim().toLowerCase();
    render();
  });

  dom.sortSelect.addEventListener("change", (event) => {
    state.sort = event.target.value;
    render();
  });

  dom.clearFiltersBtn.addEventListener("click", () => {
    state.query = "";
    state.providers = new Set(["chatgpt", "claude"]);
    state.statuses.clear();
    state.folders.clear();
    state.tags.clear();
    dom.searchInput.value = "";
    dom.sortSelect.value = "recent";
    state.sort = "recent";
    document.querySelectorAll("[data-provider-toggle]").forEach((btn) => btn.classList.add("is-active"));
    render();
  });

  dom.saveViewBtn.addEventListener("click", () => {
    const name = window.prompt("Name this view:");
    if (!name) return;

    state.data.views.push({
      id: store.uid(),
      name: name.trim(),
      filters: {
        query: state.query,
        providers: [...state.providers],
        statuses: [...state.statuses],
        folders: [...state.folders],
        tags: [...state.tags],
        sort: state.sort
      }
    });
    persistData();
    renderSavedViews();
  });

  document.querySelectorAll("[data-provider-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const provider = btn.dataset.providerToggle;
      if (state.providers.has(provider)) {
        state.providers.delete(provider);
      } else {
        state.providers.add(provider);
      }
      if (state.providers.size === 0) state.providers = new Set(["chatgpt", "claude"]);
      syncProviderButtons();
      render();
    });
  });

  dom.archiveBtn.addEventListener("click", () => {
    const thread = findSelectedThread();
    if (!thread) return;
    thread.status = "backlog";
    thread.updatedAt = new Date().toISOString();
    persistData();
    store.addActivity(`Thread archived: ${thread.title}.`, "thread");
    render();
  });

  dom.detailNotes.addEventListener("input", () => {
    const thread = findSelectedThread();
    if (!thread) return;
    thread.notes = dom.detailNotes.value;
    thread.updatedAt = new Date().toISOString();
    persistData();
  });

  dom.addThreadBtn.addEventListener("click", () => dom.threadDialog.showModal());
  dom.cancelThreadBtn.addEventListener("click", () => dom.threadDialog.close());
  dom.openChatgptBtn.addEventListener("click", () => window.open("https://chatgpt.com", "_blank", "noopener"));
  dom.openClaudeBtn.addEventListener("click", () => window.open("https://claude.ai/chats", "_blank", "noopener"));
  dom.copyBriefBtn.addEventListener("click", () => {
    const thread = findSelectedThread();
    if (!thread) return;
    navigator.clipboard.writeText(store.generateThreadBrief(thread)).catch(() => null);
  });
  dom.generateDraftBtn.addEventListener("click", generateDraftForSelectedThread);
  dom.copyDraftBtn.addEventListener("click", () => {
    if (!dom.draftOutput.value.trim()) return;
    navigator.clipboard.writeText(dom.draftOutput.value).catch(() => null);
  });

  dom.threadForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(dom.threadForm);
    const tags = String(formData.get("tags"))
      .split(",")
      .map((tag) => tag.trim().toLowerCase())
      .filter(Boolean);

    const thread = {
      id: store.uid(),
      title: String(formData.get("title")).trim(),
      provider: String(formData.get("provider")).toLowerCase(),
      status: "active",
      folder: String(formData.get("folder")).trim(),
      tags,
      summary: String(formData.get("summary")).trim(),
      notes: "",
      aiDraft: "",
      sources: [],
      priority: 3,
      updatedAt: new Date().toISOString()
    };

    state.data.threads.unshift(thread);
    dom.threadDialog.close();
    dom.threadForm.reset();
    persistData();
    store.addActivity(`Thread created: ${thread.title}.`, "thread");
    hydrateFilterControls();
    render();
  });

  dom.exportBtn.addEventListener("click", exportJSON);
}

function hydrateFilterControls() {
  const statuses = [...new Set(state.data.threads.map((thread) => thread.status))].sort();
  const folders = [...new Set(state.data.threads.map((thread) => thread.folder))].sort();
  const tags = [...new Set(state.data.threads.flatMap((thread) => thread.tags))].sort();

  dom.statusFilters.innerHTML = "";
  dom.folderFilters.innerHTML = "";
  dom.tagFilters.innerHTML = "";

  statuses.forEach((status) => {
    dom.statusFilters.append(makeToggle(status, state.statuses, () => render()));
  });

  folders.forEach((folder) => {
    dom.folderFilters.append(makeToggle(folder, state.folders, () => render()));
  });

  tags.forEach((tag) => {
    const node = document.createElement("button");
    node.className = `tag ${state.tags.has(tag) ? "is-active" : ""}`;
    node.textContent = tag;
    node.addEventListener("click", () => {
      mutateSet(state.tags, tag);
      render();
    });
    dom.tagFilters.append(node);
  });

  renderSavedViews();
  syncProviderButtons();
}

function render() {
  renderStats();
  renderThreads();
  renderPrompts();
  renderDetail();
  refreshFilterClasses();
}

function renderStats() {
  const filtered = getFilteredThreads();
  const totalSources = filtered.reduce((sum, thread) => sum + thread.sources.length, 0);
  const active = filtered.filter((thread) => thread.status === "active").length;
  const blocked = filtered.filter((thread) => thread.status === "blocked").length;

  const stats = [
    { label: "Visible Threads", value: filtered.length },
    { label: "Active", value: active },
    { label: "Blocked", value: blocked },
    { label: "Source Items", value: totalSources }
  ];

  dom.statsRow.innerHTML = "";
  stats.forEach((item) => {
    const node = document.getElementById("statCardTemplate").content.firstElementChild.cloneNode(true);
    node.querySelector(".label").textContent = item.label;
    node.querySelector(".value").textContent = item.value;
    dom.statsRow.append(node);
  });
}

function renderThreads() {
  const threads = sortThreads(getFilteredThreads());
  dom.threadGrid.innerHTML = "";

  if (threads.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "No threads match this filter set.";
    dom.threadGrid.append(empty);
    return;
  }

  if (!state.selectedId || !threads.some((thread) => thread.id === state.selectedId)) {
    state.selectedId = threads[0].id;
  }

  threads.forEach((thread) => {
    const node = document.getElementById("threadCardTemplate").content.firstElementChild.cloneNode(true);
    node.querySelector(".provider").textContent = store.normalizeProvider(thread.provider);
    node.querySelector(".provider").classList.add(thread.provider);
    node.querySelector(".status").textContent = thread.status;
    node.querySelector("h3").textContent = thread.title;
    node.querySelector(".summary").textContent = thread.summary;
    node.querySelector(".folder").textContent = thread.folder;
    node.querySelector(".sources").textContent = `${thread.sources.length} sources`;

    const tagsWrap = node.querySelector(".tags");
    thread.tags.forEach((tag) => tagsWrap.append(makeTag(tag)));

    if (thread.id === state.selectedId) node.classList.add("is-selected");
    node.addEventListener("click", () => {
      state.selectedId = thread.id;
      render();
    });
    dom.threadGrid.append(node);
  });
}

function renderPrompts() {
  dom.promptGrid.innerHTML = "";
  const tags = state.tags;
  const providers = state.providers;

  const prompts = state.data.prompts.filter((prompt) => {
    const providerMatch = prompt.provider === "both" || providers.has(prompt.provider);
    const tagMatch = tags.size === 0 || prompt.tags.some((tag) => tags.has(tag));
    return providerMatch && tagMatch;
  });

  prompts.forEach((prompt) => {
    const node = document.getElementById("promptCardTemplate").content.firstElementChild.cloneNode(true);
    node.querySelector("h3").textContent = prompt.title;
    node.querySelector(".prompt-content").textContent = prompt.content;
    prompt.tags.forEach((tag) => node.querySelector(".tags").append(makeTag(tag)));
    node.querySelector(".copy-btn").addEventListener("click", () => {
      navigator.clipboard.writeText(prompt.content).catch(() => null);
    });
    dom.promptGrid.append(node);
  });
}

function renderDetail() {
  const thread = findSelectedThread();
  if (!thread) {
    dom.detailContent.classList.add("hidden");
    dom.detailEmpty.classList.remove("hidden");
    return;
  }

  dom.detailEmpty.classList.add("hidden");
  dom.detailContent.classList.remove("hidden");
  dom.detailProvider.textContent = store.normalizeProvider(thread.provider);
  dom.detailTitle.textContent = thread.title;
  dom.detailSummary.textContent = thread.summary;
  dom.detailUpdated.textContent = `Updated ${store.formatRelative(thread.updatedAt)}`;
  dom.detailFolder.textContent = `Folder: ${thread.folder}`;
  dom.detailNotes.value = thread.notes || "";
  dom.draftOutput.value = thread.aiDraft || "";
  setDraftStatusForThread(thread);

  dom.detailTags.innerHTML = "";
  thread.tags.forEach((tag) => dom.detailTags.append(makeTag(tag)));

  dom.detailSources.innerHTML = "";
  if (thread.sources.length === 0) {
    const empty = document.createElement("li");
    empty.textContent = "No sources added yet.";
    dom.detailSources.append(empty);
  } else {
    thread.sources.forEach((source) => {
      const item = document.createElement("li");
      item.textContent = `${source.type.toUpperCase()} - ${source.title}`;
      dom.detailSources.append(item);
    });
  }
}

function renderSavedViews() {
  dom.savedViews.innerHTML = "";
  state.data.views.forEach((view) => {
    const node = document.createElement("article");
    node.className = "saved-view";
    node.innerHTML = `<span>${view.name}</span>`;
    const openBtn = document.createElement("button");
    openBtn.textContent = "Apply";
    openBtn.addEventListener("click", () => {
      state.query = view.filters.query;
      state.providers = new Set(view.filters.providers || ["chatgpt", "claude"]);
      state.statuses = new Set(view.filters.statuses || []);
      state.folders = new Set(view.filters.folders || []);
      state.tags = new Set(view.filters.tags || []);
      state.sort = view.filters.sort || "recent";
      dom.searchInput.value = state.query;
      dom.sortSelect.value = state.sort;
      syncProviderButtons();
      render();
    });
    node.append(openBtn);
    dom.savedViews.append(node);
  });
}

function refreshFilterClasses() {
  dom.statusFilters.querySelectorAll(".toggle").forEach((node) => {
    const value = node.dataset.toggleValue;
    node.classList.toggle("is-active", state.statuses.has(value));
  });
  dom.folderFilters.querySelectorAll(".toggle").forEach((node) => {
    const value = node.dataset.toggleValue;
    node.classList.toggle("is-active", state.folders.has(value));
  });
  dom.tagFilters.querySelectorAll(".tag").forEach((node) => {
    node.classList.toggle("is-active", state.tags.has(node.textContent));
  });
}

function getFilteredThreads() {
  return state.data.threads.filter((thread) => {
    if (!state.providers.has(thread.provider)) return false;
    if (state.statuses.size && !state.statuses.has(thread.status)) return false;
    if (state.folders.size && !state.folders.has(thread.folder)) return false;
    if (state.tags.size && !thread.tags.some((tag) => state.tags.has(tag))) return false;
    if (!state.query) return true;

    const haystack = `${thread.title} ${thread.summary} ${thread.folder} ${thread.tags.join(" ")}`.toLowerCase();
    return haystack.includes(state.query);
  });
}

function sortThreads(threads) {
  const sorted = [...threads];
  if (state.sort === "priority") return sorted.sort((a, b) => b.priority - a.priority);
  if (state.sort === "sources") return sorted.sort((a, b) => b.sources.length - a.sources.length);
  return sorted.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
}

function syncProviderButtons() {
  document.querySelectorAll("[data-provider-toggle]").forEach((btn) => {
    const provider = btn.dataset.providerToggle;
    btn.classList.toggle("is-active", state.providers.has(provider));
  });
}

function findSelectedThread() {
  return state.data.threads.find((thread) => thread.id === state.selectedId) || null;
}

function makeToggle(label, targetSet, onChange) {
  const node = document.createElement("button");
  node.type = "button";
  node.className = `toggle ${targetSet.has(label) ? "is-active" : ""}`;
  node.dataset.toggleValue = label;
  node.textContent = label;
  node.addEventListener("click", () => {
    mutateSet(targetSet, label);
    onChange();
  });
  return node;
}

function makeTag(text) {
  const node = document.createElement("span");
  node.className = "tag";
  node.textContent = text;
  return node;
}

function mutateSet(set, value) {
  if (set.has(value)) set.delete(value);
  else set.add(value);
}

function persistData() {
  store.saveData(state.data);
}

async function generateDraftForSelectedThread() {
  const thread = findSelectedThread();
  if (!thread) return;

  const providerKey = thread.provider === "chatgpt" ? "openai" : "anthropic";
  const settings = store.getSettings();
  const sessionKeys = store.getSessionProviderKeys();
  const providerSettings = settings.integrations[providerKey];
  const apiKey = providerSettings.apiKey || sessionKeys[providerKey];
  const model = providerSettings.model;

  if (!apiKey) {
    dom.draftStatus.textContent = `No ${providerKey === "openai" ? "OpenAI" : "Anthropic"} key. Configure Integrations first.`;
    dom.draftStatus.className = "integration-status fail";
    return;
  }

  dom.generateDraftBtn.disabled = true;
  dom.draftStatus.textContent = `Generating draft via ${providerKey === "openai" ? "OpenAI" : "Anthropic"}...`;
  dom.draftStatus.className = "integration-status pending";

  try {
    const output = await ai.generateThreadDraft({
      provider: providerKey,
      apiKey,
      model,
      threadBrief: store.generateThreadBrief(thread)
    });
    thread.aiDraft = output;
    thread.updatedAt = new Date().toISOString();
    dom.draftOutput.value = output;
    dom.draftStatus.textContent = `Draft ready (${providerKey === "openai" ? "OpenAI" : "Anthropic"} · ${model}).`;
    dom.draftStatus.className = "integration-status ok";
    persistData();
    store.addActivity(`AI draft generated for "${thread.title}" using ${providerKey}.`, "ai");
    render();
  } catch (error) {
    dom.draftStatus.textContent = normalizeError(error);
    dom.draftStatus.className = "integration-status fail";
  } finally {
    dom.generateDraftBtn.disabled = false;
  }
}

function setDraftStatusForThread(thread) {
  const providerKey = thread.provider === "chatgpt" ? "openai" : "anthropic";
  const settings = store.getSettings();
  const sessionKeys = store.getSessionProviderKeys();
  const providerSettings = settings.integrations[providerKey];
  const hasKey = Boolean(providerSettings.apiKey || sessionKeys[providerKey]);

  if (!hasKey) {
    dom.draftStatus.textContent = `Connect ${providerKey === "openai" ? "OpenAI" : "Anthropic"} in Integrations to generate drafts.`;
    dom.draftStatus.className = "integration-status";
    return;
  }

  if (thread.aiDraft?.trim()) {
    dom.draftStatus.textContent = `Last draft available for ${store.normalizeProvider(thread.provider)}.`;
    dom.draftStatus.className = "integration-status ok";
    return;
  }

  dom.draftStatus.textContent = `Ready to generate with ${providerKey === "openai" ? "OpenAI" : "Anthropic"} (${providerSettings.model}).`;
  dom.draftStatus.className = "integration-status pending";
}

function normalizeError(error) {
  const message = error instanceof Error ? error.message : String(error);
  if (message.toLowerCase().includes("failed to fetch")) {
    return "Network/CORS blocked. Run with a local server or backend proxy.";
  }
  return message;
}

function exportJSON() {
  const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "constellation-workspace-export.json";
  anchor.click();
  URL.revokeObjectURL(url);
}
