(async () => {
  const { esc, el, I } = AXPage; const $ = s => document.querySelector(s);
  await AXPage.boot(); const presets = await ax.invoke('presets'); let step = 0, skipped = false;
  const set = p => ax.invoke('settings:set', p);
  const S = () => AXPage.settings;
  const BLURB = { ax: 'Private meta-search with instant answers and !bangs', google: 'The default for most people', duckduckgo: 'Private search, no tracking', bing: 'Microsoft’s search', brave: 'Independent index, private', startpage: 'Google results, anonymised', ecosia: 'Plants trees with ad revenue', kagi: 'Paid, ad-free search', qwant: 'European private search', yahoo: 'Yahoo Search', perplexity: 'Answer engine with citations' };
  const TITLES = ['Set up in<br>three steps.', 'Bring your<br>own AI.', 'Make it<br>yours.'];

  function view() {
    document.querySelectorAll('#steps li').forEach(li => { const n = +li.dataset.s; li.classList.toggle('on', n === step); li.classList.toggle('done', n < step); });
    $('#title').innerHTML = TITLES[step]; $('#back').style.visibility = step ? 'visible' : 'hidden'; $('#next').textContent = step === 2 ? 'Start browsing' : 'Continue';
    gate();
    const c = $('#content'); c.replaceChildren(); const d = el('section', 'step'); c.appendChild(d);
    if (step === 0) {
      d.innerHTML = '<h2>Choose your search engine</h2><p>Anything you type in the address bar that isn’t a web address goes here. You can change it any time in Settings.</p>';
      const g = el('div', 'eng-grid'); d.appendChild(g);
      for (const e of presets.engines) {
        const b = el('button', 'eng' + (e.id === 'ax' ? ' hero' : '')); b.setAttribute('aria-pressed', S().searchEngine === e.id);
        b.innerHTML = e.id === 'ax' ? `<span class="big">AX<i> Search</i></span><div><b>AX Search — our own</b><span>${BLURB.ax}. No account, no profile, no tracking.</span></div><span class="pill">Recommended</span>` : `<b>${esc(e.name)}</b><span>${esc(BLURB[e.id] || '')}</span>`;
        b.onclick = async () => { await set({ searchEngine: e.id }); view(); }; g.appendChild(b);
      }
    } else if (step === 1) {
      d.innerHTML = '<h2>Pick your AI assistant</h2><p>Chat from the sidebar, or right-click any text and choose Ask. Choose <b>Claude subscription</b> to use your Pro or Max plan with no key. Every other assistant needs its own API key.</p>';
      const h = el('div'); d.appendChild(h); AXAIConfig(h);
    } else {
      d.innerHTML = '<h2>Pick a look</h2><p>Every part of AX Browser can be restyled later in Settings → Appearance.</p>';
      const h = el('div'); d.appendChild(h); AXThemePicker(h);
      const r = el('div', 'row', '<div><b>Tab layout</b><span>Tabs across the top, or in a column on the side</span></div>'); const seg = el('div', 'seg');
      for (const [v, l] of [['top', 'Top'], ['left', 'Side']]) { const b = el('button', null, l); b.setAttribute('aria-pressed', S().appearance.tabLayout === v); b.onclick = async () => { await set({ appearance: { tabLayout: v } }); seg.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); }; seg.appendChild(b); }
      r.appendChild(seg); d.appendChild(r);
    }
  }
  function gate() {
    const need = step === 1 && S().ai.active === 'none' && !skipped; $('#next').disabled = need;
    $('#skiphint').innerHTML = step === 1 ? (need ? 'Pick an assistant above and save its API key — or <button class="linkish" id="skip">skip for now</button>.' : 'Change this any time in Settings → AI assistant.') : '';
    const sk = $('#skip'); if (sk) sk.onclick = () => { skipped = true; step++; view(); };
  }
  AXPage.onSettings(gate);
  $('#next').onclick = async () => { if (step < 2) { step++; view(); } else { await set({ setupDone: true }); ax.invoke('nav:go', 'ax://newtab'); } };
  $('#back').onclick = () => { if (step) { step--; view(); } };
  view();
})();
