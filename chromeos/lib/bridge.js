// Gives extension pages the same `window.ax` API the desktop app's pages use, so the new-tab, search and settings
// UI code is shared. Channels not listed here simply don't exist on Chromebook.
import { publicSettings, patchSettings, setKey, getKey, engines, currentEngine, getSettings } from './store.js';
import { AI_PRESETS } from './presets.js';
import * as ai from './ai.js';
import * as search from './search.js';
import { resolveInput } from './util.js';
import { resolveAgentProvider, askPanel } from './runtime.js';

const listeners = new Map();
const emit = (c, ...a) => (listeners.get(c) || []).forEach(f => f(...a));
chrome.storage.onChanged.addListener(async (ch, area) => { if (area === 'local' && (ch.settings || ch.secrets)) emit('settings:changed', await publicSettings()); });

const faviconUrl = u => chrome.runtime.getURL('/_favicon/') + '?pageUrl=' + encodeURIComponent(u) + '&size=32';
const host = u => { try { return new URL(u).hostname; } catch { return ''; } };
function toast(msg) {
  let t = document.getElementById('ax-toast'); if (!t) { t = document.createElement('div'); t.id = 'ax-toast'; t.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);background:var(--surface2,#2C3152);color:var(--text,#fff);border:1px solid var(--border,#343A5E);padding:9px 18px;border-radius:99px;z-index:99;font:13.5px system-ui;box-shadow:var(--shadow)'; document.body.appendChild(t); }
  t.textContent = msg; t.style.display = ''; clearTimeout(t._t); t._t = setTimeout(() => { t.style.display = 'none'; }, 2600);
}
async function go(url, newTab) { if (newTab) await chrome.tabs.create({ url }); else location.href = url; }
const mergedProvider = async (id, override) => { const s = await getSettings(); return ai.resolveProvider(id, { ...(s.ai.providers || {})[id], ...(override || {}) }); };

const handlers = {
  'settings:get': () => publicSettings(),
  'settings:set': async p => { await patchSettings(p); return publicSettings(); },
  presets: async () => ({ ai: AI_PRESETS, engines: await engines() }),
  favicons: () => new Proxy({}, { get: (_, h) => typeof h === 'string' && h ? faviconUrl('https://' + h + '/') : undefined }),
  topsites: async () => (await chrome.topSites.get()).slice(0, 10).map(t => ({ url: t.url, title: t.title, host: host(t.url), favicon: faviconUrl(t.url) })),
  'history:list': async (o = {}) => (await chrome.history.search({ text: o.q || '', maxResults: o.limit || 100, startTime: 0 })).map(h => ({ url: h.url, title: h.title, ts: h.lastVisitTime })).sort((a, b) => b.ts - a.ts),
  'suggest:newtab': async text => {
    const q = String(text || '').trim(); if (!q) return []; const out = []; const c = search.calc(q); if (c) out.push({ type: 'calc', value: c.value, title: c.expression, url: '' });
    const bms = await chrome.bookmarks.search(q).catch(() => []); for (const b of bms.filter(b => b.url).slice(0, 3)) out.push({ type: 'bookmark', title: b.title, url: b.url });
    const hs = await chrome.history.search({ text: q, maxResults: 5 }).catch(() => []); for (const h of hs) out.push({ type: 'history', title: h.title, url: h.url });
    const seen = new Set(); return out.filter(o => { const k = o.url || o.value; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
  },
  'ai:setKey': async (id, key) => { await setKey(id, String(key || '').trim()); return !!(await getKey(id)); },
  'ai:models': async (id, o) => { try { return { models: await ai.listModels(await mergedProvider(id, o), await getKey(id)) }; } catch (e) { return { error: e.message, models: [] }; } },
  'ai:test': async (id, o) => {
    const p = await mergedProvider(id, o); if (p.kind === 'claude-web') return { ok: true, text: 'Claude on a subscription opens claude.ai in a tab — nothing to test here.' };
    try { const t = await ai.chat({ provider: p, apiKey: await getKey(id), messages: [{ role: 'user', content: 'Reply with the single word: ready' }], maxTokens: 20, temperature: 0, signal: AbortSignal.timeout(20000) }); return { ok: true, text: t.trim().slice(0, 80) }; }
    catch (e) { return { ok: false, text: e.message }; }
  },
  'agent:info': async () => { try { const r = await resolveAgentProvider(); return { ok: true, provider: r.provider.label, model: r.provider.model, vision: r.vision }; } catch (e) { return { ok: false, error: e.message }; } },
  'ai:ask': async o => {
    if (o.action === 'agent') return askPanel({ kind: 'agent', task: String(o.text || '') });
    return askPanel({ kind: 'ask', ...o });
  },
  'nav:go': async (input, o = {}) => { const u = resolveInput(input, (await currentEngine()).url); if (u) await go(u, o.newTab); return true; },
  'nav:open': async (url, o = {}) => {
    if (typeof url === 'string' && url.startsWith('ax://settings')) { await chrome.runtime.openOptionsPage(); return true; }
    await go(/^https?:|^chrome-extension:/.test(url) ? url : resolveInput(url, (await currentEngine()).url), o.newTab); return true;
  },
  'search:web': (q, page) => search.webSearch(q, { page: page || 1 }),
  'search:bang': q => search.bang(q),
  toast: m => { toast(String(m).slice(0, 160)); return true; }
};

window.ax = {
  platform: 'chromeos', pathFor: () => '',
  invoke: async (c, ...a) => { const h = handlers[c]; if (!h) throw new Error('Not available on Chromebook: ' + c); return h(...a); },
  on: (c, cb) => { if (!listeners.has(c)) listeners.set(c, new Set()); listeners.get(c).add(cb); return () => listeners.get(c).delete(cb); }
};
