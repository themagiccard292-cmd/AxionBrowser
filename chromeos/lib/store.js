// Settings + secrets for the extension (chrome.storage.local). Same shape as the desktop app's settings.
import { DEFAULT_SETTINGS, AI_PRESETS, SEARCH_ENGINES } from './presets.js';
import { resolveProvider } from './ai.js';

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
export function deepMerge(base, over) {
  if (!isObj(base) || !isObj(over)) return over === undefined ? base : over;
  const out = { ...base }; for (const k of Object.keys(over)) out[k] = isObj(base[k]) && isObj(over[k]) ? deepMerge(base[k], over[k]) : over[k]; return out;
}
export async function getSettings() { const { settings } = await chrome.storage.local.get('settings'); return deepMerge(structuredClone(DEFAULT_SETTINGS), settings || {}); }
export async function patchSettings(patch) { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: deepMerge(settings || {}, patch) }); }
export async function getKey(id) { const { secrets } = await chrome.storage.local.get('secrets'); return (secrets && secrets[id]) || ''; }
export async function setKey(id, key) { const { secrets } = await chrome.storage.local.get('secrets'); const s = { ...(secrets || {}) }; if (key) s[id] = key; else delete s[id]; await chrome.storage.local.set({ secrets: s }); }
export async function hasKeys() { const { secrets } = await chrome.storage.local.get('secrets'); return Object.fromEntries(Object.keys(secrets || {}).map(k => [k, true])); }

/** Settings as the UI sees them: never includes key values, only which providers have one. */
export async function publicSettings() { const s = await getSettings(); s._keys = await hasKeys(); s._encrypted = false; return s; }

export async function engines() { return [...SEARCH_ENGINES, ...((await getSettings()).customEngines || [])]; }
export async function currentEngine() {
  const s = await getSettings(); const e = (await engines()).find(x => x.id === s.searchEngine) || SEARCH_ENGINES[0];
  return e.id === 'ax' ? { ...e, url: chrome.runtime.getURL('pages/search.html') + '?q=%s' } : e;
}
export async function activeProvider() {
  const s = await getSettings(); const id = s.ai.active; if (!id || id === 'none') return null;
  return resolveProvider(id, (s.ai.providers || {})[id]);
}
export { AI_PRESETS };
