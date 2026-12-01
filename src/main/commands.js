'use strict';
/** Every browser action lives here once; shortcuts, the ⋮ menu, the palette and the context menu all call these. */
const { Menu, MenuItem, dialog, clipboard, app, shell, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const ctx = require('./ctx');
const { readerScript } = require('./reader');
require('../renderer/assets/themes.js'); // registers globalThis.AXTheme (same engine the UI uses)
const { THEMES } = globalThis.AXTheme;

const COMMANDS = {};
const def = (id, label, keys, run, o = {}) => { COMMANDS[id] = { id, label, keys, run, ...o }; };
const win = () => require('./window').AXWindow;
const shellCmd = name => w => w.send('cmd', name);
const page = (id, url) => (w) => { const a = w.active(); if (a && a.url.startsWith(url.split('#')[0]) && !url.includes('#')) w.activate(a.id); else w.newTab(url, { afterId: w.activeId }); };
const withTab = fn => w => { const a = w.active(); if (a && a.wc) return fn(w, a); };

def('new-tab', 'New tab', ['ctrl+t'], w => w.newTab('ax://newtab', { afterId: null }));
def('new-window', 'New window', ['ctrl+n'], () => win().create());
def('new-private', 'New private window', ['ctrl+shift+n'], () => win().create({ private: true }));
def('close-tab', 'Close tab', ['ctrl+w', 'ctrl+f4'], w => w.closeTab(w.activeId));
def('reopen-tab', 'Reopen closed tab', ['ctrl+shift+t'], w => w.reopenTab());
def('next-tab', 'Next tab', ['ctrl+tab', 'ctrl+pagedown'], w => w.cycle(1));
def('prev-tab', 'Previous tab', ['ctrl+shift+tab', 'ctrl+pageup'], w => w.cycle(-1));
def('duplicate-tab', 'Duplicate tab', [], w => w.duplicateTab(w.activeId));
def('pin-tab', 'Pin or unpin tab', [], w => w.pinTab(w.activeId));
def('mute-tab', 'Mute or unmute tab', ['ctrl+m'], withTab((w, a) => a.setMuted(!a.muted)));
def('sleep-tab', 'Put this tab to sleep', [], (w) => { const a = w.active(); const o = w.tabs.find(t => t !== a); if (o) w.activate(o.id); if (a) a.sleep(); }, { hidden: false });
def('focus-omnibox', 'Focus address bar', ['ctrl+l', 'alt+d', 'f6'], shellCmd('focus-omnibox'));
def('find', 'Find in page', ['ctrl+f'], shellCmd('find'));
def('back', 'Go back', ['alt+left'], withTab((w, a) => a.back()));
def('forward', 'Go forward', ['alt+right'], withTab((w, a) => a.forward()));
def('reload', 'Reload', ['ctrl+r', 'f5'], withTab((w, a) => a.reload(false)));
def('hard-reload', 'Reload, ignoring cache', ['ctrl+shift+r', 'ctrl+f5'], withTab((w, a) => a.reload(true)));
def('stop', 'Stop loading', [], withTab((w, a) => a.stop()));
def('home', 'Go home', ['alt+home'], w => w.go(ctx.s('browsing.home') || 'ax://newtab'));
def('bookmark-page', 'Bookmark this page', ['ctrl+d'], shellCmd('bookmark-page'));
def('bookmarks-bar', 'Show or hide the bookmarks bar', ['ctrl+shift+b'], shellCmd('bookmarks-bar'));
def('bookmarks', 'Open bookmarks', ['ctrl+shift+o'], page('bookmarks', 'ax://bookmarks/'));
def('history', 'Open history', ['ctrl+h'], page('history', 'ax://history/'));
def('downloads', 'Open downloads', ['ctrl+j'], page('downloads', 'ax://downloads/'));
def('settings', 'Open settings', ['ctrl+,'], page('settings', 'ax://settings/'));
def('customize', 'Customize AX Browser', [], w => w.newTab('ax://settings/#appearance', { afterId: w.activeId }));
def('about', 'About AX Browser', [], page('about', 'ax://about/'));
def('clear-data', 'Clear browsing data…', ['ctrl+shift+delete'], w => w.newTab('ax://settings/#privacy', { afterId: w.activeId }));
def('toggle-ai', 'Toggle AI sidebar', ['ctrl+shift+l'], shellCmd('toggle-sidebar'));
def('ask-page', 'Summarize this page with AI', [], w => w.askAI({ action: 'page-summary', page: true, autoSend: true }));
def('agent', 'Run AX Agent on this tab…', ['ctrl+alt+a'], shellCmd('agent'));
def('ask-ai', 'Ask AI…', ['ctrl+shift+space'], shellCmd('focus-chat'));
def('zoom-in', 'Zoom in', ['ctrl+=', 'ctrl+shift+=', 'ctrl+add'], withTab((w, a) => a.setZoom(a.zoomLevel + 0.5)));
def('zoom-out', 'Zoom out', ['ctrl+-', 'ctrl+subtract'], withTab((w, a) => a.setZoom(a.zoomLevel - 0.5)));
def('zoom-reset', 'Reset zoom', ['ctrl+0'], withTab((w, a) => a.setZoom(0)));
def('fullscreen', 'Toggle full screen', ['f11'], w => w.win.setFullScreen(!w.win.isFullScreen()));
def('print', 'Print…', ['ctrl+p'], withTab((w, a) => a.wc.print()));
def('save-page', 'Save page as…', ['ctrl+s'], withTab(async (w, a) => {
  const r = await dialog.showSaveDialog({ defaultPath: path.join(app.getPath('downloads'), (a.title || 'page').replace(/[\\/:*?"<>|]/g, '_') + '.html'), filters: [{ name: 'Web page', extensions: ['html'] }] });
  if (!r.canceled && r.filePath) { await a.wc.savePage(r.filePath, 'HTMLComplete'); w.toast('Page saved'); }
}));
def('save-pdf', 'Save page as PDF…', [], withTab(async (w, a) => {
  const r = await dialog.showSaveDialog({ defaultPath: path.join(app.getPath('downloads'), (a.title || 'page').replace(/[\\/:*?"<>|]/g, '_') + '.pdf'), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (!r.canceled && r.filePath) { fs.writeFileSync(r.filePath, await a.wc.printToPDF({ printBackground: true })); w.toast('PDF saved'); }
}));
def('screenshot', 'Take a screenshot of this page', ['ctrl+shift+s'], withTab(async (w, a) => {
  const img = await a.wc.capturePage(); const dir = path.join(app.getPath('pictures'), 'AX Screenshots');
  fs.mkdirSync(dir, { recursive: true }); const file = path.join(dir, 'ax-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.png');
  fs.writeFileSync(file, img.toPNG()); clipboard.writeImage(img); w.toast('Screenshot saved and copied'); shell.showItemInFolder(file);
}));
def('view-source', 'View page source', ['ctrl+u'], withTab((w, a) => { if (/^https?:/.test(a.url)) w.newTab('view-source:' + a.url, { afterId: a.id }); }));
def('devtools', 'Developer tools', ['f12', 'ctrl+shift+i'], withTab((w, a) => a.wc.isDevToolsOpened() ? a.wc.closeDevTools() : a.wc.openDevTools({ mode: 'detach' })));
def('reader', 'Reader view', ['ctrl+alt+r'], withTab(async (w, a) => {
  if (!/^https?:/.test(a.url)) return w.toast('Reader view works on web pages');
  const v = globalThis.AXTheme.vars({ theme: ctx.s('appearance.theme'), accent: ctx.s('appearance.accent') }).vars;
  const r = await a.wc.executeJavaScript(readerScript({ bg: v['--bg'], fg: v['--text'], muted: v['--muted'], accent: v['--accent'], panel: v['--surface2'], font: "Georgia, 'Iowan Old Style', serif" }), true);
  if (r === 'none') w.toast("Couldn't find an article on this page");
}));
def('force-dark', 'Force dark mode on this page', ['ctrl+alt+d'], withTab((w, a) => a.toggleForceDark()));
def('pip', 'Picture in picture', [], withTab(async (w, a) => {
  const r = await a.wc.executeJavaScript(`(() => { const vs = [...document.querySelectorAll('video')]; const v = vs.filter(v => !v.paused && v.readyState > 2).sort((a, b) => b.videoWidth * b.videoHeight - a.videoWidth * a.videoHeight)[0] || vs[0];
    if (!v) return 'none'; if (document.pictureInPictureElement) { document.exitPictureInPicture(); return 'off'; } v.requestPictureInPicture(); return 'on'; })()`, true);
  if (r === 'none') w.toast('No video found on this page');
}));
def('toggle-tabs-layout', 'Switch between top and side tabs', ['ctrl+alt+v'], () => ctx.patchSettings({ appearance: { tabLayout: ctx.s('appearance.tabLayout') === 'top' ? 'left' : 'top' } }));
def('cycle-theme', 'Next theme', [], () => { const ids = Object.keys(THEMES); const cur = ids.indexOf(ctx.s('appearance.theme')); ctx.patchSettings({ appearance: { theme: ids[(cur + 1) % ids.length] } }); });
def('palette', 'Command palette', ['ctrl+k', 'ctrl+shift+p'], shellCmd('palette'));
def('quit', 'Quit AX Browser', ['ctrl+shift+q'], () => app.quit());

/* ---- keyboard ---- */
const SHORTCUTS = new Map();
for (const c of Object.values(COMMANDS)) for (const k of c.keys) SHORTCUTS.set(k, c.id);
const NAMES = { ' ': 'space', ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', '+': '=', Add: 'add', Subtract: 'subtract', Escape: 'escape', Delete: 'delete', PageDown: 'pagedown', PageUp: 'pageup', Home: 'home', Tab: 'tab' };
function normalizeKey(input) {
  let k = input.key; if (k == null) return '';
  k = NAMES[k] || (k.length === 1 ? k.toLowerCase() : k.toLowerCase());
  return (input.control || input.meta ? 'ctrl+' : '') + (input.shift ? 'shift+' : '') + (input.alt ? 'alt+' : '') + k;
}
const pretty = k => k.split('+').map(p => p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1)).join('+');
function commandList() { return Object.values(COMMANDS).map(c => ({ id: c.id, label: c.label, keys: c.keys[0] ? pretty(c.keys[0]) : '' })); }

/* ---- native menus ---- */
const item = (id, label, extra = {}) => ({ label: label || COMMANDS[id].label, accelerator: COMMANDS[id]?.keys[0] && pretty(COMMANDS[id].keys[0]), registerAccelerator: false, ...extra });

function showAppMenu(w, x, y) {
  const run = id => () => w.run(id);
  const a = w.active();
  const t = [
    { ...item('new-tab'), click: run('new-tab') }, { ...item('new-window'), click: run('new-window') }, { ...item('new-private'), click: run('new-private') }, { type: 'separator' },
    { ...item('toggle-ai', 'AI sidebar'), click: run('toggle-ai') }, { ...item('bookmarks'), click: run('bookmarks') }, { ...item('history'), click: run('history') }, { ...item('downloads'), click: run('downloads') }, { type: 'separator' },
    { label: 'Zoom' + (a && a.zoomLevel ? ` (${Math.round(100 * Math.pow(1.2, a.zoomLevel))}%)` : ''), submenu: [
      { ...item('zoom-in'), click: run('zoom-in') }, { ...item('zoom-out'), click: run('zoom-out') }, { ...item('zoom-reset'), click: run('zoom-reset') }, { ...item('fullscreen'), click: run('fullscreen') }] },
    { label: 'Page tools', submenu: [
      { ...item('find'), click: run('find') }, { ...item('reader'), click: run('reader') }, { ...item('force-dark'), type: 'checkbox', checked: !!(a && a.forceDark), click: run('force-dark') }, { ...item('pip'), click: run('pip') },
      { type: 'separator' }, { ...item('print'), click: run('print') }, { ...item('save-page'), click: run('save-page') }, { ...item('save-pdf'), click: run('save-pdf') }, { ...item('screenshot'), click: run('screenshot') },
      { type: 'separator' }, { ...item('view-source'), click: run('view-source') }, { ...item('devtools'), click: run('devtools') }] },
    { type: 'separator' },
    { ...item('palette', 'Command palette'), click: run('palette') }, { ...item('customize'), click: run('customize') }, { ...item('settings'), click: run('settings') },
    { ...item('about'), click: run('about') }, { type: 'separator' }, { ...item('quit'), click: run('quit') }
  ];
  Menu.buildFromTemplate(t).popup({ window: w.win, x: Math.round(x * w.scale), y: Math.round(y * w.scale) });
}

function showTabMenu(w, id) {
  const t = w.tab(id); if (!t) return;
  const m = [
    { label: 'New tab to the right', click: () => w.newTab('ax://newtab', { afterId: id }) },
    { label: 'Reload', click: () => t.reload(false) },
    { label: 'Duplicate', click: () => w.duplicateTab(id) },
    { label: t.pinned ? 'Unpin tab' : 'Pin tab', click: () => w.pinTab(id) },
    { label: t.muted ? 'Unmute tab' : 'Mute tab', enabled: !t.sleeping, click: () => t.setMuted(!t.muted) },
    { label: 'Copy address', enabled: /^https?:/.test(t.url), click: () => clipboard.writeText(t.url) },
    { type: 'separator' },
    { label: 'Close tab', click: () => w.closeTab(id) },
    { label: 'Close other tabs', enabled: w.tabs.length > 1, click: () => w.closeOthers(id) },
    { label: 'Close tabs to the right', enabled: w.tabs.indexOf(t) < w.tabs.length - 1, click: () => w.closeRight(id) },
    { type: 'separator' },
    { label: 'Reopen closed tab', enabled: w.closed.length > 0, click: () => w.reopenTab() }
  ];
  Menu.buildFromTemplate(m).popup({ window: w.win });
}

function editMenu(w, p) {
  const wc = w.shell.webContents; const f = p.editFlags;
  Menu.buildFromTemplate([
    { label: 'Cut', enabled: f.canCut, click: () => wc.cut() }, { label: 'Copy', enabled: f.canCopy, click: () => wc.copy() },
    { label: 'Paste', enabled: f.canPaste, click: () => wc.paste() }, { label: 'Paste and go', enabled: f.canPaste, click: () => { w.go(clipboard.readText()); } },
    { type: 'separator' }, { label: 'Select all', click: () => wc.selectAll() }
  ]).popup({ window: w.win });
}

module.exports = { COMMANDS, SHORTCUTS, normalizeKey, commandList, showAppMenu, showTabMenu, editMenu };
