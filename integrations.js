const store = window.ConstellationStore;
const ai = window.ConstellationAI;

const state = {
  settings: store.getSettings(),
  sessionKeys: store.getSessionProviderKeys()
};

const dom = {
  openaiKey: document.getElementById("openaiKey"),
  openaiModel: document.getElementById("openaiModel"),
  anthropicKey: document.getElementById("anthropicKey"),
  anthropicModel: document.getElementById("anthropicModel"),
  modeProxy: document.getElementById("modeProxy"),
  modeDirect: document.getElementById("modeDirect"),
  proxyBaseUrl: document.getElementById("proxyBaseUrl"),
  testProxyBtn: document.getElementById("testProxyBtn"),
  proxyStatus: document.getElementById("proxyStatus"),
  persistKeys: document.getElementById("persistKeys"),
  saveSettingsBtn: document.getElementById("saveSettingsBtn"),
  testOpenaiBtn: document.getElementById("testOpenaiBtn"),
  testAnthropicBtn: document.getElementById("testAnthropicBtn"),
  openaiStatus: document.getElementById("openaiStatus"),
  anthropicStatus: document.getElementById("anthropicStatus"),
  integrationStats: document.getElementById("integrationStats")
};

init();

function init() {
  hydrateForm();
  bindEvents();
  renderStats();
  store.syncNow().catch(() => null);
}

function bindEvents() {
  window.addEventListener("constellation:settings-updated", () => {
    state.settings = store.getSettings();
    state.sessionKeys = store.getSessionProviderKeys();
    hydrateForm();
    renderStats();
  });

  dom.saveSettingsBtn.addEventListener("click", () => {
    updateSettingsFromForm();
    store.saveSettings(state.settings);
    store.addActivity("Integration settings updated.", "integration");
    renderStats();
    window.alert("Integration settings saved.");
  });

  dom.testOpenaiBtn.addEventListener("click", async () => {
    await testConnection({
      provider: "openai",
      key: dom.openaiKey.value.trim(),
      model: dom.openaiModel.value.trim(),
      statusNode: dom.openaiStatus
    });
  });

  dom.testAnthropicBtn.addEventListener("click", async () => {
    await testConnection({
      provider: "anthropic",
      key: dom.anthropicKey.value.trim(),
      model: dom.anthropicModel.value.trim(),
      statusNode: dom.anthropicStatus
    });
  });

  dom.testProxyBtn.addEventListener("click", async () => {
    updateSettingsFromForm();
    store.saveSettings(state.settings);
    dom.proxyStatus.textContent = "Checking proxy...";
    dom.proxyStatus.className = "integration-status pending";
    try {
      const ok = await ai.checkProxyHealth();
      dom.proxyStatus.textContent = ok ? "Proxy is reachable." : "Proxy responded unexpectedly.";
      dom.proxyStatus.className = ok ? "integration-status ok" : "integration-status fail";
    } catch (error) {
      dom.proxyStatus.textContent = normalizeError(error);
      dom.proxyStatus.className = "integration-status fail";
    }
  });
}

async function testConnection({ provider, key, model, statusNode }) {
  if (!key || !model) {
    statusNode.textContent = "Provide API key and model first.";
    statusNode.className = "integration-status fail";
    return;
  }

  statusNode.textContent = "Testing...";
  statusNode.className = "integration-status pending";

  try {
    const ok = await ai.testProviderConnection({ provider, apiKey: key, model });
    const providerState = state.settings.integrations[provider];
    providerState.connected = ok;
    providerState.lastCheckedAt = new Date().toISOString();
    providerState.model = model;
    updateSettingsFromForm();
    store.saveSettings(state.settings);
    store.addActivity(`${provider === "openai" ? "OpenAI" : "Anthropic"} connection test passed.`, "integration");
    renderStats();

    statusNode.textContent = "Connection passed.";
    statusNode.className = "integration-status ok";
  } catch (error) {
    const providerState = state.settings.integrations[provider];
    providerState.connected = false;
    providerState.lastCheckedAt = new Date().toISOString();
    store.saveSettings(state.settings);
    renderStats();

    statusNode.textContent = normalizeError(error);
    statusNode.className = "integration-status fail";
  }
}

