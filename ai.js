(function bootstrapAI() {
  const store = globalThis.ConstellationStore;

  function getSettings() {
    if (!store?.getSettings) {
      return {
        integrations: {
          mode: "proxy",
          proxyBaseUrl: ""
        }
      };
    }
    return store.getSettings();
  }

  function getProxyBaseUrl(settings) {
    const raw = settings?.integrations?.proxyBaseUrl || "";
    if (raw.trim()) return raw.trim().replace(/\/$/, "");
    if (globalThis.location?.protocol === "file:") return "http://localhost:8787";
    return "";
  }

  function shouldUseProxy(settings) {
    return (settings?.integrations?.mode || "proxy") === "proxy";
  }

  async function proxyRequest(path, payload) {
    const settings = getSettings();
    const baseUrl = getProxyBaseUrl(settings);
    const url = `${baseUrl}${path}`;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorBody = await safeJson(response);
      throw new Error(errorBody?.error || `Proxy request failed (${response.status})`);
    }

    return response.json();
  }

  async function callOpenAI({ apiKey, model, input }) {
    const settings = getSettings();
    if (shouldUseProxy(settings)) {
      const payload = await proxyRequest("/api/openai/generate", { apiKey, model, input });
      return typeof payload?.text === "string" ? payload.text : "No text returned.";
    }

    return directOpenAI({ apiKey, model, input });
  }

  async function directOpenAI({ apiKey, model, input }) {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        input
      })
    });

    if (!response.ok) {
      const errorBody = await safeJson(response);
      throw new Error(errorBody?.error?.message || `OpenAI request failed (${response.status})`);
    }

    const data = await response.json();
    return extractOpenAIText(data);
  }

  async function callAnthropic({ apiKey, model, input }) {
    const settings = getSettings();
    if (shouldUseProxy(settings)) {
      const payload = await proxyRequest("/api/anthropic/generate", { apiKey, model, input });
      return typeof payload?.text === "string" ? payload.text : "No text returned.";
    }

    return directAnthropic({ apiKey, model, input });
  }

  async function directAnthropic({ apiKey, model, input }) {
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

    if (!response.ok) {
      const errorBody = await safeJson(response);
      throw new Error(errorBody?.error?.message || `Anthropic request failed (${response.status})`);
    }

    const data = await response.json();
    return extractAnthropicText(data);
  }

  function extractOpenAIText(data) {
    if (typeof data?.output_text === "string" && data.output_text.trim()) {
      return data.output_text.trim();
    }

    const pieces = [];
    const output = Array.isArray(data?.output) ? data.output : [];
    output.forEach((item) => {
      const content = Array.isArray(item?.content) ? item.content : [];
      content.forEach((part) => {
        if (part?.type === "output_text" && typeof part?.text === "string") pieces.push(part.text);
        if (part?.type === "text" && typeof part?.text === "string") pieces.push(part.text);
      });
    });

    return pieces.join("\n").trim() || "No text returned by OpenAI.";
  }

  function extractAnthropicText(data) {
    const chunks = [];
    const content = Array.isArray(data?.content) ? data.content : [];
    content.forEach((part) => {
      if (part?.type === "text" && typeof part?.text === "string") chunks.push(part.text);
    });
    return chunks.join("\n").trim() || "No text returned by Anthropic.";
  }

  async function safeJson(response) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  async function testProviderConnection({ provider, apiKey, model }) {
    const settings = getSettings();
    if (shouldUseProxy(settings)) {
      if (provider === "openai") {
        const payload = await proxyRequest("/api/openai/test", { apiKey, model });
        return Boolean(payload?.ok);
      }
      if (provider === "anthropic") {
        const payload = await proxyRequest("/api/anthropic/test", { apiKey, model });
        return Boolean(payload?.ok);
      }
    }

    const prompt = "Return exactly this word and nothing else: READY.";
    if (provider === "openai") {
      const text = await directOpenAI({ apiKey, model, input: prompt });
      return text.toUpperCase().includes("READY");
    }
    if (provider === "anthropic") {
      const text = await directAnthropic({ apiKey, model, input: prompt });
      return text.toUpperCase().includes("READY");
    }
    throw new Error("Unsupported provider.");
  }

  async function generateThreadDraft({ provider, apiKey, model, threadBrief }) {
    const prompt = [
      "You are an execution copilot for an AI ops dashboard.",
      "Generate the next best response for this thread.",
      "Use concise sections:",
      "1) Decisions",
      "2) Next actions",
      "3) Risks",
      "4) Missing info questions",
      "",
      threadBrief
    ].join("\n");

    if (provider === "openai") return callOpenAI({ apiKey, model, input: prompt });
    if (provider === "anthropic") return callAnthropic({ apiKey, model, input: prompt });
    throw new Error("Unsupported provider.");
  }

  async function checkProxyHealth() {
    const settings = getSettings();
    const baseUrl = getProxyBaseUrl(settings);
    const url = `${baseUrl}/api/health`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Proxy health failed (${response.status})`);
    const payload = await response.json();
    return Boolean(payload?.ok);
  }

  globalThis.ConstellationAI = {
    callOpenAI,
    callAnthropic,
    testProviderConnection,
    generateThreadDraft,
    checkProxyHealth
  };
})();
