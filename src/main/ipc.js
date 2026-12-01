'use strict';
const { ipcMain, dialog, shell, app, session, net } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const ctx = require('./ctx');
const { AXWindow } = require('./window');
const { commandList, showAppMenu, showTabMenu } = require('./commands');
const downloads = require('./downloads');
const search = require('./search');
const ai = require('./ai');
const { resolveInput, hostOf } = require('./util');
const { AI_PRESETS } = require('./defaults');

const trusted = e => e.senderFrame && e.sender.mainFrame === e.senderFrame && String(e.senderFrame.url).startsWith('ax://');
/** Handler for the browser UI only (the shell). */
const S = (ch, fn) => ipcMain.handle(ch, (e, ...a) => { const w = AXWindow.fromShell(e.sender); if (!w || !trusted(e)) throw new Error('forbidden'); return fn(w, ...a); });
/** Handler for any internal ax:// page (shell or new-tab / settings / …). `w` may be null. */
const A = (ch, fn) => ipcMain.handle(ch, (e, ...a) => { if (!trusted(e)) throw new Error('forbidden'); return fn(AXWindow.fromWebContents(e.sender) || AXWindow.last(), ...a); });

const BASE_SYSTEM = 'You are the AI assistant built into AX Browser, a browser made by DZA Devs. Be accurate, concise and helpful. Format with Markdown. When page content is provided, ground your answer in it and say so if the page does not cover the question.';
const controllers = new Map();

