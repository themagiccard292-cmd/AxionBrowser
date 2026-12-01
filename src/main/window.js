'use strict';
const { BaseWindow, WebContentsView, session, app, nativeTheme } = require('electron');
const path = require('path');
const ctx = require('./ctx');
const { Tab } = require('./tab');
const { resolveInput, isInternal } = require('./util');
const { PROMPTS } = require('./prompts');
const { COMMANDS, SHORTCUTS, normalizeKey } = require('./commands');

const PRELOAD = path.join(__dirname, 'preload.js');
const ICON = path.join(__dirname, '..', '..', 'build', 'icon.png');
const THEME_COLORS = { dusk: ['#1A1D31', '#E8EAF8'], chalk: ['#E6E9F2', '#191D33'], graphite: ['#1D1E21', '#E9E9EB'], moss: ['#17211C', '#E4EEE7'], rosewood: ['#271A20', '#F4E7EB'], oled: ['#000000', '#EDEDF2'] };
const CLAUDE_HOSTS = /(^|\.)(claude\.ai|claude\.com|anthropic\.com)$/;
const AUTH_HOSTS = /(^|\.)(accounts\.google\.com|appleid\.apple\.com|login\.microsoftonline\.com|login\.live\.com|github\.com)$/;

class AXWindow {
  static create(opts) { return new AXWindow(opts || {}); }
  static fromShell(wc) { for (const w of ctx.windows) if (w.shell.webContents === wc) return w; return null; }
  static fromWebContents(wc) { return AXWindow.fromShell(wc) || (Tab.byWc.get(wc.id) || {}).owner || null; }
  static last() { return [...ctx.windows].find(w => w.win.isFocused()) || [...ctx.windows].pop() || null; }

  constructor({ private: priv = false, urls = null, restore = false } = {}) {
    this.private = priv; this.tabs = []; this.activeId = null; this.closed = []; this.rects = { viewport: null, sidebarWeb: null };
    this.ready = false; this.htmlFs = false; this.scale = (ctx.s('appearance.uiScale') || 100) / 100; this.claude = null; this.claudeAttached = false;
    this.overlayWanted = false; this.overlayImg = null; this.titlebarHeight = 40; this.initial = { urls, restore }; this.hover = '';
    this.session = priv ? require('./sessions').privateSession() : session.defaultSession;
    const [bg, fg] = this.colors();
    const ws = ctx.s('window') || {};
    this.win = new BaseWindow({
      width: ws.width || 1360, height: ws.height || 860, minWidth: 720, minHeight: 480, show: false, backgroundColor: bg, title: 'AX Browser', icon: ICON,
      titleBarStyle: 'hidden', titleBarOverlay: { color: bg, symbolColor: fg, height: 40 }
    });
    if (ws.maximized && !priv) this.win.maximize();
    this.shell = new WebContentsView({ webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false } });
    this.win.contentView.addChildView(this.shell);
    const wc = this.shell.webContents;
    wc.setZoomFactor(this.scale);
    wc.on('will-navigate', e => e.preventDefault());
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('before-input-event', (e, i) => this.handleInput(e, i));
    wc.on('context-menu', (_e, p) => { if (p.isEditable) require('./commands').editMenu(this, p); });
    if (process.argv.includes('--dev')) wc.on('console-message', (...a) => { const d = a[0]; console.log('[shell]', d && d.message !== undefined ? d.message : a[2]); });
    wc.loadURL('ax://shell/index.html' + (priv ? '?private=1' : ''));

