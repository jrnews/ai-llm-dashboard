const store = window.ConstellationStore;

const dom = {
  fileInput: document.getElementById("importFileInput"),
  providerHint: document.getElementById("providerHint"),
  duplicateMode: document.getElementById("duplicateMode"),
  parseBtn: document.getElementById("parseImportBtn"),
  status: document.getElementById("importStatus"),
  stats: document.getElementById("importStats"),
  warnings: document.getElementById("importWarnings"),
  previewList: document.getElementById("importPreview"),
  reportBtn: document.getElementById("downloadImportReportBtn")
};

const state = {
  lastReport: null
};

bindEvents();
renderStats({
  added: 0,
  skipped: 0,
  replaced: 0,
  parsed: 0,
  providers: []
});
store.syncNow().catch(() => null);

function bindEvents() {
  dom.parseBtn.addEventListener("click", handleImport);
  dom.reportBtn.addEventListener("click", downloadReport);
}

async function handleImport() {
  const file = dom.fileInput.files?.[0];
  if (!file) {
    setStatus("Choose a ChatGPT or Claude export file first.", "fail");
    return;
  }

  if (file.size > 58 * 1024 * 1024) {
    setStatus("File is too large for current demo limit (58MB). Split export or reduce size.", "fail");
    return;
  }

  dom.parseBtn.disabled = true;
  setStatus("Reading file...", "pending");
  try {
    const dataBase64 = await fileToBase64(file);
    setStatus("Parsing conversations...", "pending");
    const parsed = await requestParse({
      fileName: file.name,
      dataBase64,
      providerHint: dom.providerHint.value
    });

    const applied = applyImportResults(parsed, dom.duplicateMode.value);
    renderImportResults(parsed, applied);
    setStatus(`Import complete. Added ${applied.added}, skipped ${applied.skipped}, replaced ${applied.replaced}.`, "ok");
  } catch (error) {
    setStatus(normalizeError(error), "fail");
  } finally {
    dom.parseBtn.disabled = false;
  }
}

async function requestParse(payload) {
  const response = await fetch("/api/import/parse", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });

  let body = null;
  try {
    body = await response.json();
  } catch {
    throw new Error(`Import parse failed (${response.status})`);
  }

  if (!response.ok || !body?.ok) {
    throw new Error(body?.error || `Import parse failed (${response.status})`);
  }

  return body;
}

function applyImportResults(parsed, duplicateMode) {
  const data = store.getData();
  const indexByImportKey = new Map();
  data.threads.forEach((thread, index) => {
    if (thread.importKey) indexByImportKey.set(thread.importKey, index);
  });

  let added = 0;
  let skipped = 0;
  let replaced = 0;

  parsed.threads.forEach((thread) => {
    const normalized = normalizeThread(thread);
    const importKey = normalized.importKey || `${normalized.provider}:${normalized.title}:${normalized.updatedAt}`;
    const existingIndex = indexByImportKey.get(importKey);

    if (existingIndex !== undefined) {
      if (duplicateMode === "replace") {
        const current = data.threads[existingIndex];
        data.threads[existingIndex] = {
          ...current,
          ...normalized,
          id: current.id,
          importKey
        };
        replaced += 1;
      } else {
        skipped += 1;
      }
      return;
    }

    normalized.importKey = importKey;
    data.threads.unshift(normalized);
    indexByImportKey.set(importKey, 0);
    added += 1;
  });

  store.saveData(data);
  store.addActivity(`Imported ${added} thread(s); replaced ${replaced}; skipped ${skipped}.`, "import");

  state.lastReport = {
    at: new Date().toISOString(),
    fileName: parsed.meta?.fileName || "",
    providerHint: parsed.meta?.providerHint || "auto",
    documentsRead: parsed.meta?.documentsRead || 0,
    conversationsParsed: parsed.meta?.conversationsParsed || 0,
    detectedProviders: parsed.meta?.detectedProviders || [],
    warnings: parsed.meta?.warnings || [],
    added,
    replaced,
    skipped
  };

  return { added, replaced, skipped };
}

