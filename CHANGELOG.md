# Changelog

## 1.1.0

**Chromebook edition** (new, in `chromeos/`)
- A Chrome extension version of AX for ChromeOS: new tab page, AX Search, AI side panel (Claude with no key, or any API-key provider), right-click AI, the Agent, and ad blocking. Released as `ax-browser-chromeos-<version>.zip`.

**AX Agent — your AI can see and use the browser**
- New **Agent** tab in the AI sidebar. Describe a task and the agent looks at the page (a screenshot with numbered boxes on every button and field, plus a text list), then clicks, types, selects, scrolls, switches tabs and opens pages for you.
- Safety built in: it asks before risky steps (buying, sending, deleting…), never types passwords or card numbers, can't touch AX's own pages (settings, keys, history), shows a glowing border while it works, and stops instantly with **Esc**.
- Works with Claude (API key), OpenAI, Gemini, OpenRouter, xAI and any other provider that supports tool calls. Chat can stay on a Claude subscription while the agent uses an API key.
- Choose how often it asks, whether to send screenshots, and the step limit in Settings → AI assistant.

**Auto-update from GitHub**
- AX Browser checks GitHub Releases in the background, downloads updates, and installs them on restart. An **Update** button appears in the toolbar when one is ready.
- Portable copies check GitHub too and link to the new release.
- Settings → General: turn automatic checks, background download and beta versions on or off.

**Setup**
- Every assistant except Claude on a subscription now asks for its API key during setup (optional for local servers like Ollama). You choose an assistant or skip explicitly.

**New look**
- New **AX logo** — the wordmark from the new tab page — for the app icon, tabs and installer.
- Redesigned new tab page: soft glow, Aurora background option, richer quick links, "Jump back in", a notes pad, search suggestions in the box, a calculator, and a Search / Ask AI / Agent switch (Tab).

**More**
- Turn ad and tracker blocking off for a single site from the shield button; manage saved site decisions in Settings → Privacy.
- Calculator answers in the address bar (type `12*(3+4)`).
- "Have the agent do something here…" in the right-click menu and **Ctrl+Alt+A**.

**Fixes**
- Buttons marked hidden could still show as empty squares.
- Release notes now render cleanly.
- Friendly 404 page for unknown `ax://` addresses.
