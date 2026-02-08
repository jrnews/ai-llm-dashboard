const store = window.ConstellationStore;
const state = {
  data: store.getData(),
  query: "",
  providers: new Set(["chatgpt", "claude", "both"]),
  tags: new Set()
};

const dom = {
  searchInput: document.getElementById("promptSearchInput"),
  tagFilters: document.getElementById("promptTagFilters"),
  promptGrid: document.getElementById("promptPageGrid"),
  providerToggles: document.querySelectorAll("[data-provider-toggle]"),
  addPromptBtn: document.getElementById("addPromptBtn"),
  promptDialog: document.getElementById("promptDialog"),
  promptForm: document.getElementById("promptForm"),
  cancelPromptBtn: document.getElementById("cancelPromptBtn"),
  promptStats: document.getElementById("promptStats")
};

init();

function init() {
  bindEvents();
  renderTags();
  render();
  store.syncNow().catch(() => null);
}

function bindEvents() {
  window.addEventListener("constellation:data-updated", () => {
    state.data = store.getData();
    renderTags();
    render();
  });

  dom.searchInput.addEventListener("input", (event) => {
    state.query = event.target.value.trim().toLowerCase();
    render();
  });

  dom.providerToggles.forEach((button) => {
    button.addEventListener("click", () => {
      const provider = button.dataset.providerToggle;
      if (state.providers.has(provider)) state.providers.delete(provider);
      else state.providers.add(provider);
      if (!state.providers.size) state.providers = new Set(["chatgpt", "claude", "both"]);
      syncProviderButtons();
      render();
    });
  });

  dom.addPromptBtn.addEventListener("click", () => dom.promptDialog.showModal());
  dom.cancelPromptBtn.addEventListener("click", () => dom.promptDialog.close());

  dom.promptForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const payload = new FormData(dom.promptForm);
    const tags = String(payload.get("tags"))
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);

    state.data.prompts.unshift({
      id: store.uid(),
      title: String(payload.get("title")).trim(),
      provider: String(payload.get("provider")).trim().toLowerCase(),
      tags,
      content: String(payload.get("content")).trim()
    });
    store.saveData(state.data);
    store.addActivity("Prompt asset created.", "prompt");
    dom.promptForm.reset();
    dom.promptDialog.close();
    renderTags();
    render();
  });
}

function render() {
  renderStats();
  renderPrompts();
  refreshTagClasses();
}

function renderStats() {
  const activeTags = new Set(state.data.prompts.flatMap((item) => item.tags));
  const stats = [
    { label: "Prompt Assets", value: state.data.prompts.length },
    { label: "Unique Tags", value: activeTags.size },
    { label: "Visible", value: getFilteredPrompts().length }
  ];

  dom.promptStats.innerHTML = "";
  stats.forEach((item) => {
    const card = document.createElement("article");
    card.className = "stat-card";
    card.innerHTML = `<p class="label">${item.label}</p><p class="value">${item.value}</p>`;
    dom.promptStats.append(card);
  });
}

function renderTags() {
  const tags = [...new Set(state.data.prompts.flatMap((prompt) => prompt.tags))].sort();
  dom.tagFilters.innerHTML = "";

  tags.forEach((tag) => {
    const node = document.createElement("button");
    node.className = `tag ${state.tags.has(tag) ? "is-active" : ""}`;
    node.textContent = tag;
    node.addEventListener("click", () => {
      if (state.tags.has(tag)) state.tags.delete(tag);
      else state.tags.add(tag);
      render();
    });
    dom.tagFilters.append(node);
  });
}

function renderPrompts() {
  const prompts = getFilteredPrompts();
  dom.promptGrid.innerHTML = "";

  if (!prompts.length) {
    dom.promptGrid.innerHTML = `<p class="empty-state">No prompts match your filters.</p>`;
    return;
  }

  prompts.forEach((prompt) => {
    const node = document.createElement("article");
    node.className = "prompt-card";
    node.innerHTML = `
      <div class="prompt-head">
        <h3>${prompt.title}</h3>
        <button class="link-btn copy-btn">Copy</button>
      </div>
      <p class="prompt-content">${prompt.content}</p>
      <div class="tags"></div>
    `;

    const tagsNode = node.querySelector(".tags");
    prompt.tags.forEach((tag) => {
      const tagNode = document.createElement("span");
      tagNode.className = "tag";
      tagNode.textContent = tag;
      tagsNode.append(tagNode);
    });

    node.querySelector(".copy-btn").addEventListener("click", () => {
      navigator.clipboard.writeText(prompt.content).catch(() => null);
    });

    dom.promptGrid.append(node);
  });
}

function getFilteredPrompts() {
  return state.data.prompts.filter((prompt) => {
    if (!state.providers.has(prompt.provider)) return false;
    if (state.tags.size && !prompt.tags.some((tag) => state.tags.has(tag))) return false;
    if (!state.query) return true;
    const text = `${prompt.title} ${prompt.content} ${prompt.tags.join(" ")}`.toLowerCase();
    return text.includes(state.query);
  });
}

function syncProviderButtons() {
  dom.providerToggles.forEach((button) => {
    const provider = button.dataset.providerToggle;
    button.classList.toggle("is-active", state.providers.has(provider));
  });
}

function refreshTagClasses() {
  dom.tagFilters.querySelectorAll(".tag").forEach((node) => {
    node.classList.toggle("is-active", state.tags.has(node.textContent));
  });
}
