(async () => {
  const { esc, el, I, host } = AXPage; const $ = s => document.querySelector(s);
  const s = await AXPage.boot(); const presets = await ax.invoke('presets');
  const params = new URLSearchParams(location.search); const q = (params.get('q') || '').trim(); let page = 1;
  $('#q').value = q; $('.go').innerHTML = I('search');
  $('#f').onsubmit = e => { e.preventDefault(); const v = $('#q').value.trim(); if (v) location.href = 'ax://search/?q=' + encodeURIComponent(v); };
  document.title = q ? q + ' — AX Search' : 'AX Search';
  if (!q) { $('#cols').innerHTML = '<main class="landing"><h1>AX Search</h1><p>Type above. Try <b>2^10 / 4</b>, <b>!yt lofi</b> or <b>!gh electron</b>.</p></main>'; $('#q').focus(); return; }

  const bang = await ax.invoke('search:bang', q); if (bang) { location.replace(bang); return; }
  const sk = el('div', 'skeleton', '<i style="width:30%"></i><i style="width:70%"></i><i style="width:95%"></i><i style="width:60%"></i><i style="width:30%"></i><i style="width:80%"></i><i style="width:90%"></i>'); $('#results').appendChild(sk);

  const others = presets.engines.filter(e => e.id !== 'ax').slice(0, 5);
  $('#tools').innerHTML = '<span>Also search on</span>' + others.map(e => `<a href="${esc(e.url.replace('%s', encodeURIComponent(q)))}">${esc(e.name)}</a>`).join('');
  const ai = s.ai.active !== 'none'; let data = { results: [] };

  function render(d, append) {
    const box = $('#results'); if (!append) box.replaceChildren();
    if (d.answer) $('#answer').innerHTML = `<div class="card calc"><span class="e">${esc(d.answer.expression)} =</span><span class="v">${esc(d.answer.value)}</span></div>`;
    if (d.knowledge && !append) { const k = d.knowledge; $('#side').innerHTML = `<div class="card kn">${k.image ? `<img src="${esc(k.image)}" alt="">` : ''}<h3>${esc(k.title)}</h3><div class="d">${esc(k.description)}</div><p>${esc(k.extract.length > 420 ? k.extract.slice(0, 420).replace(/\s\S*$/, '') + '…' : k.extract)}</p><a href="${esc(k.url)}">Read on Wikipedia</a></div>`; }
    for (const r of d.results) {
      let u; try { u = new URL(r.url); } catch { continue; }
      const n = el('article', 'res'); const path = (u.pathname + u.search).replace(/\/$/, '');
      n.innerHTML = `<div class="crumb"><b>${esc((host(r.url)[0] || '?').toUpperCase())}</b><span>${esc(host(r.url))}${path && path !== '/' ? ' › ' + esc(decodeURIComponent(path).slice(0, 60)) : ''}</span></div><a class="t" href="${esc(r.url)}">${esc(r.title)}</a>${r.snippet ? `<p>${esc(r.snippet)}</p>` : ''}`;
      box.appendChild(n);
    }
    if (!d.results.length && !append) {
      const n = el('div', 'notice', `<h2>${d.error ? 'We couldn’t get results right now' : 'No results found'}</h2><p>${d.error ? esc(d.error) + '. Check your connection, or try the same search on another engine above.' : 'Check the spelling or try fewer words.'}</p>`); box.appendChild(n);
    }
    $('#foot').textContent = d.source ? `Results from ${d.source} via AX Search. AX Browser doesn’t keep a record of your searches.` : '';
    const more = $('#more'); more.replaceChildren();
    if (d.results.length >= 8) { const b = el('button', 'btn', 'More results'); b.onclick = async () => { b.disabled = true; b.textContent = 'Loading…'; const nx = await ax.invoke('search:web', q, ++page); render(nx, true); }; more.appendChild(b); }
  }
  data = await ax.invoke('search:web', q, 1); sk.remove(); render(data, false);

  if (ai && data.results.length) {
    const b = el('button', 'ai', I('sparkle') + 'Summarize with ' + (presets.ai.find(p => p.id === s.ai.active) || {}).short);
    b.onclick = () => { const top = data.results.slice(0, 6).map((r, i) => `${i + 1}. ${r.title} — ${r.url}\n   ${r.snippet}`).join('\n'); ax.invoke('ai:ask', { action: 'ask', autoSend: true, text: `Answer this search query as directly as you can, then list the sources you used. Query: "${q}"\n\nTop results:\n${top}` }); };
    $('#tools').appendChild(b);
  }
})();
