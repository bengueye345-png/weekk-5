# Week5 Translator Chrome Extension (Manifest V3)

A Chrome extension for the Week 5 challenge that reads visible text from the current page, translates either a highlighted selection or the full visible page, shows the result in a non-blocking overlay, and caches translations to avoid repeated work.

## What this MVP includes

- Translate highlighted text from the right-click context menu
- Translate selected text from the popup
- Translate the visible page from the popup toolbar action
- Floating overlay injected by the content script
- Options page for default source/target language and translation mode
- `chrome.storage.sync` for small user preferences
- `chrome.storage.local` for translation cache and local API settings
- Cache TTL plus a size cap with simple LRU-style eviction
- Mock translation mode by default so it works without an API key

## Install / run

1. Unzip the folder if needed.
2. Open Chrome and go to `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the `week5-translator-extension` folder.
6. Open any webpage.
7. Highlight text, right-click, and choose **Translate selection**.
8. Or click the extension icon and use **Translate selection** / **Translate page**.

## Architecture

- `manifest.json`
  - Declares MV3 permissions, content script, popup, options page, and service worker.
- `background.js`
  - Creates the context menu.
  - Handles messages from popup/content script.
  - Computes cache keys.
  - Chooses cache hit vs. translation path.
  - Stores cached translations.
- `content.js`
  - Extracts visible text from the active page.
  - Injects a floating overlay to display results.
- `popup.html` / `popup.js`
  - Quick controls for translating selection, translating the page, and setting languages.
- `options.html` / `options.js`
  - Persistent settings for defaults and optional API configuration.

## Storage decision and why

### Final choice

- **Preferences** → `chrome.storage.sync`
- **Translation cache + API settings** → `chrome.storage.local`

### Why this is the best fit for this MVP

`chrome.storage.sync` is ideal for a few small settings like default source language, target language, and translator mode. Those values are tiny and benefit from syncing across Chrome profiles/devices.

`chrome.storage.local` is better for cached translations because cache entries can grow quickly when pages contain long visible text. Local storage is also fast and avoids sync quotas. This extension only stores what it needs for translation reuse.

### Why not IndexedDB here?

IndexedDB would be the better next step if you expect:

- much larger page-level caches,
- structured per-site history,
- offline-heavy usage,
- or diff-aware section translation.

For the MVP, `chrome.storage.local` keeps the implementation simpler while still supporting a practical cache.

## Expected data sizes and quota notes

- Synced preferences: a few bytes to a few KB total.
- Cached translation entry:
  - key = URL + language pair + SHA-256 hash of text
  - value = translated text + metadata (`updatedAt`, `url`, langs, hash)
- Practical cache size in this build:
  - capped to **200 entries**
  - TTL = **7 days**

This keeps the extension within normal local storage usage for an MVP. For extremely large page archives, move the cache to IndexedDB.

## Caching strategy

### Cache key

`cache:${url}::${sourceLang}->${targetLang}::${sha256(text)}`

### Cache hit logic

1. Build key from page URL, language pair, and text hash.
2. Check `chrome.storage.local`.
3. If entry exists and is within TTL, return cached translation.
4. Otherwise translate and store a new entry.

### Detecting page changes

The extension hashes the actual visible text. If the page text changes, the SHA-256 changes, so the cache key changes too. That avoids reusing stale translations for updated content.

### Eviction policy

- Hard cap of 200 cache entries
- Oldest entries are removed when the cap is exceeded
- Entries older than 7 days are treated as expired and removed on read

## Mock mode vs API mode

### Default: mock mode

The extension works immediately with no API key. The mock translator reverses the text and adds a marker like:

`[mock auto→fr] ...`

That proves the flow, messaging, cache behavior, and UI.

### Optional API mode

You can switch to **API mode** in the Options page.

Important rules already handled in the design:

- Never hard-code the API key in source files.
- Store the key locally through the Options page.
- Keep secrets out of Git and zip submissions.
- Surface a clear error on `429` rate-limit responses.

You will need to connect the service worker to a translation API endpoint that accepts a JSON payload.

## Privacy / guardrails

- No browsing data is collected beyond text needed for translation.
- No key is committed to source control.
- Only visible page text is extracted.
- Cache is local to the extension storage.

## Suggested demo steps

1. Load the unpacked extension.
2. Open a webpage with visible text.
3. Highlight one sentence.
4. Right-click and choose **Translate selection**.
5. Show the overlay appearing.
6. Open the popup and click **Translate page**.
7. Open the Options page and change the target language.
8. Repeat a translation to show a cache hit.

## Bonus-ready extensions you can add later

- IndexedDB cache for larger structured data
- Per-site target language defaults
- Section-level diff-aware hashing
- Side panel UI
- `_locales/` for extension i18n
- keyboard shortcuts and improved focus management

## Submission notes

This package includes the working extension code and README. I did **not** generate a demo video/GIF in this environment, so you should record a short screen capture separately if your supervisor requires one.
