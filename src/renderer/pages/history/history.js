(async () => {
  const { esc, el, I, host } = AXPage; const $ = s => document.querySelector(s); await AXPage.boot(); const favs = await ax.invoke('favicons');
  $('.pg-search').insertAdjacentHTML('afterbegin', I('search'));
  async function load() {
    const items = await ax.invoke('history:list', { q: $('#q').value, limit: 600 }); const box = $('#list'); box.replaceChildren();
    if (!items.length) { box.innerHTML = '<div class="empty-state"><h2>' + ($('#q').value ? 'No matches' : 'No history yet') + '</h2><p>' + ($('#q').value ? 'Try a different search.' : 'Pages you visit show up here. Private windows are never recorded.') + '</p></div>'; return; }
    let day = '', list = null; const today = new Date().toDateString(), yest = new Date(Date.now() - 864e5).toDateString();
    for (const v of items) {
      const d = new Date(v.ts).toDateString();
      if (d !== day) { day = d; box.appendChild(el('div', 'group-title', d === today ? 'Today' : d === yest ? 'Yesterday' : new Date(v.ts).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))); list = el('div', 'list'); box.appendChild(list); }
      const r = el('div', 'item'); let fav = ''; try { fav = favs[new URL(v.url).hostname]; } catch { /* bad url */ }
      r.innerHTML = `<span class="ico">${fav ? `<img src="${esc(fav)}" alt="">` : I('globe')}</span><a class="main" href="${esc(v.url)}"><span class="t">${esc(v.title || v.url)}</span><span class="s">${esc(host(v.url))}</span></a><span class="meta">${new Date(v.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span><span class="acts"><button class="ib" title="Remove from history" aria-label="Remove">${I('close')}</button></span>`;
      r.querySelector('.ib').onclick = async () => { await ax.invoke('history:remove', v.ts, v.url); r.remove(); };
      list.appendChild(r);
    }
  }
  $('#q').oninput = load;
  $('#clear').onclick = async () => { const r = $('#range').value; if (r === 'all' && !confirm('Clear all browsing history?')) return; await ax.invoke('history:clear', r); load(); };
  ax.on('history:changed', load); load();
})();