function updateSettingsFromForm() {
  state.settings.integrations.persistKeys = dom.persistKeys.checked;
  state.settings.integrations.mode = dom.modeDirect.checked ? "direct" : "proxy";
  state.settings.integrations.proxyBaseUrl = dom.proxyBaseUrl.value.trim();
  state.settings.integrations.openai.model = dom.openaiModel.value.trim() || "gpt-4.1-mini";
  state.settings.integrations.anthropic.model = dom.anthropicModel.value.trim() || "claude-3-5-sonnet-latest";
  state.sessionKeys.openai = dom.openaiKey.value.trim();
  state.sessionKeys.anthropic = dom.anthropicKey.value.trim();
  store.saveSessionProviderKeys(state.sessionKeys);

  if (state.settings.integrations.persistKeys) {
    state.settings.integrations.openai.apiKey = state.sessionKeys.openai;
    state.settings.integrations.anthropic.apiKey = state.sessionKeys.anthropic;
  } else {
    state.settings.integrations.openai.apiKey = "";
    state.settings.integrations.anthropic.apiKey = "";
  }
}

function hydrateForm() {
  dom.modeProxy.checked = state.settings.integrations.mode !== "direct";
  dom.modeDirect.checked = state.settings.integrations.mode === "direct";
  dom.proxyBaseUrl.value = state.settings.integrations.proxyBaseUrl || "";
  dom.openaiModel.value = state.settings.integrations.openai.model;
  dom.anthropicModel.value = state.settings.integrations.anthropic.model;
  dom.persistKeys.checked = state.settings.integrations.persistKeys;

  if (state.settings.integrations.persistKeys) {
    dom.openaiKey.value = state.settings.integrations.openai.apiKey;
    dom.anthropicKey.value = state.settings.integrations.anthropic.apiKey;
  } else {
    dom.openaiKey.value = state.sessionKeys.openai;
    dom.anthropicKey.value = state.sessionKeys.anthropic;
  }

  if (state.settings.integrations.openai.connected) {
    dom.openaiStatus.textContent = `Last verified ${store.formatRelative(state.settings.integrations.openai.lastCheckedAt)}`;
    dom.openaiStatus.className = "integration-status ok";
  }
  if (state.settings.integrations.anthropic.connected) {
    dom.anthropicStatus.textContent = `Last verified ${store.formatRelative(
      state.settings.integrations.anthropic.lastCheckedAt
    )}`;
    dom.anthropicStatus.className = "integration-status ok";
  }
}

function renderStats() {
  const openaiReady = state.settings.integrations.openai.connected ? 1 : 0;
  const anthropicReady = state.settings.integrations.anthropic.connected ? 1 : 0;
  const stats = [
    { label: "Providers Ready", value: openaiReady + anthropicReady },
    { label: "Mode", value: state.settings.integrations.mode === "direct" ? "Direct" : "Proxy" },
    { label: "OpenAI Model", value: state.settings.integrations.openai.model },
    { label: "Anthropic Model", value: state.settings.integrations.anthropic.model },
    {
      label: "Keys Stored",
      value: state.settings.integrations.persistKeys ? "Yes" : "No"
    }
  ];

  dom.integrationStats.innerHTML = "";
  stats.forEach((item) => {
    const card = document.createElement("article");
    card.className = "stat-card";
    card.innerHTML = `<p class="label">${item.label}</p><p class="value value-small">${item.value}</p>`;
    dom.integrationStats.append(card);
  });
}

function normalizeError(error) {
  const message = error instanceof Error ? error.message : String(error);
  if (message.toLowerCase().includes("failed to fetch")) {
    return "Cannot reach network target. Start proxy with `npm start` or check URL.";
  }
  return message;
}
