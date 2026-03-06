const sourceLang = document.getElementById("sourceLang");
const targetLang = document.getElementById("targetLang");
const mode = document.getElementById("mode");
const apiEndpoint = document.getElementById("apiEndpoint");
const apiKey = document.getElementById("apiKey");
const statusEl = document.getElementById("status");

document.addEventListener("DOMContentLoaded", async () => {
  const response = await chrome.runtime.sendMessage({ type: "GET_PREFS" });
  if (!response?.ok) return;
  const prefs = response.prefs;
  sourceLang.value = prefs.sourceLang;
  targetLang.value = prefs.targetLang;
  mode.value = prefs.mode;
  apiEndpoint.value = prefs.apiEndpoint || "";
  apiKey.value = prefs.apiKey || "";
});

document.getElementById("saveBtn").addEventListener("click", async () => {
  const response = await chrome.runtime.sendMessage({
    type: "SAVE_PREFS",
    payload: {
      sourceLang: sourceLang.value,
      targetLang: targetLang.value,
      mode: mode.value,
      apiEndpoint: apiEndpoint.value.trim(),
      apiKey: apiKey.value.trim()
    }
  });

  statusEl.textContent = response?.ok ? "Saved." : response?.error || "Could not save options.";
});
