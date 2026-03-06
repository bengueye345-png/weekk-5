const PANEL_ID = "wk5-panel";

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "SHOW_TRANSLATION") {
    showTranslationPanel(message.payload);
    sendResponse?.({ ok: true });
    return;
  }

  if (message?.type === "EXTRACT_VISIBLE_TEXT") {
    try {
      const text = extractVisibleText();
      sendResponse({ ok: true, text });
    } catch (error) {
      sendResponse({ ok: false, error: error.message });
    }
    return true;
  }
});

function extractVisibleText() {
  const forbidden = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "IFRAME", "SVG", "CANVAS"]);
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const value = node.nodeValue?.trim();
      const parent = node.parentElement;
      if (!value || !parent || forbidden.has(parent.tagName)) {
        return NodeFilter.FILTER_REJECT;
      }
      const style = window.getComputedStyle(parent);
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        Number(style.opacity) === 0 ||
        parent.closest(`#${PANEL_ID}`)
      ) {
        return NodeFilter.FILTER_REJECT;
      }
      const rect = parent.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    }
  });

  const chunks = [];
  while (walker.nextNode()) {
    chunks.push(walker.currentNode.nodeValue.trim());
    if (chunks.join(" ").length > 5000) break;
  }
  return chunks.join(" ").replace(/\s+/g, " ").slice(0, 5000);
}

function showTranslationPanel(payload) {
  const panel = ensurePanel();
  panel.querySelector("[data-role='meta']").textContent = `${payload.scope === "page" ? "Whole page" : "Selection"} • ${payload.sourceLang} → ${payload.targetLang}${payload.cached ? " • cache hit" : " • fresh"}`;
  panel.querySelector("[data-role='translated']").textContent = payload.translated;
  panel.querySelector("[data-role='source']").textContent = payload.source;
  panel.hidden = false;
}

function ensurePanel() {
  let panel = document.getElementById(PANEL_ID);
  if (panel) return panel;

  panel = document.createElement("section");
  panel.id = PANEL_ID;
  panel.hidden = true;
  Object.assign(panel.style, {
    position: "fixed",
    top: "12px",
    right: "12px",
    width: "380px",
    maxWidth: "calc(100vw - 24px)",
    maxHeight: "calc(100vh - 24px)",
    overflow: "auto",
    zIndex: "2147483647",
    background: "#ffffff",
    color: "#111827",
    border: "1px solid #d1d5db",
    borderRadius: "12px",
    boxShadow: "0 12px 30px rgba(0,0,0,0.18)",
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif"
  });

  panel.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid #e5e7eb;position:sticky;top:0;background:#fff;">
      <strong style="font-size:14px;">Week5 Translator</strong>
      <div style="display:flex;gap:8px;">
        <button data-action="toggle-source" style="border:1px solid #d1d5db;background:#fff;border-radius:8px;padding:6px 8px;cursor:pointer;">Toggle source</button>
        <button data-action="close" style="border:1px solid #d1d5db;background:#fff;border-radius:8px;padding:6px 8px;cursor:pointer;">Close</button>
      </div>
    </div>
    <div style="padding:14px;display:grid;gap:12px;">
      <div data-role="meta" style="font-size:12px;color:#4b5563;"></div>
      <div>
        <div style="font-size:12px;font-weight:700;margin-bottom:4px;color:#374151;">Translated</div>
        <div data-role="translated" style="font-size:14px;line-height:1.5;white-space:pre-wrap;word-break:break-word;"></div>
      </div>
      <div data-role="source-wrap" style="display:none;">
        <div style="font-size:12px;font-weight:700;margin-bottom:4px;color:#374151;">Original</div>
        <div data-role="source" style="font-size:13px;line-height:1.5;color:#4b5563;white-space:pre-wrap;word-break:break-word;"></div>
      </div>
    </div>
  `;

  panel.addEventListener("click", (event) => {
    const action = event.target?.dataset?.action;
    if (action === "close") {
      panel.hidden = true;
    }
    if (action === "toggle-source") {
      const wrap = panel.querySelector("[data-role='source-wrap']");
      wrap.style.display = wrap.style.display === "none" ? "block" : "none";
    }
  });

  document.documentElement.appendChild(panel);
  return panel;
}
