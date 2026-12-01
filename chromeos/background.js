// AX Browser for Chromebook — background service worker: right-click menus, omnibox keyword, ad blocking, shortcuts.
import { getSettings, activeProvider } from './lib/store.js';
import { PROMPTS } from './lib/prompts.js';
import { pageContext } from './lib/tabctx.js';
import * as search from './lib/search.js';

const MENUS = [
  { id: 'ax-ask', title: 'Ask AX about “%s”', contexts: ['selection'] },
  { id: 'ax-explain', title: 'Explain this', contexts: ['selection'], parentId: 'ax-more' },
  { id: 'ax-summarize', title: 'Summarize', contexts: ['selection'], parentId: 'ax-more' },
  { id: 'ax-translate', title: 'Translate', contexts: ['selection'], parentId: 'ax-more' },
  { id: 'ax-define', title: 'Define', contexts: ['selection'], parentId: 'ax-more' },
  { id: 'ax-page', title: 'Ask AX about this page', contexts: ['page', 'frame'] },
  { id: 'ax-page-summary', title: 'Summarize this page', contexts: ['page', 'frame'], parentId: 'ax-page-more' },
  { id: 'ax-page-keypoints', title: 'Key points', contexts: ['page', 'frame'], parentId: 'ax-page-more' },
  { id: 'ax-page-agent', title: 'Have the agent do something here…', contexts: ['page', 'frame'], parentId: 'ax-page-more' }
];

async function buildMenus() {
  await chrome.contextMenus.removeAll();
  const p = await activeProvider(); const name = p ? p.short : 'AI';
  chrome.contextMenus.create({ id: 'ax-ask', title: `✦ Ask ${name} about “%s”`, contexts: ['selection'] });
  chrome.contextMenus.create({ id: 'ax-more', title: `More ${name} actions`, contexts: ['selection'] });
  chrome.contextMenus.create({ id: 'ax-page', title: `✦ Ask ${name} about this page`, contexts: ['page'] });
  chrome.contextMenus.create({ id: 'ax-page-more', title: `More ${name} actions`, contexts: ['page'] });
  for (const m of MENUS.filter(m => m.parentId)) chrome.contextMenus.create(m);
}

async function syncBlocking() {
  const s = await getSettings(); const on = s.browsing.blockAds || s.browsing.blockTrackers;
  await chrome.declarativeNetRequest.updateEnabledRulesets(on ? { enableRulesetIds: ['ads'] } : { disableRulesetIds: ['ads'] });
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  await buildMenus(); await syncBlocking();
});
chrome.runtime.onStartup.addListener(() => { buildMenus(); syncBlocking(); });
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.settings) { buildMenus(); syncBlocking(); } });

/** Menu click → side panel (or claude.ai for subscription users). Runs inside the click's user gesture. */
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const id = String(info.menuItemId); const p = await activeProvider();
  const sel = (info.selectionText || '').trim(); let action = 'ask', page = false, autoSend = false;
  if (id === 'ax-explain') { action = 'explain'; autoSend = true; } else if (id === 'ax-summarize') { action = 'summarize'; autoSend = true; }
  else if (id === 'ax-translate') { action = 'translate'; autoSend = true; } else if (id === 'ax-define') { action = 'define'; autoSend = true; }
  else if (id === 'ax-page') { page = true; } else if (id === 'ax-page-summary') { action = 'page-summary'; page = true; autoSend = true; }
  else if (id === 'ax-page-keypoints') { action = 'page-keypoints'; page = true; autoSend = true; }
  else if (id === 'ax-page-agent') { await chrome.storage.session.set({ 'ax.pending': { kind: 'agent', task: '', ts: Date.now() } }); return chrome.sidePanel.open({ tabId: tab.id }); }
  else if (id !== 'ax-ask') return;
  const req = { kind: 'ask', action, quote: sel, page, autoSend };

  if (p && p.kind === 'claude-web') {                          // subscription: open claude.ai with the prompt filled in
    let msg = (PROMPTS[action] || PROMPTS.ask)(sel) || (sel ? `About this text:\n\n"""\n${sel}\n"""\n\n` : '');
    if (page) { const c = await pageContext(tab.id, 5000); if (c) msg += `\n\nPage: ${c.title} (${c.url})\n\n${c.text}`; }
    return chrome.tabs.create({ url: 'https://claude.ai/new?q=' + encodeURIComponent(msg.slice(0, 7500)), index: tab.index + 1 });
  }
  await chrome.storage.session.set({ 'ax.pending': { ...req, ts: Date.now() } });
  await chrome.sidePanel.open({ tabId: tab.id });
});

chrome.commands.onCommand.addListener(async (cmd, tab) => {
  if (cmd === 'open-agent') await chrome.storage.session.set({ 'ax.pending': { kind: 'agent', task: '', ts: Date.now() } });
  if (tab) await chrome.sidePanel.open({ tabId: tab.id });
});

/** Type "ax" + space in the address bar, then a query, to search with AX Search. */
chrome.omnibox.setDefaultSuggestion({ description: 'Search with AX Search: %s' });
chrome.omnibox.onInputChanged.addListener(async (text, suggest) => {
  const items = (await search.suggest('ddg', text)).map(s => ({ content: s, description: s.replace(/[<>&]/g, '') })); suggest(items);
});
chrome.omnibox.onInputEntered.addListener((text, disposition) => {
  const url = chrome.runtime.getURL('pages/search.html') + '?q=' + encodeURIComponent(text);
  if (disposition === 'currentTab') chrome.tabs.update({ url }); else chrome.tabs.create({ url, active: disposition === 'newForegroundTab' });
});
