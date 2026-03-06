const CACHE_PREFIX = "cache:";
const CACHE_INDEX_KEY = "cache:index";
const CACHE_LIMIT = 200;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_PREFS = {
  sourceLang: "auto",
  targetLang: "fr",
  mode: "mock",
  apiKey: "",
  apiEndpoint: ""
};

chrome.runtime.onInstalled.addListener(async () => {
  chrome.contextMenus.create({
    id: "translate-selection",
    title: "Translate selection",
    contexts: ["selection"]
  });

  const existing = await chrome.storage.sync.get(DEFAULT_PREFS);
  await chrome.storage.sync.set({ ...DEFAULT_PREFS, ...existing });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "translate-selection" || !tab?.id) return;
  const text = (info.selectionText || "").trim();
  if (!text) return;

  const prefs = await getPrefs();
  const result = await getOrTranslate({
    url: tab.url || "",
    text,
    sourceLang: prefs.sourceLang,
    targetLang: prefs.targetLang
  });

  await chrome.tabs.sendMessage(tab.id, {
    type: "SHOW_TRANSLATION",
    payload: {
      source: text,
      translated: result.translated,
      sourceLang: prefs.sourceLang,
      targetLang: prefs.targetLang,
      cached: result.cached,
      scope: "selection"
    }
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "TRANSLATE_TEXT") {
    handleTranslateText(message.payload, sender)
      .then(sendResponse)
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "TRANSLATE_ACTIVE_PAGE") {
    handleTranslateActivePage(message.payload)
      .then(sendResponse)
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "GET_PREFS") {
    getPrefsWithSecrets()
      .then((prefs) => sendResponse({ ok: true, prefs }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "SAVE_PREFS") {
    savePrefs(message.payload)
      .then((prefs) => sendResponse({ ok: true, prefs }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
});

async function handleTranslateText(payload = {}, sender) {
  let tabId = sender?.tab?.id;
  let activeTabUrl = sender?.tab?.url || payload.url || "";
  if (!tabId) {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = activeTab?.id;
    activeTabUrl = activeTab?.url || activeTabUrl;
  }
  if (!tabId) throw new Error("No active tab found.");

  const prefs = await getPrefs();
  const text = (payload.text || "").trim();
  if (!text) throw new Error("No text provided.");

  const result = await getOrTranslate({
    url: activeTabUrl,
    text,
    sourceLang: payload.sourceLang || prefs.sourceLang,
    targetLang: payload.targetLang || prefs.targetLang
  });

  await chrome.tabs.sendMessage(tabId, {
    type: "SHOW_TRANSLATION",
    payload: {
      source: text,
      translated: result.translated,
      sourceLang: payload.sourceLang || prefs.sourceLang,
      targetLang: payload.targetLang || prefs.targetLang,
      cached: result.cached,
      scope: payload.scope || "selection"
    }
  });

  return { ok: true, ...result };
}

async function handleTranslateActivePage(payload = {}) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("No active tab available.");

  const prefs = await getPrefs();
  const extraction = await chrome.tabs.sendMessage(tab.id, {
    type: "EXTRACT_VISIBLE_TEXT"
  });

  if (!extraction?.ok) {
    throw new Error(extraction?.error || "Could not read page text.");
  }

  const text = extraction.text.trim();
  if (!text) throw new Error("No visible text found on this page.");

  const result = await getOrTranslate({
    url: tab.url || "",
    text,
    sourceLang: prefs.sourceLang,
    targetLang: prefs.targetLang
  });

  await chrome.tabs.sendMessage(tab.id, {
    type: "SHOW_TRANSLATION",
    payload: {
      source: text,
      translated: result.translated,
      sourceLang: prefs.sourceLang,
      targetLang: prefs.targetLang,
      cached: result.cached,
      scope: "page"
    }
  });

  return { ok: true, ...result, extractedLength: text.length };
}

async function getPrefs() {
  return chrome.storage.sync.get(DEFAULT_PREFS);
}

async function savePrefs(prefs = {}) {
  const next = { ...DEFAULT_PREFS, ...prefs };
  await chrome.storage.sync.set({
    sourceLang: next.sourceLang,
    targetLang: next.targetLang,
    mode: next.mode
  });

  await chrome.storage.local.set({
    apiKey: next.apiKey || "",
    apiEndpoint: next.apiEndpoint || ""
  });

  return getPrefsWithSecrets();
}

async function getPrefsWithSecrets() {
  const syncPrefs = await chrome.storage.sync.get(DEFAULT_PREFS);
  const localPrefs = await chrome.storage.local.get({ apiKey: "", apiEndpoint: "" });
  return { ...syncPrefs, ...localPrefs };
}

async function getOrTranslate({ url, text, sourceLang, targetLang }) {
  const hash = await sha256(text);
  const cacheKey = `${CACHE_PREFIX}${url}::${sourceLang}->${targetLang}::${hash}`;
  const fromCache = await readCache(cacheKey);
  if (fromCache) {
    return { translated: fromCache.translated, cached: true };
  }

  const prefs = await getPrefsWithSecrets();
  const translated = await translate(text, { sourceLang, targetLang, prefs });
  await writeCache(cacheKey, {
    translated,
    updatedAt: Date.now(),
    url,
    sourceLang,
    targetLang,
    hash
  });
  return { translated, cached: false };
}

async function translate(text, { sourceLang, targetLang, prefs }) {
  if (prefs.mode === "api" && prefs.apiEndpoint && prefs.apiKey) {
    return translateViaApi(text, { sourceLang, targetLang, prefs });
  }
  return mockTranslate(text, { sourceLang, targetLang });
}

function mockTranslate(text, { sourceLang, targetLang }) {
  const trimmed = text.replace(/\s+/g, " ").trim();
  const preview = trimmed.slice(0, 5000);
  return `[mock ${sourceLang}→${targetLang}] ${preview.split("").reverse().join("")}`;
}

async function translateViaApi(text, { sourceLang, targetLang, prefs }) {
  const response = await fetch(prefs.apiEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${prefs.apiKey}`
    },
    body: JSON.stringify({
      q: text,
      source: sourceLang,
      target: targetLang,
      format: "text"
    })
  });

  if (response.status === 429) {
    throw new Error("Translation API rate limit reached. Try again later.");
  }

  if (!response.ok) {
    throw new Error(`Translation API failed with status ${response.status}.`);
  }

  const data = await response.json();
  return data.translatedText || data.translation || JSON.stringify(data);
}

async function readCache(cacheKey) {
  const result = await chrome.storage.local.get(cacheKey);
  const entry = result[cacheKey];
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > CACHE_TTL_MS) {
    await chrome.storage.local.remove(cacheKey);
    await removeFromIndex(cacheKey);
    return null;
  }
  return entry;
}

async function writeCache(cacheKey, value) {
  await chrome.storage.local.set({ [cacheKey]: value });
  const current = await chrome.storage.local.get({ [CACHE_INDEX_KEY]: [] });
  const nextIndex = [
    { key: cacheKey, updatedAt: value.updatedAt },
    ...current[CACHE_INDEX_KEY].filter((entry) => entry.key !== cacheKey)
  ].sort((a, b) => b.updatedAt - a.updatedAt);

  const survivors = nextIndex.slice(0, CACHE_LIMIT);
  const evicted = nextIndex.slice(CACHE_LIMIT).map((entry) => entry.key);
  if (evicted.length) {
    await chrome.storage.local.remove(evicted);
  }

  await chrome.storage.local.set({ [CACHE_INDEX_KEY]: survivors });
}

async function removeFromIndex(cacheKey) {
  const current = await chrome.storage.local.get({ [CACHE_INDEX_KEY]: [] });
  const next = current[CACHE_INDEX_KEY].filter((entry) => entry.key !== cacheKey);
  await chrome.storage.local.set({ [CACHE_INDEX_KEY]: next });
}

async function sha256(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
