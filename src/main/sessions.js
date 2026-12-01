'use strict';
const { protocol, net, session, app, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const ctx = require('./ctx');
const blocker = require('./blocker');
const downloads = require('./downloads');

const ROOT = path.join(__dirname, '..', 'renderer');
const PAGES = new Set(['newtab', 'search', 'settings', 'welcome', 'history', 'bookmarks', 'downloads', 'about', 'error']);
const CSP = "default-src 'self' ax:; script-src 'self' ax:; style-src 'self' ax: 'unsafe-inline'; img-src * data: blob: ax:; font-src 'self' ax: data:; connect-src 'self' ax:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";

function registerScheme() {
  protocol.registerSchemesAsPrivileged([{ scheme: 'ax', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
}

function resolveAx(urlStr) {
  let u; try { u = new URL(urlStr); } catch { return null; }
  const p = decodeURIComponent(u.pathname); let rel, base = ROOT;
  if (u.hostname === 'assets') rel = path.join('assets', p);
  else if (u.hostname === 'shell') rel = path.join('shell', p === '/' ? 'index.html' : p);
  else if (u.hostname === 'media') { base = path.join(ctx.dir, 'media'); rel = p; }
  else if (PAGES.has(u.hostname)) rel = path.join('pages', u.hostname, p === '/' || p === '' ? 'index.html' : p);
  else return null;
  const full = path.normalize(path.join(base, rel));
  return full.startsWith(base) ? full : null;
}

async function handleAx(req) {
  const f = resolveAx(req.url);
  if (!f || !fs.existsSync(f)) return new Response('<!doctype html><meta charset=utf-8><title>Page not found</title><body style="font:16px system-ui;background:#1A1D31;color:#E8EAF8;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><div style="font:800 64px system-ui;letter-spacing:-2px">404</div><p>There is no AX Browser page at this address.</p><p><a style="color:#7C8CFF" href="ax://newtab">Go to the new tab page</a></p></div>', { status: 404, headers: { 'content-type': 'text/html; charset=utf-8', 'Content-Security-Policy': CSP } });
  const r = await net.fetch(pathToFileURL(f).toString());
  const h = new Headers(r.headers); if (f.endsWith('.html')) h.set('Content-Security-Policy', CSP);
  if (f.endsWith('.js')) h.set('Content-Type', 'text/javascript'); if (f.endsWith('.css')) h.set('Content-Type', 'text/css');
  return new Response(r.body, { status: r.status, headers: h });
}

function userAgent() {
  const custom = ctx.s('browsing.userAgent'); if (custom) return custom;
  const plat = process.platform === 'win32' ? 'Windows NT 10.0; Win64; x64' : process.platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7' : 'X11; Linux x86_64';
  return `Mozilla/5.0 (${plat}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
}

const AUTO_ALLOW = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'keyboardLock', 'speaker-selection', 'window-management', 'display-capture']);
const DESCRIBE = { media: 'use your camera or microphone', geolocation: 'know your location', notifications: 'show notifications', 'clipboard-read': 'read your clipboard', midi: 'use MIDI devices' };

function setupPermissions(ses, isPrivate) {
  ses.setPermissionRequestHandler(async (wc, permission, cb, details) => {
    if (AUTO_ALLOW.has(permission)) return cb(true);
    const policy = (ctx.s('browsing.permissions') || {})[permission];
    if (policy === 'allow') return cb(true);
    if (policy === 'block' || policy === undefined) return cb(false);
    let host = ''; try { host = new URL(details.requestingUrl).hostname; } catch { return cb(false); }
    const key = host + '|' + permission, saved = ctx.sites.data.perms[key];
    if (saved) return cb(saved === 'allow');
    let what = DESCRIBE[permission] || permission;
    if (permission === 'media') { const t = details.mediaTypes || []; what = t.includes('video') && t.includes('audio') ? 'use your camera and microphone' : t.includes('video') ? 'use your camera' : 'use your microphone'; }
    const r = await dialog.showMessageBox({ type: 'question', buttons: ['Allow', 'Block'], defaultId: 1, cancelId: 1, title: 'Permission request', message: `${host} wants to ${what}`, checkboxLabel: 'Remember my choice for this site', checkboxChecked: false });
    const ok = r.response === 0;
    if (r.checkboxChecked && !isPrivate) { ctx.sites.data.perms[key] = ok ? 'allow' : 'block'; ctx.sites.save(); }
    cb(ok);
  });
  ses.setPermissionCheckHandler((wc, permission, origin) => {
    if (AUTO_ALLOW.has(permission)) return true;
    let host = ''; try { host = new URL(origin).hostname; } catch { return false; }
    return ctx.sites.data.perms[host + '|' + permission] === 'allow' || (ctx.s('browsing.permissions') || {})[permission] === 'allow';
  });
}

const done = new WeakSet();
function setup(ses, { filter = true, isPrivate = false } = {}) {
  if (done.has(ses)) return ses; done.add(ses);
  ses.protocol.handle('ax', handleAx);
  ses.setUserAgent(userAgent());
  if (filter) blocker.install(ses, () => ({ ...ctx.s('browsing'), _httpAllowed: ctx.httpAllowed }), (wcId) => {
    const { Tab } = require('./tab'); const t = Tab.byWc.get(wcId); if (t) { t.blocked++; t.owner.pushState(); }
  }, wcId => { const { Tab } = require('./tab'); const t = Tab.byWc.get(wcId); return !!(t && (ctx.sites.data.noblock || {})[require('./util').hostOf(t.url)]); });
  setupPermissions(ses, isPrivate);
  downloads.track(ses, isPrivate);
  return ses;
}

let privCount = 0; const privSessions = new Set();
function privateSession() { const s = session.fromPartition('ax-private-' + Date.now() + '-' + (++privCount)); privSessions.add(s); return setup(s, { isPrivate: true }); }
function dropPrivateSession(s) {
  if (!privSessions.has(s)) return; privSessions.delete(s);
  if ([...ctx.windows].some(w => w.session === s)) return;
  s.clearStorageData().catch(() => {}); s.clearCache().catch(() => {});
}
function claudeSession() { return setup(session.fromPartition('persist:claude'), { filter: false }); }

module.exports = { registerScheme, setup, privateSession, dropPrivateSession, claudeSession, userAgent, resolveAx };
