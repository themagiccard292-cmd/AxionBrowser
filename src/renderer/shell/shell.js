/* AX Browser shell: tabs, address bar, find, bookmarks bar, command palette. */
(() => {
  'use strict';
  const ax = window.ax, I = AXIcons.icon;
  const $ = s => document.querySelector(s);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const app = $('#app');
  const S = { tabs: [], activeId: null, settings: null, bookmarks: [], commands: [], priv: false, closedCount: 0, sidebarOpen: false, dlActive: 0, platform: '' };
  const active = () => S.tabs.find(t => t.id === S.activeId);
  const toast = m => ax.invoke('toast', m);
  window.AXShell = { S, ax, $, el, I, active, toast, reportLayout: () => reportLayout() };

  /* ---------- static icons ---------- */
  const setIcon = (sel, name) => { const n = $(sel); if (n) n.insertAdjacentHTML('afterbegin', I(name)); };
  [['#newtab', 'plus'], ['#back', 'back'], ['#forward', 'forward'], ['#reload', 'reload'], ['#home', 'home'], ['#star', 'star'], ['#shield', 'shield'], ['#dl', 'download'],
   ['#ai', 'sparkle'], ['#menu', 'dots'], ['#findprev', 'up'], ['#findnext', 'chevron'], ['#findclose', 'close'], ['#sb-hist', 'history'], ['#sb-new', 'edit'], ['#sb-close', 'close'],
   ['#send', 'send'], ['#w-back', 'back'], ['#w-new', 'edit'], ['#w-reload', 'reload'], ['#w-page', 'file'], ['#w-tab', 'external']].forEach(([s, n]) => setIcon(s, n));
  $('#vnew').innerHTML = I('plus') + 'New tab';

  /* ---------- settings → UI ---------- */
  function applySettings(s) {
    S.settings = s; const a = s.appearance;
    AXTheme.apply(s);
    app.dataset.tabs = a.tabLayout === 'left' ? 'left' : 'top';
    app.dataset.side = s.ai.sidebarSide === 'left' ? 'left' : 'right';
    document.documentElement.style.setProperty('--sb-w', (s.ai.sidebarWidth || 400) + 'px');
    if (S.priv) app.dataset.private = '';
    renderTabs(); renderBookmarksBar(); updateToolbar();
    ax.invoke('presets').then(p => { S.engines = p.engines; });
    requestAnimationFrame(() => { ax.invoke('ui:titlebar', (a.tabLayout === 'left' ? $('#toolbar') : $('#titlebar')).offsetHeight); reportLayout(); });
    if (window.AXSidebar) AXSidebar.onSettings();
  }

  /* ---------- layout reporting (native page view sits exactly over #viewport) ---------- */
  let layoutQueued = false;
  function reportLayout() {
    if (layoutQueued) return; layoutQueued = true;
    requestAnimationFrame(() => {
      layoutQueued = false;
      const r = n => { const b = n.getBoundingClientRect(); return { x: b.left, y: b.top, width: b.width, height: b.height }; };
      const web = window.AXSidebar && AXSidebar.webMode() && S.sidebarOpen && !$('#webhost').hidden;
      ax.invoke('layout:set', { viewport: r($('#viewport')), sidebarWeb: web ? r($('#webslot')) : null });
    });
  }
  new ResizeObserver(reportLayout).observe($('#viewport'));
  new ResizeObserver(reportLayout).observe($('#webslot'));
  addEventListener('resize', reportLayout);

  /* ---------- page overlay (freeze page so popups can draw above it) ---------- */
  let overlayOn = false;
  async function overlayBegin() {
    if (overlayOn) return; overlayOn = true;
    const img = await ax.invoke('overlay:begin');
    if (!overlayOn) { ax.invoke('overlay:end'); return; }
    const snap = $('#snap'); if (img) { snap.src = img; snap.hidden = false; }
  }
  function overlayEnd() { if (!overlayOn) return; overlayOn = false; $('#snap').hidden = true; ax.invoke('overlay:end'); }

  /* ---------- tabs ---------- */
  const tabEls = new Map(); let dragId = null;
  function favHtml(t) {
    const src = t.favicon;
    return `<span class="fav">${src ? `<img src="${AXMarkdown.esc(src)}" alt="" draggable="false">` : I('globe')}<span class="spin"></span></span>`;
  }
  function makeTab(t) {
    const e = el('div', 'tab'); e.dataset.id = t.id; e.draggable = true; e.setAttribute('role', 'tab');
    e.innerHTML = favHtml(t) + '<span class="ttl"></span><span class="aud"></span><button class="x" tabindex="-1" title="Close tab" aria-label="Close tab">' + I('close') + '</button>';
    e.addEventListener('click', ev => { if (ev.target.closest('.x')) ax.invoke('tab:close', t.id); else ax.invoke('tab:activate', t.id); });
    e.addEventListener('auxclick', ev => { if (ev.button === 1) { ev.preventDefault(); ax.invoke('tab:close', +e.dataset.id); } });
    e.addEventListener('mousedown', ev => { if (ev.button === 1) ev.preventDefault(); });
    e.addEventListener('contextmenu', ev => { ev.preventDefault(); ax.invoke('tab:menu', +e.dataset.id); });
    e.addEventListener('dragstart', ev => { dragId = +e.dataset.id; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/x-ax-tab', String(dragId)); });
    e.addEventListener('dragend', () => { dragId = null; document.querySelectorAll('.drop-before,.drop-after').forEach(n => n.classList.remove('drop-before', 'drop-after')); });
    e.addEventListener('dragover', ev => { if (dragId == null) return; ev.preventDefault(); const b = e.getBoundingClientRect(); const horiz = S.settings.appearance.tabLayout !== 'left';
      const before = horiz ? ev.clientX < b.left + b.width / 2 : ev.clientY < b.top + b.height / 2;
      document.querySelectorAll('.drop-before,.drop-after').forEach(n => n.classList.remove('drop-before', 'drop-after')); e.classList.add(before ? 'drop-before' : 'drop-after'); });
    e.addEventListener('drop', ev => { if (dragId == null) return; ev.preventDefault(); const to = S.tabs.findIndex(x => x.id === +e.dataset.id); const after = e.classList.contains('drop-after');
      const from = S.tabs.findIndex(x => x.id === dragId); let idx = to + (after ? 1 : 0); if (from < idx) idx--; ax.invoke('tab:move', dragId, idx); });
    return e;
  }
  function updateTab(e, t) {
    e.classList.toggle('active', t.id === S.activeId); e.classList.toggle('loading', t.loading); e.classList.toggle('pinned', t.pinned);
    e.classList.toggle('sleeping', t.sleeping); e.classList.toggle('audible', t.audible && !t.muted); e.classList.toggle('muted', t.muted);
    e.setAttribute('aria-selected', t.id === S.activeId);
    const ttl = e.querySelector('.ttl'); if (ttl.textContent !== t.title) ttl.textContent = t.title; e.title = t.title + (t.sleeping ? ' (sleeping)' : '');
    const fav = e.querySelector('.fav'); const img = fav.querySelector('img');
    if (t.favicon) { if (!img) { fav.querySelector('svg')?.remove(); fav.insertAdjacentHTML('afterbegin', `<img alt="" draggable="false">`); fav.querySelector('img').onerror = ev => ev.target.remove(); } const im = fav.querySelector('img'); if (im.getAttribute('src') !== t.favicon) im.src = t.favicon; }
    else if (img) { img.remove(); fav.insertAdjacentHTML('afterbegin', I('globe')); }
    const aud = e.querySelector('.aud'); const want = t.muted ? 'mute' : 'volume'; if (aud.dataset.i !== want) { aud.innerHTML = I(want); aud.dataset.i = want; aud.onclick = ev => { ev.stopPropagation(); ax.invoke('tab:toggleMute', t.id); }; }
  }
  function renderTabs() {
    const left = app.dataset.tabs === 'left'; const host = left ? $('#vtabs-list') : $('#tabs');
    (left ? $('#tabs') : $('#vtabs-list')).replaceChildren();
    const seen = new Set();
    S.tabs.forEach((t, i) => {
      let e = tabEls.get(t.id); if (!e) { e = makeTab(t); tabEls.set(t.id, e); }
      updateTab(e, t); seen.add(t.id);
      if (host.children[i] !== e) host.insertBefore(e, host.children[i] || null);
    });
    for (const [id, e] of tabEls) if (!seen.has(id)) { e.remove(); tabEls.delete(id); }
    host.querySelectorAll('.tab').forEach(e => { if (!seen.has(+e.dataset.id)) e.remove(); });
    active() && tabEls.get(S.activeId)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  host_dnd();
  function host_dnd() { for (const h of ['#tabs', '#vtabs-list', '#drag']) { const n = $(h); n.addEventListener('dragover', ev => { if (dragId != null) ev.preventDefault(); }); n.addEventListener('drop', ev => { if (dragId == null || ev.target.closest('.tab')) return; ev.preventDefault(); ax.invoke('tab:move', dragId, S.tabs.length - 1); }); } }
  $('#titlebar').addEventListener('dblclick', ev => { if (ev.target.id === 'drag' || ev.target.id === 'titlebar') ax.invoke('cmd:run', 'new-tab'); });
  $('#newtab').onclick = () => ax.invoke('cmd:run', 'new-tab');
  $('#vnew').onclick = () => ax.invoke('cmd:run', 'new-tab');

  /* ---------- toolbar ---------- */
  const urlInput = $('#url'); let urlDirty = false;
  function updateToolbar() {
    const t = active(); if (!t) return;
    $('#back').disabled = !t.canBack; $('#forward').disabled = !t.canForward;
    $('#reload').innerHTML = I(t.loading ? 'close' : 'reload'); $('#reload').title = t.loading ? 'Stop loading' : 'Reload (Ctrl+R)';
    $('#omni').classList.toggle('loading', t.loading);
    if (document.activeElement !== urlInput || !urlDirty) urlInput.value = t.url;
    const si = $('#siteinfo'); si.className = 'site';
    const map = { https: ['lock', ''], http: ['unlock', 'Not secure'], internal: ['sparkle', 'AX'], file: ['file', 'File'], error: ['warn', ''], none: ['globe', ''] };
    const [ic, lbl] = map[t.secure] || map.none; si.innerHTML = I(ic) + (lbl ? `<span class="lbl">${lbl}</span>` : ''); if (t.secure === 'http' || t.secure === 'error') si.classList.add('bad');
    const zc = $('#zoomchip'); zc.hidden = t.zoom === 100; zc.textContent = t.zoom + '%';
    const bm = !t.internal && S.bookmarks.some(b => b.url === t.rawUrl); $('#star').classList.toggle('on', bm); $('#star').disabled = t.internal || !t.rawUrl || t.secure === 'error';
    const bc = $('#blockcount'); bc.hidden = !t.blocked; bc.textContent = t.blocked > 99 ? '99+' : t.blocked;
    $('#shield').classList.toggle('on', !!t.blocked);
    $('#ai').classList.toggle('on', S.sidebarOpen);
    const db = $('#dlbadge'); db.hidden = !S.dlActive; db.textContent = S.dlActive;
  }
  $('#back').onclick = () => ax.invoke('cmd:run', 'back'); $('#forward').onclick = () => ax.invoke('cmd:run', 'forward');
  $('#reload').onclick = () => ax.invoke('cmd:run', active()?.loading ? 'stop' : 'reload'); $('#home').onclick = () => ax.invoke('cmd:run', 'home');
  $('#dl').onclick = () => ax.invoke('cmd:run', 'downloads'); $('#ai').onclick = () => AXSidebar.toggle();
  $('#menu').onclick = () => { const b = $('#menu').getBoundingClientRect(); ax.invoke('menu:app', b.right - 220, b.bottom + 2); };
  $('#zoomchip').onclick = () => ax.invoke('cmd:run', 'zoom-reset');
  $('#star').onclick = () => toggleBookmark();
  $('#siteinfo').onclick = async () => {
    const t = active(); if (!t) return; const b = $('#siteinfo').getBoundingClientRect();
    const msg = { https: 'Connection is secure (HTTPS)', http: 'Connection is not secure', internal: 'AX Browser page', file: 'Local file', error: 'This page could not be loaded', none: '' }[t.secure];
    const pick = await ax.invoke('menu:popup', [{ label: msg, enabled: false }, { type: 'separator' }, { id: 'zoom', label: `Zoom: ${t.zoom}% — reset`, enabled: t.zoom !== 100 }, { id: 'perm', label: 'Site permissions…' }], { x: b.left, y: b.bottom + 2 });
    if (pick === 'zoom') ax.invoke('cmd:run', 'zoom-reset'); if (pick === 'perm') ax.invoke('nav:open', 'ax://settings/#privacy', { newTab: true });
  };
  $('#shield').onclick = async () => {
    const t = active(), b = $('#shield').getBoundingClientRect(), br = S.settings.browsing;
    let host = ''; try { host = t && /^https?:/.test(t.rawUrl) ? new URL(t.rawUrl).hostname : ''; } catch { /* ignore */ } const siteOn = host ? await ax.invoke('site:blocking', host) : true;
    const pick = await ax.invoke('menu:popup', [{ label: t && t.blocked ? `Blocked ${t.blocked} ads and trackers on this page` : 'Nothing blocked on this page', enabled: false }, { type: 'separator' },
      { id: 'ads', label: 'Block ads', type: 'checkbox', checked: br.blockAds }, { id: 'trk', label: 'Block trackers', type: 'checkbox', checked: br.blockTrackers }, { id: 'https', label: 'HTTPS-only mode', type: 'checkbox', checked: br.httpsOnly },
      ...(host ? [{ type: 'separator' }, { id: 'site', label: `Block ads and trackers on ${host.replace(/^www\./, '')}`, type: 'checkbox', checked: siteOn }] : []),
      { type: 'separator' }, { id: 'set', label: 'Privacy settings…' }], { x: b.left - 120, y: b.bottom + 2 });
    if (pick === 'site') { await ax.invoke('site:noblock', host, siteOn); toast(siteOn ? 'Blocking turned off for ' + host : 'Blocking turned on for ' + host); }
    const set = p => ax.invoke('settings:set', { browsing: p });
    if (pick === 'ads') set({ blockAds: !br.blockAds }); if (pick === 'trk') set({ blockTrackers: !br.blockTrackers }); if (pick === 'https') set({ httpsOnly: !br.httpsOnly });
    if (pick === 'set') ax.invoke('nav:open', 'ax://settings/#privacy', { newTab: true });
  };
  async function toggleBookmark() {
    const t = active(); if (!t || t.internal) return;
    const ex = S.bookmarks.find(b => b.url === t.rawUrl);
    if (ex) { await ax.invoke('bookmarks:remove', ex.id); toast('Bookmark removed'); }
    else { await ax.invoke('bookmarks:add', { title: t.title, url: t.rawUrl, favicon: t.favicon, bar: true }); toast('Bookmarked'); }
  }

  /* ---------- updates ---------- */
  let upd = { status: 'idle' };
  function renderUpdate() {
    const b = $('#update'); const st = upd.status; const show = ['available', 'downloading', 'ready'].includes(st); b.hidden = !show; if (!show) return;
    b.classList.toggle('busy', st === 'downloading');
    b.innerHTML = I(st === 'ready' ? 'refresh' : 'download') + (st === 'ready' ? 'Restart to update' : st === 'downloading' ? `Updating ${upd.percent || 0}%` : 'Update');
    b.title = st === 'ready' ? `AX Browser ${upd.version} is ready` : st === 'downloading' ? `Downloading AX Browser ${upd.version}…` : `AX Browser ${upd.version} is available`;
  }
  $('#update').onclick = async () => {
    const b = $('#update').getBoundingClientRect(); const items = [{ label: `AX Browser ${upd.version}`, enabled: false }, { type: 'separator' }];
    if (upd.status === 'ready') items.push({ id: 'install', label: 'Restart and update now' });
    else if (upd.status === 'available') items.push({ id: 'download', label: upd.mode === 'native' ? 'Download update' : 'Get it from GitHub' });
    else items.push({ label: `Downloading… ${upd.percent || 0}%`, enabled: false });
    items.push({ id: 'notes', label: 'What’s new' }, { id: 'about', label: 'Update settings…' });
    const pick = await ax.invoke('menu:popup', items, { x: b.left - 60, y: b.bottom + 2 });
    if (pick === 'install') ax.invoke('update:install'); else if (pick === 'download') ax.invoke('update:download');
    else if (pick === 'notes' && upd.url) ax.invoke('nav:open', upd.url, { newTab: true }); else if (pick === 'about') ax.invoke('nav:open', 'ax://about/', { newTab: true });
  };
  ax.on('update:state', s => { upd = s; renderUpdate(); });

  /* ---------- address bar + suggestions ---------- */
  const sg = $('#suggest'); let sgItems = [], sgSel = -1, sgSeq = 0, sgTimer = null;
  const looksUrl = v => /^(https?:\/\/|ax:\/\/|file:|about:|localhost|[\w-]+(\.[\w-]+)+(:\d+)?(\/|$))/i.test(v.trim()) && !/\s/.test(v.trim());
  urlInput.addEventListener('focus', () => { urlDirty = false; urlInput.select(); });
  urlInput.addEventListener('input', () => { urlDirty = true; querySuggest(); });
  urlInput.addEventListener('blur', () => { setTimeout(() => { if (document.activeElement !== urlInput) closeSuggest(); }, 120); urlDirty = false; updateToolbar(); });
  urlInput.addEventListener('keydown', ev => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { if (sg.hidden) return; ev.preventDefault(); sgSel = (sgSel + (ev.key === 'ArrowDown' ? 1 : -1) + sgItems.length) % sgItems.length; paintSel(); const it = sgItems[sgSel]; if (it && it.fill) urlInput.value = it.fill; }
    else if (ev.key === 'Enter') { ev.preventDefault(); const it = sgSel >= 0 ? sgItems[sgSel] : null; commit(it, ev.altKey); }
    else if (ev.key === 'Escape') { if (!sg.hidden) closeSuggest(); else { urlDirty = false; updateToolbar(); ax.invoke('page:focus'); } }
    else if (ev.key === 'Delete' && ev.shiftKey && sgSel >= 0 && sgItems[sgSel].type === 'history') { ev.preventDefault(); toast('Remove history items from the History page'); }
  });
  function commit(it, newTab) {
    closeSuggest();
    if (it && it.copy) { navigator.clipboard.writeText(it.copy).catch(() => {}); toast('Copied ' + it.copy); urlDirty = false; urlInput.blur(); return; }
    if (it && it.type === 'tab') { ax.invoke('tab:activate', it.tabId); urlDirty = false; return; }
    const target = it && it.go ? it.go : urlInput.value;
    ax.invoke('nav:go', target, { newTab: !!newTab }); urlDirty = false; urlInput.blur();
  }
  function querySuggest() {
    const q = urlInput.value; const seq = ++sgSeq; clearTimeout(sgTimer);
    if (!q.trim()) return closeSuggest();
    overlayBegin();
    const eng = S.settings && (S.engines || []).find(e => e.id === S.settings.searchEngine);
    ax.invoke('suggest:local', q).then(local => { if (seq !== sgSeq) return; paintSuggest(q, local, []); });
    sgTimer = setTimeout(async () => { const remote = await ax.invoke('suggest:remote', q); if (seq !== sgSeq) return; const local = await ax.invoke('suggest:local', q); if (seq === sgSeq) paintSuggest(q, local, remote); }, 140);
  }
  function paintSuggest(q, local, remote) {
    const items = [];
    items.push(looksUrl(q) ? { type: 'url', title: q, sub: 'Go to address', go: q, fill: q } : { type: 'search', title: q, sub: 'Search ' + engineName(), go: q, fill: q });
    for (const l of local) if (l.type === 'calc') items.splice(1, 0, { type: 'calc', title: '= ' + l.value, sub: l.title + ' — press Enter to copy', copy: l.value, fill: q }); else items.push({ type: l.type, title: l.title || l.url, sub: l.url.replace(/^https?:\/\/(www\.)?/, ''), go: l.url, fill: l.url, tabId: l.tabId, k: l.type === 'tab' ? 'Switch to tab' : l.type === 'bookmark' ? 'Bookmark' : '' });
    for (const r of remote) if (r.text.toLowerCase() !== q.toLowerCase()) items.push({ type: 'search', title: r.text, sub: '', go: r.text, fill: r.text });
    sgItems = items.slice(0, 11); sgSel = 0; sg.innerHTML = '';
    sgItems.forEach((it, i) => {
      const r = el('div', 'sg'); r.setAttribute('role', 'option');
      r.innerHTML = I({ search: 'search', url: 'globe', history: 'clock', bookmark: 'star', tab: 'window', calc: 'sliders' }[it.type]) + `<span class="t"></span>${it.sub ? '<span class="u"></span>' : ''}${it.k ? `<span class="k">${it.k}</span>` : ''}`;
      r.querySelector('.t').textContent = it.title; if (it.sub) r.querySelector('.u').textContent = it.sub;
      r.addEventListener('mousedown', ev => { ev.preventDefault(); commit(it, ev.altKey); }); r.addEventListener('mousemove', () => { sgSel = i; paintSel(); });
      sg.appendChild(r);
    });
    const b = $('#omni').getBoundingClientRect(); Object.assign(sg.style, { left: b.left + 'px', top: b.bottom + 6 + 'px', width: b.width + 'px' }); sg.hidden = false; paintSel();
  }
  const paintSel = () => [...sg.children].forEach((c, i) => c.classList.toggle('sel', i === sgSel));
  function closeSuggest() { sgSeq++; sg.hidden = true; sgItems = []; sgSel = -1; if (!paletteOpen) overlayEnd(); }
  const engineName = () => { const e = (S.engines || []).find(x => x.id === S.settings.searchEngine); return e ? e.name : 'the web'; };

  /* ---------- bookmarks bar ---------- */
  function renderBookmarksBar() {
    const bar = $('#bmbar'); const mode = S.settings.appearance.bookmarksBar; const t = active();
    const show = mode === 'always' || (mode === 'newtab' && t && /^ax:\/\/newtab/.test(t.rawUrl || ''));
    bar.hidden = !show; if (!show) { reportLayout(); return; }
    bar.replaceChildren();
    const items = S.bookmarks.filter(b => b.bar);
    if (!items.length) { const h = el('span', null, 'Bookmarks you add with the star appear here.'); h.style.cssText = 'color:var(--faint);font-size:12.5px;padding-left:6px'; bar.appendChild(h); }
    for (const b of items) {
      const n = el('button', 'bm'); n.title = b.url;
      n.innerHTML = (b.favicon ? `<img src="${AXMarkdown.esc(b.favicon)}" alt="">` : I('globe')) + '<span></span>'; n.querySelector('span').textContent = b.title;
      n.querySelector('img')?.addEventListener('error', e => e.target.remove());
      n.onclick = () => ax.invoke('nav:open', b.url); n.addEventListener('auxclick', e => { if (e.button === 1) ax.invoke('nav:open', b.url, { newTab: true }); });
      n.addEventListener('contextmenu', async e => { e.preventDefault(); const p = await ax.invoke('menu:popup', [{ id: 'tab', label: 'Open in new tab' }, { id: 'rm', label: 'Delete bookmark' }, { type: 'separator' }, { id: 'all', label: 'Manage bookmarks' }]);
        if (p === 'tab') ax.invoke('nav:open', b.url, { newTab: true }); if (p === 'rm') ax.invoke('bookmarks:remove', b.id); if (p === 'all') ax.invoke('cmd:run', 'bookmarks'); });
      bar.appendChild(n);
    }
    const all = el('button', 'bm all', I('bookmark') + '<span>All bookmarks</span>'); all.onclick = () => ax.invoke('cmd:run', 'bookmarks'); bar.appendChild(all);
    reportLayout();
  }

  /* ---------- find in page ---------- */
  const fb = $('#findbar'), ft = $('#findtext');
  function openFind() { fb.hidden = false; ft.focus(); ft.select(); reportLayout(); if (ft.value) doFind(false); }
  function closeFind() { if (fb.hidden) return; fb.hidden = true; ax.invoke('find:stop'); ax.invoke('page:focus'); reportLayout(); }
  function doFind(next, forward = true) { ax.invoke('find:do', { text: ft.value, forward, findNext: next, matchCase: $('#findcase').checked }); }
  ft.addEventListener('input', () => { $('#findcount').textContent = ''; doFind(false); });
  ft.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); doFind(true, !ev.shiftKey); } else if (ev.key === 'Escape') closeFind(); });
  $('#findnext').onclick = () => doFind(true, true); $('#findprev').onclick = () => doFind(true, false); $('#findclose').onclick = closeFind; $('#findcase').onchange = () => doFind(false);
  ax.on('find:result', r => { $('#findcount').textContent = ft.value ? (r.matches ? `${r.active} of ${r.matches}` : 'No matches') : ''; });

  /* ---------- command palette ---------- */
  const pal = $('#palette'), palq = $('#palq'), pall = $('#pall'); let paletteOpen = false, palItems = [], palSel = 0;
  async function openPalette() {
    paletteOpen = true; await overlayBegin(); pal.hidden = false; palq.value = ''; palSel = 0; paintPalette(); palq.focus();
  }
  function closePalette() { if (!paletteOpen) return; paletteOpen = false; pal.hidden = true; if (sg.hidden) overlayEnd(); ax.invoke('page:focus'); }
  const fuzzy = (q, s) => { q = q.toLowerCase(); s = s.toLowerCase(); if (!q) return 1; if (s.includes(q)) return 2 + (s.startsWith(q) ? 1 : 0); let i = 0; for (const c of s) if (c === q[i]) i++; return i === q.length ? 1 : 0; };
  async function paintPalette() {
    const q = palq.value.trim(); const items = [];
    for (const c of S.commands) { const sc = fuzzy(q, c.label); if (sc) items.push({ sc: sc + 0.5, icon: 'sliders', title: c.label, k: c.keys, run: () => ax.invoke('cmd:run', c.id) }); }
    if (q) {
      for (const t of S.tabs) { const sc = fuzzy(q, t.title + ' ' + t.url); if (sc) items.push({ sc, icon: 'window', title: t.title, sub: t.url, k: 'Tab', run: () => ax.invoke('tab:activate', t.id) }); }
      for (const b of S.bookmarks) { const sc = fuzzy(q, b.title + ' ' + b.url); if (sc) items.push({ sc: sc - 0.2, icon: 'star', title: b.title, sub: b.url, k: 'Bookmark', run: () => ax.invoke('nav:open', b.url) }); }
      const hist = await ax.invoke('suggest:local', q); for (const h of hist) if (h.type === 'history') items.push({ sc: 0.8, icon: 'clock', title: h.title || h.url, sub: h.url, k: 'History', run: () => ax.invoke('nav:open', h.url) });
      if (palq.value.trim() !== q) return;
      items.push({ sc: 0.1, icon: 'search', title: `Search ${engineName()} for “${q}”`, run: () => ax.invoke('nav:go', q) });
      if (S.settings.ai.active !== 'none') items.push({ sc: 0.1, icon: 'sparkle', title: `Ask AI: “${q}”`, run: () => ax.invoke('ai:ask', { text: q, action: 'ask', autoSend: true }) });
    }
    palItems = items.sort((a, b) => b.sc - a.sc).slice(0, 40); palSel = Math.min(palSel, palItems.length - 1); pall.replaceChildren();
    palItems.forEach((it, i) => {
      const r = el('div', 'sg'); r.innerHTML = I(it.icon) + '<span class="t"></span>' + (it.sub ? '<span class="u"></span>' : '<span class="u"></span>') + (it.k ? `<span class="k">${AXMarkdown.esc(it.k)}</span>` : '');
      r.querySelector('.t').textContent = it.title; if (it.sub) r.querySelector('.u').textContent = it.sub;
      r.onmousedown = ev => { ev.preventDefault(); runPal(it); }; r.onmousemove = () => { palSel = i; selPal(); }; pall.appendChild(r);
    }); selPal();
  }
  const selPal = () => [...pall.children].forEach((c, i) => { c.classList.toggle('sel', i === palSel); if (i === palSel) c.scrollIntoView({ block: 'nearest' }); });
  function runPal(it) { closePalette(); setTimeout(() => it.run(), 30); }
  palq.addEventListener('input', () => { palSel = 0; paintPalette(); });
  palq.addEventListener('keydown', ev => {
    if (ev.key === 'ArrowDown') { ev.preventDefault(); palSel = Math.min(palItems.length - 1, palSel + 1); selPal(); } else if (ev.key === 'ArrowUp') { ev.preventDefault(); palSel = Math.max(0, palSel - 1); selPal(); }
    else if (ev.key === 'Enter') { ev.preventDefault(); if (palItems[palSel]) runPal(palItems[palSel]); } else if (ev.key === 'Escape') closePalette();
  });
  pal.addEventListener('mousedown', ev => { if (ev.target === pal) closePalette(); });

  /* ---------- events from main ---------- */
  ax.on('tabs:state', s => {
    const prevActive = S.activeId; S.tabs = s.tabs; S.activeId = s.activeId; S.closedCount = s.closedCount; S.priv = s.private;
    const nt = /^ax:\/\/newtab/.test((active() || {}).rawUrl || '');
    renderTabs(); updateToolbar(); if (prevActive !== S.activeId || nt !== S.onNewtab) { S.onNewtab = nt; renderBookmarksBar(); if (window.AXSidebar) AXSidebar.onTab(); }
  });
  ax.on('settings:changed', s => applySettings(s));
  ax.on('bookmarks:changed', async () => { S.bookmarks = await ax.invoke('bookmarks:list'); updateToolbar(); renderBookmarksBar(); });
  ax.on('downloads:update', d => { S.dlActive = d.active; updateToolbar(); });
  ax.on('cmd', name => {
    if (name === 'focus-omnibox') { urlInput.focus(); urlInput.select(); }
    else if (name === 'find') openFind(); else if (name === 'palette') openPalette();
    else if (name === 'bookmark-page') toggleBookmark();
    else if (name === 'bookmarks-bar') { const m = S.settings.appearance.bookmarksBar; ax.invoke('settings:set', { appearance: { bookmarksBar: m === 'never' ? 'always' : m === 'always' ? 'never' : 'always' } }); }
    else if (name === 'toggle-sidebar') AXSidebar.toggle(); else if (name === 'focus-chat') AXSidebar.focus();
    else if (name === 'agent') { AXSidebar.setMode('agent'); AXSidebar.open(); AXSidebar.focus(); }
  });
  ax.on('sidebar:open', () => AXSidebar.open());
  ax.on('agent:launch', o => { AXSidebar.setMode('agent'); AXSidebar.open(); AXSidebar.startAgent(o.task); });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') { if (paletteOpen) closePalette(); else if (!fb.hidden) closeFind(); }
  });

  /* drag a file onto the window → open it */
  addEventListener('dragover', ev => { if (dragId == null) ev.preventDefault(); });
  addEventListener('drop', ev => { if (dragId != null) return; ev.preventDefault(); for (const f of ev.dataTransfer.files) { const p = ax.pathFor(f); if (p) ax.invoke('open:path', p); } const u = ev.dataTransfer.getData('text/uri-list'); if (u && /^https?:/.test(u)) ax.invoke('nav:open', u, { newTab: true }); });
  addEventListener('contextmenu', e => { if (!e.target.closest('input, textarea')) e.preventDefault(); });

  /* Chromium focuses the first button when the window activates (as if Tab were pressed). Only keep focus that the
     user actually caused with the keyboard or mouse, so no stray ring appears on "+". */
  let lastInput = 0; for (const t of ['keydown', 'pointerdown']) addEventListener(t, () => { lastInput = Date.now(); }, true);
  document.addEventListener('focusin', e => { if (Date.now() - lastInput > 500 && e.target.matches('button, select, [tabindex]')) e.target.blur(); });

  /* ---------- boot ---------- */
  (async () => {
    // sidebar.js is fetched over the custom protocol; wait for every script before booting.
    if (document.readyState !== 'complete') await new Promise(r => addEventListener('load', r, { once: true }));
    const settings = await ax.invoke('settings:get'); S.priv = new URLSearchParams(location.search).has('private');
    S.engines = (await ax.invoke('presets')).engines; S.bookmarks = await ax.invoke('bookmarks:list'); upd = await ax.invoke('update:state'); renderUpdate();
    applySettings(settings);
    const init = await ax.invoke('shell:ready');
    S.commands = init.commands; S.platform = init.platform; document.documentElement.dataset.platform = init.platform;
    if (S.priv) { const mk = () => { const p = el('span', 'chip priv', I('ghost') + ' Private'); return p; }; $('#drag').appendChild(mk()); $('#toolbar .group.right').prepend(mk()); }
    if (window.AXSidebar) AXSidebar.init();
    reportLayout();
  })();
})();