    this.win.on('resize', () => this.applyLayout());
    this.win.on('maximize', () => this.send('window:state', this.windowState()));
    this.win.on('unmaximize', () => this.send('window:state', this.windowState()));
    this.win.on('enter-full-screen', () => { this.send('window:state', this.windowState()); this.applyLayout(); });
    this.win.on('leave-full-screen', () => { this.send('window:state', this.windowState()); this.applyLayout(); });
    this.win.on('focus', () => { const a = this.active(); if (a && a.wc && !a.url.startsWith('ax://newtab')) { /* keep focus where the user left it */ } });
    this.win.on('close', () => this.onClose());
    this.win.on('closed', () => this.onClosed());
    ctx.windows.add(this);
  }

  colors() { const t = THEME_COLORS[ctx.s('appearance.theme')] || THEME_COLORS.dusk; return t; }
  updateChrome() {
    const [bg, fg] = this.colors();
    try { this.win.setBackgroundColor(bg); this.win.setTitleBarOverlay && this.win.setTitleBarOverlay({ color: bg, symbolColor: fg, height: Math.round(this.titlebarHeight * this.scale) }); } catch { /* not supported on this platform */ }
  }
  setUiScale(pct) { this.scale = pct / 100; this.shell.webContents.setZoomFactor(this.scale); this.updateChrome(); }
  applySettings() { const pct = ctx.s('appearance.uiScale') || 100; if (pct / 100 !== this.scale) this.setUiScale(pct); else this.updateChrome(); }
  setTitlebarHeight(h) { this.titlebarHeight = h; this.updateChrome(); }
  windowState() { return { maximized: this.win.isMaximized(), fullscreen: this.win.isFullScreen(), private: this.private }; }

  /* ---------- lifecycle ---------- */
  onShellReady() {
    if (this.ready) return; this.ready = true;
    const { urls, restore } = this.initial;
    if (urls && urls.length) urls.forEach((u, i) => this.newTab(u, { activate: i === urls.length - 1 }));
    else if (restore && !this.private && ctx.s('browsing.startup') === 'restore' && (ctx.s('session.tabs') || []).length) {
      const saved = ctx.s('session.tabs'); let act = saved.findIndex(t => t.active); if (act < 0) act = saved.length - 1;
      saved.forEach((t, i) => this.newTab(t.url, { activate: i === act, sleeping: i !== act, pinned: t.pinned, title: t.title }));
    } else if (!ctx.s('setupDone') && !this.private) this.newTab('ax://welcome');
    else this.newTab(ctx.s('browsing.startup') === 'home' && ctx.s('browsing.home') ? ctx.s('browsing.home') : 'ax://newtab');
    this.win.show();
  }

  onClose() {
    if (!this.private) {
      this.saveSession();
      if (!this.win.isMaximized() && !this.win.isFullScreen()) { const b = this.win.getBounds(); ctx.settings.patch({ window: { width: b.width, height: b.height, maximized: false } }); }
      else if (this.win.isMaximized()) ctx.settings.patch({ window: { maximized: true } });
    }
    this.closing = true;
  }
  onClosed() {
    if (this.agent) { try { this.agent.stop(); } catch { /* ignore */ } }
    ctx.windows.delete(this);
    for (const t of this.tabs) t.destroy(); this.tabs = [];
    if (this.claude) { try { this.claude.wc.close(); } catch { /* ignore */ } this.claude = null; }
    for (const b of Object.values(this.bubbles || {})) { try { b.view.webContents.close(); } catch { /* ignore */ } }
    try { this.shell.webContents.close(); } catch { /* ignore */ }
    if (this.private) require('./sessions').dropPrivateSession(this.session);
  }

  /* ---------- state → shell ---------- */
  send(channel, payload) { if (this.closing && channel !== 'toast') return; try { if (!this.shell.webContents.isDestroyed()) this.shell.webContents.send(channel, payload); } catch { /* closing */ } }
  toast(msg) { this.bubble('toast', msg, 2800); }
  /** Small transparent overlay views (toast / hovered-link status) that can sit above the native page view. */
  bubble(kind, text, ttl) {
    const bs = this.bubbles || (this.bubbles = {});
    let b = bs[kind];
    if (!text) { if (b) { b.text = ''; clearTimeout(b.timer); if (b.attached) { try { this.win.contentView.removeChildView(b.view); } catch { /* gone */ } b.attached = false; } } return; }
    if (this.htmlFs || this.closing) return;
    if (!b) {
      const view = new WebContentsView({ webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true } });
      view.setBackgroundColor('#00000000'); b = bs[kind] = { view, attached: false, loaded: false, text: '', ttl: 0 };
      view.webContents.on('did-finish-load', () => { b.loaded = true; if (b.text) this.bubble(kind, b.text, b.ttl); });
      view.webContents.loadURL('ax://shell/hud.html?kind=' + kind);
    }
    b.text = text; b.ttl = ttl;
    const v = this.rects.viewport; if (!b.loaded || !v) return;       // shown from did-finish-load once the page can draw
    b.view.webContents.send('hud', text);
    const toast = kind === 'toast';
    const width = Math.round(toast ? Math.min(v.width - 40, Math.max(140, 64 + text.length * 7.4)) : Math.min(v.width * 0.6, 30 + text.length * 6.3));
    const height = toast ? 40 : 24;
    b.view.setBounds({ x: toast ? v.x + Math.round((v.width - width) / 2) : v.x, y: v.y + v.height - height - (toast ? 24 : 0), width, height });
    this.win.contentView.addChildView(b.view); b.attached = true;
    clearTimeout(b.timer); if (ttl) b.timer = setTimeout(() => this.bubble(kind, ''), ttl);
  }
  raiseBubbles() { for (const b of Object.values(this.bubbles || {})) if (b.attached) this.win.contentView.addChildView(b.view); }
  pushState() { if (this._ps) return; this._ps = setTimeout(() => { this._ps = null; this.flushState(); }, 16); }
  flushState() {
    if (!this.ready || this.closing) return;
    this.send('tabs:state', { tabs: this.tabs.map(t => t.snapshot()), activeId: this.activeId, closedCount: this.closed.length, private: this.private });
    this.saveSessionSoon();
  }
  saveSessionSoon() { if (this.private) return; clearTimeout(this._ss); this._ss = setTimeout(() => this.saveSession(), 1500); }
  saveSession() {
    if (this.private || !this.tabs.length) return;
    const tabs = this.tabs.filter(t => t.url && !t.url.startsWith('ax://error') && t.url !== 'ax://newtab' && t.url !== 'ax://welcome')
      .map(t => ({ url: t.url, title: t.title, pinned: t.pinned, active: t.id === this.activeId }));
    ctx.settings.data.session = { tabs }; ctx.settings.save();
  }

  /* ---------- tabs ---------- */
  active() { return this.tabs.find(t => t.id === this.activeId) || null; }
  tab(id) { return this.tabs.find(t => t.id === id) || null; }

  newTab(url = 'ax://newtab', { activate = true, afterId = null, pinned = false, index = null, sleeping = false, title = '' } = {}) {
    const t = new Tab(this, { url, pinned, sleeping, title });
    let idx = index != null ? index : afterId ? this.tabs.findIndex(x => x.id === afterId) + 1 : this.tabs.length;
    if (idx <= 0 && afterId == null && index == null) idx = this.tabs.length;
    const pinnedCount = this.tabs.filter(x => x.pinned).length;
    idx = pinned ? Math.min(idx, pinnedCount) : Math.max(idx, pinnedCount);
    this.tabs.splice(idx, 0, t);
    if (activate) this.activate(t.id); else this.pushState();
    return t;
  }

  activate(id) {
    const t = this.tab(id); if (!t) return;
    const old = this.active();
    if (old && old !== t && old.view) { try { this.win.contentView.removeChildView(old.view); } catch { /* ignore */ } old.lastActive = Date.now(); }
    t.wake(); this.activeId = id; t.lastActive = Date.now();
    this.overlayWanted = false; t.view.setVisible(true);
    this.win.contentView.addChildView(t.view);
    this.applyLayout();
    if (t.url === 'ax://newtab' || !t.url) { this.send('cmd', 'focus-omnibox'); } else t.wc.focus();
    this.raiseBubbles(); this.bubble('status', ''); this.pushState();
  }

  closeTab(id) {
    const idx = this.tabs.findIndex(t => t.id === id); if (idx < 0) return;
    const t = this.tabs[idx];
    if (this.tabs.length === 1) { this.saveSession(); this.win.close(); return; }
    if (!this.private && t.url && !t.url.startsWith('ax://')) { this.closed.push({ url: t.url, title: t.title, pinned: t.pinned, index: idx }); if (this.closed.length > 25) this.closed.shift(); }
    const wasActive = id === this.activeId; this.tabs.splice(idx, 1); t.destroy();
    if (wasActive) this.activate(this.tabs[Math.min(idx, this.tabs.length - 1)].id); else this.pushState();
  }
  closeOthers(id) { for (const t of [...this.tabs]) if (t.id !== id && !t.pinned) this.closeTab(t.id); this.activate(id); }
  closeRight(id) { const i = this.tabs.findIndex(t => t.id === id); for (const t of this.tabs.slice(i + 1)) if (!t.pinned) this.closeTab(t.id); }
  reopenTab() {
    const c = this.closed.pop(); if (!c) return this.toast('No recently closed tabs');
    this.newTab(c.url, { index: c.index, pinned: c.pinned }); this.pushState();
  }
  moveTab(id, to) {
    const from = this.tabs.findIndex(t => t.id === id); if (from < 0) return;
    const [t] = this.tabs.splice(from, 1); const pc = this.tabs.filter(x => x.pinned).length;
    to = Math.max(0, Math.min(this.tabs.length, to)); to = t.pinned ? Math.min(to, pc) : Math.max(to, pc);
    this.tabs.splice(to, 0, t); this.pushState();
  }
  pinTab(id, pin) {
    const t = this.tab(id); if (!t) return; t.pinned = pin != null ? pin : !t.pinned;
    const from = this.tabs.indexOf(t); this.tabs.splice(from, 1); const pc = this.tabs.filter(x => x.pinned).length;
    this.tabs.splice(t.pinned ? pc : pc, 0, t); this.pushState();
  }
  duplicateTab(id) { const t = this.tab(id); if (t) this.newTab(t.url, { afterId: id }); }
  cycle(dir) { if (this.tabs.length < 2) return; const i = this.tabs.findIndex(t => t.id === this.activeId); this.activate(this.tabs[(i + dir + this.tabs.length) % this.tabs.length].id); }
  gotoIndex(n) { const t = n === 9 ? this.tabs[this.tabs.length - 1] : this.tabs[n - 1]; if (t) this.activate(t.id); }
  sleepIdle(minutes) {
    const now = Date.now();
    for (const t of this.tabs) if (t.id !== this.activeId && !t.sleeping && now - t.lastActive > minutes * 60000) t.sleep();
  }

  go(input, { newTab = false } = {}) {
    const url = resolveInput(input, ctx.engine().url); if (!url) return;
    if (newTab || !this.active()) return void this.newTab(url);
    const a = this.active();
    a.triedHttps = /^https:\/\//.test(url) && !/^https:\/\//i.test(String(input).trim());
    a.load(url); a.wc && a.wc.focus();
  }

  onTabNavigated(tab) { if (tab.id === this.activeId) this.send('nav', { id: tab.id }); }
  setHover(tab, url) { if (tab.id === this.activeId) this.bubble('status', url || ''); }

  /* ---------- layout ---------- */
  setRects(r) {
    const z = this.scale; const f = v => v && { x: Math.round(v.x * z), y: Math.round(v.y * z), width: Math.max(0, Math.round(v.width * z)), height: Math.max(0, Math.round(v.height * z)) };
    this.rects = { viewport: f(r.viewport), sidebarWeb: f(r.sidebarWeb) }; this.applyLayout();
  }
  applyLayout() {
    if (this.closing && this.win.isDestroyed()) return;
    const b = this.win.getContentBounds(); const full = { x: 0, y: 0, width: b.width, height: b.height };
    this.shell.setBounds(full);
    const a = this.active();
    if (a && a.view) { if (this.htmlFs) a.view.setBounds(full); else if (this.rects.viewport) a.view.setBounds(this.rects.viewport); }
    if (this.claude) {
      const want = !!this.rects.sidebarWeb && !this.htmlFs;
      if (want) { if (!this.claudeAttached) { this.win.contentView.addChildView(this.claude.view); this.claudeAttached = true; } this.claude.view.setBounds(this.rects.sidebarWeb); }
      else if (this.claudeAttached) { this.win.contentView.removeChildView(this.claude.view); this.claudeAttached = false; }
    }
  }
  setHtmlFullscreen(on) {
    if (on) { this.prevFs = this.win.isFullScreen(); this.htmlFs = true; this.win.setFullScreen(true); }
    else { this.htmlFs = false; if (!this.prevFs) this.win.setFullScreen(false); }
    this.applyLayout();
  }
  /** Freeze the page into a screenshot so shell popups (suggestions, palette) can draw over the native page view. */
  async overlayBegin() {
    const a = this.active(); this.overlayWanted = true;
    if (!a || !a.view || !a.wc) return null;
    let img = null;
    try { const n = await a.wc.capturePage(); img = 'data:image/jpeg;base64,' + n.toJPEG(72).toString('base64'); } catch { /* page not ready */ }
    if (!this.overlayWanted) return null;
    this.overlayImg = img; if (img) a.view.setVisible(false); return img;
  }
  overlayEnd() { this.overlayWanted = false; const a = this.active(); if (a && a.view) a.view.setVisible(true); }

  /* ---------- AI helpers ---------- */
  async pageContext(max = 12000) {
    const a = this.active(); if (!a || !a.wc || a.sleeping || a.url.startsWith('ax://') || !/^(https?|file):/.test(a.url)) return null;
    try {
      return await a.wc.executeJavaScript(`(() => { const sel = String(getSelection() || '').trim();
        const root = document.querySelector('article') || document.querySelector('main') || document.body;
        let text = (root && root.innerText || '').replace(/\\n{3,}/g, '\\n\\n').trim();
        if (text.length < 400 && document.body) text = document.body.innerText.replace(/\\n{3,}/g, '\\n\\n').trim();
        return { title: document.title, url: location.href, selection: sel.slice(0, 4000), text: text.slice(0, ${max}) }; })()`, true);
    } catch { return null; }
  }
  ensureClaude() {
    if (this.claude) return this.claude;
    const view = new WebContentsView({ webPreferences: { session: require('./sessions').claudeSession(), contextIsolation: true, sandbox: true, nodeIntegration: false } });
    const wc = view.webContents;
    const host = u => { try { return new URL(u).hostname; } catch { return ''; } };
    wc.setWindowOpenHandler(({ url }) => {
      if (AUTH_HOSTS.test(host(url))) return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 720, autoHideMenuBar: true } };
      if (/^https?:/.test(url)) this.newTab(url); return { action: 'deny' };
    });
    wc.on('will-navigate', (e, url) => { const h = host(url); if (!CLAUDE_HOSTS.test(h) && !AUTH_HOSTS.test(h)) { e.preventDefault(); if (/^https?:/.test(url)) this.newTab(url); } });
    wc.on('before-input-event', (e, i) => this.handleInput(e, i));
    wc.loadURL('https://claude.ai/new').catch(() => {});
    this.claude = { view, wc }; return this.claude;
  }
  claudeLoad(url) { const c = this.ensureClaude(); c.wc.loadURL(url).catch(() => {}); this.send('sidebar:open'); }
  claudeCmd(cmd) {
    const c = this.claude; if (!c) return;
    if (cmd === 'reload') c.wc.reload(); else if (cmd === 'back') c.wc.navigationHistory.canGoBack() && c.wc.navigationHistory.goBack();
    else if (cmd === 'new') c.wc.loadURL('https://claude.ai/new'); else if (cmd === 'tab') this.newTab(c.wc.getURL() || 'https://claude.ai/');
  }

  /** Entry point for every "Ask AI" action (context menu, palette, new-tab box). */
  async askAI({ action = 'ask', quote = '', page = false, autoSend = false, text = '' } = {}) {
    if (action === 'agent') { this.send('agent:launch', { task: String(text || '').slice(0, 2000) }); return; }
    const p = ctx.provider();
    if (!p) { this.newTab('ax://settings/#ai'); return this.toast('Pick an AI assistant first'); }
    const isPage = page || action.startsWith('page-');
    const prompt = text || (PROMPTS[action] || PROMPTS.ask)(quote);
    if (p.kind === 'claude-web') {
      let msg = prompt || (quote ? `About this text:\n\n"""\n${quote}\n"""\n\n` : '');
      if (isPage) { const c = await this.pageContext(5000); if (c) msg += `${msg ? '\n\n' : ''}Page: ${c.title} (${c.url})\n\n${c.text}`; }
      this.claudeLoad('https://claude.ai/new?q=' + encodeURIComponent(msg.slice(0, 7500)));
      this.toast('Prefilled in Claude — press Enter to send');
    } else this.send('ai:ask', { prompt, quote, page: isPage, autoSend: autoSend || !!text });
  }

  /* ---------- input / commands ---------- */
  handleInput(event, input) {
    if (input.type !== 'keyDown') return;
    const k = normalizeKey(input);
    if (this.agent && k === 'escape') { event.preventDefault(); require('./agent').stop(this); return; }
    const n = /^ctrl\+([1-9])$/.exec(k);
    if (n) { event.preventDefault(); return this.gotoIndex(+n[1]); }
    const id = SHORTCUTS.get(k);
    if (id) { event.preventDefault(); this.run(id); }
  }
  run(id, args) {
    const c = COMMANDS[id]; if (!c) return;
    try { return c.run(this, args); } catch (e) { console.error('[cmd]', id, e); this.toast('Something went wrong: ' + e.message); }
  }
}

module.exports = { AXWindow };
