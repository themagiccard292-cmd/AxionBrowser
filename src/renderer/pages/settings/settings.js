(async () => {
  const { esc, el, I } = AXPage; const $ = s => document.querySelector(s);
  await AXPage.boot(); const presets = await ax.invoke('presets'); const S = () => AXPage.settings;
  const get = path => path.split('.').reduce((o, k) => (o == null ? o : o[k]), S());
  const patchOf = (path, v) => path.split('.').reduceRight((acc, k) => ({ [k]: acc }), v);
  const save = (path, v) => ax.invoke('settings:set', patchOf(path, v));
  const engines = () => presets.engines;

  /* ---------- schema ---------- */
  const R = {
    toggle: (path, label, desc) => ({ t: 'toggle', path, label, desc }), select: (path, label, options, desc) => ({ t: 'select', path, label, options, desc }),
    text: (path, label, desc, ph) => ({ t: 'text', path, label, desc, ph }), range: (path, label, min, max, step, unit, desc) => ({ t: 'range', path, label, min, max, step, unit, desc }),
    area: (path, label, desc, ph) => ({ t: 'area', path, label, desc, ph }), custom: (id, label, desc, fn) => ({ t: 'custom', id, label, desc, fn })
  };
  const SECTIONS = [
    { id: 'general', icon: 'sliders', title: 'General', lead: 'The basics: where you search, how AX starts, and where files go.', groups: [{ rows: [
      { t: 'select', path: 'searchEngine', label: 'Search engine', desc: 'Used for anything you type in the address bar that isn’t a web address.', options: () => engines().map(e => [e.id, e.name + (e.id === 'ax' ? ' (built in)' : '')]) },
      R.select('browsing.startup', 'When AX starts', [['new', 'Open the new tab page'], ['restore', 'Continue where I left off'], ['home', 'Open my home page']]),
      R.text('browsing.home', 'Home page', 'The Home button and “open home page” use this.', 'ax://newtab'),
      R.toggle('browsing.suggestions', 'Search suggestions', 'Show suggestions from your search engine as you type. Turn off to keep keystrokes on this device.'),
      R.custom('dl', 'Download location', 'Where downloaded files are saved.', (box, row) => { const dir = S().browsing.downloadDir; const t = el('span', null, esc(dir || 'Your Downloads folder')); t.style.cssText = 'color:var(--muted);font-size:13px;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap'; const b = el('button', 'btn small', 'Change…'); b.onclick = async () => { const d = await ax.invoke('dialog:folder'); if (d) save('browsing.downloadDir', d); }; box.append(t, b); }),
      R.toggle('browsing.askDownload', 'Ask where to save each file'),
      R.toggle('updates.auto', 'Check for updates automatically', 'AX checks GitHub for new releases in the background.'),
      R.toggle('updates.download', 'Download updates in the background', 'Installs when you restart. Turn off to choose when to download.'),
      R.toggle('updates.beta', 'Include beta versions', 'Get new features earlier, with more rough edges.'),
      R.custom('updchk', 'AX Browser updates', 'See your version and check now.', box => { const b = el('button', 'btn small', 'Open update page'); b.onclick = () => ax.invoke('nav:open', 'ax://about/', { newTab: true }); box.appendChild(b); }),
      R.custom('defb', 'Default browser', 'Set AX Browser as the app that opens web links.', (box) => { const b = el('button', 'btn small', 'Open Windows default apps'); b.onclick = async () => { if (!(await ax.invoke('default-browser:open'))) alert('Set AX Browser as the default browser in your system settings.'); }; box.appendChild(b); })
    ] }] },
    { id: 'appearance', icon: 'eye', title: 'Appearance', lead: 'Make AX yours. Every change applies instantly.', groups: [
      { title: 'Theme', rows: [R.custom('themes', '', '', (box, row) => { row.classList.add('col'); const h = el('div'); box.appendChild(h); AXThemePicker(h); })] },
      { title: 'Layout', rows: [
        R.select('appearance.tabLayout', 'Tab position', [['top', 'Across the top'], ['left', 'In a column on the left']], 'Side tabs give long titles more room.'),
        R.select('appearance.density', 'Density', [['comfortable', 'Comfortable'], ['compact', 'Compact']]),
        R.range('appearance.radius', 'Corner roundness', 0, 20, 1, 'px'),
        R.range('appearance.uiScale', 'Interface size', 80, 130, 5, '%', 'Scales the toolbar, tabs and sidebar — not web pages.'),
        R.select('appearance.font', 'Interface font', [['geist', 'Geist'], ['system', 'System (Segoe UI)'], ['serif', 'Serif'], ['mono', 'Monospace']]),
        R.select('appearance.bookmarksBar', 'Bookmarks bar', [['newtab', 'Only on the new tab page'], ['always', 'Always show'], ['never', 'Never show']]),
        R.select('ai.sidebarSide', 'AI sidebar side', [['right', 'Right'], ['left', 'Left']]),
        R.toggle('appearance.animations', 'Animations', 'Turn off to remove interface motion.')
      ] },
      { title: 'New tab page', rows: [
        R.text('appearance.newTab.name', 'Your name', 'Shown in the greeting. Leave empty to hide it.', 'Optional'),
        R.select('appearance.newTab.background', 'Background', [['axis', 'AX axis (animated ruler)'], ['aurora', 'Aurora (soft moving color)'], ['image', 'My own image'], ['none', 'Plain']]),
        R.custom('bgimg', 'Background image', 'Pick a photo for the new tab page.', box => { const b = el('button', 'btn small', 'Choose image…'); b.onclick = async () => { const u = await ax.invoke('dialog:image'); if (u) save('appearance.newTab', { ...S().appearance.newTab, image: u, background: 'image' }); }; box.appendChild(b); }),
        R.toggle('appearance.newTab.greeting', 'Greeting and date'), R.toggle('appearance.newTab.clock', 'Clock'), R.toggle('appearance.newTab.quickLinks', 'Quick links'), R.toggle('appearance.newTab.recent', 'Jump back in (recent pages)'), R.toggle('appearance.newTab.notes', 'Notes pad')
      ] },
      { title: 'Custom CSS', rows: [
        R.area('appearance.customCSS', 'Style AX Browser itself', 'CSS applied to the toolbar, sidebar and AX pages. Variables: --bg, --bg2, --surface, --text, --accent, --signal, --r.', ':root { --accent: hotpink; }'),
        R.area('appearance.siteCSS', 'Style every website', 'CSS injected into every web page you visit.', 'body { font-family: Georgia; }')
      ] }
    ] },
    { id: 'ai', icon: 'sparkle', title: 'AI assistant', lead: 'Chat from the sidebar, or right-click any text and choose Ask. Claude works with your Pro or Max plan; other providers use an API key.', groups: [
      { rows: [R.custom('aicfg', '', '', (box, row) => { row.classList.add('col'); const h = el('div'); box.appendChild(h); AXAIConfig(h); })] },
      { title: 'Agent (sees and controls the browser)', rows: [
        { t: 'select', path: 'ai.agent.provider', label: 'Agent assistant', desc: 'Agent mode needs an API key. “Same as chat” uses your chat assistant, or a saved Claude API key if chat runs on a subscription.', options: () => [['', 'Same as chat'], ...presets.ai.filter(p => p.kind !== 'claude-web' && S()._keys[p.id]).map(p => [p.id, p.label])] },
        R.select('ai.agent.approval', 'Ask before acting', [['sensitive', 'Risky actions only'], ['always', 'Every action'], ['never', 'Never ask']], 'Risky means buying, sending, posting, deleting and similar. The agent never types passwords or card numbers, and can’t touch AX’s own pages.'),
        R.select('ai.agent.vision', 'Screenshots', [['auto', 'Automatic'], ['on', 'Always send'], ['off', 'Text only']], 'Screenshots help the agent find buttons but use more tokens. Automatic sends them to models that can see images.'),
        R.range('ai.agent.maxSteps', 'Step limit per task', 5, 60, 5, '', 'The agent stops after this many steps.')
      ] },
      { title: 'Behavior', rows: [
        R.toggle('ai.contextMenu', 'Show “Ask AI” in the right-click menu'), R.toggle('ai.includePage', 'Include the current page by default', 'The assistant can read the page you’re on. It’s sent only to your chosen provider.'),
        R.area('ai.systemPrompt', 'Custom instructions', 'Added to every conversation. For example: “Answer briefly. I’m a developer.”', 'Optional'),
        R.range('ai.temperature', 'Creativity', 0, 1.5, 0.1, '', 'Lower is more precise, higher is more varied. Applies to API providers.'),
        R.custom('maxtok', 'Longest reply', 'Maximum tokens per answer (API providers).', box => { const n = el('input'); n.type = 'number'; n.min = 256; n.max = 32000; n.step = 256; n.value = S().ai.maxTokens; n.onchange = () => save('ai.maxTokens', Math.max(256, +n.value || 4096)); box.appendChild(n); }),
        R.custom('chats', 'Saved chats', 'Conversations from the sidebar are stored on this device.', box => { const b = el('button', 'btn small danger', 'Delete all chats'); b.onclick = async () => { if (confirm('Delete every saved AI chat?')) { await ax.invoke('data:clear', { chats: true }); b.textContent = 'Deleted'; } }; box.appendChild(b); })
      ] }
    ] },
    { id: 'privacy', icon: 'shield', title: 'Privacy & security', lead: 'AX has no account and no analytics. These controls decide what websites can do.', groups: [
      { title: 'Blocking', rows: [
        R.toggle('browsing.blockAds', 'Block ads', 'Stops requests to known ad networks.'), R.toggle('browsing.blockTrackers', 'Block trackers', 'Stops analytics and tracking scripts.'),
        R.toggle('browsing.httpsOnly', 'HTTPS-only mode', 'Upgrade sites to HTTPS. You’ll be warned before opening a site that doesn’t support it.'),
        R.toggle('browsing.dnt', 'Send “Do Not Track” and Global Privacy Control', 'Asks sites not to sell or share your data.'),
        R.toggle('browsing.blockThirdPartyCookies', 'Block third-party cookies', 'May break some embedded logins and payment forms.'),
        R.toggle('browsing.clearOnExit', 'Clear history and site data when AX closes')
      ] },
      { title: 'Site permissions', rows: ['media:Camera and microphone', 'geolocation:Location', 'notifications:Notifications', 'clipboard-read:Read the clipboard', 'midi:MIDI devices'].map(x => { const [k, l] = x.split(':'); return R.select('browsing.permissions.' + k, l, [['ask', 'Ask me'], ['allow', 'Allow'], ['block', 'Block']]); }) },
      { title: 'Saved site decisions', rows: [R.custom('siteperms', '', '', (box, row) => { row.classList.add('col'); sitePerms(box); })] },
      { title: 'Clear browsing data', rows: [R.custom('clear', '', '', (box, row) => {
        row.classList.add('col'); box.className = 'stack';
        box.innerHTML = `<div class="check-list">${[['history', 'Browsing history', 1], ['downloads', 'Download list', 1], ['cache', 'Cached images and files', 1], ['cookies', 'Cookies and site data', 0], ['permissions', 'Saved site permissions', 0]].map(([k, l, c]) => `<label><input type="checkbox" data-k="${k}" ${c ? 'checked' : ''}> ${l}</label>`).join('')}</div><div><button class="btn danger" id="doclear">Clear selected</button> <span id="cleared" class="hint"></span></div>`;
        box.querySelector('#doclear').onclick = async () => { const o = {}; box.querySelectorAll('input').forEach(i => { o[i.dataset.k] = i.checked; }); await ax.invoke('data:clear', o); box.querySelector('#cleared').textContent = 'Cleared.'; };
      })] }
    ] },
    { id: 'engines', icon: 'search', title: 'Search engines', lead: 'Add any engine that has a search URL. Use %s where the query goes.', groups: [{ rows: [R.custom('engmgr', '', '', (box, row) => { row.style.padding = '0'; box.style.cssText = 'width:100%;max-width:none;display:block'; engineManager(box); })] }] },
    { id: 'advanced', icon: 'puzzle', title: 'Advanced', lead: 'Performance, extensions and backups.', groups: [
      { title: 'Performance', rows: [
        R.select('browsing.sleepMinutes', 'Sleep inactive tabs', [[0, 'Never'], [10, 'After 10 minutes'], [30, 'After 30 minutes'], [60, 'After 1 hour'], [180, 'After 3 hours']], 'Sleeping tabs free memory and wake when you click them. Tabs playing audio never sleep.'),
        R.toggle('browsing.hardwareAcceleration', 'Use hardware acceleration', 'Takes effect after restarting AX Browser.'),
        R.select('browsing.defaultZoom', 'Default page zoom', [[-1, '83%'], [0, '100%'], [0.5, '110%'], [1, '120%'], [2, '144%']]),
        R.toggle('browsing.spellcheck', 'Check spelling in text boxes')
      ] },
      { title: 'Compatibility', rows: [R.text('updates.repo', 'Update source (GitHub repo)', 'owner/name. Leave empty to use the official AX Browser releases.', 'themagiccard292-cmd/AxionBrowser'), R.text('browsing.userAgent', 'Custom user agent', 'Leave empty to look like Chrome. Takes effect after restart.', 'Default')] },
      { title: 'Extensions', rows: [R.custom('ext', '', '', (box, row) => { row.classList.add('col'); extManager(box); })] },
      { title: 'Backup', rows: [R.custom('bk', 'Settings backup', 'Export or import your settings (API keys are never included).', box => {
        const e = el('button', 'btn small', 'Export…'); e.onclick = () => ax.invoke('settings:export'); const i = el('button', 'btn small', 'Import…'); i.onclick = async () => { const r = await ax.invoke('settings:import'); if (r && r.error) alert(r.error); };
        const x = el('button', 'btn small danger', 'Reset all settings'); x.onclick = () => ax.invoke('settings:reset'); box.append(e, i, x); })] }
    ] }
  ];

  /* ---------- row renderers ---------- */
  function rowEl(r) {
    const row = el('div', 'row'); row.dataset.search = ((r.label || '') + ' ' + (r.desc || '')).toLowerCase();
    if (r.label || r.desc) row.innerHTML = `<div class="lbl"><b>${esc(r.label || '')}</b>${r.desc ? `<span>${esc(r.desc)}</span>` : ''}</div>`;
    const ctl = el('div', 'ctl'); row.appendChild(ctl); const v = r.path ? get(r.path) : undefined;
    if (r.t === 'toggle') { ctl.innerHTML = `<label class="switch"><input type="checkbox" ${v ? 'checked' : ''} aria-label="${esc(r.label)}"><span></span></label>`; ctl.querySelector('input').onchange = e => save(r.path, e.target.checked); }
    else if (r.t === 'select') {
      const opts = typeof r.options === 'function' ? r.options() : r.options; const sel = el('select'); sel.setAttribute('aria-label', r.label);
      sel.innerHTML = opts.map(([val, l]) => `<option value="${esc(val)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(l)}</option>`).join('');
      sel.onchange = () => { const raw = sel.value; save(r.path, typeof opts[0][0] === 'number' ? +raw : raw); }; ctl.appendChild(sel);
    } else if (r.t === 'text') { const i = el('input'); i.type = 'text'; i.value = v || ''; i.placeholder = r.ph || ''; i.spellcheck = false; i.setAttribute('aria-label', r.label); i.onchange = () => save(r.path, i.value.trim()); ctl.appendChild(i); }
    else if (r.t === 'range') {
      const i = el('input'); i.type = 'range'; i.min = r.min; i.max = r.max; i.step = r.step; i.value = v; i.setAttribute('aria-label', r.label); const out = el('span', 'val', v + r.unit); let tm;
      i.oninput = () => { out.textContent = i.value + r.unit; clearTimeout(tm); tm = setTimeout(() => save(r.path, +i.value), 120); }; ctl.append(i, out);
    } else if (r.t === 'area') { row.classList.add('col'); const a = el('textarea'); a.value = v || ''; a.placeholder = r.ph || ''; a.spellcheck = false; a.setAttribute('aria-label', r.label); a.onchange = () => save(r.path, a.value); ctl.appendChild(a); }
    else if (r.t === 'custom') r.fn(ctl, row);
    return row;
  }
  async function sitePerms(box) {
    const draw = async () => {
      const d = await ax.invoke('sites:list'); box.replaceChildren(); const names = { media: 'Camera / microphone', geolocation: 'Location', notifications: 'Notifications', 'clipboard-read': 'Clipboard', midi: 'MIDI' };
      const rows = [...d.perms.map(p => ({ key: p.key, label: p.host, sub: (names[p.perm] || p.perm) + ' — ' + (p.value === 'allow' ? 'allowed' : 'blocked'), kind: 'perm' })), ...d.noblock.map(h => ({ key: h, label: h, sub: 'Ad and tracker blocking turned off', kind: 'noblock' }))];
      if (!rows.length) { box.appendChild(el('p', 'hint', 'Nothing yet. Choose “Remember my choice” on a permission prompt, or turn blocking off for a site from the shield button.')); return; }
      for (const r of rows) { const e = el('div', 'eng-row'); e.style.padding = '8px 0'; e.innerHTML = `<div class="n"><b>${esc(r.label)}</b><small>${esc(r.sub)}</small></div>`; const b = el('button', 'btn small', 'Remove'); b.onclick = async () => { await ax.invoke('sites:remove', r.kind, r.key); draw(); }; e.appendChild(b); box.appendChild(e); }
    }; draw();
  }
  function engineManager(box) {
    const draw = () => {
      box.replaceChildren(); const list = el('div'); box.appendChild(list);
      for (const e of engines()) {
        const r = el('div', 'eng-row'); const custom = !!(S().customEngines || []).find(c => c.id === e.id);
        r.innerHTML = `<div class="n"><b>${esc(e.name)}</b>${S().searchEngine === e.id ? ' <span class="pill">Default</span>' : ''}<small>${esc(e.url)}</small></div>`;
        if (S().searchEngine !== e.id) { const b = el('button', 'btn small', 'Make default'); b.onclick = () => save('searchEngine', e.id); r.appendChild(b); }
        if (custom) { const d = el('button', 'ib', I('trash')); d.title = 'Remove'; d.onclick = async () => { await save('customEngines', S().customEngines.filter(c => c.id !== e.id)); if (S().searchEngine === e.id) await save('searchEngine', 'ax'); }; r.appendChild(d); }
        list.appendChild(r);
      }
      const f = el('form', 'add-eng'); f.innerHTML = `<input type="text" name="n" placeholder="Name" aria-label="Engine name" required><input type="text" name="u" placeholder="https://example.com/search?q=%s" aria-label="Search URL" required><button class="btn primary">Add</button>`;
      f.onsubmit = async e => { e.preventDefault(); const n = f.n.value.trim(), u = f.u.value.trim(); if (!/^https?:\/\/.+%s/.test(u)) return alert('The URL must start with https:// and contain %s where the search words go.'); const id = 'c' + Date.now().toString(36); await save('customEngines', [...(S().customEngines || []), { id, name: n, url: u, suggest: 'ddg' }]); presets.engines = (await ax.invoke('presets')).engines; };
      box.appendChild(f);
    };
    draw(); AXPage.onSettings(async () => { presets.engines = (await ax.invoke('presets')).engines; draw(); });
  }
  async function extManager(box) {
    const draw = async () => {
      box.replaceChildren(); const list = await ax.invoke('extensions:list'); const note = el('p', 'hint', 'AX Browser loads unpacked Chrome extensions (a folder containing manifest.json). Support covers common content-script and popup extensions; some Chrome-only APIs aren’t available.'); box.appendChild(note);
      for (const x of list) { const r = el('div', 'eng-row'); r.style.padding = '10px 0'; r.innerHTML = `<div class="n"><b>${esc(x.name)}</b> <small>v${esc(x.version)} — ${esc(x.path)}</small></div>`; const d = el('button', 'btn small danger', 'Remove'); d.onclick = async () => { await ax.invoke('extensions:remove', x.id); draw(); }; r.appendChild(d); box.appendChild(r); }
      const b = el('button', 'btn small', 'Load unpacked extension…'); b.style.alignSelf = 'flex-start'; b.onclick = async () => { const r = await ax.invoke('extensions:add'); if (r && r.error) alert('Could not load that extension:\n' + r.error); draw(); }; box.appendChild(b);
    }; draw();
  }

  /* ---------- page ---------- */
  let cur = (location.hash || '#general').slice(1); if (!SECTIONS.some(s => s.id === cur)) cur = 'general';
  function nav() { const n = $('#navlist'); n.replaceChildren(); for (const s of SECTIONS) { const b = el('button', null, I(s.icon) + esc(s.title)); b.setAttribute('aria-current', s.id === cur && !$('#find').value); b.onclick = () => { $('#find').value = ''; cur = s.id; history.replaceState(null, '', '#' + s.id); render(); }; n.appendChild(b); } }
  function render() {
    nav(); const c = $('#content'); const keep = c.scrollTop; c.replaceChildren(); const q = $('#find').value.trim().toLowerCase();
    if (q) {
      const sec = el('div', 'sec', `<h2>Results</h2><p class="lead">Settings matching “${esc(q)}”.</p>`); const card = el('div', 'card'); let n = 0;
      for (const s of SECTIONS) for (const g of s.groups) for (const r of g.rows) { if (r.label && (r.label + ' ' + (r.desc || '')).toLowerCase().includes(q)) { card.appendChild(rowEl(r)); n++; } }
      if (!n) card.appendChild(el('div', 'row', '<div class="lbl"><b>Nothing found</b><span>Try another word.</span></div>')); sec.appendChild(card); c.appendChild(sec); return;
    }
    const s = SECTIONS.find(x => x.id === cur); const sec = el('div', 'sec', `<h2>${esc(s.title)}</h2><p class="lead">${esc(s.lead)}</p>`);
    for (const g of s.groups) { if (g.title) sec.appendChild(el('div', 'grp', esc(g.title))); const card = el('div', 'card'); for (const r of g.rows) card.appendChild(rowEl(r)); sec.appendChild(card); }
    c.appendChild(sec); c.scrollTop = keep;
  }
  let busy = false; AXPage.onSettings(() => { if (busy || document.activeElement?.matches('textarea, input[type=text], input[type=number], input[type=password], input[type=search]')) return; busy = true; setTimeout(() => { busy = false; render(); }, 60); });
  $('#find').oninput = render; addEventListener('hashchange', () => { const h = location.hash.slice(1); if (SECTIONS.some(s => s.id === h)) { cur = h; $('#find').value = ''; render(); } });
  render();
})();
