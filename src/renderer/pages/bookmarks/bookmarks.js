(async () => {
  const { esc, el, I, host } = AXPage; const $ = s => document.querySelector(s); await AXPage.boot(); const favs = await ax.invoke('favicons');
  $('.pg-search').insertAdjacentHTML('afterbegin', I('search'));
  async function load() {
    const q = $('#q').value.toLowerCase(); const all = (await ax.invoke('bookmarks:list')).filter(b => !q || (b.title + b.url).toLowerCase().includes(q)); const box = $('#list'); box.replaceChildren();
    if (!all.length) { box.innerHTML = '<div class="empty-state"><h2>' + (q ? 'No matches' : 'No bookmarks yet') + '</h2><p>Press Ctrl+D on any page, or import bookmarks from Chrome, Edge or Firefox.</p></div>'; return; }
    const groups = new Map(); for (const b of all) { const k = b.folder || 'Bookmarks'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b); }
    for (const [name, items] of groups) {
      box.appendChild(el('div', 'group-title', esc(name))); const list = el('div', 'list'); box.appendChild(list);
      for (const b of items) {
        const r = el('div', 'item'); let fav = b.favicon || ''; try { fav = fav || favs[new URL(b.url).hostname]; } catch { /* bad url */ }
        const view = () => {
          r.innerHTML = `<span class="ico">${fav ? `<img src="${esc(fav)}" alt="">` : I('globe')}</span><a class="main" href="${esc(b.url)}"><span class="t">${esc(b.title)}</span><span class="s">${esc(host(b.url))}</span></a>
            <label class="meta" style="display:flex;align-items:center;gap:8px" title="Show on the bookmarks bar">On bar <span class="switch"><input type="checkbox" ${b.bar ? 'checked' : ''} aria-label="Show on bookmarks bar"><span></span></span></label>
            <span class="acts"><button class="ib ed" title="Edit" aria-label="Edit">${I('edit')}</button><button class="ib rm" title="Delete" aria-label="Delete">${I('trash')}</button></span>`;
          r.querySelector('input').onchange = e => ax.invoke('bookmarks:update', b.id, { bar: e.target.checked }); r.querySelector('.rm').onclick = () => ax.invoke('bookmarks:remove', b.id);
          r.querySelector('.ed').onclick = () => {
            r.innerHTML = `<div class="main" style="display:flex;gap:8px;flex-wrap:wrap"><input type="text" class="n" value="${esc(b.title)}" aria-label="Title" style="flex:1;min-width:140px"><input type="text" class="u" value="${esc(b.url)}" aria-label="Address" style="flex:2;min-width:200px"></div><button class="btn primary small sv">Save</button><button class="btn ghost small cn">Cancel</button>`;
            r.querySelector('.sv').onclick = () => ax.invoke('bookmarks:update', b.id, { title: r.querySelector('.n').value.trim() || b.title, url: r.querySelector('.u').value.trim() || b.url }); r.querySelector('.cn').onclick = view;
          };
        }; view(); list.appendChild(r);
      }
    }
  }
  $('#q').oninput = load; $('#imp').onclick = async () => { const n = await ax.invoke('bookmarks:import'); if (n) alert('Imported ' + n + ' bookmarks.'); }; $('#exp').onclick = () => ax.invoke('bookmarks:export');
  ax.on('bookmarks:changed', load); load();
})();
