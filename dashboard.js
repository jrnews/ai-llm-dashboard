const store = window.ConstellationStore;
const state = {
  data: store.getData(),
  settings: store.getSettings(),
  team: store.getTeam()
};

const dom = {
  statsRow: document.getElementById("overviewStats"),
  recentThreads: document.getElementById("recentThreads"),
  focusList: document.getElementById("focusList"),
  folderList: document.getElementById("folderList"),
  exportBriefBtn: document.getElementById("exportBriefBtn")
};

render();
bindEvents();
store.syncNow().catch(() => null);

function render() {
  renderStats();
  renderRecentThreads();
  renderFocusList();
  renderFolders();
}

function renderStats() {
  const active = state.data.threads.filter((item) => item.status === "active").length;
  const blocked = state.data.threads.filter((item) => item.status === "blocked").length;
  const sources = state.data.threads.reduce((sum, thread) => sum + thread.sources.length, 0);

  const cards = [
    { label: "Total Threads", value: state.data.threads.length },
    { label: "Active Work", value: active },
    { label: "Blocked", value: blocked },
    { label: "Source Items", value: sources },
    { label: "Prompt Assets", value: state.data.prompts.length },
    { label: "Team Members", value: state.team.members.length },
    {
      label: "Providers Ready",
      value: Number(state.settings.integrations.openai.connected) + Number(state.settings.integrations.anthropic.connected)
    }
  ];

  dom.statsRow.innerHTML = "";
  cards.forEach((item) => {
    const card = document.createElement("article");
    card.className = "stat-card";
    card.innerHTML = `<p class="label">${item.label}</p><p class="value">${item.value}</p>`;
    dom.statsRow.append(card);
  });
}

function renderRecentThreads() {
  const items = [...state.data.threads]
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
    .slice(0, 6);

  dom.recentThreads.innerHTML = "";
  if (items.length === 0) {
    dom.recentThreads.innerHTML = `<p class="empty-state">No threads yet.</p>`;
    return;
  }

  items.forEach((thread) => {
    const card = document.createElement("article");
    card.className = "thread-card";
    card.innerHTML = `
      <div class="thread-card-head">
        <p class="provider ${thread.provider}">${store.normalizeProvider(thread.provider)}</p>
        <p class="status">${thread.status}</p>
      </div>
      <h3>${thread.title}</h3>
      <p class="summary">${thread.summary}</p>
      <div class="thread-card-meta">
        <span>${thread.folder}</span>
        <span>${store.formatRelative(thread.updatedAt)}</span>
      </div>
    `;
    dom.recentThreads.append(card);
  });
}

function renderFocusList() {
  const priorities = [...state.data.threads]
    .filter((thread) => thread.status === "blocked" || thread.status === "review")
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 5);

  dom.focusList.innerHTML = "";
  if (priorities.length === 0) {
    dom.focusList.innerHTML = `<p class="empty-state">No blocked/review threads right now.</p>`;
    return;
  }

  priorities.forEach((thread) => {
    const row = document.createElement("article");
    row.className = "focus-row";
    row.innerHTML = `
      <div>
        <p class="eyebrow">${store.normalizeProvider(thread.provider)} · ${thread.status}</p>
        <h3>${thread.title}</h3>
      </div>
      <span class="score">P${thread.priority}</span>
    `;
    dom.focusList.append(row);
  });
}

function renderFolders() {
  const folderTotals = state.data.threads.reduce((acc, thread) => {
    acc[thread.folder] = (acc[thread.folder] || 0) + 1;
    return acc;
  }, {});

  const rows = Object.entries(folderTotals).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const max = rows[0]?.[1] || 1;
  dom.folderList.innerHTML = "";

  rows.forEach(([folder, count]) => {
    const item = document.createElement("article");
    item.className = "folder-row";
    item.innerHTML = `
      <div class="folder-row-head">
        <span>${folder}</span>
        <span>${count}</span>
      </div>
      <div class="meter"><span style="width: ${(count / max) * 100}%"></span></div>
    `;
    dom.folderList.append(item);
  });
}

function bindEvents() {
  dom.exportBriefBtn?.addEventListener("click", exportExecutiveBrief);
  window.addEventListener("constellation:data-updated", () => {
    state.data = store.getData();
    render();
  });
  window.addEventListener("constellation:settings-updated", () => {
    state.settings = store.getSettings();
    renderStats();
  });
  window.addEventListener("constellation:team-updated", () => {
    state.team = store.getTeam();
    renderStats();
  });
}

function exportExecutiveBrief() {
  const now = new Date();
  const visibleThreads = [...state.data.threads].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  const blocked = visibleThreads.filter((thread) => thread.status === "blocked");
  const review = visibleThreads.filter((thread) => thread.status === "review");
  const active = visibleThreads.filter((thread) => thread.status === "active");
  const topByPriority = [...visibleThreads].sort((a, b) => b.priority - a.priority).slice(0, 5);

  const lines = [
    "# Executive Brief",
    "",
    `Generated: ${now.toLocaleString()}`,
    "",
    "## Snapshot",
    `- Total threads: ${visibleThreads.length}`,
    `- Active: ${active.length}`,
    `- Blocked: ${blocked.length}`,
    `- In review: ${review.length}`,
    `- Team members: ${state.team.members.length}`,
    `- Providers connected: ${Number(state.settings.integrations.openai.connected) + Number(state.settings.integrations.anthropic.connected)}`,
    "",
    "## Top Priority Threads",
    ...topByPriority.map(
      (thread) =>
        `- [P${thread.priority}] ${thread.title} (${store.normalizeProvider(thread.provider)} · ${thread.status} · ${thread.folder})`
    ),
    "",
    "## Blockers",
    ...(blocked.length
      ? blocked.map((thread) => `- ${thread.title}: ${thread.summary}`)
      : ["- No blocked threads currently."]),
    "",
    "## Decisions Needed",
    ...(review.length
      ? review.map((thread) => `- ${thread.title}: finalize next-step owner and due date.`)
      : ["- No review threads pending."]),
    "",
    "## Next 24h Focus",
    ...topByPriority.slice(0, 3).map((thread) => `- ${thread.title}`)
  ];

  const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `executive-brief-${now.toISOString().slice(0, 10)}.md`;
  anchor.click();
  URL.revokeObjectURL(url);
}
