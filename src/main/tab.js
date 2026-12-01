'use strict';
const { WebContentsView, shell } = require('electron');
const path = require('path');
const ctx = require('./ctx');
const { displayUrl, isInternal, hostOf, ALLOWED_SCHEMES } = require('./util');

const PRELOAD = path.join(__dirname, 'preload.js');
const FORCE_DARK_CSS = `html{filter:invert(1) hue-rotate(180deg)!important;background:#fff}
img,video,picture,canvas,iframe,svg image,[style*="background-image"]{filter:invert(1) hue-rotate(180deg)!important}`;
let seq = 0;

class Tab {
  constructor(owner, { url = '', pinned = false, title = '', sleeping = false, favicon = '' } = {}) {
    this.owner = owner; this.id = ++seq; this.url = url; this.title = title; this.favicon = favicon; this.pinned = pinned;
    this.loading = false; this.audible = false; this.muted = false; this.crashed = false; this.sleeping = false;
    this.blocked = 0; this.forceDark = false; this.canBack = false; this.canForward = false; this.zoomLevel = 0;
    this.triedHttps = false; this.cssKeys = []; this.darkKey = null; this.lastActive = Date.now(); this.view = null; this.wc = null;
    if (sleeping && url) this.sleeping = true; else { this.createView(); if (url) this.load(url); }
  }

  createView() {
    this.view = new WebContentsView({ webPreferences: {
      preload: PRELOAD, session: this.owner.session, contextIsolation: true, sandbox: true, nodeIntegration: false,
      spellcheck: !!ctx.s('browsing.spellcheck')
    } });
    this.wc = this.view.webContents;
    this.wcId = this.wc.id;
    Tab.byWc.set(this.wcId, this);
    this.wire();
  }

  wire() {
    const wc = this.wc; const push = () => this.owner.pushState();
    wc.on('page-title-updated', (_e, t) => { this.title = t; if (!this.owner.private) ctx.touchTitle(this.url, t); push(); });
    wc.on('page-favicon-updated', (_e, icons) => {
      this.favicon = icons[0] || '';
      if (!this.owner.private && this.favicon && /^https?:/.test(this.url)) { const f = (ctx.sites.data.fav = ctx.sites.data.fav || {}); const h = hostOf(this.url); if (f[h] !== this.favicon) { f[h] = this.favicon; ctx.sites.save(); } }
      push();
    });
    wc.on('did-start-loading', () => { this.loading = true; push(); });
    wc.on('did-stop-loading', () => { this.loading = false; this.syncNav(); push(); });
    wc.on('did-start-navigation', d => { if (d.isMainFrame && !d.isSameDocument) { this.blocked = 0; this.cssKeys = []; this.darkKey = null; } });
    wc.on('dom-ready', () => this.injectCss());
    wc.on('did-navigate', (_e, url) => this.onNavigate(url, false));
    wc.on('did-navigate-in-page', (_e, url, isMain) => { if (isMain) this.onNavigate(url, true); });
    wc.on('did-fail-load', (_e, code, desc, url, isMain) => this.onFail(code, desc, url, isMain));
    wc.on('audio-state-changed', e => { this.audible = e.audible; push(); });
    wc.on('context-menu', (_e, params) => require('./contextmenu').show(this, params));
    wc.on('before-input-event', (e, input) => this.owner.handleInput(e, input));
    wc.on('enter-html-full-screen', () => this.owner.setHtmlFullscreen(true));
    wc.on('leave-html-full-screen', () => this.owner.setHtmlFullscreen(false));
    wc.on('found-in-page', (_e, r) => this.owner.send('find:result', { active: r.activeMatchOrdinal, matches: r.matches }));
    wc.on('update-target-url', (_e, url) => this.owner.setHover(this, url));
    wc.on('render-process-gone', (_e, d) => {
      if (d.reason === 'clean-exit') return;
      this.crashed = true; wc.loadURL('ax://error/?code=crashed&desc=' + encodeURIComponent('This tab ran out of memory or crashed (' + d.reason + ').') + '&url=' + encodeURIComponent(this.url)).catch(() => {});
    });
    wc.on('will-navigate', (e, url) => this.onWillNavigate(e, url));
    wc.on('will-prevent-unload', e => e.preventDefault());
    wc.setWindowOpenHandler(d => this.onWindowOpen(d));
  }

  syncNav() {
    if (!this.wc || this.wc.isDestroyed()) return;
    const h = this.wc.navigationHistory; this.canBack = h.canGoBack(); this.canForward = h.canGoForward();
  }

  onNavigate(url, inPage) {
    const real = this.wc.getURL(); this.url = real && real.startsWith('view-source:') ? real : url; this.crashed = false; this.syncNav();
    if (!inPage) {
      const host = hostOf(url);
      const z = ctx.sites.data.zoom[host];
      this.zoomLevel = z != null ? z : (isInternal(url) ? 0 : (ctx.s('browsing.defaultZoom') || 0));
      try { this.wc.setZoomLevel(this.zoomLevel); } catch { /* ignore */ }
    }
    if (!this.owner.private && /^https?:/.test(url)) ctx.addVisit(url, this.wc.getTitle());
    this.owner.pushState(); this.owner.onTabNavigated(this);
  }

