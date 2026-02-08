(function bootstrapStore() {
  const STORAGE_KEY = "constellation-workspace-v1";
  const SETTINGS_KEY = "constellation-workspace-settings-v1";
  const TEAM_KEY = "constellation-workspace-team-v1";
  const SESSION_KEYS = "constellation-session-provider-keys-v1";
  const AUTH_KEY = "constellation-auth-state-v1";

  let cacheData = readLocal(STORAGE_KEY, createSeedData, normalizeData);
  let cacheSettings = readLocal(SETTINGS_KEY, createDefaultSettings, normalizeSettings);
  let cacheTeam = readLocal(TEAM_KEY, createDefaultTeam, normalizeTeam);
  let authState = readLocal(AUTH_KEY, () => ({ authenticated: false, user: null }), normalizeAuthState);

  let pushTimer = null;
  let pushing = false;
  let queued = false;

  initAuthSync();

  function uid() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    return `id_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function createSeedData() {
    return {
      threads: [
        {
          id: uid(),
          title: "Q2 GTM Narrative Sprint",
          provider: "claude",
          status: "active",
          folder: "Strategy",
          tags: ["messaging", "launch", "stakeholders"],
          summary: "Building one narrative spine for sales, product marketing, and founder updates.",
          notes: "",
          aiDraft: "",
          sources: [
            { type: "doc", title: "ICP interviews (14 calls)" },
            { type: "sheet", title: "Segment conversion table" },
            { type: "link", title: "Competitor teardown thread" }
          ],
          priority: 5,
          updatedAt: "2026-02-08T00:30:00.000Z"
        },
        {
          id: uid(),
          title: "AI Agent Prompt QA",
          provider: "chatgpt",
          status: "blocked",
          folder: "Product",
          tags: ["qa", "agents", "evals"],
          summary: "Stress test long-context prompt chains and compare pass rates by model.",
          notes: "",
          aiDraft: "",
          sources: [
            { type: "dataset", title: "Prompt eval benchmark v4" },
            { type: "doc", title: "Failure taxonomy notes" }
          ],
          priority: 4,
          updatedAt: "2026-02-07T19:20:00.000Z"
        }
      ],
      prompts: [
        {
          id: uid(),
          title: "Decision Memo Builder",
          provider: "both",
          tags: ["strategy", "memo"],
          content: "Convert these notes into a 1-page decision memo with context, options, risks, and recommendation."
        },
        {
          id: uid(),
          title: "Launch Checklist Synthesizer",
          provider: "both",
          tags: ["launch", "execution"],
          content: "Build a launch checklist grouped by owner with due dates and dependencies."
        }
      ],
      views: []
    };
  }

  function normalizeData(data) {
    const next = data && typeof data === "object" ? data : {};
    next.threads = Array.isArray(next.threads) ? next.threads : [];
    next.prompts = Array.isArray(next.prompts) ? next.prompts : [];
    next.views = Array.isArray(next.views) ? next.views : [];
    return next;
  }

  function createDefaultSettings() {
    return {
      integrations: {
        persistKeys: false,
        mode: "proxy",
        proxyBaseUrl: "",
        openai: {
          apiKey: "",
          model: "gpt-4.1-mini",
          connected: false,
          lastCheckedAt: ""
        },
        anthropic: {
          apiKey: "",
          model: "claude-3-5-sonnet-latest",
          connected: false,
          lastCheckedAt: ""
        }
      }
    };
  }

  function normalizeSettings(settings) {
    const fallback = createDefaultSettings();
    const next = settings && typeof settings === "object" ? settings : {};
    const integrations = next.integrations && typeof next.integrations === "object" ? next.integrations : {};
    const openai = integrations.openai && typeof integrations.openai === "object" ? integrations.openai : {};
    const anthropic = integrations.anthropic && typeof integrations.anthropic === "object" ? integrations.anthropic : {};

    return {
      integrations: {
        persistKeys: Boolean(integrations.persistKeys),
        mode: integrations.mode === "direct" ? "direct" : "proxy",
        proxyBaseUrl: typeof integrations.proxyBaseUrl === "string" ? integrations.proxyBaseUrl : "",
        openai: {
          apiKey: typeof openai.apiKey === "string" ? openai.apiKey : "",
          model: typeof openai.model === "string" && openai.model ? openai.model : fallback.integrations.openai.model,
          connected: Boolean(openai.connected),
          lastCheckedAt: typeof openai.lastCheckedAt === "string" ? openai.lastCheckedAt : ""
        },
        anthropic: {
          apiKey: typeof anthropic.apiKey === "string" ? anthropic.apiKey : "",
          model: typeof anthropic.model === "string" && anthropic.model ? anthropic.model : fallback.integrations.anthropic.model,
          connected: Boolean(anthropic.connected),
          lastCheckedAt: typeof anthropic.lastCheckedAt === "string" ? anthropic.lastCheckedAt : ""
        }
      }
    };
  }

  function createDefaultTeam() {
    return {
      name: "Constellation Team",
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Los_Angeles",
      members: [
        {
          id: uid(),
          name: "Alex Rivera",
          email: "alex@constellation.local",
          role: "Owner",
          status: "active"
        }
      ],
      activity: [
        {
          id: uid(),
          at: new Date().toISOString(),
          type: "system",
          message: "Workspace initialized."
        }
      ]
    };
  }

  function normalizeTeam(team) {
    const fallback = createDefaultTeam();
    const next = team && typeof team === "object" ? team : {};
    const members = Array.isArray(next.members) ? next.members : fallback.members;
    const activity = Array.isArray(next.activity) ? next.activity : fallback.activity;
    return {
      name: typeof next.name === "string" && next.name.trim() ? next.name.trim() : fallback.name,
      timezone: typeof next.timezone === "string" && next.timezone ? next.timezone : fallback.timezone,
      members: members.map((member) => ({
        id: typeof member.id === "string" && member.id ? member.id : uid(),
        name: typeof member.name === "string" ? member.name : "Unnamed member",
        email: typeof member.email === "string" ? member.email : "",
        role: typeof member.role === "string" && member.role ? member.role : "Member",
        status: member.status === "invited" ? "invited" : "active"
      })),
      activity: activity.map((item) => ({
        id: typeof item.id === "string" && item.id ? item.id : uid(),
        at: typeof item.at === "string" && item.at ? item.at : new Date().toISOString(),
        type: typeof item.type === "string" ? item.type : "event",
        message: typeof item.message === "string" ? item.message : "Activity event"
      }))
    };
  }

  function normalizeAuthState(input) {
    const next = input && typeof input === "object" ? input : {};
    const user = next.user && typeof next.user === "object" ? next.user : null;
    return {
      authenticated: Boolean(next.authenticated),
      user: user
        ? {
            id: String(user.id || ""),
            email: String(user.email || ""),
            name: String(user.name || ""),
            role: String(user.role || "member"),
            workspaceId: String(user.workspaceId || "")
          }
        : null
    };
  }

  function getData() {
    return clone(cacheData);
  }

  function saveData(data) {
    cacheData = normalizeData(clone(data));
    writeLocal(STORAGE_KEY, cacheData);
    schedulePush();
    emit("constellation:data-updated", { data: clone(cacheData), source: "local-save" });
  }

  function getSettings() {
    return clone(cacheSettings);
  }

  function saveSettings(settings) {
    cacheSettings = normalizeSettings(clone(settings));
    writeLocal(SETTINGS_KEY, cacheSettings);
    schedulePush();
    emit("constellation:settings-updated", { settings: clone(cacheSettings), source: "local-save" });
  }

  function getTeam() {
    return clone(cacheTeam);
  }

  function saveTeam(team) {
    cacheTeam = normalizeTeam(clone(team));
    writeLocal(TEAM_KEY, cacheTeam);
    schedulePush();
    emit("constellation:team-updated", { team: clone(cacheTeam), source: "local-save" });
  }

  function addActivity(message, type) {
    const team = normalizeTeam(cacheTeam);
    team.activity.unshift({
      id: uid(),
      at: new Date().toISOString(),
      type: type || "event",
      message: typeof message === "string" ? message : "Activity event"
    });
    team.activity = team.activity.slice(0, 80);
    saveTeam(team);
    return team.activity[0];
  }

  function getSessionProviderKeys() {
    const raw = globalThis.sessionStorage.getItem(SESSION_KEYS);
    if (!raw) return { openai: "", anthropic: "" };
    try {
      const parsed = JSON.parse(raw);
      return {
        openai: typeof parsed?.openai === "string" ? parsed.openai : "",
        anthropic: typeof parsed?.anthropic === "string" ? parsed.anthropic : ""
      };
    } catch {
      return { openai: "", anthropic: "" };
    }
  }

  function saveSessionProviderKeys(keys) {
    const payload = {
      openai: typeof keys?.openai === "string" ? keys.openai : "",
      anthropic: typeof keys?.anthropic === "string" ? keys.anthropic : ""
    };
    globalThis.sessionStorage.setItem(SESSION_KEYS, JSON.stringify(payload));
  }

  function getAuthState() {
    return clone(authState);
  }

  async function register(payload) {
    const result = await apiJson("/api/auth/register", {
      method: "POST",
      body: payload
    });
    if (!result.ok) throw new Error(result.error || "Registration failed.");
    authState = normalizeAuthState({ authenticated: true, user: result.user });
    writeLocal(AUTH_KEY, authState);
    emit("constellation:auth-updated", { auth: clone(authState) });
    await pushWorkspaceNow();
    return clone(authState);
  }

  async function login(payload) {
    const result = await apiJson("/api/auth/login", {
      method: "POST",
      body: payload
    });
    if (!result.ok) throw new Error(result.error || "Login failed.");
    authState = normalizeAuthState({ authenticated: true, user: result.user });
    writeLocal(AUTH_KEY, authState);
    emit("constellation:auth-updated", { auth: clone(authState) });
    await pullWorkspaceNow();
    return clone(authState);
  }

  async function logout() {
    await apiJson("/api/auth/logout", { method: "POST", body: {} });
    authState = normalizeAuthState({ authenticated: false, user: null });
    writeLocal(AUTH_KEY, authState);
    emit("constellation:auth-updated", { auth: clone(authState) });
  }

  async function refreshAuth() {
    const result = await apiJson("/api/auth/me", { method: "GET" });
    if (!result.ok || !result.authenticated) {
      authState = normalizeAuthState({ authenticated: false, user: null });
      writeLocal(AUTH_KEY, authState);
      emit("constellation:auth-updated", { auth: clone(authState) });
      return clone(authState);
    }
    authState = normalizeAuthState({ authenticated: true, user: result.user });
    writeLocal(AUTH_KEY, authState);
    emit("constellation:auth-updated", { auth: clone(authState) });
    return clone(authState);
  }

  async function pullWorkspaceNow() {
    if (!authState.authenticated) return null;
    const result = await apiJson("/api/workspace/bootstrap", { method: "GET" });
    if (!result.ok) return null;
    cacheData = normalizeData(result.data);
    cacheSettings = normalizeSettings(result.settings);
    cacheTeam = normalizeTeam(result.team);
    writeLocal(STORAGE_KEY, cacheData);
    writeLocal(SETTINGS_KEY, cacheSettings);
    writeLocal(TEAM_KEY, cacheTeam);
    emit("constellation:data-updated", { data: clone(cacheData), source: "remote-pull" });
    emit("constellation:settings-updated", { settings: clone(cacheSettings), source: "remote-pull" });
    emit("constellation:team-updated", { team: clone(cacheTeam), source: "remote-pull" });
    return true;
  }

  async function pushWorkspaceNow() {
    if (!authState.authenticated) return false;
    if (pushing) {
      queued = true;
      return false;
    }
    pushing = true;
    const result = await apiJson("/api/workspace/bootstrap", {
      method: "PUT",
      body: {
        data: cacheData,
        settings: cacheSettings,
        team: cacheTeam
      }
    });
    pushing = false;
    if (queued) {
      queued = false;
      schedulePush(0);
    }
    return Boolean(result.ok);
  }

  async function syncNow() {
    await refreshAuth();
    if (!authState.authenticated) return { ok: false, reason: "not-authenticated" };
    await pullWorkspaceNow();
    return { ok: true };
  }

  function schedulePush(delayMs) {
    if (!authState.authenticated) return;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushWorkspaceNow().catch(() => null);
    }, typeof delayMs === "number" ? delayMs : 500);
  }

  async function initAuthSync() {
    try {
      await refreshAuth();
      if (authState.authenticated) await pullWorkspaceNow();
    } catch {
      return;
    }
  }

  function formatRelative(isoDate) {
    const date = new Date(isoDate);
    const diffHours = Math.round((Date.now() - date.getTime()) / (1000 * 60 * 60));
    if (diffHours < 1) return "just now";
    if (diffHours < 24) return `${diffHours}h ago`;
    return `${Math.round(diffHours / 24)}d ago`;
  }

  function normalizeProvider(provider) {
    return provider === "chatgpt" ? "ChatGPT" : provider === "claude" ? "Claude" : "Both";
  }

  function generateThreadBrief(thread) {
    const sources = thread.sources.length
      ? thread.sources.map((source) => `- ${source.type.toUpperCase()}: ${source.title}`).join("\n")
      : "- No sources yet";
    const notes = thread.notes?.trim() ? thread.notes.trim() : "No notes yet.";

    return [
      `Title: ${thread.title}`,
      `Provider: ${normalizeProvider(thread.provider)}`,
      `Folder: ${thread.folder}`,
      `Status: ${thread.status}`,
      `Tags: ${thread.tags.join(", ") || "none"}`,
      "",
      "Summary:",
      thread.summary,
      "",
      "Sources:",
      sources,
      "",
      "Working notes:",
      notes,
      "",
      "Please continue this thread with actionable next steps and highlight unknowns."
    ].join("\n");
  }

  function readLocal(key, fallbackFactory, normalizer) {
    const raw = globalThis.localStorage.getItem(key);
    if (!raw) {
      const seeded = normalizer(fallbackFactory());
      writeLocal(key, seeded);
      return seeded;
    }
    try {
      return normalizer(JSON.parse(raw));
    } catch {
      const seeded = normalizer(fallbackFactory());
      writeLocal(key, seeded);
      return seeded;
    }
  }

  function writeLocal(key, value) {
    globalThis.localStorage.setItem(key, JSON.stringify(value));
  }

  function emit(name, detail) {
    globalThis.dispatchEvent(new CustomEvent(name, { detail }));
  }

  function clone(value) {
    if (typeof globalThis.structuredClone === "function") return globalThis.structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  }

  async function apiJson(path, options) {
    try {
      const response = await fetch(path, {
        method: options?.method || "GET",
        headers: {
          "Content-Type": "application/json"
        },
        credentials: "include",
        body: options?.body !== undefined ? JSON.stringify(options.body) : undefined
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) return { ok: false, error: payload?.error || `Request failed (${response.status})` };
      return { ok: true, ...payload };
    } catch {
      return { ok: false, error: "Network error." };
    }
  }

  globalThis.ConstellationStore = {
    STORAGE_KEY,
    SETTINGS_KEY,
    TEAM_KEY,
    SESSION_KEYS,
    AUTH_KEY,
    uid,
    getData,
    saveData,
    getSettings,
    saveSettings,
    getTeam,
    saveTeam,
    addActivity,
    getSessionProviderKeys,
    saveSessionProviderKeys,
    getAuthState,
    register,
    login,
    logout,
    refreshAuth,
    syncNow,
    pullWorkspaceNow,
    pushWorkspaceNow,
    formatRelative,
    normalizeProvider,
    generateThreadBrief
  };
})();
