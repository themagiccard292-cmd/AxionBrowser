'use strict';
const { Menu, MenuItem, clipboard, shell, dialog, app } = require('electron');
const ctx = require('./ctx');

const trunc = (s, n = 28) => { s = s.replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

/** Builds the right-click menu: the usual browser items + AI actions for the user's chosen assistant. */
function show(tab, p) {
  const w = tab.owner, wc = tab.wc; const m = new Menu();
  const add = (label, click, o = {}) => m.append(new MenuItem({ label, click, ...o }));
  const sep = () => { const last = m.items[m.items.length - 1]; if (last && last.type !== 'separator') m.append(new MenuItem({ type: 'separator' })); };
  const sel = (p.selectionText || '').trim();
  const prov = ctx.provider(); const aiOn = ctx.s('ai.contextMenu') !== false;
  const name = prov ? prov.short : 'AI';
  const internal = tab.url.startsWith('ax://');

  // --- spelling
  if (p.misspelledWord) {
    for (const s of (p.dictionarySuggestions || []).slice(0, 5)) add(s, () => wc.replaceMisspelling(s));
    if (!(p.dictionarySuggestions || []).length) add('No spelling suggestions', null, { enabled: false });
    add('Add to dictionary', () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord));
    sep();
  }

  // --- AI (selection) at the top so it is one glance away
  const aiItems = () => {
    if (!aiOn) return;
    if (!prov) { add('✦ Set up an AI assistant…', () => w.newTab('ax://settings/#ai')); sep(); return; }
    if (sel) {
      add(`✦ Ask ${name} about “${trunc(sel)}”`, () => w.askAI({ action: 'ask', quote: sel }));
      m.append(new MenuItem({ label: `More ${name} actions`, submenu: [
        { label: 'Explain this', click: () => w.askAI({ action: 'explain', quote: sel, autoSend: true }) },
        { label: 'Summarize', click: () => w.askAI({ action: 'summarize', quote: sel, autoSend: true }) },
        { label: 'Translate', click: () => w.askAI({ action: 'translate', quote: sel, autoSend: true }) },
        { label: 'Define', click: () => w.askAI({ action: 'define', quote: trunc(sel, 80), autoSend: true }) },
        ...(p.isEditable ? [{ type: 'separator' }, { label: 'Rewrite', click: () => w.askAI({ action: 'rewrite', quote: sel, autoSend: true }) }, { label: 'Fix grammar', click: () => w.askAI({ action: 'grammar', quote: sel, autoSend: true }) }] : [])
      ] }));
    } else if (!p.isEditable && !internal) {
      add(`✦ Ask ${name} about this page`, () => w.askAI({ action: 'ask', page: true }));
      m.append(new MenuItem({ label: `More ${name} actions`, submenu: [
        { label: 'Summarize this page', click: () => w.askAI({ action: 'page-summary', page: true, autoSend: true }) },
        { label: 'Key points', click: () => w.askAI({ action: 'page-keypoints', page: true, autoSend: true }) },
        { label: 'Explain it simply', click: () => w.askAI({ action: 'page-eli5', page: true, autoSend: true }) },
        { type: 'separator' },
        { label: 'Have the agent do something here…', click: () => w.send('agent:launch', { task: '' }) }
      ] }));
    } else return;
    sep();
  };
  if (sel) aiItems();

  // --- links
  if (p.linkURL) {
    const mail = p.linkURL.startsWith('mailto:');
    if (!mail) {
      add('Open link in new tab', () => w.newTab(p.linkURL, { activate: false, afterId: tab.id }));
      add('Open link in new window', () => require('./window').AXWindow.create({ urls: [p.linkURL] }));
      add('Open link in private window', () => require('./window').AXWindow.create({ private: true, urls: [p.linkURL] }));
      add('Save link as…', () => wc.downloadURL(p.linkURL));
    }
    add(mail ? 'Copy email address' : 'Copy link address', () => clipboard.writeText(mail ? p.linkURL.replace(/^mailto:/, '') : p.linkURL));
    sep();
  }

  // --- media
  if (p.mediaType === 'image') {
    add('Open image in new tab', () => w.newTab(p.srcURL, { afterId: tab.id }));
    add('Save image as…', () => wc.downloadURL(p.srcURL));
    add('Copy image', () => wc.copyImageAt(p.x, p.y));
    add('Copy image address', () => clipboard.writeText(p.srcURL));
    sep();
  } else if (p.mediaType === 'video' || p.mediaType === 'audio') {
    add('Picture in picture', () => w.run('pip'), { enabled: p.mediaType === 'video' });
    add('Save as…', () => wc.downloadURL(p.srcURL));
    add('Copy address', () => clipboard.writeText(p.srcURL));
    sep();
  }

  // --- editing / selection
  if (p.isEditable) {
    const f = p.editFlags;
    add('Undo', () => wc.undo(), { enabled: f.canUndo }); add('Redo', () => wc.redo(), { enabled: f.canRedo }); sep();
    add('Cut', () => wc.cut(), { enabled: f.canCut }); add('Copy', () => wc.copy(), { enabled: f.canCopy });
    add('Paste', () => wc.paste(), { enabled: f.canPaste }); add('Paste as plain text', () => wc.pasteAndMatchStyle(), { enabled: f.canPaste });
    add('Select all', () => wc.selectAll(), { enabled: f.canSelectAll }); sep();
  } else if (sel) {
    add('Copy', () => wc.copy());
    const eng = ctx.engine();
    add(`Search ${eng.name} for “${trunc(sel, 22)}”`, () => w.newTab(eng.url.replace('%s', encodeURIComponent(sel)), { afterId: tab.id }));
    sep();
  }
  if (p.isEditable && sel) aiItems();

  // --- page
  if (!sel && !p.linkURL && p.mediaType !== 'image' && !p.isEditable) {
    add('Back', () => tab.back(), { enabled: tab.canBack, accelerator: 'Alt+Left', registerAccelerator: false });
    add('Forward', () => tab.forward(), { enabled: tab.canForward, accelerator: 'Alt+Right', registerAccelerator: false });
    add('Reload', () => tab.reload(), { accelerator: 'Ctrl+R', registerAccelerator: false });
    sep();
    aiItems();
    if (!internal) {
      add('Save page as…', () => w.run('save-page'), { accelerator: 'Ctrl+S', registerAccelerator: false });
      add('Print…', () => w.run('print'), { accelerator: 'Ctrl+P', registerAccelerator: false });
      add('Reader view', () => w.run('reader'));
      sep();
      add('View page source', () => w.run('view-source'), { accelerator: 'Ctrl+U', registerAccelerator: false });
    }
  }
  sep();
  add('Inspect', () => { wc.inspectElement(p.x, p.y); if (wc.isDevToolsOpened()) wc.devToolsWebContents?.focus(); }, { accelerator: 'Ctrl+Shift+I', registerAccelerator: false });

  m.popup({ window: w.win });
}

module.exports = { show };