function normalizeThread(thread) {
  return {
    id: store.uid(),
    importKey: typeof thread.importKey === "string" ? thread.importKey : "",
    title: String(thread.title || "Imported Conversation").slice(0, 180),
    provider: thread.provider === "claude" ? "claude" : "chatgpt",
    status: thread.status || "active",
    folder: thread.folder || "Imported",
    tags: Array.isArray(thread.tags) ? thread.tags : ["imported"],
    summary: String(thread.summary || "Imported conversation.").slice(0, 220),
    notes: String(thread.notes || ""),
    aiDraft: String(thread.aiDraft || ""),
    sources: Array.isArray(thread.sources) ? thread.sources : [{ type: "file", title: "Imported file" }],
    priority: Number.isFinite(thread.priority) ? thread.priority : 3,
    updatedAt: normalizeDate(thread.updatedAt),
    importedAt: normalizeDate(thread.importedAt || new Date().toISOString()),
    importedProvider: thread.importedProvider || thread.provider || "chatgpt",
    messageCount: Number.isFinite(thread.messageCount) ? thread.messageCount : 0
  };
}

function renderImportResults(parsed, applied) {
  renderStats({
    added: applied.added,
    skipped: applied.skipped,
    replaced: applied.replaced,
    parsed: parsed.meta?.conversationsParsed || 0,
    providers: parsed.meta?.detectedProviders || []
  });

  const warnings = parsed.meta?.warnings || [];
  dom.warnings.innerHTML = "";
  if (!warnings.length) {
    dom.warnings.innerHTML = `<p class="empty-state">No warnings.</p>`;
  } else {
    warnings.slice(0, 20).forEach((warning) => {
      const item = document.createElement("p");
      item.className = "summary";
      item.textContent = warning;
      dom.warnings.append(item);
    });
  }

  dom.previewList.innerHTML = "";
  if (!Array.isArray(parsed.threads) || !parsed.threads.length) {
    dom.previewList.innerHTML = `<p class="empty-state">No conversations found in that file.</p>`;
    return;
  }

  parsed.threads.slice(0, 20).forEach((thread) => {
    const row = document.createElement("article");
    row.className = "import-row";
    row.innerHTML = `
      <div>
        <p class="eyebrow">${store.normalizeProvider(thread.provider)} · ${thread.folder || "Imported"}</p>
        <h3>${escapeHtml(thread.title || "Imported Conversation")}</h3>
        <p class="summary">${escapeHtml(thread.summary || "")}</p>
      </div>
      <span class="summary">${store.formatRelative(thread.updatedAt || new Date().toISOString())}</span>
    `;
    dom.previewList.append(row);
  });
}

function renderStats({ added, skipped, replaced, parsed, providers }) {
  const cards = [
    { label: "Parsed", value: parsed },
    { label: "Added", value: added },
    { label: "Replaced", value: replaced },
    { label: "Skipped", value: skipped },
    { label: "Detected Providers", value: providers.length ? providers.join(", ") : "-" }
  ];

  dom.stats.innerHTML = "";
  cards.forEach((card) => {
    const node = document.createElement("article");
    node.className = "stat-card";
    node.innerHTML = `<p class="label">${card.label}</p><p class="value value-small">${card.value}</p>`;
    dom.stats.append(node);
  });
}

function setStatus(text, tone) {
  dom.status.textContent = text;
  dom.status.className = "integration-status";
  if (tone) dom.status.classList.add(tone);
}

function normalizeError(error) {
  const message = error instanceof Error ? error.message : String(error);
  if (message.toLowerCase().includes("failed to fetch")) {
    return "Cannot reach local server. Run `npm start` first.";
  }
  return message;
}

function normalizeDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return new Date().toISOString();
  return date.toISOString();
}

function escapeHtml(input) {
  return String(input)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

async function fileToBase64(file) {
  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function downloadReport() {
  if (!state.lastReport) {
    setStatus("No report yet. Run an import first.", "fail");
    return;
  }

  const blob = new Blob([JSON.stringify(state.lastReport, null, 2)], {
    type: "application/json;charset=utf-8"
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `import-report-${new Date().toISOString().slice(0, 10)}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}
