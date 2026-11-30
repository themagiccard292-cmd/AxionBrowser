(async () => {
  const { esc, el, I, host } = AXPage; const $ = s => document.querySelector(s);
  let s = await AXPage.boot(); let ask = false;
  const canAsk = () => s.ai.active && s.ai.active !== 'none';

  function applyPage() {
    const n = s.appearance.newTab; document.body.dataset.bgmode = n.background;
    $('#bg').style.backgroundImage = n.background === 'image' && n.image ? `url("${n.image}")` : '';
    $('#greet').style.display = n.greeting ? '' : 'none'; $('#clock').style.display = n.clock ? '' : 'none'; $('#links').style.display = n.quickLinks ? '' : 'none';
    ask = ask && canAsk(); renderMode();
    const eng = (window.__engines || []).find(e => e.id === s.searchEngine);
    $('#hint').textContent = canAsk() ? 'Press Tab to switch between searching and asking ' + (s.ai.active === 'claude-web' || s.ai.active === 'anthropic' ? 'Claude' : 'AI') : '';
    drawRuler();
  }
  function renderMode() {
    const m = $('#mode'); m.classList.toggle('ask', ask); document.body.dataset.ask = ask ? '1' : '0';
    m.innerHTML = ask ? I('sparkle') + 'Ask AI' : I('search') + (window.__engineName || 'AX Search');
    $('#q').placeholder = ask ? 'Ask anything…' : 'Search the web or type an address'; $('#go').innerHTML = I(ask ? 'send' : 'forward');
  }
  const eng = await ax.invoke('presets'); window.__engines = eng.engines; window.__engineName = (eng.engines.find(e => e.id === s.searchEngine) || {}).name;
  $('#box').addEventListener('submit', e => { e.preventDefault(); const v = $('#q').value.trim(); if (!v) return; ask ? ax.invoke('ai:ask', { text: v, action: 'ask', autoSend: true }) : ax.invoke('nav:go', v); if (ask) $('#q').value = ''; });
  $('#q').addEventListener('keydown', e => { if (e.key === 'Tab' && !e.shiftKey && canAsk()) { e.preventDefault(); ask = !ask; renderMode(); } });
  $('#mode').onclick = () => { if (canAsk()) { ask = !ask; renderMode(); $('#q').focus(); } else ax.invoke('nav:open', 'ax://settings/', { newTab: false }); };
  AXPage.onSettings(n => { s = n; window.__engineName = (window.__engines.find(e => e.id === s.searchEngine) || {}).name; applyPage(); renderLinks(); });

  /* ---------- quick links ---------- */
  let top = [];
  async function renderLinks() {
    const box = $('#links'); box.replaceChildren(); const pinned = s.quickLinks || [];
    const items = [...pinned.map(p => ({ ...p, pinned: true })), ...top.filter(t => !pinned.some(p => AXPage.host(p.url) === AXPage.host(t.url)))].slice(0, 8);
    for (const it of items) {
      const a = el('a', 'tile'); a.href = it.url; const name = it.title || AXPage.host(it.url);
      a.innerHTML = `<span class="ic">${it.favicon ? `<img src="${esc(it.favicon)}" alt="" data-letter="${esc((name[0] || '?').toUpperCase())}">` : `<span>${esc((name[0] || '?').toUpperCase())}</span>`}</span><span class="n">${esc(name)}</span>`;
      a.title = it.url; a.addEventListener('click', e => { e.preventDefault(); ax.invoke('nav:go', it.url); });
      if (it.pinned) { const x = el('button', 'x', I('close')); x.title = 'Remove'; x.onclick = e => { e.preventDefault(); e.stopPropagation(); ax.invoke('settings:set', { quickLinks: pinned.filter(p => p.url !== it.url) }); }; a.appendChild(x); }
      box.appendChild(a);
    }
    const add = el('button', 'tile add', `<span class="ic">${I('plus')}</span><span class="n">Add shortcut</span>`); add.onclick = () => showAdd(); box.appendChild(add);
  }
  function showAdd() {
    let f = $('#addform'); if (f) { f.hidden = false; f.querySelector('input').focus(); return; }
    f = el('form'); f.id = 'addform'; f.innerHTML = `<input type="text" placeholder="Paste a web address" aria-label="Web address"><button class="btn primary" type="submit">Add</button>`;
    $('#stage').appendChild(f); f.querySelector('input').focus();
    f.onsubmit = async e => { e.preventDefault(); let v = f.querySelector('input').value.trim(); if (!v) { f.hidden = true; return; } if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
      try { new URL(v); } catch { return; } await ax.invoke('settings:set', { quickLinks: [...(s.quickLinks || []), { url: v, title: AXPage.host(v) }] }); f.remove(); };
    f.querySelector('input').addEventListener('keydown', e => { if (e.key === 'Escape') f.remove(); });
  }
  top = await ax.invoke('topsites');

  /* ---------- footer ---------- */
  function tick() {
    const d = new Date(); const h = d.getHours(); const name = s.appearance.newTab.name;
    $('#greet').textContent = (h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + (name ? ', ' + name : '');
    $('#clock').textContent = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  tick(); setInterval(tick, 15000);

  /* ---------- the axis: a ruler through the search box whose ticks swell toward the pointer ---------- */
  const cv = $('#ruler'), cx = cv.getContext('2d'); let W = 0, H = 0, mx = -999, tx = -999, raf = 0, axisY = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function size() { const r = devicePixelRatio || 1; W = innerWidth; H = innerHeight; cv.width = W * r; cv.height = H * r; cx.setTransform(r, 0, 0, r, 0, 0); drawRuler(); }
  function drawRuler() {
    cx.clearRect(0, 0, W, H); const mode = s.appearance.newTab.background; if (mode !== 'axis') return;
    const cs = getComputedStyle(document.documentElement); const line = cs.getPropertyValue('--accent').trim(), dim = cs.getPropertyValue('--faint').trim();
    const b = $('#box').getBoundingClientRect(); axisY = b.top + b.height / 2; const midX = W / 2;
    cx.lineWidth = 1; cx.strokeStyle = line;
    const fadeUp = cx.createLinearGradient(0, b.top - 4, 0, Math.max(0, b.top - 220)); fadeUp.addColorStop(0, line); fadeUp.addColorStop(1, 'transparent');
    const fadeDn = cx.createLinearGradient(0, b.bottom + 4, 0, b.bottom + 120); fadeDn.addColorStop(0, line); fadeDn.addColorStop(1, 'transparent');
    cx.globalAlpha = .55; cx.strokeStyle = fadeUp; cx.beginPath(); cx.moveTo(midX + .5, b.top - 4); cx.lineTo(midX + .5, Math.max(0, b.top - 220)); cx.stroke();
    cx.strokeStyle = fadeDn; cx.beginPath(); cx.moveTo(midX + .5, b.bottom + 4); cx.lineTo(midX + .5, b.bottom + 120); cx.stroke();
    const step = 16; cx.strokeStyle = dim;
    for (let x = midX % step; x < W; x += step) {
      const idx = Math.round((x - midX) / step); if (Math.abs(x - midX) < b.width / 2 + 18) continue;
      const major = idx % 10 === 0, mid = idx % 5 === 0; const d = Math.abs(x - mx); const swell = Math.exp(-(d * d) / (2 * 70 * 70));
      const base = major ? 18 : mid ? 11 : 6; const hgt = base + swell * 26; const fade = Math.max(0, 1 - Math.abs(x - midX) / (W * .55));
      cx.globalAlpha = (0.28 + 0.6 * swell + (major ? .2 : 0)) * (0.3 + 0.7 * fade); cx.strokeStyle = swell > .2 ? line : dim;
      cx.beginPath(); cx.moveTo(x + .5, axisY - hgt / 2); cx.lineTo(x + .5, axisY + hgt / 2); cx.stroke();
    }
    cx.globalAlpha = 1;
  }
  function loop() { raf = 0; mx += (tx - mx) * .16; drawRuler(); if (Math.abs(tx - mx) > .5) raf = requestAnimationFrame(loop); }
  addEventListener('pointermove', e => { tx = e.clientX; if (mx < -900) mx = tx; if (!still && !raf) raf = requestAnimationFrame(loop); });
  addEventListener('resize', size); document.fonts.ready.then(size);
  applyPage(); renderLinks(); size(); $('#q').focus();
})();
