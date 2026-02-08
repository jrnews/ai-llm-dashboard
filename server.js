const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { URL } = require("node:url");
const AdmZip = require("adm-zip");

const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || 8787);
const ROOT = __dirname;
const DATA_DIR = path.resolve(ROOT, process.env.DATA_DIR || "data");
const DB_FILE = path.join(DATA_DIR, "app-db.json");
const AUTH_COOKIE = "constellation_auth";
const AUTH_SECRET = process.env.AUTH_SECRET || "change-me-for-production-secret";
const COOKIE_SECURE = process.env.COOKIE_SECURE === "true" || process.env.NODE_ENV === "production";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon"
};

ensureDb();

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || `${HOST}:${PORT}`}`);
    const route = parsedUrl.pathname;

    if (route === "/api/health" && req.method === "GET") {
      return sendJson(res, 200, { ok: true, service: "constellation-proxy" });
    }

    if (route === "/api/auth/register" && req.method === "POST") {
      return handleRegister(req, res);
    }
    if (route === "/api/auth/login" && req.method === "POST") {
      return handleLogin(req, res);
    }
    if (route === "/api/auth/logout" && req.method === "POST") {
      clearAuthCookie(res);
      return sendJson(res, 200, { ok: true });
    }
    if (route === "/api/auth/me" && req.method === "GET") {
      const auth = requireAuth(req);
      if (!auth.ok) return sendJson(res, 200, { authenticated: false });
      return sendJson(res, 200, { authenticated: true, user: sanitizeUser(auth.user) });
    }

    if (route === "/api/workspace/bootstrap" && req.method === "GET") {
      const auth = requireAuth(req);
      if (!auth.ok) return sendJson(res, 401, { ok: false, error: "Not authenticated." });
      const workspace = auth.workspace;
      return sendJson(res, 200, {
        ok: true,
        workspace: { id: workspace.id, name: workspace.name, updatedAt: workspace.updatedAt },
        data: workspace.data,
        settings: workspace.settings,
        team: workspace.team
      });
    }

    if (route === "/api/workspace/bootstrap" && req.method === "PUT") {
      const auth = requireAuth(req);
      if (!auth.ok) return sendJson(res, 401, { ok: false, error: "Not authenticated." });
      const body = await parseJson(req);
      const db = readDb();
      const workspace = db.workspaces.find((item) => item.id === auth.user.workspaceId);
      if (!workspace) return sendJson(res, 404, { ok: false, error: "Workspace not found." });

      workspace.data = normalizeData(body.data);
      workspace.settings = normalizeSettings(body.settings);
      workspace.team = normalizeTeam(body.team, workspace.name, auth.user);
      workspace.updatedAt = new Date().toISOString();
      writeDb(db);
      return sendJson(res, 200, { ok: true, updatedAt: workspace.updatedAt });
    }

    if (route === "/api/openai/test" && req.method === "POST") {
      const body = await parseJson(req);
      const text = await callOpenAI({
        apiKey: body.apiKey || process.env.OPENAI_API_KEY,
        model: body.model || process.env.OPENAI_MODEL || "gpt-4.1-mini",
        input: "Return exactly this word and nothing else: READY."
      });
      return sendJson(res, 200, { ok: String(text).toUpperCase().includes("READY"), text });
    }

    if (route === "/api/anthropic/test" && req.method === "POST") {
      const body = await parseJson(req);
      const text = await callAnthropic({
        apiKey: body.apiKey || process.env.ANTHROPIC_API_KEY,
        model: body.model || process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-latest",
        input: "Return exactly this word and nothing else: READY."
      });
      return sendJson(res, 200, { ok: String(text).toUpperCase().includes("READY"), text });
    }

    if (route === "/api/openai/generate" && req.method === "POST") {
      const body = await parseJson(req);
      const text = await callOpenAI({
        apiKey: body.apiKey || process.env.OPENAI_API_KEY,
        model: body.model || process.env.OPENAI_MODEL || "gpt-4.1-mini",
        input: body.input
      });
      return sendJson(res, 200, { ok: true, text });
    }

    if (route === "/api/anthropic/generate" && req.method === "POST") {
      const body = await parseJson(req);
      const text = await callAnthropic({
        apiKey: body.apiKey || process.env.ANTHROPIC_API_KEY,
        model: body.model || process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-latest",
        input: body.input
      });
      return sendJson(res, 200, { ok: true, text });
    }

    if (route === "/api/import/parse" && req.method === "POST") {
      const body = await parseJson(req);
      const result = parseImportPayload(body);
      return sendJson(res, 200, { ok: true, ...result });
    }

    if (req.method === "GET" || req.method === "HEAD") {
      return serveStatic(req, res, route);
    }

    return sendJson(res, 404, { ok: false, error: "Route not found." });
  } catch (error) {
    return sendJson(res, 500, { ok: false, error: normalizeError(error) });
  }
});

server.listen(PORT, HOST, () => {
  process.stdout.write(`Constellation server running at http://${HOST}:${PORT}\n`);
  process.stdout.write(`Data file: ${DB_FILE}\n`);
  if (AUTH_SECRET === "change-me-for-production-secret") {
    process.stdout.write("WARNING: AUTH_SECRET is using the default value. Set AUTH_SECRET in production.\n");
  }
});

