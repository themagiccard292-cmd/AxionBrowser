// Decisions shared by the side panel, the new tab page and the options page.
import { getSettings, getKey, hasKeys } from './store.js';
import { resolveProvider } from './ai.js';
import { AI_PRESETS } from './presets.js';

/** Which provider the Agent uses (same rules as the desktop app). Throws a friendly error when none can. */
export async function resolveAgentProvider() {
  const s = await getSettings(); const ag = s.ai.agent || {}; const keys = await hasKeys(); const active = s.ai.active;
  const mk = id => resolveProvider(id, (s.ai.providers || {})[id]); let p = null;
  if (ag.provider) p = mk(ag.provider);
  else if (active && active !== 'none' && active !== 'claude-web') p = mk(active);
  else if (keys.anthropic) p = mk('anthropic');
  else { const any = AI_PRESETS.find(x => x.needsKey && keys[x.id] && x.vision); if (any) p = mk(any.id); }
  if (!p) throw new Error('Agent mode needs an API key. Claude on a subscription runs on claude.ai, which AX can’t drive — add a key in Settings (a Claude API key works well) and choose it as the Agent assistant.');
  const mode = ag.vision || 'auto'; const vision = mode === 'on' ? true : mode === 'off' ? false : p.vision === true;
  return { provider: p, key: await getKey(p.id), vision, settings: s };
}

/** Hand a request to the side panel and open it (must run inside a user gesture). */
export async function askPanel(req, windowId) {
  await chrome.storage.session.set({ 'ax.pending': { ...req, ts: Date.now() } });
  try { await chrome.sidePanel.open({ windowId: windowId ?? (await chrome.windows.getCurrent()).id }); } catch { /* not a gesture / unsupported */ }
}
