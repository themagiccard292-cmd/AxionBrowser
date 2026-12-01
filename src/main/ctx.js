'use strict';
/** Shared application state (stores, window registry, event broadcast). */
const { app, safeStorage } = require('electron');
const { Store } = require('./store');
const { Secrets } = require('./secrets');
const { DEFAULT_SETTINGS, SEARCH_ENGINES, AI_PRESETS } = require('./defaults');
const { siteKey } = require('./util');

const ctx = {
  windows: new Set(),
  allowInsecure: new Set(),   // hosts the user chose to open despite a certificate error
  httpAllowed: new Set(),     // hosts the user chose to open over plain HTTP in HTTPS-only mode
  quitting: false,

  init() {
    const dir = app.getPath('userData');
    this.dir = dir;
    this.settings = new Store(dir, 'settings', DEFAULT_SETTINGS);
    this.secrets = new Secrets(dir, safeStorage);
    this.bookmarks = new Store(dir, 'bookmarks', []);
    this.history = new Store(dir, 'history', []);
    this.chats = new Store(dir, 'chats', []);
    this.downloadLog = new Store(dir, 'downloads', []);
    this.sites = new Store(dir, 'sites', { zoom: {}, perms: {}, fav: {} });
    return this;
  },

  s(path) { return this.settings.get(path); },

  engines() { return [...SEARCH_ENGINES, ...(this.s('customEngines') || [])]; },
  engine() { const id = this.s('searchEngine'); return this.engines().find(e => e.id === id) || SEARCH_ENGINES[0]; },

  provider() {
    const { resolveProvider } = require('./ai');
    const id = this.s('ai.active');
    if (!id || id === 'none') return null;
    return resolveProvider(id, (this.s('ai.providers') || {})[id]);
  },
  providerPresets() { return AI_PRESETS; },

  /** Send an event to every window's shell and every open ax:// page. */
  broadcast(channel, payload) {
    for (const w of this.windows) {
      try { w.shell.webContents.send(channel, payload); } catch { /* window closing */ }
      for (const t of w.tabs) {
        if (t.wc && !t.wc.isDestroyed() && t.url.startsWith('ax://')) { try { t.wc.send(channel, payload); } catch { /* ignore */ } }
      }
    }
  },

  /* ---------- history ---------- */
  addVisit(url, title) {
    const h = this.history.data;
    h.push({ url, title: title || '', ts: Date.now() });
    if (h.length > 8000) h.splice(0, h.length - 8000);
    this.history.save();
  },
  touchTitle(url, title) {
    const h = this.history.data;
    for (let i = h.length - 1; i >= Math.max(0, h.length - 30); i--) if (h[i].url === url) { h[i].title = title; this.history.save(); break; }
  },
  topSites(n = 8) {
    const by = new Map();
    for (const v of this.history.data) {
      if (!/^https?:/.test(v.url)) continue;
      let u; try { u = new URL(v.url); } catch { continue; }
      const k = siteKey(u.hostname); const e = by.get(k) || { url: u.origin + '/', title: '', n: 0, host: u.hostname };
      e.n += (Date.now() - v.ts < 14 * 864e5 ? 2 : 1); if (v.title && (!e.title || u.pathname === '/')) e.title = v.title; by.set(k, e);
    }
    return [...by.values()].sort((a, b) => b.n - a.n).slice(0, n);
  },

  /* ---------- bookmarks ---------- */
  findBookmark(url) { return this.bookmarks.data.find(b => b.url === url); },
  addBookmark({ title, url, favicon = '', bar = true, folder = '' }) {
    const ex = this.findBookmark(url); if (ex) return ex;
    const b = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: title || url, url, favicon, bar, folder, ts: Date.now() };
    this.bookmarks.data.push(b); this.bookmarks.save(); this.broadcast('bookmarks:changed'); return b;
  },
  removeBookmark(idOrUrl) {
    const d = this.bookmarks.data; const i = d.findIndex(b => b.id === idOrUrl || b.url === idOrUrl);
    if (i >= 0) { d.splice(i, 1); this.bookmarks.save(); this.broadcast('bookmarks:changed'); }
  },

  /* ---------- settings ---------- */
  patchSettings(patch) {
    this.settings.patch(patch);
    this.broadcast('settings:changed', this.publicSettings());
    for (const w of this.windows) w.applySettings();
  },
  publicSettings() {
    const s = JSON.parse(JSON.stringify(this.settings.data));
    s._keys = {}; for (const p of AI_PRESETS) s._keys[p.id] = this.secrets.has(p.id);
    for (const id of Object.keys(s.ai.providers || {})) s._keys[id] = this.secrets.has(id);
    s._encrypted = this.secrets.encrypted();
    return s;
  }
};

module.exports = ctx;
