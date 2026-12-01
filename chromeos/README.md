# AX Browser for Chromebook

The Chromebook edition of AX Browser, by **DZA Devs**. ChromeOS can't run desktop browsers like the Windows app, so this version is a **Chrome extension**: it adds AX to the Chrome you already have.

## What you get
- **A better new tab page** — the AX axis, search box, quick links, "Jump back in", a notes pad, a calculator, and a Search / Ask AI / Agent switch (press Tab).
- **AX Search** — type `ax` then Space in the address bar to search with it. Instant calculator, `!bangs` (`!yt`, `!gh`, `!w`…), Wikipedia card, and "Summarize with AI".
- **AI side panel** — click the AX button in the toolbar. Chat with **Claude on a Pro/Max plan (no API key — it opens claude.ai with your question filled in)** or any provider with an API key: Claude API, OpenAI, Gemini, OpenRouter, Groq, Mistral, DeepSeek, xAI, Together, Perplexity, Ollama, LM Studio, or any OpenAI-compatible URL.
- **Right-click AI** — select text and choose *Ask…*, *Explain*, *Summarize*, *Translate* or *Define*. On a page: *Ask about this page*, *Summarize this page*.
- **AX Agent** — the **Agent** tab lets the assistant see the page (screenshot + numbered buttons and fields) and click, type, scroll and switch tabs for you. It asks before risky steps, never types passwords, and stops when you press **Stop** (or Esc on the page).
- **Ad and tracker blocking**, and themes (Dusk, Chalk, Graphite, Moss, Rosewood, Midnight) with any accent color.

## Install on a Chromebook
You need ChromeOS with Chrome **124 or newer** (it updates itself).

**From a release zip (easiest)**
1. On the Chromebook, open this repo's **Releases** page and download `ax-browser-chromeos-<version>.zip`.
2. Open the **Files** app, right-click the zip, choose **Extract all**.
3. In Chrome, go to `chrome://extensions`, turn on **Developer mode** (top right), click **Load unpacked**, and pick the extracted folder.
4. Pin the AX button (puzzle-piece menu → pin). Open a new tab to see the new page.

**From the source folder**: download the repository as a ZIP from GitHub (Code → Download ZIP), extract it, and load the `chromeos` folder the same way.

**Set up the assistant**: click the AX button → *Set up AI*, or open the extension's options. Pick **Claude subscription** (no key) or paste an API key. Every other assistant needs its own key.

> **School or work Chromebooks** often block *Developer mode* and unlisted extensions. If "Load unpacked" is greyed out, an administrator has to allow it — there's nothing AX can do about that.

## Good to know
- **It's an extension, not a separate browser.** It uses your Chromebook's Chrome, so bookmarks, passwords, sync and extensions all keep working. Things that need to *be* the browser (custom tab strip, side tabs, private-window features) belong to the desktop app.
- **The agent needs an API key.** Claude on a subscription chats on claude.ai, which AX can't drive. A Claude API key works well, and your chat can stay on the subscription.
- **Chrome shows a "debugging this browser" bar while the agent works.** That's how it clicks and types for you. If a policy blocks the debugger, it falls back to simpler page events.
- **API keys are stored in this Chrome profile, unencrypted** (ChromeOS extensions have no secure storage). Don't use AX on a shared account.
- **Ollama / LM Studio** must allow the extension origin (for Ollama: `OLLAMA_ORIGINS=chrome-extension://*`).
- **The agent can't touch `chrome://` pages, the Web Store, or this extension's own pages.**
- No auto-update when loaded unpacked. Download the new zip and click the reload icon on `chrome://extensions`. (Publishing to the Chrome Web Store would make updates automatic.)

## Developing
```bash
node chromeos/tools/sync.cjs        # regenerate shared code from the desktop app (src/)
npm run test:chromeos               # unit tests (from the repo root)
node chromeos/test/run-e2e.cjs      # end-to-end in real Chromium (needs: npx playwright install chromium)
```
`lib/ai.js`, `lib/search.js`, `lib/presets.js`, the themes, icons and styles are **generated** from the desktop app by `tools/sync.cjs` — edit the originals in `src/`, then re-run it. `lib/bridge.js` gives the shared page code the same `window.ax` API the desktop app has, so the new tab, search and settings UI are shared too.

## Layout
```
manifest.json        extension definition (Manifest V3)
background.js        right-click menus, omnibox keyword, ad-block rules, shortcuts
lib/                 ai · agent · search · store · bridge (some generated)
pages/               newtab · search · sidepanel · options
assets/ icons/ rules/
```
