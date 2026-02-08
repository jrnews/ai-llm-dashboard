const store = window.ConstellationStore;

const dom = {
  accountStatus: document.getElementById("accountStatus"),
  refreshAuthBtn: document.getElementById("refreshAuthBtn"),
  pullRemoteBtn: document.getElementById("pullRemoteBtn"),
  pushRemoteBtn: document.getElementById("pushRemoteBtn"),
  logoutBtn: document.getElementById("logoutBtn"),
  registerForm: document.getElementById("registerForm"),
  loginForm: document.getElementById("loginForm")
};

bindEvents();
renderAuthState(store.getAuthState());

window.addEventListener("constellation:auth-updated", (event) => {
  renderAuthState(event.detail?.auth || store.getAuthState());
});

function bindEvents() {
  dom.refreshAuthBtn.addEventListener("click", async () => {
    setStatus("Refreshing auth...", "pending");
    await store.refreshAuth();
    renderAuthState(store.getAuthState());
  });

  dom.pullRemoteBtn.addEventListener("click", async () => {
    setStatus("Pulling team data...", "pending");
    const result = await store.syncNow();
    if (result.ok) setStatus("Pulled latest team data.", "ok");
    else setStatus("You must login first.", "fail");
  });

  dom.pushRemoteBtn.addEventListener("click", async () => {
    setStatus("Pushing local data...", "pending");
    const ok = await store.pushWorkspaceNow();
    setStatus(ok ? "Local data pushed to team workspace." : "Login required to push data.", ok ? "ok" : "fail");
  });

  dom.logoutBtn.addEventListener("click", async () => {
    await store.logout();
    setStatus("Logged out.", "ok");
    renderAuthState(store.getAuthState());
  });

  dom.registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(dom.registerForm).entries());
    try {
      setStatus("Creating account...", "pending");
      await store.register(payload);
      setStatus("Account created and synced.", "ok");
      renderAuthState(store.getAuthState());
      dom.registerForm.reset();
    } catch (error) {
      setStatus(normalizeError(error), "fail");
    }
  });

  dom.loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(dom.loginForm).entries());
    try {
      setStatus("Logging in...", "pending");
      await store.login(payload);
      setStatus("Logged in and workspace pulled.", "ok");
      renderAuthState(store.getAuthState());
      dom.loginForm.reset();
    } catch (error) {
      setStatus(normalizeError(error), "fail");
    }
  });
}

function renderAuthState(auth) {
  if (auth?.authenticated && auth.user) {
    dom.accountStatus.textContent = `Logged in as ${auth.user.name || auth.user.email} (${auth.user.email})`;
    dom.accountStatus.className = "integration-status ok";
    return;
  }
  dom.accountStatus.textContent = "Not logged in. Local-only mode.";
  dom.accountStatus.className = "integration-status";
}

function setStatus(message, tone) {
  dom.accountStatus.textContent = message;
  dom.accountStatus.className = `integration-status ${tone || ""}`.trim();
}

function normalizeError(error) {
  if (error instanceof Error) return error.message;
  return String(error || "Unknown error");
}
