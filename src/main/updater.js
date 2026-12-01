'use strict';
/**
 * Auto-update from GitHub Releases — no server, only the repo.
 *  • Installed build (NSIS):  electron-updater downloads the release's installer and swaps it in on restart.
 *  • Portable / dev build:    cannot self-replace, so we ask the GitHub API for the latest release and offer a download link.
 */
const { EventEmitter } = require('events');

const DEFAULT_REPO = 'themagiccard292-cmd/AxionBrowser';
const SIX_HOURS = 6 * 3600 * 1000;

/** Compare "1.10.0" / "v1.2.0-beta.1" style versions. Returns -1, 0 or 1. */
function cmpVersion(a, b) {
  const parse = v => { const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(String(v).trim()); return m ? { n: [+m[1], +m[2], +m[3]], pre: m[4] ? m[4].split('.') : [] } : null; };
  const x = parse(a), y = parse(b); if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x.n[i] !== y.n[i]) return x.n[i] < y.n[i] ? -1 : 1;
  if (!x.pre.length && !y.pre.length) return 0; if (!x.pre.length) return 1; if (!y.pre.length) return -1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i], q = y.pre[i]; if (p === undefined) return -1; if (q === undefined) return 1; if (p === q) continue;
    const pn = /^\d+$/.test(p), qn = /^\d+$/.test(q); if (pn && qn) return +p < +q ? -1 : 1; if (pn) return -1; if (qn) return 1; return p < q ? -1 : 1;
  }
  return 0;
}