function register() {
  ai.setFetch((u, o) => net.fetch(u, o));
  search.setFetch((u, o) => net.fetch(u, o));

  /* ----- shell lifecycle & layout ----- */
  S('shell:ready', w => { w.onShellReady(); return { settings: ctx.publicSettings(), commands: commandList(), private: w.private, platform: process.platform, version: app.getVersion() }; });
  S('layout:set', (w, r) => w.setRects(r));
  S('ui:titlebar', (w, h) => w.setTitlebarHeight(h));
  S('overlay:begin', w => w.overlayBegin());
  S('overlay:end', w => w.overlayEnd());

  /* ----- tabs & navigation ----- */
  S('tab:new', (w, o = {}) => w.newTab(o.url || 'ax://newtab', { afterId: o.afterId || null }) && true);
  S('tab:close', (w, id) => { w.closeTab(id); return true; });
  S('tab:activate', (w, id) => { w.activate(id); return true; });
  S('tab:move', (w, id, to) => { w.moveTab(id, to); return true; });
  S('tab:menu', (w, id) => showTabMenu(w, id));
  S('tab:toggleMute', (w, id) => { const t = w.tab(id); if (t) t.setMuted(!t.muted); });
  S('cmd:run', (w, id, args) => { w.run(id, args); return true; });
  S('menu:app', (w, x, y) => showAppMenu(w, x, y));
  S('find:do', (w, o) => { const a = w.active(); if (!a || !a.wc) return; if (!o.text) { a.wc.stopFindInPage('clearSelection'); return; } a.wc.findInPage(o.text, { forward: o.forward !== false, findNext: !!o.findNext, matchCase: !!o.matchCase }); });
  S('find:stop', w => { const a = w.active(); if (a && a.wc) a.wc.stopFindInPage('clearSelection'); });
  S('page:focus', w => { const a = w.active(); if (a && a.wc) a.wc.focus(); });
  S('open:path', (w, p) => { if (p) w.newTab(pathToFileURL(p).toString()); });
  A('toast', (w, msg) => { w.toast(String(msg).slice(0, 160)); return true; });
  S('agent:start', (w, task) => require('./agent').start(w, task));
  S('agent:stop', w => require('./agent').stop(w));
  S('agent:decision', (w, id, allow, remember) => { if (w.agent) w.agent.decide(id, allow, remember); return true; });
  S('agent:running', w => !!w.agent);
  A('agent:info', () => { try { const r = require('./agent').resolveAgentProvider(); return { ok: true, provider: r.provider.label, model: r.provider.model, vision: r.vision }; } catch (e) { return { ok: false, error: e.message }; } });
  S('menu:popup', (w, items, pos) => new Promise(resolve => {
    const { Menu } = require('electron');
    const tpl = items.map(it => it.type === 'separator' ? { type: 'separator' } : { label: it.label, type: it.type || 'normal', checked: !!it.checked, enabled: it.enabled !== false, click: () => resolve(it.id) });
    Menu.buildFromTemplate(tpl).popup({ window: w.win, x: pos ? Math.round(pos.x * w.scale) : undefined, y: pos ? Math.round(pos.y * w.scale) : undefined, callback: () => resolve(null) });
  }));
  S('claude:cmd', (w, c) => w.claudeCmd(c));
  S('claude:ensure', w => { w.ensureClaude(); return true; });
  S('claude:load', (w, url) => w.claudeLoad(url));
  S('page:context', (w, max) => w.pageContext(max || 12000));

  /* ----- omnibox suggestions ----- */
  const localSuggest = (w, text) => {
    const q = String(text || '').trim().toLowerCase(); const out = [];
    if (!q) return out;
    const toks = q.split(/\s+/); const hit = s => toks.every(t => s.includes(t));
    const calc = search.calc(String(text)); if (calc) out.push({ type: 'calc', value: calc.value, title: calc.expression, url: '' });
    for (const t of w.tabs) if (t.id !== w.activeId && hit((t.title + ' ' + t.url).toLowerCase())) out.push({ type: 'tab', title: t.title || t.url, url: t.url, tabId: t.id });
    for (const b of ctx.bookmarks.data) if (hit((b.title + ' ' + b.url).toLowerCase())) out.push({ type: 'bookmark', title: b.title, url: b.url });
    if (!w.private) {
      const seen = new Map();
      for (let i = ctx.history.data.length - 1; i >= 0 && seen.size < 400; i--) {
        const v = ctx.history.data[i]; if (!/^https?:/.test(v.url)) continue;
        const e = seen.get(v.url) || { type: 'history', title: v.title, url: v.url, n: 0, ts: v.ts }; e.n++; if (!e.title) e.title = v.title; seen.set(v.url, e);
      }
      const hs = [...seen.values()].filter(e => hit((e.title + ' ' + e.url).toLowerCase())).sort((a, b) => (b.n - a.n) || (b.ts - a.ts));
      out.push(...hs.slice(0, 6));
    }
    const dedupe = new Set(); return out.filter(o => { const k = o.url || o.value; if (dedupe.has(k)) return false; dedupe.add(k); return true; }).slice(0, 8);
  };
  S('suggest:local', localSuggest);
  A('suggest:newtab', (w, text) => localSuggest(w, text));
  S('suggest:remote', async (w, text) => {
    if (!ctx.s('browsing.suggestions') || w.private) return [];
    return (await search.suggest(ctx.engine().suggest, text)).map(s => ({ type: 'search', title: s, url: ctx.engine().url.replace('%s', encodeURIComponent(s)), text: s }));
  });

  /* ----- AI chat (API-key providers) ----- */
  S('ai:chat', async (w, { requestId, messages, includePage }) => {
    const provider = ctx.provider(); if (!provider) throw new Error('No AI provider selected. Open Settings → AI.');
    if (provider.kind === 'claude-web') throw new Error('Claude (Pro / Max) runs inside the sidebar on claude.ai.');
    let system = BASE_SYSTEM; const extra = ctx.s('ai.systemPrompt'); if (extra) system += '\n\nUser instructions:\n' + extra;
    if (includePage) {
      const c = await w.pageContext(12000);
      if (c) system += `\n\nThe user is viewing: ${c.title} (${c.url})\n${c.selection ? `Selected text: """${c.selection}"""\n` : ''}Page content (may be truncated):\n"""\n${c.text}\n"""`;
    }
    const ac = new AbortController(); controllers.set(requestId, ac);
    const send = (type, data) => w.send('ai:stream', { requestId, type, data });
    ai.chat({
      provider, apiKey: ctx.secrets.get(provider.id), messages, system, temperature: ctx.s('ai.temperature'), maxTokens: ctx.s('ai.maxTokens'),
      signal: ac.signal, onToken: t => send('delta', t)
    }).then(() => send('done')).catch(e => send('error', ac.signal.aborted ? '' : (e.cause?.code === 'ECONNREFUSED' ? 'Could not reach ' + provider.baseUrl + ' — is it running?' : e.message)))
      .finally(() => controllers.delete(requestId));
    return true;
  });
  S('ai:abort', (w, id) => { const c = controllers.get(id); if (c) c.abort(); });
  S('chats:list', () => ctx.chats.data.map(c => ({ id: c.id, title: c.title, updated: c.updated })).sort((a, b) => b.updated - a.updated).slice(0, 60));
  S('chats:get', (w, id) => ctx.chats.data.find(c => c.id === id) || null);
  S('chats:save', (w, chat) => {
    const d = ctx.chats.data; const i = d.findIndex(c => c.id === chat.id); chat.updated = Date.now();
    if (i >= 0) d[i] = chat; else d.push(chat);
    if (d.length > 80) d.splice(0, d.length - 80); ctx.chats.save(); return true;
  });
  S('chats:delete', (w, id) => { const d = ctx.chats.data; const i = d.findIndex(c => c.id === id); if (i >= 0) { d.splice(i, 1); ctx.chats.save(); } });

  /* ----- internal pages: settings, AI, data ----- */
  A('settings:get', () => ctx.publicSettings());
  A('settings:set', (w, patch) => { ctx.patchSettings(patch); return ctx.publicSettings(); });
  A('settings:reset', async () => {
    const r = await dialog.showMessageBox({ type: 'warning', buttons: ['Reset settings', 'Cancel'], defaultId: 1, cancelId: 1, message: 'Reset all AX Browser settings?', detail: 'Bookmarks, history and saved API keys are not affected.' });
    if (r.response !== 0) return null;
    const keep = { setupDone: true }; ctx.settings.reset(); ctx.settings.patch(keep); ctx.broadcast('settings:changed', ctx.publicSettings()); ctx.windows.forEach(w => w.applySettings()); return ctx.publicSettings();
  });
  A('settings:export', async () => {
    const r = await dialog.showSaveDialog({ defaultPath: 'ax-browser-settings.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled) return false; const s = JSON.parse(JSON.stringify(ctx.settings.data)); delete s.session; fs.writeFileSync(r.filePath, JSON.stringify(s, null, 2)); return true;
  });
  A('settings:import', async () => {
    const r = await dialog.showOpenDialog({ filters: [{ name: 'JSON', extensions: ['json'] }], properties: ['openFile'] });
    if (r.canceled) return null;
    try { const j = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')); delete j.session; ctx.patchSettings(j); return ctx.publicSettings(); } catch { return { error: 'That file is not a valid AX Browser settings export.' }; }
  });
  A('update:state', () => ctx.updater.state());
  A('update:check', () => ctx.updater.check());
  A('update:download', () => ctx.updater.download());
  A('update:install', () => ctx.updater.install());
  A('app:info', () => ({ version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node, platform: process.platform, arch: process.arch, userData: ctx.dir, encrypted: ctx.secrets.encrypted() }));
  A('commands:list', () => commandList().filter(c => c.keys));
  A('sites:list', () => ({ perms: Object.entries(ctx.sites.data.perms || {}).map(([key, value]) => { const [host, perm] = key.split('|'); return { key, host, perm, value }; }), noblock: Object.keys(ctx.sites.data.noblock || {}) }));
  A('sites:remove', (w, kind, key) => { const d = kind === 'perm' ? ctx.sites.data.perms : ctx.sites.data.noblock; if (d) delete d[key]; ctx.sites.save(); return true; });
  S('site:noblock', (w, host, on) => { if (!host) return false; const nb = (ctx.sites.data.noblock = ctx.sites.data.noblock || {}); if (on) nb[host] = true; else delete nb[host]; ctx.sites.save(); const a = w.active(); if (a) a.reload(false); return true; });
  S('site:blocking', (w, host) => !(ctx.sites.data.noblock || {})[host]);
  A('presets', () => ({ ai: AI_PRESETS, engines: ctx.engines() }));
  A('ai:setKey', (w, id, key) => { ctx.secrets.set(id, String(key || '').trim()); ctx.broadcast('settings:changed', ctx.publicSettings()); return ctx.secrets.has(id); });
  A('ai:models', async (w, id, override) => {
    const p = ai.resolveProvider(id, { ...(ctx.s('ai.providers') || {})[id], ...(override || {}) });
    try { return { models: await ai.listModels(p, ctx.secrets.get(id)) }; } catch (e) { return { error: e.message, models: [] }; }
  });
  A('ai:test', async (w, id, override) => {
    const p = ai.resolveProvider(id, { ...(ctx.s('ai.providers') || {})[id], ...(override || {}) });
    if (p.kind === 'claude-web') return { ok: true, text: 'Claude (Pro / Max) signs in on claude.ai inside the sidebar — nothing to test here.' };
    try { const text = await ai.chat({ provider: p, apiKey: ctx.secrets.get(id), messages: [{ role: 'user', content: 'Reply with the single word: ready' }], maxTokens: 20, temperature: 0, signal: AbortSignal.timeout(20000) }); return { ok: true, text: text.trim().slice(0, 80) }; }
    catch (e) { return { ok: false, text: e.message }; }
  });
  A('ai:ask', (w, o) => { w.askAI(o); return true; });
  A('nav:go', (w, input, o = {}) => { w.go(input, o); return true; });
  A('nav:open', (w, url, o = {}) => { if (o.newTab) w.newTab(resolveInput(url, ctx.engine().url)); else w.go(url); return true; });
  A('search:web', (w, q, page) => search.webSearch(q, { page: page || 1 }));
  A('search:bang', (w, q) => search.bang(q));
  A('topsites', () => { const fav = ctx.sites.data.fav || {}; return ctx.topSites(10).map(s => ({ ...s, favicon: fav[s.host] || '' })); });
  A('favicons', () => ctx.sites.data.fav || {});

  A('bookmarks:list', () => ctx.bookmarks.data);
  A('bookmarks:add', (w, b) => ctx.addBookmark(b));
  A('bookmarks:remove', (w, id) => ctx.removeBookmark(id));
  A('bookmarks:update', (w, id, patch) => { const b = ctx.bookmarks.data.find(x => x.id === id); if (b) { Object.assign(b, patch); ctx.bookmarks.save(); ctx.broadcast('bookmarks:changed'); } });
  A('bookmarks:import', async () => {
    const r = await dialog.showOpenDialog({ filters: [{ name: 'Bookmarks', extensions: ['html', 'htm', 'json'] }], properties: ['openFile'] });
    if (r.canceled) return 0; const txt = fs.readFileSync(r.filePaths[0], 'utf8'); let n = 0;
    if (r.filePaths[0].endsWith('.json')) { try { for (const b of JSON.parse(txt)) if (b.url && !ctx.findBookmark(b.url)) { ctx.addBookmark(b); n++; } } catch { /* ignore */ } }
    else {
      const stack = []; const re = /<H3[^>]*>([\s\S]*?)<\/H3>|<\/DL>|<A\s[^>]*HREF="([^"]+)"[^>]*>([\s\S]*?)<\/A>/gi; let m;
      while ((m = re.exec(txt))) {
        if (m[1] !== undefined) stack.push(m[1].replace(/<[^>]+>/g, '').trim()); else if (m[2] === undefined) stack.pop();
        else if (/^https?:/i.test(m[2]) && !ctx.findBookmark(m[2])) { ctx.addBookmark({ title: m[3].replace(/<[^>]+>/g, '').trim() || m[2], url: m[2], folder: stack[stack.length - 1] || '', bar: stack.length <= 1 }); n++; }
      }
    }
    return n;
  });
  A('bookmarks:export', async () => {
    const r = await dialog.showSaveDialog({ defaultPath: 'ax-bookmarks.html', filters: [{ name: 'HTML', extensions: ['html'] }, { name: 'JSON', extensions: ['json'] }] });
    if (r.canceled) return false;
    if (r.filePath.endsWith('.json')) fs.writeFileSync(r.filePath, JSON.stringify(ctx.bookmarks.data, null, 2));
    else {
      const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
      fs.writeFileSync(r.filePath, '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n' +
        ctx.bookmarks.data.map(b => `  <DT><A HREF="${esc(b.url)}" ADD_DATE="${Math.round(b.ts / 1000)}">${esc(b.title)}</A>`).join('\n') + '\n</DL><p>\n');
    }
    return true;
  });

  A('history:list', (w, o = {}) => {
    const q = String(o.q || '').toLowerCase().trim(); const out = []; const h = ctx.history.data;
    for (let i = h.length - 1; i >= 0 && out.length < (o.limit || 500); i--) { const v = h[i]; if (!q || (v.title + ' ' + v.url).toLowerCase().includes(q)) out.push({ ...v, i }); }
    return out;
  });
  A('history:remove', (w, ts, url) => { const h = ctx.history.data; const i = h.findIndex(v => v.ts === ts && v.url === url); if (i >= 0) { h.splice(i, 1); ctx.history.save(); } });
  A('history:clear', (w, range) => {
    const cut = { hour: 36e5, day: 864e5, week: 6048e5, month: 2592e6 }[range]; const h = ctx.history.data;
    if (!cut) h.length = 0; else { const t = Date.now() - cut; for (let i = h.length - 1; i >= 0; i--) if (h[i].ts >= t) h.splice(i, 1); }
    ctx.history.save(); ctx.broadcast('history:changed');
  });

  A('downloads:list', () => ({ items: downloads.all(), active: 0 }));
  A('downloads:act', (w, id, action) => downloads.act(id, action));
  A('downloads:clear', () => downloads.clearFinished());
  A('data:clear', async (w, o = {}) => {
    const ses = session.defaultSession;
    if (o.history) { ctx.history.data.length = 0; ctx.history.save(); }
    if (o.downloads) downloads.clearFinished();
    if (o.cache) await ses.clearCache();
    if (o.cookies) await ses.clearStorageData({ storages: ['cookies', 'localstorage', 'indexdb', 'serviceworkers', 'cachestorage', 'websql'] });
    if (o.permissions) { ctx.sites.data.perms = {}; ctx.sites.save(); }
    if (o.chats) { ctx.chats.data.length = 0; ctx.chats.save(); }
    ctx.broadcast('history:changed'); return true;
  });
  A('error:proceed', (w, url) => { const h = hostOf(url); ctx.allowInsecure.add(h); ctx.httpAllowed.add(h); const a = w && w.active(); if (a) a.load(url); });
  A('dialog:folder', async () => { const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? '' : r.filePaths[0]; });
  A('dialog:image', async () => {
    const r = await dialog.showOpenDialog({ filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'] }], properties: ['openFile'] });
    if (r.canceled) return ''; const dir = path.join(ctx.dir, 'media'); fs.mkdirSync(dir, { recursive: true });
    const name = 'bg-' + Date.now() + path.extname(r.filePaths[0]).toLowerCase(); fs.copyFileSync(r.filePaths[0], path.join(dir, name)); return 'ax://media/' + name;
  });
  A('default-browser:open', () => { if (process.platform === 'win32') shell.openExternal('ms-settings:defaultapps'); return process.platform === 'win32'; });
  A('extensions:list', () => session.defaultSession.extensions.getAllExtensions().map(e => ({ id: e.id, name: e.name, version: e.version, path: e.path })));
  A('extensions:add', async () => {
    const r = await dialog.showOpenDialog({ title: 'Choose an unpacked extension folder (with manifest.json)', properties: ['openDirectory'] });
    if (r.canceled) return null;
    try { const ext = await session.defaultSession.extensions.loadExtension(r.filePaths[0], { allowFileAccess: true }); const list = [...new Set([...(ctx.s('extensions') || []), r.filePaths[0]])]; ctx.settings.set('extensions', list); return { name: ext.name }; }
    catch (e) { return { error: e.message }; }
  });
  A('extensions:remove', (w, id) => {
    const ext = session.defaultSession.extensions.getAllExtensions().find(e => e.id === id);
    if (ext) { session.defaultSession.extensions.removeExtension(id); ctx.settings.set('extensions', (ctx.s('extensions') || []).filter(p => p !== ext.path)); } return true;
  });
}

module.exports = { register };
