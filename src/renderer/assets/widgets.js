/* Reusable settings widgets shared by the welcome wizard and the settings page. */
(function (g) {
  const { esc, el, I } = g.AXPage;
  const set = patch => g.ax.invoke('settings:set', patch);

  /* ---------- theme + accent ---------- */
  const ACCENTS = ['', '#7C8CFF', '#FF6B6B', '#F5A524', '#2DD4BF', '#34D399', '#A78BFA', '#F472B6', '#60A5FA', '#E4E4E7'];
  g.AXThemePicker = function (root) {
    function render() {
      const a = g.AXPage.settings.appearance; root.replaceChildren();
      const grid = el('div'); grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:10px';
      for (const [id, t] of Object.entries(AXTheme.THEMES)) {
        const v = t.vars; const b = el('button', 'theme-card'); b.setAttribute('aria-pressed', a.theme === id); b.title = t.name;
        b.innerHTML = `<span class="pv" style="background:${v['--bg']}"><i style="background:${v['--bg2']}"></i><i class="r" style="background:${v['--surface']}"></i><u style="background:${a.accent || v['--accent']}"></u><s style="background:${v['--text']}"></s></span><span class="nm">${esc(t.name)}</span>`;
        b.onclick = async () => { await set({ appearance: { theme: id } }); render(); }; grid.appendChild(b);
      }
      root.appendChild(grid);
      const row = el('div', 'swatches'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Accent color');
      for (const c of ACCENTS) {
        const b = el('button', 'sw'); b.style.background = c || 'conic-gradient(var(--accent), var(--signal), var(--accent))'; b.title = c ? c : 'Theme default'; b.setAttribute('aria-pressed', (a.accent || '') === c);
        b.onclick = async () => { await set({ appearance: { accent: c } }); render(); }; row.appendChild(b);
      }
      const cp = el('input'); cp.type = 'color'; cp.value = a.accent || AXTheme.THEMES[a.theme].vars['--accent']; cp.className = 'sw-pick'; cp.title = 'Custom color'; cp.setAttribute('aria-label', 'Custom accent color');
      cp.onchange = async () => { await set({ appearance: { accent: cp.value } }); render(); }; row.appendChild(cp);
      root.appendChild(row);
    }
    render(); g.AXPage.onSettings(render);
  };

  /* ---------- AI assistant ---------- */
  g.AXAIConfig = async function (root, opts = {}) {
    const { ai: presets } = await g.ax.invoke('presets'); let sel = null; let msg = null; let models = {};
    const S = () => g.AXPage.settings; const cur = () => S().ai.active;
    const pOf = id => { const p = presets.find(x => x.id === id); return { ...p, ...(S().ai.providers[id] || {}) }; };
    async function render() {
      const s = S(); if (!sel) sel = cur() !== 'none' ? cur() : null; root.replaceChildren();
      const grid = el('div', 'prov-grid');
      for (const p of presets) {
        const b = el('button', 'prov-card'); b.setAttribute('aria-pressed', sel === p.id);
        const sub = p.id === 'claude-web' ? 'Pro / Max plan · no API key' : p.kind === 'openai' && !p.needsKey ? 'Runs on your computer' : p.needsKey ? 'API key' : '';
        b.innerHTML = `<span class="pn">${esc(p.label)}</span><span class="ps">${sub}</span>${cur() === p.id ? '<span class="pill">Active</span>' : ''}`;
        b.onclick = () => { sel = p.id; msg = null; render(); }; grid.appendChild(b);
      }
      root.appendChild(grid);
      if (!sel) { root.appendChild(el('p', 'hint', 'Choose an assistant to set it up. You can switch any time from the sidebar.')); return; }
      const p = pOf(sel); const panel = el('div', 'prov-panel'); root.appendChild(panel);
      if (p.kind === 'claude-web') {
        panel.innerHTML = `<h3>${esc(p.label)}</h3><p>${esc(p.note)}</p><p class="hint">The sidebar opens claude.ai. Sign in with email or your Claude account and your own plan covers the usage. AX Browser never sees your password or token.</p>`;
      } else {
        const has = s._keys[sel];
        panel.innerHTML = `<h3>${esc(p.label)}</h3>${p.note ? `<p>${esc(p.note)}</p>` : ''}
          <label class="fld"><span>API key <span class="req">${p.needsKey ? 'Required' : 'Optional — local servers usually don’t need one'}</span>${p.keyUrl ? `<a href="${esc(p.keyUrl)}" data-ext>Get a key</a>` : ''}</span>
            <span class="keyrow"><input type="password" id="k" placeholder="${has ? '•••••••••••• saved — paste a new key to replace' : 'Paste your API key'}" autocomplete="off" spellcheck="false"><button class="btn" id="ksave">Save key</button>${has ? '<button class="btn ghost danger" id="kdel">Remove</button>' : ''}</span>
            <small>${has ? (s._encrypted ? 'Stored encrypted with your Windows account.' : 'Stored on this device.') : 'Stored only on this device and sent only to ' + esc(AXPage.host(p.baseUrl || 'the provider')) + '.'}</small></label>
          <label class="fld"><span>Model</span><span class="keyrow"><input type="text" id="m" list="ml" value="${esc(p.model || '')}" placeholder="e.g. ${esc((presets.find(x => x.id === sel) || {}).model || 'model-name')}" spellcheck="false"><datalist id="ml">${[...(p.models || []), ...(models[sel] || [])].map(m => `<option value="${esc(m)}">`).join('')}</datalist><button class="btn" id="mfetch">List models</button></span></label>
          ${p.kind !== 'anthropic' && p.kind !== 'gemini' || sel === 'custom' ? `<label class="fld"><span>Base URL</span><input type="text" id="u" value="${esc(p.baseUrl || '')}" placeholder="https://api.example.com/v1" spellcheck="false"></label>` : ''}
          <div class="keyrow"><button class="btn" id="test">Test connection</button><span id="tres" class="hint"></span></div>`;
        const q = id => panel.querySelector(id);
        const saveKey = async () => { const v = q('#k').value.trim(); if (!v) return; await g.ax.invoke('ai:setKey', sel, v); msg = 'Key saved'; await refresh(); };
        q('#ksave') && (q('#ksave').onclick = saveKey); q('#k') && q('#k').addEventListener('keydown', e => { if (e.key === 'Enter') saveKey(); });
        q('#kdel') && (q('#kdel').onclick = async () => { await g.ax.invoke('ai:setKey', sel, ''); await refresh(); });
        const saveFields = () => set({ ai: { providers: { [sel]: { model: q('#m').value.trim(), ...(q('#u') ? { baseUrl: q('#u').value.trim() } : {}) } } } });
        q('#m').onchange = saveFields; q('#u') && (q('#u').onchange = saveFields);
        q('#mfetch').onclick = async () => { await saveFields(); q('#tres').textContent = 'Loading models…'; const r = await g.ax.invoke('ai:models', sel); if (r.error) q('#tres').textContent = r.error; else { models[sel] = r.models; q('#tres').textContent = r.models.length + ' models found — pick one in the Model box.'; q('#ml').innerHTML = r.models.map(m => `<option value="${esc(m)}">`).join(''); q('#m').focus(); } };
        q('#test').onclick = async () => { await saveFields(); const t = q('#tres'); t.textContent = 'Testing…'; t.style.color = ''; const r = await g.ax.invoke('ai:test', sel); t.textContent = r.ok ? '✓ Connected — the model replied: “' + r.text + '”' : r.text; t.style.color = r.ok ? 'var(--ok)' : 'var(--danger)'; };
      }
      const act = el('div', 'keyrow'); const isActive = cur() === sel; const blocked = (p.needsKey && !s._keys[sel]) || (sel === 'custom' && (!p.baseUrl || !p.model));
      const use = el('button', 'btn primary', isActive ? 'Using ' + p.label : 'Use ' + p.label); use.disabled = isActive || blocked; use.title = blocked ? (p.needsKey && !s._keys[sel] ? 'Save your API key first' : 'Add a base URL and model first') : '';
      if (blocked && !isActive) act.appendChild(el('span', 'hint', p.needsKey && !s._keys[sel] ? 'Save your API key to enable this assistant.' : 'Add a base URL and a model name to enable this assistant.'));
      use.onclick = async () => { await set({ ai: { active: sel } }); opts.onActive && opts.onActive(sel); };
      act.appendChild(use); if (cur() !== 'none') { const off = el('button', 'btn ghost', 'Turn AI off'); off.onclick = async () => { await set({ ai: { active: 'none' } }); }; act.appendChild(off); }
      panel.appendChild(act); if (msg) panel.appendChild(el('p', 'hint', msg));
      panel.querySelectorAll('a[data-ext]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); g.ax.invoke('nav:open', a.href, { newTab: true }); }));
    }
    async function refresh() { await g.ax.invoke('settings:get').then(s => { g.AXPage.settings = s; }); render(); }
    g.AXPage.onSettings(() => render());
    render();
  };

  /* shared styles for the widgets */
  const css = document.createElement('style'); css.textContent = `
  .theme-card { border: 2px solid transparent; background: var(--surface); border-radius: var(--r); padding: 6px; text-align: left; color: var(--text); } .theme-card:hover { background: var(--surface2); }
  .theme-card[aria-pressed=true] { border-color: var(--accent); }
  .theme-card .pv { display: block; position: relative; height: 66px; border-radius: calc(var(--r) * .7); overflow: hidden; }
  .theme-card .pv i { position: absolute; left: 0; right: 0; top: 0; height: 14px; } .theme-card .pv i.r { top: 14px; width: 28px; bottom: 0; height: auto; right: auto; }
  .theme-card .pv u { position: absolute; right: 12px; bottom: 12px; width: 26px; height: 8px; border-radius: 8px; } .theme-card .pv s { position: absolute; left: 40px; top: 26px; width: 46px; height: 6px; border-radius: 6px; opacity: .55; }
  .theme-card .nm { display: block; margin: 7px 2px 1px; font-size: 13px; font-weight: 600; }
  .swatches { display: flex; gap: 8px; margin-top: 14px; align-items: center; flex-wrap: wrap; }
  .sw { width: 28px; height: 28px; border-radius: 50%; border: 2px solid transparent; outline: 2px solid var(--border); outline-offset: 0; padding: 0; } .sw[aria-pressed=true] { outline-color: var(--text); outline-offset: 2px; }
  .sw-pick { width: 34px; height: 34px; padding: 0; border: 0; background: none; border-radius: 50%; cursor: pointer; }
  .prov-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 8px; }
  .prov-card { position: relative; text-align: left; padding: 11px 13px; border-radius: var(--r); border: 1px solid var(--border); background: var(--surface); color: var(--text); display: flex; flex-direction: column; gap: 2px; min-height: 58px; }
  .prov-card:hover { background: var(--surface2); } .prov-card[aria-pressed=true] { border-color: var(--accent); background: var(--accent-soft); }
  .prov-card .pn { font-weight: 600; font-size: 13.5px; } .prov-card .ps { color: var(--muted); font-size: 12px; } .prov-card .pill { position: absolute; top: 9px; right: 9px; font-size: 11px; padding: 1px 8px; }
  .prov-panel { margin-top: 14px; padding: 18px 18px 16px; border: 1px solid var(--border); background: var(--surface); border-radius: var(--r); display: flex; flex-direction: column; gap: 12px; }
  .prov-panel h3 { margin: 0; font: 600 17px var(--display); } .prov-panel p { margin: 0; color: var(--muted); } .hint { color: var(--muted); font-size: 12.5px; margin: 0; }
  .fld { display: flex; flex-direction: column; gap: 6px; } .fld > span:first-child { font-weight: 600; font-size: 13px; display: flex; justify-content: space-between; gap: 10px; } .fld .req { font-weight: 400; color: var(--faint); margin-right: auto; font-size: 12px; } .fld small { color: var(--faint); }
  .keyrow { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; } .keyrow input { flex: 1; min-width: 180px; }`;
  document.head.appendChild(css);
})(window);
