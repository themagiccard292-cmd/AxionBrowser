(async () => {
  const { esc, el, I, bytes } = AXPage; const $ = s => document.querySelector(s); await AXPage.boot();
  function render(items) {
    const box = $('#list'); box.replaceChildren();
    if (!items.length) { box.innerHTML = '<div class="empty-state"><h2>No downloads</h2><p>Files you download appear here.</p></div>'; return; }
    const list = el('div', 'list'); box.appendChild(list);
    for (const d of items) {
      const live = d.state === 'progressing'; const pct = d.total ? Math.round(d.received / d.total * 100) : 0;
      const r = el('div', 'item');
      const sub = live ? `${bytes(d.received)}${d.total ? ' of ' + bytes(d.total) : ''}${d.paused ? ' · paused' : ''}` : d.state === 'completed' ? `${bytes(d.total || d.received)} · ${AXPage.ago(d.ts)}` : d.state === 'cancelled' ? 'Cancelled' : 'Failed';
      r.innerHTML = `<span class="ico">${I('file')}</span><div class="main"><span class="t">${esc(d.name)}</span><span class="s">${esc(sub)}${d.state === 'interrupted' ? ' — the download was interrupted' : ''}</span>${live && d.total ? `<div class="bar"><i style="width:${pct}%"></i></div>` : ''}</div><span class="acts" style="opacity:1"></span>`;
      const acts = r.querySelector('.acts'); const add = (icon, title, fn) => { const b = el('button', 'ib', I(icon)); b.title = title; b.setAttribute('aria-label', title); b.onclick = fn; acts.appendChild(b); };
      if (live) { add(d.paused ? 'forward' : 'stop', d.paused ? 'Resume' : 'Pause', () => ax.invoke('downloads:act', d.id, d.paused ? 'resume' : 'pause')); add('close', 'Cancel', () => ax.invoke('downloads:act', d.id, 'cancel')); }
      else { if (d.state === 'completed') { add('external', 'Open file', () => ax.invoke('downloads:act', d.id, 'open')); add('folder', 'Show in folder', () => ax.invoke('downloads:act', d.id, 'show')); } add('trash', 'Remove from list', () => ax.invoke('downloads:act', d.id, 'remove')); }
      list.appendChild(r);
    }
  }
  $('#clear').onclick = () => ax.invoke('downloads:clear');
  ax.on('downloads:update', d => render(d.items)); render((await ax.invoke('downloads:list')).items);
})();
