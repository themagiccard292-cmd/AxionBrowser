(async () => {
  const { esc, el, I, host } = AXPage; const $ = s => document.querySelector(s);
  let s = await AXPage.boot(); let modeIdx = 0; let agentOk = false; let sugSel = -1, sugItems = [], sugSeq = 0;
  const aiOn = () => s.ai.active && s.ai.active !== 'none';
  const MODES = () => ['search', ...(aiOn() ? ['ask'] : []), ...(aiOn() && agentOk ? ['agent'] : [])];
  const mode = () => MODES()[modeIdx % MODES().length];
  const eng = await ax.invoke('presets'); window.__engines = eng.engines;
  const engName = () => (window.__engines.find(e => e.id === s.searchEngine) || {}).name || 'AX Search';
  const favs = await ax.invoke('favicons');

  function applyPage() {
    const n = s.appearance.newTab; document.body.dataset.bgmode = n.background;
    $('#bg').style.backgroundImage = n.background === 'image' && n.image ? `url("${n.image}")` : '';
    $('#greet').style.display = n.greeting ? '' : 'none'; $('#clock').style.display = n.clock ? '' : 'none'; $('#date').style.display = n.greeting ? '' : 'none';
    $('#links').style.display = n.quickLinks ? '' : 'none'; $('#recent-card').style.display = n.recent === false ? 'none' : ''; $('#notes-card').style.display = n.notes === false ? 'none' : '';
    $('#cards').style.display = n.recent === false && n.notes === false ? 'none' : ''; $('#cards').style.gridTemplateColumns = n.recent === false || n.notes === false ? '1fr' : '';
    modeIdx = Math.min(modeIdx, MODES().length - 1); renderMode(); drawRuler(); tick();
  }
  function renderMode() {
    const m = mode(); const b = $('#mode'); b.className = 'mode ' + (m === 'search' ? '' : m);
    b.innerHTML = m === 'ask' ? I('sparkle') + 'Ask AI' : m === 'agent' ? I('window') + 'Agent' : I('search') + esc(engName());
    $('#q').placeholder = m === 'ask' ? 'Ask anything…' : m === 'agent' ? 'Tell the agent what to do — it will browse for you' : 'Search the web or type an address';
    $('#go').innerHTML = I(m === 'search' ? 'forward' : 'send');
    $('#hint').textContent = MODES().length > 1 ? `Press Tab to switch: ${MODES().map(x => ({ search: 'Search', ask: 'Ask AI', agent: 'Agent' }[x])).join(' · ')}` : '';
  }
  function cycle() { if (MODES().length < 2) return; modeIdx = (modeIdx + 1) % MODES().length; renderMode(); closeSug(); $('#q').focus(); }

  /* ---------- search box ---------- */
  $('#box').addEventListener('submit', e => {
    e.preventDefault(); const sel = sugSel >= 0 ? sugItems[sugSel] : null; if (sel && mode() === 'search') return pick(sel);
    const v = $('#q').value.trim(); if (!v) return; const m = mode();
    if (m === 'ask') { ax.invoke('ai:ask', { text: v, action: 'ask', autoSend: true }); $('#q').value = ''; }
    else if (m === 'agent') { ax.invoke('ai:ask', { text: v, action: 'agent' }); $('#q').value = ''; } else ax.invoke('nav:go', v);
    closeSug();
  });
  $('#q').addEventListener('keydown', e => {
    if (e.key === 'Tab' && !e.shiftKey && MODES().length > 1) { e.preventDefault(); cycle(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!sugItems.length) return; e.preventDefault(); sugSel = (sugSel + (e.key === 'ArrowDown' ? 1 : -1) + sugItems.length) % sugItems.length; paintSel(); }
    else if (e.key === 'Escape') closeSug();
  });
  $('#mode').onclick = () => { if (MODES().length > 1) cycle(); else ax.invoke('nav:open', 'ax://settings/#ai', { newTab: true }); };
  $('#q').addEventListener('input', async () => {
    const v = $('#q').value.trim(); const seq = ++sugSeq; if (!v || mode() !== 'search') return closeSug();
    const items = await ax.invoke('suggest:newtab', v); if (seq !== sugSeq) return; sugItems = items.slice(0, 6); sugSel = -1; paintSug();
  });
  document.addEventListener('click', e => { if (!e.target.closest('#box')) closeSug(); });
  function paintSug() {
    const box = $('#sug'); box.replaceChildren(); if (!sugItems.length) return closeSug();
    sugItems.forEach((it, i) => {
      const r = el('div', 'sg' + (it.type === 'calc' ? ' calc' : '')); r.setAttribute('role', 'option');
      r.innerHTML = I({ bookmark: 'star', history: 'clock', tab: 'window', calc: 'sliders' }[it.type] || 'globe') + '<span class="t"></span>' + (it.type !== 'calc' ? '<span class="u"></span>' : '<span class="u">Press Enter to copy</span>');
      r.querySelector('.t').textContent = it.type === 'calc' ? '= ' + it.value : it.title || it.url; if (it.type !== 'calc') r.querySelector('.u').textContent = host(it.url);
      r.addEventListener('mousedown', e => { e.preventDefault(); pick(it); }); r.addEventListener('mousemove', () => { sugSel = i; paintSel(); }); box.appendChild(r);
    }); box.hidden = false; $('#q').setAttribute('aria-expanded', 'true');
  }
  const paintSel = () => [...$('#sug').children].forEach((c, i) => c.classList.toggle('sel', i === sugSel));
  function closeSug() { sugSeq++; $('#sug').hidden = true; sugItems = []; sugSel = -1; $('#q').setAttribute('aria-expanded', 'false'); }
  function pick(it) { closeSug(); if (it.type === 'calc') { navigator.clipboard.writeText(it.value).catch(() => {}); ax.invoke('toast', 'Copied ' + it.value); } else ax.invoke('nav:go', it.url); }
  AXPage.onSettings(n => { s = n; applyPage(); renderLinks(); renderRecent(); });

  /* ---------- quick links ---------- */
  let top = [];
  async function renderLinks() {
    const box = $('#links'); box.replaceChildren(); const pinned = s.quickLinks || [];
    const items = [...pinned.map(p => ({ ...p, pinned: true })), ...top.filter(t => !pinned.some(p => host(p.url) === host(t.url)))].slice(0, 7);
    for (const it of items) {
      const a = el('a', 'tile'); a.href = it.url; const name = it.title || host(it.url); const letter = esc((name[0] || '?').toUpperCase());
      const icon = it.favicon || (() => { try { return favs[new URL(it.url).hostname] || ''; } catch { return ''; } })();
      a.innerHTML = `<span class="ic">${icon ? `<img src="${esc(icon)}" alt="" data-letter="${letter}">` : `<span>${letter}</span>`}</span><span class="n">${esc(name)}</span>`;
      a.title = it.url; a.addEventListener('click', e => { e.preventDefault(); ax.invoke('nav:go', it.url); });
      if (it.pinned) { const x = el('button', 'x', I('close')); x.title = 'Remove'; x.setAttribute('aria-label', 'Remove shortcut'); x.onclick = e => { e.preventDefault(); e.stopPropagation(); ax.invoke('settings:set', { quickLinks: pinned.filter(p => p.url !== it.url) }); }; a.appendChild(x); }
      box.appendChild(a);
    }
    const add = el('button', 'tile add', `<span class="ic">${I('plus')}</span><span class="n">Add shortcut</span>`); add.onclick = showAdd; box.appendChild(add);
  }
  function showAdd() {
    let f = $('#addform'); if (f) { f.querySelector('input').focus(); return; }
    f = el('form'); f.id = 'addform'; f.innerHTML = `<input type="text" placeholder="Paste a web address" aria-label="Web address"><button class="btn primary" type="submit">Add</button>`;
    $('#links').after(f); f.querySelector('input').focus();
    f.onsubmit = async e => { e.preventDefault(); let v = f.querySelector('input').value.trim(); if (!v) { f.remove(); return; } if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
      try { new URL(v); } catch { return; } await ax.invoke('settings:set', { quickLinks: [...(s.quickLinks || []), { url: v, title: host(v) }] }); f.remove(); };
    f.querySelector('input').addEventListener('keydown', e => { if (e.key === 'Escape') f.remove(); });
  }
  top = await ax.invoke('topsites');

  /* ---------- jump back in ---------- */
  async function renderRecent() {
    const ul = $('#recent'); const hist = (await ax.invoke('history:list', { limit: 60 })).filter(v => /^https?:/.test(v.url)); const seen = new Set(); const out = [];
    for (const v of hist) { const k = v.url.split('#')[0]; if (seen.has(k)) continue; seen.add(k); out.push(v); if (out.length >= 4) break; }
    ul.replaceChildren(); if (!out.length) { const e = el('li', 'empty-note', 'Pages you visit will show up here.'); ul.appendChild(e); return; }
    for (const v of out) { const li = el('li'); const f = (() => { try { return favs[new URL(v.url).hostname]; } catch { return ''; } })();
      li.innerHTML = `<a href="${esc(v.url)}"><span class="f">${f ? `<img src="${esc(f)}" alt="">` : I('globe')}</span><span class="m"><span class="t">${esc(v.title || host(v.url))}</span><span class="s">${esc(host(v.url))} · ${AXPage.ago(v.ts)}</span></span></a>`;
      li.firstChild.addEventListener('click', e => { e.preventDefault(); ax.invoke('nav:go', v.url); }); ul.appendChild(li); }
  }

  /* ---------- notes ---------- */
  const notes = $('#notes'); notes.value = s.notes || ''; let nt;
  notes.addEventListener('input', () => { clearTimeout(nt); nt = setTimeout(async () => { await ax.invoke('settings:set', { notes: notes.value }); const sv = $('#saved'); sv.textContent = 'Saved'; sv.classList.add('on'); setTimeout(() => sv.classList.remove('on'), 1200); }, 600); });
  AXPage.onSettings(n => { if (document.activeElement !== notes) notes.value = n.notes || ''; });

  /* ---------- footer ---------- */
  function tick() {
    const d = new Date(), h = d.getHours(), name = s.appearance.newTab.name;
    $('#greet').textContent = (h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + (name ? ', ' + name : '');
    $('#date').textContent = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }); $('#clock').textContent = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  setInterval(tick, 15000);

  /* ---------- the axis: a ruler through the search box whose ticks swell toward the pointer ---------- */
  const cv = $('#ruler'), cx = cv.getContext('2d'); let W = 0, H = 0, mx = -999, tx = -999, raf = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function size() { const r = devicePixelRatio || 1; W = innerWidth; H = innerHeight; cv.width = W * r; cv.height = H * r; cx.setTransform(r, 0, 0, r, 0, 0); drawRuler(); }
  function drawRuler() {
    cx.clearRect(0, 0, W, H); const bg = s.appearance.newTab.background; if (bg !== 'axis') return;
    const cs = getComputedStyle(document.documentElement); const line = cs.getPropertyValue('--accent').trim(), dim = cs.getPropertyValue('--faint').trim();
    const b = $('#box').getBoundingClientRect(); if (b.bottom < 0 || b.top > H) return; const axisY = b.top + b.height / 2, midX = W / 2;
    const up = cx.createLinearGradient(0, b.top - 4, 0, Math.max(0, b.top - 220)); up.addColorStop(0, line); up.addColorStop(1, 'transparent');
    const dn = cx.createLinearGradient(0, b.bottom + 4, 0, b.bottom + 90); dn.addColorStop(0, line); dn.addColorStop(1, 'transparent');
    cx.lineWidth = 1; cx.globalAlpha = .55; cx.strokeStyle = up; cx.beginPath(); cx.moveTo(midX + .5, b.top - 4); cx.lineTo(midX + .5, Math.max(0, b.top - 220)); cx.stroke();
    cx.strokeStyle = dn; cx.beginPath(); cx.moveTo(midX + .5, b.bottom + 4); cx.lineTo(midX + .5, b.bottom + 90); cx.stroke();
    const step = 16;
    for (let x = midX % step; x < W; x += step) {
      const idx = Math.round((x - midX) / step); if (Math.abs(x - midX) < b.width / 2 + 18) continue;
      const major = idx % 10 === 0, mid = idx % 5 === 0; const d = Math.abs(x - mx); const swell = Math.exp(-(d * d) / (2 * 70 * 70));
      const hgt = (major ? 18 : mid ? 11 : 6) + swell * 26; const fade = Math.max(0, 1 - Math.abs(x - midX) / (W * .55));
      cx.globalAlpha = (0.28 + 0.6 * swell + (major ? .2 : 0)) * (0.3 + 0.7 * fade); cx.strokeStyle = swell > .2 ? line : dim;
      cx.beginPath(); cx.moveTo(x + .5, axisY - hgt / 2); cx.lineTo(x + .5, axisY + hgt / 2); cx.stroke();
    }
    cx.globalAlpha = 1;
  }
  function loop() { raf = 0; mx += (tx - mx) * .16; drawRuler(); if (Math.abs(tx - mx) > .5) raf = requestAnimationFrame(loop); }
  addEventListener('pointermove', e => { tx = e.clientX; if (mx < -900) mx = tx; if (!still && !raf && s.appearance.newTab.background === 'axis') raf = requestAnimationFrame(loop); });
  $('#scroll').addEventListener('scroll', drawRuler); addEventListener('resize', size); document.fonts.ready.then(size);
  ax.invoke('agent:info').then(i => { agentOk = !!(i && i.ok); modeIdx = Math.min(modeIdx, MODES().length - 1); renderMode(); }).catch(() => {});
  applyPage(); renderLinks(); renderRecent(); size(); $('#q').focus();
})();
