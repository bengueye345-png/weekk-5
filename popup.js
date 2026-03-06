const sourceLang = document.getElementById("sourceLang");
const targetLang = document.getElementById("targetLang");
const manualText = document.getElementById("manualText");
const statusEl = document.getElementById("status");

document.addEventListener("DOMContentLoaded", async () => {
  const response = await chrome.runtime.sendMessage({ type: "GET_PREFS" });
  if (response?.ok) {
    sourceLang.value = response.prefs.sourceLang;
    targetLang.value = response.prefs.targetLang;
  }
});

sourceLang.addEventListener("change", savePrefs);
targetLang.addEventListener("change", savePrefs);

document.getElementById("translateSelection").addEventListener("click", async () => {
  await savePrefs();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => window.getSelection()?.toString() || ""
  });

  const text = (result || "").trim();
  if (!text) {
    setStatus("Highlight some text on the page first.");
    return;
  }

  const response = await chrome.runtime.sendMessage({
    type: "TRANSLATE_TEXT",
    payload: {
      text,
      sourceLang: sourceLang.value,
      targetLang: targetLang.value,
      scope: "selection"
    }
  });

  setStatus(response?.ok ? `Done${response.cached ? " (cache hit)" : ""}.` : response?.error || "Translation failed.");
});

document.getElementById("translatePage").addEventListener("click", async () => {
  await savePrefs();
  const response = await chrome.runtime.sendMessage({
    type: "TRANSLATE_ACTIVE_PAGE",
    payload: {
      sourceLang: sourceLang.value,
      targetLang: targetLang.value
    }
  });
  setStatus(response?.ok ? `Page translated${response.cached ? " (cache hit)" : ""}.` : response?.error || "Translation failed.");
});

document.getElementById("translateManual").addEventListener("click", async () => {
  await savePrefs();
  const text = manualText.value.trim();
  if (!text) {
    setStatus("Paste text into the box first.");
    return;
  }
  const response = await chrome.runtime.sendMessage({
    type: "TRANSLATE_TEXT",
    payload: {
      text,
      sourceLang: sourceLang.value,
      targetLang: targetLang.value,
      scope: "manual"
    }
  });
  setStatus(response?.ok ? `Text translated${response.cached ? " (cache hit)" : ""}.` : response?.error || "Translation failed.");
});

async function savePrefs() {
  await chrome.runtime.sendMessage({
    type: "SAVE_PREFS",
    payload: {
      sourceLang: sourceLang.value,
      targetLang: targetLang.value
    }
  });
}

function setStatus(message) {
  statusEl.textContent = message;
}
