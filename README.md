# AX Browser

A fast, customizable desktop browser for Windows with a built-in AI sidebar. Made by **DZA Devs**.

AX Browser is built on Chromium (through Electron), so every site that works in Chrome works here. On top of that it adds its own search engine, an AI assistant that can use the provider you choose, and a lot of room to make the browser look and behave the way you want.

## What you get

**First run**
- A three-step welcome: pick your search engine (AX Search is the recommended default), pick your AI assistant, pick a look.

**Search**
- **AX Search**, built in: instant calculator (`12 * (3 + 4)`), Wikipedia knowledge card, `!bangs` (`!yt`, `!gh`, `!so`, `!w`, …), and a one-click "Summarize with AI" over the results.
- Also available: Google, DuckDuckGo, Bing, Brave, Startpage, Ecosia, Kagi, Qwant, Yahoo, Perplexity, plus any custom engine you add.

**AI**
- **Claude with a Pro or Max plan — no API key.** The sidebar hosts claude.ai; sign in once and your own plan covers it.
- **Any provider with an API key:** Claude API, OpenAI, Google Gemini, OpenRouter, Groq, Mistral, DeepSeek, xAI, Together, Perplexity, Ollama, LM Studio, or any OpenAI-compatible endpoint (custom base URL).
- **Sidebar chat** with streaming replies, Markdown and code blocks, saved chats, model picker, and an "include this page" switch so the assistant can read what you are reading.
- **Right-click AI:** select text and choose *Ask Claude* (or whichever assistant you use), or *Explain / Summarize / Translate / Define / Rewrite / Fix grammar*. With nothing selected, *Ask about this page* and *Summarize this page*.
- API keys are stored encrypted with your Windows account (DPAPI) and sent only to the provider you configured.

**Browser**
- Tabs on top or on the side, drag to reorder, pin, mute, duplicate, sleep inactive tabs, reopen closed tabs, session restore.
- Address bar with history, bookmark, open-tab and search suggestions. Command palette (`Ctrl+K`) for every action.
- Find in page, per-site zoom, reader view, force-dark for any page, picture-in-picture, screenshots, print / save as PDF, view source, dev tools.
- Bookmarks (bar + manager, import/export HTML), history, downloads manager with pause/resume.
- Private windows (nothing saved, separate in-memory session).
- Ad and tracker blocking, HTTPS-only mode, Do Not Track / Global Privacy Control, third-party cookie blocking, per-site permission prompts, clear-on-exit.
- Unpacked Chrome extension loading.

**Customization** (Settings → Appearance and more)
- 6 themes, any accent color, tab layout, density, corner roundness, interface size, interface font, animations, bookmarks bar, AI sidebar side and width.
- New tab page: greeting, clock, quick links, your own background image.
- Custom CSS for the browser UI and a separate stylesheet injected into every website.
- Export / import / reset settings.

## Run it

Requires Node.js 22+.

```bash
npm install
npm start
```

Run the tests:

```bash
npm test
```

## Build the Windows installer

On a Windows machine:

```bash
npm run dist
```

This produces `dist/AX-Browser-Setup-<version>.exe` (installer) and a portable `.exe`. You can also run the **Build Windows installer** GitHub Action (`.github/workflows/build-windows.yml`), which builds on a Windows runner and uploads the installer.

The installer registers AX Browser under *Settings → Apps → Default apps* so you can set it as your default browser.

## Project layout

```
src/main/       Electron main process
  main.js         app start-up, single instance, security hooks
  window.js       window, tabs, layout, AI entry points
  tab.js          one tab (a Chromium view) and its events
  commands.js     every browser action (shortcuts, menus, palette share these)
  contextmenu.js  right-click menu incl. "Ask AI"
  ai.js           provider-agnostic chat client (Anthropic / Gemini / OpenAI-compatible)
  search.js       AX Search backend
  blocker.js      ad/tracker blocking, HTTPS-only, DNT, cookie policy
  sessions.js     ax:// protocol, permissions, per-session setup
  ipc.js          the only bridge between the UI and the main process
src/renderer/
  shell/          browser chrome: tabs, address bar, sidebar, palette
  pages/          ax:// pages: newtab, search, settings, welcome, history, …
  assets/         theme engine, icons, shared styles, fonts
test/             unit tests (node:test)
```

## Good to know

- **Claude on a Pro or Max plan runs inside claude.ai, not through an API.** Anthropic does not allow third-party apps to sign in with consumer-plan credentials, so AX Browser does not try. The sidebar shows the real claude.ai site instead, which is why no key is needed. If you prefer a native chat panel, add an API key under *Claude API*.
- **AX Search is a meta-search, not a crawler.** It has no index of its own: it asks DuckDuckGo (with Mojeek as a fallback) for results, adds instant answers, and does not keep a record of your searches. If those sources are unreachable, the results page says so and links to other engines.
- **Streaming video with DRM (Netflix, Disney+, …)** needs Widevine, which standard Electron does not include. YouTube, Twitch and most other video work normally.
- **Extensions** use Electron's Chrome extension support, which covers common content-script and popup extensions but not every Chrome API. There is no Chrome Web Store integration.
- There is **no auto-update** and **no sync** yet.

## License

MIT © DZA Devs