const cleanNotes = s => String(s || '').replace(/^\s*#{1,6}\s*/gm, '').replace(/^\s*[-*+]\s+/gm, '• ').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').trim();
const notesOf = n => Array.isArray(n) ? n.map(x => `${x.version || ''}\n${x.note || ''}`).join('\n\n') : typeof n === 'string' ? n : '';
const stripHtml = s => String(s || '').replace(/<\/(p|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim();

class Updater extends EventEmitter {
  /**
   * @param {object} deps  { version, isPackaged, portable, getSettings(): {auto,download,beta,repo}, setLastCheck(ts), autoUpdater?, fetch, openExternal, beforeInstall? }
   */
  constructor(deps) {
    super(); this.d = deps; this.timer = null; this.busy = false;
    this.native = !!(deps.isPackaged && !deps.portable && deps.autoUpdater);
    this.s = { status: 'idle', current: deps.version, version: '', notes: '', url: '', percent: 0, error: '', checkedAt: 0, mode: this.native ? 'native' : 'manual', repo: '' };
    if (this.native) this.wire();
  }
  get repo() { return (this.d.getSettings().repo || DEFAULT_REPO).trim(); }
  state() { return { ...this.s, repo: this.repo }; }
  set(patch) { Object.assign(this.s, patch); this.emit('state', this.state()); }

  wire() {
    const u = this.d.autoUpdater; u.autoInstallOnAppQuit = true; u.autoRunAppAfterInstall = true;
    u.on('checking-for-update', () => this.set({ status: 'checking', error: '' }));
    u.on('update-available', info => { this.set({ status: this.d.getSettings().download ? 'downloading' : 'available', version: info.version, notes: cleanNotes(stripHtml(notesOf(info.releaseNotes))), percent: 0, url: `https://github.com/${this.repo}/releases/tag/v${info.version}` }); });
    u.on('update-not-available', () => this.set({ status: 'current', version: '', error: '' }));
    u.on('download-progress', p => this.set({ status: 'downloading', percent: Math.round(p.percent || 0) }));
    u.on('update-downloaded', info => this.set({ status: 'ready', version: info.version, percent: 100 }));
    u.on('error', e => this.set({ status: 'error', error: this.friendly(e) }));
  }
  friendly(e) {
    const m = String((e && e.message) || e || 'Update check failed');
    if (/404|Not Found|No published versions|Cannot find latest/i.test(m)) return 'No release has been published for this repository yet.';
    if (/ENOTFOUND|ETIMEDOUT|ECONNREFUSED|ERR_INTERNET|ERR_NETWORK|net::|fetch failed|offline/i.test(m)) return 'Couldn’t reach GitHub. Check your connection and try again.';
    if (/403|rate limit/i.test(m)) return 'GitHub is rate-limiting update checks. Try again later.';
    return m.split('\n')[0].slice(0, 180);
  }

  /** Look for a newer version. Resolves the new state. */
  async check({ silent = false } = {}) {
    if (this.busy || ['downloading', 'ready'].includes(this.s.status)) return this.state();
    this.busy = true; const prev = this.s.status;
    try {
      const st = this.d.getSettings(); this.set({ status: 'checking', error: '' });
      if (this.native) {
        const u = this.d.autoUpdater; const [owner, repo] = this.repo.split('/'); u.setFeedURL({ provider: 'github', owner, repo }); u.autoDownload = !!st.download; u.allowPrerelease = !!st.beta;
        const r = await u.checkForUpdates();             // result arrives through the events wired above
        if (r == null && this.s.status === 'checking') throw new Error('Automatic updates aren’t available for this kind of install. Use the AX Browser installer build.');
        if (this.s.status === 'checking') this.set({ status: 'current' });
      } else {
        const rel = await this.latestRelease(st.beta);
        if (rel && cmpVersion(rel.version, this.d.version) > 0) this.set({ status: 'available', version: rel.version, notes: rel.notes, url: rel.url });
        else this.set({ status: 'current', version: '' });
      }
      this.set({ checkedAt: this.d.now ? this.d.now() : Date.now() }); this.d.setLastCheck && this.d.setLastCheck(this.s.checkedAt);
    } catch (e) {
      this.set(silent && prev !== 'error' ? { status: prev === 'checking' ? 'idle' : prev, error: '' } : { status: 'error', error: this.friendly(e) });
    } finally { this.busy = false; }
    return this.state();
  }

  async latestRelease(beta) {
    const api = (process.env.AX_GITHUB_API || 'https://api.github.com').replace(/\/$/, '');   // override for GitHub Enterprise / tests
    const url = `${api}/repos/${this.repo}/releases${beta ? '?per_page=10' : '/latest'}`;
    const res = await this.d.fetch(url, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'AX-Browser-Updater' } });
    if (!res.ok) throw new Error(res.status + ' ' + (res.status === 404 ? 'Not Found' : res.statusText || ''));
    const j = await res.json();
    const list = (Array.isArray(j) ? j : [j]).filter(r => r && !r.draft && (beta || !r.prerelease));
    let best = null; for (const r of list) { const v = String(r.tag_name || '').replace(/^v/, ''); if (!/^\d+\.\d+\.\d+/.test(v)) continue; if (!best || cmpVersion(v, best.version) > 0) best = { version: v, notes: cleanNotes(String(r.body || '').slice(0, 4000)), url: r.html_url }; }
    return best;
  }

  /** Begin downloading (native) or open the release page (manual). */
  async download() {
    if (this.s.status !== 'available') return this.state();
    if (!this.native) { await this.d.openExternal(this.s.url); return this.state(); }
    this.set({ status: 'downloading', percent: 0 });
    try { await this.d.autoUpdater.downloadUpdate(); } catch (e) { this.set({ status: 'error', error: this.friendly(e) }); }
    return this.state();
  }
  install() {
    if (this.s.status !== 'ready' || !this.native) return false;
    this.d.beforeInstall && this.d.beforeInstall(); this.d.autoUpdater.quitAndInstall(false, true); return true;
  }

  start() {
    clearInterval(this.timer);
    const st = this.d.getSettings(); if (!st.auto) return;
    const due = Date.now() - (st.lastCheck || 0) > SIX_HOURS;
    setTimeout(() => { if (this.d.getSettings().auto && due) this.check({ silent: true }); }, 15000).unref?.();
    this.timer = setInterval(() => { if (this.d.getSettings().auto) this.check({ silent: true }); }, SIX_HOURS); this.timer.unref?.();
  }
}

/** The real thing, wired to Electron. */
function createDefault(ctx) {
  const { app, shell, net } = require('electron');
  let autoUpdater = null;
  if (app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE) { try { ({ autoUpdater } = require('electron-updater')); autoUpdater.logger = null; } catch (e) { console.warn('[updater] electron-updater unavailable:', e.message); } }
  const u = new Updater({
    version: app.getVersion(), isPackaged: app.isPackaged, portable: !!process.env.PORTABLE_EXECUTABLE_FILE, autoUpdater,
    getSettings: () => ctx.s('updates') || {}, setLastCheck: ts => ctx.settings.set('updates.lastCheck', ts),
    fetch: (u2, o) => net.fetch(u2, o), openExternal: url => shell.openExternal(url), beforeInstall: () => { ctx.quitting = true; for (const w of ctx.windows) w.saveSession(); ctx.settings.flush(); }
  });
  u.on('state', s => {
    ctx.broadcast('update:state', s);
    if (s.status === 'ready') for (const w of ctx.windows) w.toast(`AX Browser ${s.version} is ready — restart to update`);
  });
  return u;
}

module.exports = { Updater, cmpVersion, createDefault, DEFAULT_REPO };
