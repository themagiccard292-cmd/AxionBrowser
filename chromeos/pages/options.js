const { esc, el } = AXPage; const $ = s => document.querySelector(s);
await AXPage.boot(); const presets = await ax.invoke('presets'); const S = () => AXPage.settings;
const get = p => p.split('.').reduce((o, k) => (o == null ? o : o[k]), S());
const save = (path, v) => ax.invoke('settings:set', path.split('.').reduceRight((acc, k) => ({ [k]: acc }), v));
const R = {
  toggle: (path, label, desc) => ({ t: 'toggle', path, label, desc }), select: (path, label, options, desc) => ({ t: 'select', path, label, options, desc }),
  text: (path, label, desc, ph) => ({ t: 'text', path, label, desc, ph }), range: (path, label, min, max, step, desc) => ({ t: 'range', path, label, min, max, step, desc }),
  custom: (fn, cls) => ({ t: 'custom', fn, cls })
};
const SECTIONS = [
  { id: 'ai', title: 'AI assistant', lead: 'Open the assistant from the AX toolbar button, or right-click any text and choose Ask. Claude on a subscription needs no key (it opens claude.ai); everything else uses an API key.', rows: [R.custom((box) => { AXAIConfig(box); }, 'col')] },
  { id: 'agent', title: 'Agent (uses the page for you)', lead: 'The agent looks at the page, then clicks, types and scrolls. It always needs an API key — Claude on a subscription can’t be driven from here.', rows: [
    { t: 'select', path: 'ai.agent.provider', label: 'Agent assistant', desc: '“Same as chat” uses your chat assistant, or a saved Claude API key if chat runs on a subscription.', options: () => [['', 'Same as chat'], ...presets.ai.filter(p => p.kind !== 'claude-web' && S()._keys[p.id]).map(p => [p.id, p.label])] },
    R.select('ai.agent.approval', 'Ask before acting', [['sensitive', 'Risky actions only'], ['always', 'Every action'], ['never', 'Never ask']], 'Risky means buying, sending, posting, deleting and similar. The agent never types passwords or card numbers.'),
    R.select('ai.agent.vision', 'Screenshots', [['auto', 'Automatic'], ['on', 'Always send'], ['off', 'Text only']], 'Screenshots help the agent find buttons but use more tokens.'),
    R.range('ai.agent.maxSteps', 'Step limit per task', 5, 60, 5, 'The agent stops after this many steps.')] },
  { id: 'search', title: 'Search', lead: 'AX Search is built in. The address bar keeps your normal search engine — type “ax” then Space to search with AX Search from there.', rows: [
    { t: 'select', path: 'searchEngine', label: 'Search engine for the new tab page', options: () => presets.engines.map(e => [e.id, e.name + (e.id === 'ax' ? ' (built in)' : '')]) }] },
  { id: 'look', title: 'Appearance', lead: 'Changes apply instantly, including to the side panel and new tab.', rows: [
    R.custom((box) => { AXThemePicker(box); }, 'col'),
    R.select('appearance.newTab.background', 'New tab background', [['axis', 'AX axis (ruler)'], ['aurora', 'Aurora'], ['none', 'Plain']]),
    R.text('appearance.newTab.name', 'Your name', 'Shown in the new tab greeting.', 'Optional'),
    R.toggle('appearance.newTab.greeting', 'Greeting and date'), R.toggle('appearance.newTab.clock', 'Clock'), R.toggle('appearance.newTab.quickLinks', 'Quick links'), R.toggle('appearance.newTab.recent', 'Jump back in'), R.toggle('appearance.newTab.notes', 'Notes pad'),
    R.range('appearance.radius', 'Corner roundness', 0, 20, 1, '')] },
  { id: 'privacy', title: 'Privacy', lead: 'AX has no account and no analytics. Keys and settings stay in this browser profile (not encrypted on ChromeOS — don’t use a shared account).', rows: [
    R.toggle('browsing.blockAds', 'Block ads', 'Blocks requests to known ad networks.'), R.toggle('browsing.blockTrackers', 'Block trackers', 'Blocks analytics and tracking scripts.'),
    R.toggle('browsing.suggestions', 'Search suggestions', 'Show suggestions from DuckDuckGo as you type in omnibox “ax” searches.')] },
  { id: 'backup', title: 'Backup', lead: 'Export or import your settings. API keys are never included.', rows: [R.custom((box) => {
    const b = el('div', 'btns'); const e = el('button', 'btn', 'Export settings'); e.onclick = () => { const s = JSON.parse(JSON.stringify(S())); delete s._keys; delete s._encrypted; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' })); a.download = 'ax-settings.json'; a.click(); };
    const i = el('button', 'btn', 'Import settings'); const f = el('input'); f.type = 'file'; f.accept = '.json'; f.hidden = true; i.onclick = () => f.click();
    f.onchange = async () => { try { const j = JSON.parse(await f.files[0].text()); delete j._keys; await ax.invoke('settings:set', j); i.textContent = 'Imported ✓'; } catch { i.textContent = 'That file isn’t valid'; } };
    const m = chrome.runtime.getManifest(); const v = el('span', 'note', `AX Browser for Chromebook ${m.version} · by DZA Devs`); b.append(e, i, f); box.append(b, v); })] }
];
function rowEl(r) {
  const row = el('div', 'row'); if (r.label) row.innerHTML = `<div class="lbl"><b>${esc(r.label)}</b>${r.desc ? `<span>${esc(r.desc)}</span>` : ''}</div>`;
  const ctl = el('div', 'ctl'); row.appendChild(ctl); const v = r.path ? get(r.path) : undefined;
  if (r.t === 'toggle') { ctl.innerHTML = `<label class="switch"><input type="checkbox" ${v ? 'checked' : ''} aria-label="${esc(r.label)}"><span></span></label>`; ctl.querySelector('input').onchange = e => save(r.path, e.target.checked); }
  else if (r.t === 'select') { const opts = typeof r.options === 'function' ? r.options() : r.options; const sel = el('select'); sel.setAttribute('aria-label', r.label); sel.innerHTML = opts.map(([val, l]) => `<option value="${esc(val)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(l)}</option>`).join(''); sel.onchange = () => save(r.path, sel.value); ctl.appendChild(sel); }
  else if (r.t === 'text') { const i = el('input'); i.type = 'text'; i.value = v || ''; i.placeholder = r.ph || ''; i.setAttribute('aria-label', r.label); i.onchange = () => save(r.path, i.value.trim()); ctl.appendChild(i); }
  else if (r.t === 'range') { const i = el('input'); i.type = 'range'; i.min = r.min; i.max = r.max; i.step = r.step; i.value = v; i.setAttribute('aria-label', r.label); const out = el('span', 'val', v); let tm; i.oninput = () => { out.textContent = i.value; clearTimeout(tm); tm = setTimeout(() => save(r.path, +i.value), 120); }; ctl.append(i, out); }
  else if (r.t === 'custom') { if (r.cls) row.classList.add(r.cls); r.fn(ctl, row); }
  return row;
}
function render() {
  const host = $('#sections'); host.replaceChildren();
  for (const s of SECTIONS) { const sec = el('section'); sec.id = s.id; sec.innerHTML = `<h2>${esc(s.title)}</h2><p class="lead">${esc(s.lead)}</p>`; const card = el('div', 'card'); for (const r of s.rows) card.appendChild(rowEl(r)); sec.appendChild(card); host.appendChild(sec); }
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
}
render();
// Re-render only for changes that affect which options exist (a key was added/removed); typing in fields must not be interrupted.
let keysSig = JSON.stringify(S()._keys); AXPage.onSettings(n => { const sig = JSON.stringify(n._keys); if (sig !== keysSig && !document.activeElement?.matches('input[type=text], input[type=password]')) { keysSig = sig; render(); } else keysSig = sig; });