  onFail(code, desc, url, isMain) {
    if (!isMain || code === -3) return;
    if (this.triedHttps && url.startsWith('https://') && [-107, -102, -118].includes(code)) {
      this.triedHttps = false; this.wc.loadURL('http://' + url.slice(8)).catch(() => {}); return;
    }
    if (isInternal(url)) return;
    const q = new URLSearchParams({ code: String(code), desc, url });
    this.wc.loadURL('ax://error/?' + q.toString()).catch(() => {});
  }

  onWillNavigate(e, url) {
    let p; try { p = new URL(url).protocol; } catch { return; }
    if (p === 'mailto:' || p === 'tel:') { e.preventDefault(); shell.openExternal(url); return; }
    if (!ALLOWED_SCHEMES.has(p)) { e.preventDefault(); return; }
    if (p === 'file:' && /^https?:/.test(this.url)) e.preventDefault();
    if (p === 'ax:' && !isInternal(this.url)) e.preventDefault();   // web pages can't navigate into browser pages
  }

  onWindowOpen({ url, disposition, features }) {
    if (!/^(https?:|about:blank)/.test(url) && !(isInternal(url) && isInternal(this.url))) return { action: 'deny' };
    if (disposition === 'new-window' && features && /(width|height)=/.test(features) && /^https?:/.test(url)) {
      return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#ffffff' } };
    }
    this.owner.newTab(url, { activate: disposition !== 'background-tab', afterId: this.id });
    return { action: 'deny' };
  }

  injectCss() {
    const u = this.wc.getURL();
    if (!/^(https?|file):/.test(u)) return;
    const css = ctx.s('appearance.siteCSS');
    if (css) this.wc.insertCSS(css).then(k => this.cssKeys.push(k)).catch(() => {});
    if (this.forceDark) this.wc.insertCSS(FORCE_DARK_CSS).then(k => { this.darkKey = k; }).catch(() => {});
  }

  toggleForceDark() {
    this.forceDark = !this.forceDark;
    if (this.forceDark) this.wc.insertCSS(FORCE_DARK_CSS).then(k => { this.darkKey = k; }).catch(() => {});
    else if (this.darkKey) { this.wc.removeInsertedCSS(this.darkKey).catch(() => {}); this.darkKey = null; }
    this.owner.pushState();
  }

  load(url) { this.wake(); this.wc.loadURL(url).catch(() => {}); }
  reload(hard) {
    if (this.sleeping) return this.wake();
    if (this.url.startsWith('ax://error')) { const u = displayUrl(this.url); if (u) return this.load(u); }
    hard ? this.wc.reloadIgnoringCache() : this.wc.reload();
  }
  stop() { this.wc && this.wc.stop(); }
  back() { if (this.wc && this.wc.navigationHistory.canGoBack()) this.wc.navigationHistory.goBack(); }
  forward() { if (this.wc && this.wc.navigationHistory.canGoForward()) this.wc.navigationHistory.goForward(); }

  setZoom(level) {
    level = Math.max(-3, Math.min(5, level)); this.zoomLevel = level; this.wc.setZoomLevel(level);
    const host = hostOf(this.url); if (host && !isInternal(this.url)) { if (level === 0) delete ctx.sites.data.zoom[host]; else ctx.sites.data.zoom[host] = level; ctx.sites.save(); }
    this.owner.pushState(); this.owner.toast('Zoom ' + Math.round(100 * Math.pow(1.2, level)) + '%');
  }

  setMuted(m) { this.muted = m; if (this.wc) this.wc.setAudioMuted(m); this.owner.pushState(); }

  sleep() {
    if (this.sleeping || !this.wc || this.audible || this.loading) return false;
    const url = this.wc.getURL() || this.url; this.title = this.title || this.wc.getTitle();
    Tab.byWc.delete(this.wcId);
    try { this.wc.close(); } catch { /* ignore */ }
    this.view = null; this.wc = null; this.sleeping = true; this.url = url; this.loading = false; this.audible = false;
    this.owner.pushState(); return true;
  }
  wake() { if (!this.sleeping) return; this.sleeping = false; this.createView(); this.wc.loadURL(this.url).catch(() => {}); }

  destroy() {
    Tab.byWc.delete(this.wcId);
    if (this.view) { try { this.owner.win.contentView.removeChildView(this.view); } catch { /* not attached */ } }
    if (this.wc && !this.wc.isDestroyed()) { try { this.wc.close(); } catch { /* ignore */ } }
    this.view = null; this.wc = null;
  }

  snapshot() {
    const internal = isInternal(this.url) && !this.url.startsWith('ax://error');
    const u = this.url; let secure = 'none';
    if (/^https:/.test(u)) secure = 'https'; else if (/^http:/.test(u)) secure = 'http'; else if (internal) secure = 'internal'; else if (u.startsWith('file:')) secure = 'file'; else if (u.startsWith('ax://error')) secure = 'error';
    return {
      id: this.id, title: this.title || (internal ? 'AX Browser' : hostOf(displayUrl(u)) || displayUrl(u) || 'New tab'), url: displayUrl(u), rawUrl: u,
      favicon: internal ? 'ax://assets/logo.svg' : this.favicon, loading: this.loading, canBack: this.canBack, canForward: this.canForward,
      audible: this.audible, muted: this.muted, pinned: this.pinned, sleeping: this.sleeping, secure, blocked: this.blocked,
      zoom: Math.round(100 * Math.pow(1.2, this.zoomLevel)), forceDark: this.forceDark, internal, crashed: this.crashed
    };
  }
}
Tab.byWc = new Map();
module.exports = { Tab };