async function handleRegister(req, res) {
  const body = await parseJson(req);
  const name = String(body?.name || "").trim() || "Owner";
  const email = String(body?.email || "").trim().toLowerCase();
  const password = String(body?.password || "");
  const workspaceName = String(body?.workspaceName || "").trim() || "Constellation Workspace";
  if (!email || !password) return sendJson(res, 400, { ok: false, error: "Email and password are required." });
  if (password.length < 8) return sendJson(res, 400, { ok: false, error: "Password must be at least 8 characters." });

  const db = readDb();
  if (db.users.some((user) => user.email === email)) {
    return sendJson(res, 409, { ok: false, error: "Email already registered." });
  }

  const workspace = createWorkspace(workspaceName, name, email);
  const user = {
    id: crypto.randomUUID(),
    workspaceId: workspace.id,
    name,
    email,
    role: "owner",
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString()
  };

  db.workspaces.push(workspace);
  db.users.push(user);
  writeDb(db);

  const token = signAuthToken({
    userId: user.id,
    workspaceId: workspace.id,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 30
  });
  setAuthCookie(res, token);

  return sendJson(res, 200, {
    ok: true,
    user: sanitizeUser(user),
    workspace: { id: workspace.id, name: workspace.name }
  });
}

async function handleLogin(req, res) {
  const body = await parseJson(req);
  const email = String(body?.email || "").trim().toLowerCase();
  const password = String(body?.password || "");
  if (!email || !password) return sendJson(res, 400, { ok: false, error: "Email and password are required." });

  const db = readDb();
  const user = db.users.find((item) => item.email === email);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return sendJson(res, 401, { ok: false, error: "Invalid credentials." });
  }

  const token = signAuthToken({
    userId: user.id,
    workspaceId: user.workspaceId,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 30
  });
  setAuthCookie(res, token);
  return sendJson(res, 200, { ok: true, user: sanitizeUser(user) });
}

function requireAuth(req) {
  const token = parseCookies(req.headers.cookie || "")[AUTH_COOKIE];
  if (!token) return { ok: false };
  const decoded = verifyAuthToken(token);
  if (!decoded || decoded.exp < Date.now()) return { ok: false };

  const db = readDb();
  const user = db.users.find((item) => item.id === decoded.userId && item.workspaceId === decoded.workspaceId);
  if (!user) return { ok: false };
  const workspace = db.workspaces.find((item) => item.id === user.workspaceId);
  if (!workspace) return { ok: false };
  return { ok: true, user, workspace };
}

function sanitizeUser(user) {
  return {
    id: user.id,
    workspaceId: user.workspaceId,
    name: user.name,
    email: user.email,
    role: user.role
  };
}

