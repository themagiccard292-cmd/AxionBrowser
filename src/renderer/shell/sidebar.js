/* AI sidebar: API-key chat (any provider) or claude.ai in a web view for Claude Pro / Max. */
(() => {
  'use strict';
  const { S, ax, $, el, I, active, toast } = window.AXShell;
  const app = $('#app'), msgsEl = $('#msgs'), promptEl = $('#prompt'), sendBtn = $('#send');
  const QUICK = [
    ['Summarize this page', 'Summarize this page: say what it is, then give the key points as short bullets.', true],
    ['Key facts & numbers', 'List the most important facts, numbers and takeaways from this page.', true],
    ['Explain it simply', 'Explain what this page is about in simple terms, as if to someone new to the subject.', true],
    ['Draft a reply', 'Help me draft a polite, concise reply to what I am reading. Ask me what I want to say first.', true]
  ];
  let chat = newChat(), streaming = null, quote = '', presets = [], modelCache = {}, savedOpen = false;
  function newChat() { return { id: 'c' + Date.now().toString(36), title: '', messages: [] }; }
  const cfg = () => S.settings.ai;
  const prov = () => { const id = cfg().active; if (!id || id === 'none') return null; const p = presets.find(x => x.id === id) || { id, kind: 'openai', label: id, short: 'AI' }; return { ...p, ...(cfg().providers[id] || {}) }; };
  const webMode = () => { const p = prov(); return !!p && p.kind === 'claude-web'; };

  /* ---------- open / close ---------- */
  function setOpen(v) {
    S.sidebarOpen = v; app.dataset.sidebar = v ? 'open' : 'closed'; $('#ai').classList.toggle('on', v);
    try { localStorage.setItem('ax.sidebar', v ? '1' : '0'); } catch { /* storage unavailable */ }
    renderMode(); window.AXShell.reportLayout();
    if (v && !webMode()) setTimeout(() => promptEl.focus(), 50);
  }
  const toggle = () => setOpen(!S.sidebarOpen);
  const open = () => { if (!S.sidebarOpen) setOpen(true); else renderMode(); };

  /* ---------- header / mode ---------- */
  function renderHead() {
    const p = prov(); const b = $('#sb-provider');
    b.innerHTML = I('sparkle') + `<span>${p ? p.short || p.label : 'Set up AI'}</span>` + I('chevron');
    const sel = $('#sb-model'); sel.hidden = !p || p.kind === 'claude-web';
    if (p && p.kind !== 'claude-web') {
      const list = [...new Set([p.model, ...(p.models || []), ...(modelCache[p.id] || [])].filter(Boolean))];
      sel.innerHTML = list.map(m => `<option value="${AXMarkdown.esc(m)}">${AXMarkdown.esc(m)}</option>`).join('') + '<option value="__more">Load all models…</option>';
      sel.value = p.model || list[0] || '';
    }
    $('#sb-hist').hidden = $('#sb-new').hidden = webMode();
  }
  function renderMode() {
    renderHead(); const web = webMode();
    $('#chat').hidden = web; $('#webhost').hidden = !web; $('#composer').hidden = !prov();
    if (web && S.sidebarOpen) ax.invoke('claude:ensure');
    if (!web) renderMessages(); window.AXShell.reportLayout();
  }
  $('#sb-provider').onclick = async () => {
    const b = $('#sb-provider').getBoundingClientRect(); const have = presets.filter(p => !p.needsKey || S.settings._keys[p.id] || cfg().providers[p.id]?.model);
    const items = [...have.map(p => ({ id: p.id, label: p.label, type: 'checkbox', checked: cfg().active === p.id })), { type: 'separator' }, { id: '__settings', label: 'Add or manage assistants…' }];
    const pick = await ax.invoke('menu:popup', items, { x: b.left, y: b.bottom + 2 });
    if (pick === '__settings') ax.invoke('nav:open', 'ax://settings/#ai', { newTab: true }); else if (pick) ax.invoke('settings:set', { ai: { active: pick } });
  };
  $('#sb-model').onchange = async e => {
    const v = e.target.value; const p = prov(); if (!p) return;
    if (v === '__more') { const r = await ax.invoke('ai:models', p.id); if (r.models && r.models.length) { modelCache[p.id] = r.models; renderHead(); } else toast(r.error || 'No models returned'); $('#sb-model').value = p.model; return; }
    ax.invoke('settings:set', { ai: { providers: { [p.id]: { model: v } } } });
  };
  $('#sb-close').onclick = () => setOpen(false);
  $('#sb-new').onclick = () => { if (streaming) stop(); chat = newChat(); quote = ''; renderQuote(); renderMessages(); promptEl.focus(); };

  /* ---------- messages ---------- */
  const stick = () => msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 80;
  function renderMessages() {
    msgsEl.replaceChildren();
    if (!prov()) { msgsEl.innerHTML = `<div class="setup"><h2>Bring your own AI</h2><p>Pick Claude (Pro or Max plan, no API key), or paste an API key for OpenAI, Gemini, OpenRouter, Ollama and more.</p></div>`; const b = el('button', 'btn primary', 'Choose an assistant'); b.onclick = () => ax.invoke('nav:open', 'ax://settings/#ai', { newTab: true }); msgsEl.firstChild.appendChild(b); return; }
    if (!chat.messages.length) {
      const e = el('div', 'empty'); e.innerHTML = `<h2>Ask ${AXMarkdown.esc(prov().short || prov().label)}</h2><p>I can read the page you're on. Select text on a page and right-click for quick actions.</p>`;
      const c = el('div', 'chips'); for (const [label, text, page] of QUICK) { const b = el('button', null, label); b.onclick = () => send(text, { page }); c.appendChild(b); } e.appendChild(c); msgsEl.appendChild(e);
    }
    chat.messages.forEach((m, i) => msgsEl.appendChild(msgNode(m, i)));
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }
  function msgNode(m, i) {
    const n = el('div', 'msg ' + (m.role === 'user' ? 'user' : m.error ? 'err' : 'ai'));
    if (m.role === 'user') { if (m.quote) { const q = el('span', 'q'); q.textContent = m.quote; n.appendChild(q); } n.appendChild(document.createTextNode(m.shown || m.content)); }
    else if (m.error) { n.textContent = m.content; if (/key|model|base URL|settings/i.test(m.content)) { const b = el('button', 'btn small', 'Open settings'); b.onclick = () => ax.invoke('nav:open', 'ax://settings/#ai', { newTab: true }); n.appendChild(b); } }
    else { const md = el('div', 'md'); md.innerHTML = AXMarkdown.render(m.content); n.appendChild(md); if (m === streaming?.msg) n.classList.add('cursor'); else n.appendChild(tools(m, i)); }
    n._m = m; return n;
  }
  function tools(m, i) {
    const t = el('div', 'tools'); const cp = el('button', 'ib sm', I('copy')); cp.title = 'Copy'; cp.onclick = () => { navigator.clipboard.writeText(m.content).then(() => toast('Copied')); };
    t.appendChild(cp);
    if (i === chat.messages.length - 1) { const rg = el('button', 'ib sm', I('refresh')); rg.title = 'Regenerate'; rg.onclick = () => regenerate(); t.appendChild(rg); }
    return t;
  }
  msgsEl.addEventListener('click', e => {
    const a = e.target.closest('a[data-ext]'); if (a) { e.preventDefault(); ax.invoke('nav:open', a.href, { newTab: true }); return; }
    const c = e.target.closest('[data-copy]'); if (c) navigator.clipboard.writeText(c.parentElement.querySelector('code').textContent).then(() => toast('Code copied'));
  });

  /* ---------- sending ---------- */
  function setBusy(b) { sendBtn.classList.toggle('stop', b); sendBtn.innerHTML = I(b ? 'stop' : 'send'); sendBtn.title = b ? 'Stop' : 'Send (Enter)'; }
  async function send(text, o = {}) {
    text = (text || '').trim(); if (!text || streaming) return; if (!prov()) return ax.invoke('nav:open', 'ax://settings/#ai', { newTab: true });
    const q = o.quote !== undefined ? o.quote : quote;
    const content = q && !text.includes(q) ? `About this text:\n"""\n${q}\n"""\n\n${text}` : text;
    const user = { role: 'user', content, shown: o.shown || text, quote: q || '' };
    chat.messages.push(user); if (!chat.title) chat.title = (o.shown || text).slice(0, 48);
    quote = ''; renderQuote(); promptEl.value = ''; autosize();
    await stream(o.page !== undefined ? o.page : $('#inc-page').checked);
  }
  async function stream(includePage) {
    const msg = { role: 'assistant', content: '' }; chat.messages.push(msg);
    const requestId = 'r' + Date.now(); streaming = { requestId, msg, node: null, raf: 0 };
    renderMessages(); streaming.node = msgsEl.lastChild; setBusy(true);
    const history = chat.messages.slice(0, -1).filter(m => !m.error).map(m => ({ role: m.role, content: m.content }));
    try { await ax.invoke('ai:chat', { requestId, messages: history, includePage }); }
    catch (e) { finish(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); }
  }
  ax.on('ai:stream', ev => {
    if (!streaming || ev.requestId !== streaming.requestId) return;
    if (ev.type === 'delta') {
      streaming.msg.content += ev.data;
      if (!streaming.raf) streaming.raf = requestAnimationFrame(() => { streaming.raf = 0; const n = streaming.node; if (!n) return; const st = stick(); n.querySelector('.md').innerHTML = AXMarkdown.render(streaming.msg.content); if (st) msgsEl.scrollTop = msgsEl.scrollHeight; });
    } else if (ev.type === 'done') finish(); else if (ev.type === 'error') finish(ev.data || '');
  });
  function finish(err) {
    if (!streaming) return; const m = streaming.msg; cancelAnimationFrame(streaming.raf); streaming = null; setBusy(false);
    if (err) { if (m.content) m.content += ''; else chat.messages.pop(); if (err) chat.messages.push({ role: 'assistant', content: err, error: true }); }
    else if (!m.content) chat.messages.pop();
    renderMessages(); ax.invoke('chats:save', JSON.parse(JSON.stringify({ ...chat, messages: chat.messages.filter(x => !x.error) })));
  }
  function stop() { if (streaming) { ax.invoke('ai:abort', streaming.requestId); finish(); } }
  function regenerate() {
    if (streaming) return; while (chat.messages.length && chat.messages[chat.messages.length - 1].role !== 'user') chat.messages.pop();
    if (chat.messages.length) stream($('#inc-page').checked);
  }
  sendBtn.onclick = () => (streaming ? stop() : send(promptEl.value));
  promptEl.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!streaming) send(promptEl.value); } });
  const autosize = () => { promptEl.style.height = 'auto'; promptEl.style.height = Math.min(180, promptEl.scrollHeight) + 'px'; };
  promptEl.addEventListener('input', autosize);

  function renderQuote() {
    const q = $('#quote'); q.hidden = !quote; q.replaceChildren(); if (!quote) return;
    const s = el('span'); s.textContent = quote; const x = el('button', 'ib sm', I('close')); x.title = 'Remove'; x.onclick = () => { quote = ''; renderQuote(); }; q.append(s, x);
  }

  /* ---------- history ---------- */
  $('#sb-hist').onclick = async () => {
    const hp = $('#histpanel'); if (!hp.hidden) { hp.hidden = true; return; }
    const list = await ax.invoke('chats:list'); hp.replaceChildren(); hp.hidden = false;
    const h = el('div', null, 'Recent chats'); h.style.cssText = 'color:var(--faint);font-size:12px;padding:4px 10px 8px'; hp.appendChild(h);
    if (!list.length) { const e = el('div', null, 'No saved chats yet.'); e.style.cssText = 'color:var(--muted);padding:10px'; hp.appendChild(e); }
    for (const c of list) {
      const r = el('div', 'hrow'); const t = el('span'); t.textContent = c.title || 'Untitled chat'; const d = el('button', 'ib sm', I('trash')); d.title = 'Delete chat';
      r.append(t, d); r.onclick = async () => { const full = await ax.invoke('chats:get', c.id); if (full) { chat = full; renderMessages(); } hp.hidden = true; };
      d.onclick = async ev => { ev.stopPropagation(); await ax.invoke('chats:delete', c.id); r.remove(); }; hp.appendChild(r);
    }
  };

  /* ---------- web (Claude Pro/Max) toolbar ---------- */
  $('#w-back').onclick = () => ax.invoke('claude:cmd', 'back'); $('#w-new').onclick = () => ax.invoke('claude:cmd', 'new');
  $('#w-reload').onclick = () => ax.invoke('claude:cmd', 'reload'); $('#w-tab').onclick = () => ax.invoke('claude:cmd', 'tab');
  $('#w-page').onclick = () => ax.invoke('ai:ask', { action: 'ask', page: true });

  /* ---------- resize ---------- */
  const rz = $('#resizer');
  rz.addEventListener('pointerdown', async e => {
    e.preventDefault(); rz.setPointerCapture(e.pointerId); rz.classList.add('drag'); await ax.invoke('overlay:begin'); const snap = $('#snap');
    const move = ev => { const left = cfg().sidebarSide === 'left'; const vt = $('#vtabs').offsetWidth * (app.dataset.tabs === 'left' ? 1 : 0); const w = left ? ev.clientX - vt : window.innerWidth - ev.clientX; document.documentElement.style.setProperty('--sb-w', Math.max(300, Math.min(window.innerWidth * 0.7, w)) + 'px'); };
    const up = () => { rz.removeEventListener('pointermove', move); rz.removeEventListener('pointerup', up); rz.classList.remove('drag'); ax.invoke('overlay:end'); const w = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--sb-w')); ax.invoke('settings:set', { ai: { sidebarWidth: w } }); };
    rz.addEventListener('pointermove', move); rz.addEventListener('pointerup', up);
  });

  /* ---------- public API ---------- */
  window.AXSidebar = {
    toggle, open, webMode,
    focus() { open(); if (!webMode()) promptEl.focus(); },
    onSettings() { renderHead(); if (S.sidebarOpen) renderMode(); else if (!prov()) renderMessages(); },
    onTab() { const t = active(); const lbl = $('#ctxrow label'); if (lbl && t) { const name = t.internal ? 'this page' : '“' + (t.title || t.url).slice(0, 26) + '”'; lbl.lastChild.textContent = ' Include ' + name; $('#inc-page').disabled = t.internal; } },
    async init() {
      presets = (await ax.invoke('presets')).ai; $('#inc-page').checked = cfg().includePage; this.onTab();
      ax.on('ai:ask', o => {
        open(); if (webMode()) return;
        if (o.autoSend) { if (streaming) stop(); if (chat.messages.length) chat = newChat(); const shown = o.quote && o.prompt.includes(o.quote) ? o.prompt.split('\n\n"""')[0] : o.prompt; send(o.prompt, { page: o.page, quote: o.quote || '', shown }); }
        else { quote = (o.quote || '').slice(0, 4000); $('#inc-page').checked = !!o.page || cfg().includePage; renderQuote(); promptEl.focus(); }
      });
      renderHead(); renderMessages(); setBusy(false);
      try { if (localStorage.getItem('ax.sidebar') === '1') setOpen(true); } catch { /* ignore */ }
    }
  };
})();