function setAuthCookie(res, token) {
  const secure = COOKIE_SECURE ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${AUTH_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure}`);
}

function clearAuthCookie(res) {
  const secure = COOKIE_SECURE ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${AUTH_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
}

function signAuthToken(payload) {
  const encoded = base64url(JSON.stringify(payload));
  const sig = crypto.createHmac("sha256", AUTH_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyAuthToken(token) {
  const [encoded, sig] = String(token || "").split(".");
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac("sha256", AUTH_SECRET).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;
  try {
    return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || "").split(":");
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64).toString("hex");
  const hashBuf = Buffer.from(hash, "hex");
  const candBuf = Buffer.from(candidate, "hex");
  if (hashBuf.length !== candBuf.length) return false;
  return crypto.timingSafeEqual(hashBuf, candBuf);
}

function base64url(input) {
  return Buffer.from(String(input)).toString("base64url");
}

function createWorkspace(name, ownerName, ownerEmail) {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    name,
    createdAt: now,
    updatedAt: now,
    data: normalizeData(createSeedData()),
    settings: normalizeSettings(createDefaultSettings()),
    team: normalizeTeam(
      {
        name,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Los_Angeles",
        members: [
          {
            id: crypto.randomUUID(),
            name: ownerName,
            email: ownerEmail,
            role: "Owner",
            status: "active"
          }
        ],
        activity: [{ id: crypto.randomUUID(), at: now, type: "system", message: "Workspace created." }]
      },
      name
    )
  };
}

function createSeedData() {
  return {
    threads: [],
    prompts: [],
    views: []
  };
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

function normalizeData(data) {
  const next = data && typeof data === "object" ? data : {};
  next.threads = Array.isArray(next.threads) ? next.threads : [];
  next.prompts = Array.isArray(next.prompts) ? next.prompts : [];
  next.views = Array.isArray(next.views) ? next.views : [];
  return next;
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
        model:
          typeof anthropic.model === "string" && anthropic.model
            ? anthropic.model
            : fallback.integrations.anthropic.model,
        connected: Boolean(anthropic.connected),
        lastCheckedAt: typeof anthropic.lastCheckedAt === "string" ? anthropic.lastCheckedAt : ""
      }
    }
  };
}

function normalizeTeam(team, fallbackName, fallbackUser) {
  const next = team && typeof team === "object" ? team : {};
  const baseName = typeof fallbackName === "string" && fallbackName ? fallbackName : "Constellation Workspace";
  const membersRaw = Array.isArray(next.members) ? next.members : [];
  const activityRaw = Array.isArray(next.activity) ? next.activity : [];
  const members = membersRaw.map((member) => ({
    id: typeof member.id === "string" && member.id ? member.id : crypto.randomUUID(),
    name: typeof member.name === "string" ? member.name : "Member",
    email: typeof member.email === "string" ? member.email : "",
    role: typeof member.role === "string" ? member.role : "Member",
    status: member.status === "invited" ? "invited" : "active"
  }));
  if (!members.length && fallbackUser) {
    members.push({
      id: crypto.randomUUID(),
      name: fallbackUser.name || "Owner",
      email: fallbackUser.email || "",
      role: "Owner",
      status: "active"
    });
  }

  return {
    name: typeof next.name === "string" && next.name.trim() ? next.name.trim() : baseName,
    timezone:
      typeof next.timezone === "string" && next.timezone
        ? next.timezone
        : Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Los_Angeles",
    members,
    activity: activityRaw
      .map((item) => ({
        id: typeof item.id === "string" && item.id ? item.id : crypto.randomUUID(),
        at: typeof item.at === "string" ? item.at : new Date().toISOString(),
        type: typeof item.type === "string" ? item.type : "event",
        message: typeof item.message === "string" ? item.message : "Activity event"
      }))
      .slice(0, 100)
  };
}

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    const empty = { users: [], workspaces: [] };
    fs.writeFileSync(DB_FILE, JSON.stringify(empty, null, 2), "utf8");
  }
}

function readDb() {
  ensureDb();
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    const users = Array.isArray(parsed.users) ? parsed.users : [];
    const workspaces = Array.isArray(parsed.workspaces) ? parsed.workspaces : [];
    return { users, workspaces };
  } catch {
    return { users: [], workspaces: [] };
  }
}

function writeDb(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf8");
}

async function callOpenAI({ apiKey, model, input }) {
  if (!apiKey) throw new Error("Missing OpenAI API key.");
  if (!input || typeof input !== "string") throw new Error("Missing input.");
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({ model, input })
  });
  const payload = await safeJson(response);
  if (!response.ok) throw new Error(payload?.error?.message || `OpenAI error (${response.status})`);
  if (typeof payload?.output_text === "string" && payload.output_text.trim()) return payload.output_text.trim();
  const chunks = [];
  const output = Array.isArray(payload?.output) ? payload.output : [];
  output.forEach((item) => {
    const content = Array.isArray(item?.content) ? item.content : [];
    content.forEach((part) => {
      if (part?.type === "output_text" && typeof part?.text === "string") chunks.push(part.text);
      if (part?.type === "text" && typeof part?.text === "string") chunks.push(part.text);
    });
  });
  return chunks.join("\n").trim() || "No text returned by OpenAI.";
}

async function callAnthropic({ apiKey, model, input }) {
  if (!apiKey) throw new Error("Missing Anthropic API key.");
  if (!input || typeof input !== "string") throw new Error("Missing input.");
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model,
      max_tokens: 900,
      temperature: 0.3,
      messages: [{ role: "user", content: input }]
    })
  });
  const payload = await safeJson(response);
  if (!response.ok) throw new Error(payload?.error?.message || `Anthropic error (${response.status})`);
  const chunks = [];
  const content = Array.isArray(payload?.content) ? payload.content : [];
  content.forEach((part) => {
    if (part?.type === "text" && typeof part?.text === "string") chunks.push(part.text);
  });
  return chunks.join("\n").trim() || "No text returned by Anthropic.";
}

function serveStatic(req, res, route) {
  const filePath = resolveStaticPath(route);
  if (!filePath) return sendText(res, 403, "Forbidden");
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) return sendText(res, 404, "Not found");
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME[ext] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": mime });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
}

function resolveStaticPath(route) {
  let target = route || "/";
  if (target === "/" || target === "") target = "index.html";
  else target = target.replace(/^\/+/, "");
  if (!path.extname(target) && !target.startsWith("api/")) target = `${target}.html`;
  const blockedPrefixes = ["api/", "data/", ".git/"];
  if (blockedPrefixes.some((prefix) => target.startsWith(prefix))) return null;
  const blockedFiles = ["server.js", "package.json", "package-lock.json", ".env"];
  if (blockedFiles.includes(target)) return null;
  const joined = path.join(ROOT, target);
  const normalized = path.normalize(joined);
  if (!normalized.startsWith(ROOT)) return null;
  return normalized;
}

function parseCookies(header) {
  return String(header || "")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .reduce((acc, pair) => {
      const idx = pair.indexOf("=");
      if (idx === -1) return acc;
      const key = pair.slice(0, idx).trim();
      const value = pair.slice(idx + 1).trim();
      acc[key] = decodeURIComponent(value);
      return acc;
    }, {});
}

function parseJson(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 80_000_000) {
        reject(new Error("Body too large."));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON body."));
      }
    });
    req.on("error", (error) => reject(error));
  });
}

async function safeJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function sendText(res, status, text) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(text);
}

function normalizeError(error) {
  if (!error) return "Unknown error.";
  return error instanceof Error ? error.message : String(error);
}

function parseImportPayload(body) {
  const fileName = typeof body?.fileName === "string" ? body.fileName : "";
  const providerHint = typeof body?.providerHint === "string" ? body.providerHint : "auto";
  const base64 = typeof body?.dataBase64 === "string" ? body.dataBase64 : "";
  if (!base64) throw new Error("Missing file payload.");
  if (!fileName) throw new Error("Missing file name.");
  const buffer = Buffer.from(base64, "base64");
  const documents = loadImportDocuments({ buffer, fileName });
  const parsed = extractThreadsFromDocuments({ documents, providerHint });
  return {
    threads: parsed.threads,
    meta: {
      fileName,
      providerHint,
      documentsRead: documents.length,
      conversationsParsed: parsed.threads.length,
      detectedProviders: parsed.detectedProviders,
      warnings: parsed.warnings
    }
  };
}

function loadImportDocuments({ buffer, fileName }) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".zip")) {
    const zip = new AdmZip(buffer);
    return zip
      .getEntries()
      .filter((entry) => !entry.isDirectory && /\.(json|jsonl)$/i.test(entry.entryName))
      .map((entry) => ({ name: entry.entryName, text: entry.getData().toString("utf8") }));
  }
  return [{ name: fileName, text: buffer.toString("utf8") }];
}

function extractThreadsFromDocuments({ documents, providerHint }) {
  const threads = [];
  const warnings = [];
  const detectedProviders = new Set();
  const dedupe = new Set();
  documents.forEach((doc) => {
    const payloads = parseDocumentPayloads(doc, warnings);
    payloads.forEach((payload) => {
      const discovered = discoverConversations(payload);
      discovered.forEach((item) => {
        const provider = resolveProvider(item, providerHint);
        if (provider) detectedProviders.add(provider);
        const thread = toThreadRecord(item, provider, doc.name);
        if (!thread) return;
        if (dedupe.has(thread.importKey)) return;
        dedupe.add(thread.importKey);
        threads.push(thread);
      });
    });
  });
  return { threads: threads.slice(0, 5000), warnings, detectedProviders: [...detectedProviders] };
}

function parseDocumentPayloads(doc, warnings) {
  const payloads = [];
  const name = doc.name.toLowerCase();
  if (name.endsWith(".jsonl")) {
    const lines = doc.text
      .split(/\r?\n/g)
      .map((line) => line.trim())
      .filter(Boolean);
    lines.forEach((line, index) => {
      try {
        payloads.push(JSON.parse(line));
      } catch {
        warnings.push(`Skipping invalid JSONL line ${index + 1} in ${doc.name}`);
      }
    });
    return payloads;
  }
  try {
    payloads.push(JSON.parse(doc.text));
  } catch {
    warnings.push(`Skipping non-JSON file ${doc.name}`);
  }
  return payloads;
}

function discoverConversations(payload) {
  if (Array.isArray(payload)) {
    if (payload.every((item) => looksLikeConversation(item))) return payload;
    return payload.flatMap((item) => discoverConversations(item));
  }
  if (!payload || typeof payload !== "object") return [];
  if (Array.isArray(payload.conversations)) return payload.conversations;
  if (Array.isArray(payload.chats)) return payload.chats;
  if (Array.isArray(payload.chat_sessions)) return payload.chat_sessions;
  if (Array.isArray(payload.items)) return payload.items.filter((item) => looksLikeConversation(item));
  if (looksLikeConversation(payload)) return [payload];
  return [];
}

function looksLikeConversation(item) {
  if (!item || typeof item !== "object") return false;
  if (typeof item.title === "string" || typeof item.name === "string") return true;
  if (item.mapping && typeof item.mapping === "object") return true;
  if (Array.isArray(item.messages) || Array.isArray(item.chat_messages) || Array.isArray(item.turns)) return true;
  return false;
}

function resolveProvider(conversation, providerHint) {
  if (providerHint === "chatgpt" || providerHint === "claude") return providerHint;
  if (conversation?.mapping && typeof conversation.mapping === "object") return "chatgpt";
  const modelText = String(
    conversation?.model || conversation?.model_slug || conversation?.model_name || conversation?.default_model || ""
  ).toLowerCase();
  if (modelText.includes("gpt")) return "chatgpt";
  if (modelText.includes("claude")) return "claude";
  const sourceText = JSON.stringify(conversation).toLowerCase();
  if (sourceText.includes("anthropic")) return "claude";
  if (sourceText.includes("openai")) return "chatgpt";
  return "chatgpt";
}

function toThreadRecord(conversation, provider, sourceName) {
  const id =
    safeString(conversation.id) ||
    safeString(conversation.uuid) ||
    safeString(conversation.conversation_id) ||
    safeString(conversation.chat_id) ||
    crypto.randomUUID();
  const title = safeString(conversation.title) || safeString(conversation.name) || "Imported Conversation";
  const messages = extractMessages(conversation);
  const summary = pickSummary(messages, conversation);
  const updatedAt = normalizeDate(
    conversation.update_time ||
      conversation.updated_at ||
      conversation.modified_at ||
      conversation.create_time ||
      conversation.created_at
  );
  const importKey = `${provider}:${id}`;
  return {
    id: crypto.randomUUID(),
    importKey,
    title: title.slice(0, 180),
    provider,
    status: "active",
    folder: "Imported",
    tags: ["imported", provider],
    summary,
    notes: `Imported from ${sourceName}.`,
    aiDraft: "",
    sources: [{ type: "file", title: sourceName }],
    priority: 3,
    updatedAt,
    importedAt: new Date().toISOString(),
    importedProvider: provider,
    messageCount: messages.length
  };
}

function extractMessages(conversation) {
  if (conversation?.mapping && typeof conversation.mapping === "object") {
    return extractChatGPTMappingMessages(conversation.mapping);
  }
  const candidates = [
    conversation.messages,
    conversation.chat_messages,
    conversation.turns,
    conversation.entries,
    conversation.history
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      const parsed = candidate
        .map((item) => ({ role: resolveRole(item), text: resolveMessageText(item) }))
        .filter((item) => item.text);
      if (parsed.length) return parsed;
    }
  }
  return [];
}

function extractChatGPTMappingMessages(mapping) {
  const nodes = Object.values(mapping || {})
    .map((node) => {
      const message = node?.message;
      if (!message) return null;
      const time = Number(message?.create_time || node?.create_time || 0);
      const role = message?.author?.role || message?.author?.name || "unknown";
      const text = resolveMessageText(message);
      if (!text) return null;
      return { time, role, text };
    })
    .filter(Boolean)
    .sort((a, b) => a.time - b.time);
  return nodes.map((node) => ({ role: node.role, text: node.text }));
}

function resolveRole(message) {
  return (
    safeString(message?.role) ||
    safeString(message?.author?.role) ||
    safeString(message?.sender) ||
    safeString(message?.type) ||
    "unknown"
  ).toLowerCase();
}

function resolveMessageText(message) {
  if (typeof message === "string") return message.trim();
  if (!message || typeof message !== "object") return "";
  const direct = [message.text, message.content, message.value, message.body, message.message, message.response];
  for (const value of direct) {
    const text = flattenText(value);
    if (text) return text;
  }
  const nested = [message?.content?.parts, message?.message?.content, message?.message?.parts, message?.data];
  for (const value of nested) {
    const text = flattenText(value);
    if (text) return text;
  }
  return "";
}

function flattenText(value) {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map((part) => flattenText(part)).filter(Boolean).join("\n").trim();
  if (value && typeof value === "object") {
    if (typeof value.text === "string") return value.text.trim();
    if (typeof value.value === "string") return value.value.trim();
    if (Array.isArray(value.parts)) return flattenText(value.parts);
    if (Array.isArray(value.content)) return flattenText(value.content);
  }
  return "";
}

function pickSummary(messages, conversation) {
  const firstUser = messages.find((item) => item.role.includes("user"))?.text || "";
  const firstAny = messages[0]?.text || "";
  const fallback = safeString(conversation.summary) || safeString(conversation.description) || "";
  return (firstUser || firstAny || fallback || "Imported conversation.").slice(0, 220);
}

function normalizeDate(value) {
  if (typeof value === "number") {
    const millis = value < 10_000_000_000 ? value * 1000 : value;
    return new Date(millis).toISOString();
  }
  if (typeof value === "string" && value.trim()) {
    const asNumber = Number(value);
    if (!Number.isNaN(asNumber) && value.trim().match(/^\d+(\.\d+)?$/)) return normalizeDate(asNumber);
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return new Date().toISOString();
}

function safeString(value) {
  return typeof value === "string" ? value.trim() : "";
}
