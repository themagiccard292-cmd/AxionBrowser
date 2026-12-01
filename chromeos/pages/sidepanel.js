import { getSettings, patchSettings, getKey, hasKeys, activeProvider, publicSettings } from '../lib/store.js';
import * as ai from '../lib/ai.js';
import { PROMPTS } from '../lib/prompts.js';
import { AI_PRESETS } from '../lib/presets.js';
import { pageContext, targetTab, isRestricted } from '../lib/tabctx.js';
import { AgentRun } from '../lib/agent.js';
import { resolveAgentProvider } from '../lib/runtime.js';

const { esc, el, I } = AXPage; const $ = s => document.querySelector(s);
const BASE_SYSTEM = 'You are the AI assistant built into AX Browser, a browser made by DZA Devs. Be accurate, concise and helpful. Format with Markdown. When page content is provided, ground your answer in it and say so if the page does not cover the question.';
const QUICK = [['Summarize this page', 'Summarize this page: say what it is, then give the key points as short bullets.'], ['Key facts & numbers', 'List the most important facts, numbers and takeaways from this page.'], ['Explain it simply', 'Explain what this page is about in simple terms, as if to someone new to the subject.'], ['Draft a reply', 'Help me draft a polite, concise reply to what I am reading. Ask me what I want to say first.']];
const forcedTab = Number(new URLSearchParams(location.search).get('tab')) || 0;       // used by tests / pop-out windows
let S = await publicSettings(); AXTheme.apply(S);
let chat = newChat(), streaming = null, quote = '', mode = 'chat', modelCache = {};
function newChat() { return { id: 'c' + Date.now().toString(36), title: '', messages: [] }; }
const prov = () => { const id = S.ai.active; if (!id || id === 'none') return null; const p = AI_PRESETS.find(x => x.id === id) || { id, kind: 'openai', label: id, short: 'AI' }; return { ...p, ...((S.ai.providers || {})[id] || {}) }; };
const isWeb = () => { const p = prov(); return !!p && p.kind === 'claude-web'; };
const tab = () => targetTab(forcedTab);

for (const [s, n] of [['#send', 'send'], ['#a-go', 'send'], ['#sb-hist', 'history'], ['#sb-new', 'edit'], ['#sb-settings', 'sliders']]) $(s).innerHTML = I(n);

/* ------------------------------------------------------------------ header + modes */
function renderHead() {
  const p = prov(); $('#sb-provider').innerHTML = I('sparkle') + `<span>${esc(p ? p.short || p.label : 'Set up AI')}</span>` + I('chevron');
  const sel = $('#sb-model'); sel.hidden = !p || p.kind === 'claude-web' || mode === 'agent';
  if (p && p.kind !== 'claude-web') { const list = [...new Set([p.model, ...(p.models || []), ...(modelCache[p.id] || [])].filter(Boolean))]; sel.innerHTML = list.map(m => `<option value="${esc(m)}">${esc(m)}</option>`).join('') + '<option value="__more">Load all models…</option>'; sel.value = p.model || list[0] || ''; }
  $('#sb-hist').hidden = $('#sb-new').hidden = mode === 'agent';
}
function setMode(m) { mode = m; $('#m-chat').setAttribute('aria-selected', m === 'chat'); $('#m-agent').setAttribute('aria-selected', m === 'agent'); $('#chat').hidden = m !== 'chat'; $('#agent').hidden = m !== 'agent'; renderHead(); if (m === 'agent') Agent.show(); else renderMessages(); }
$('#m-chat').onclick = () => setMode('chat'); $('#m-agent').onclick = () => setMode('agent');
$('#sb-settings').onclick = () => chrome.runtime.openOptionsPage();
$('#sb-new').onclick = () => { if (streaming) stop(); chat = newChat(); quote = ''; renderQuote(); renderMessages(); $('#prompt').focus(); };
$('#sb-provider').onclick = async e => {
  e.stopPropagation(); const m = $('#provmenu'); if (!m.hidden) { m.hidden = true; return; } const keys = await hasKeys(); m.replaceChildren();
  for (const p of AI_PRESETS.filter(p => !p.needsKey || keys[p.id] || (S.ai.providers[p.id] || {}).model)) { const b = el('button', null, `<span class="ck">${S.ai.active === p.id ? '✓' : ''}</span>${esc(p.label)}`); b.onclick = () => { m.hidden = true; patchSettings({ ai: { active: p.id } }); }; m.appendChild(b); }
  m.appendChild(el('hr')); const s = el('button', null, '<span class="ck"></span>Add or manage assistants…'); s.onclick = () => { m.hidden = true; chrome.runtime.openOptionsPage(); }; m.appendChild(s); m.hidden = false;
};
document.addEventListener('click', () => { $('#provmenu').hidden = true; });
$('#sb-model').onchange = async e => { const v = e.target.value, p = prov(); if (!p) return;
  if (v === '__more') { const { chrome: _c } = {}; const r = await ai.listModels(ai.resolveProvider(p.id, (S.ai.providers || {})[p.id]), await getKey(p.id)).then(models => ({ models }), err => ({ error: err.message })); if (r.models && r.models.length) { modelCache[p.id] = r.models; renderHead(); } else alert(r.error || 'No models returned'); $('#sb-model').value = p.model; return; }
  patchSettings({ ai: { providers: { [p.id]: { model: v } } } }); };

/* ------------------------------------------------------------------ chat */
const msgsEl = $('#msgs'), promptEl = $('#prompt'), sendBtn = $('#send');
const stick = () => msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 80;
function renderMessages() {
  msgsEl.replaceChildren(); $('#composer').hidden = !prov();
  if (!prov()) { const d = el('div', 'setup', '<h2>Bring your own AI</h2><p>Pick Claude (Pro or Max plan, no API key), or paste an API key for OpenAI, Gemini, OpenRouter, Ollama and more.</p>'); const b = el('button', 'btn primary', 'Choose an assistant'); b.onclick = () => chrome.runtime.openOptionsPage(); d.appendChild(b); msgsEl.appendChild(d); return; }
  if (!chat.messages.length) { const e = el('div', 'empty', `<h2>Ask ${esc(prov().short || prov().label)}</h2><p>I can read the page you're on. Select text on a page and right-click for quick actions.</p>`); const c = el('div', 'chips'); for (const [l, t] of QUICK) { const b = el('button', null, l); b.onclick = () => send(t, { page: true }); c.appendChild(b); } e.appendChild(c); msgsEl.appendChild(e); }
  chat.messages.forEach((m, i) => msgsEl.appendChild(msgNode(m, i))); msgsEl.scrollTop = msgsEl.scrollHeight;
}
function msgNode(m, i) {
  const n = el('div', 'msg ' + (m.role === 'user' ? 'user' : m.error ? 'err' : 'ai'));
  if (m.role === 'user') { if (m.quote) { const q = el('span', 'q'); q.textContent = m.quote; n.appendChild(q); } n.appendChild(document.createTextNode(m.shown || m.content)); }
  else if (m.error) { n.textContent = m.content; if (/key|model|base URL|settings/i.test(m.content)) { const b = el('button', 'btn small', 'Open settings'); b.onclick = () => chrome.runtime.openOptionsPage(); n.appendChild(b); } }
  else { const md = el('div', 'md'); md.innerHTML = AXMarkdown.render(m.content); n.appendChild(md); if (m === streaming?.msg) n.classList.add('cursor'); else { const t = el('div', 'tools'); const cp = el('button', 'ib sm', I('copy')); cp.title = 'Copy'; cp.onclick = () => navigator.clipboard.writeText(m.content); t.appendChild(cp);
    if (i === chat.messages.length - 1 && !m.web) { const rg = el('button', 'ib sm', I('refresh')); rg.title = 'Regenerate'; rg.onclick = regenerate; t.appendChild(rg); } n.appendChild(t); } }
  return n;
}
msgsEl.addEventListener('click', e => { const a = e.target.closest('a[data-ext]'); if (a) { e.preventDefault(); chrome.tabs.create({ url: a.href }); return; } const c = e.target.closest('[data-copy]'); if (c) navigator.clipboard.writeText(c.parentElement.querySelector('code').textContent); });
function setBusy(b) { sendBtn.classList.toggle('stop', b); sendBtn.innerHTML = I(b ? 'stop' : 'send'); sendBtn.title = b ? 'Stop' : 'Send (Enter)'; }
async function send(text, o = {}) {
  text = (text || '').trim(); if (!text || streaming) return; const p = prov(); if (!p) return chrome.runtime.openOptionsPage();
  const q = o.quote !== undefined ? o.quote : quote; const content = q && !text.includes(q) ? `About this text:\n"""\n${q}\n"""\n\n${text}` : text;
  const user = { role: 'user', content, shown: o.shown || text, quote: q || '' }; chat.messages.push(user); if (!chat.title) chat.title = (o.shown || text).slice(0, 48);
  quote = ''; renderQuote(); promptEl.value = ''; autosize(); const includePage = o.page !== undefined ? o.page : $('#inc-page').checked;
  if (p.kind === 'claude-web') {                                    // subscription: the answer lives on claude.ai
    let msg = content; if (includePage) { const t = await tab(); const c = t && await pageContext(t.id, 5000); if (c) msg += `\n\nPage: ${c.title} (${c.url})\n\n${c.text}`; }
    await chrome.tabs.create({ url: 'https://claude.ai/new?q=' + encodeURIComponent(msg.slice(0, 7500)) });
    chat.messages.push({ role: 'assistant', content: 'Opened in **claude.ai** in a new tab — press Enter there to send. Your Claude subscription covers it.', web: true }); renderMessages(); return;
  }
  await stream(includePage);
}
async function stream(includePage) {
  const p = prov(); const msg = { role: 'assistant', content: '' }; chat.messages.push(msg); const ac = new AbortController(); streaming = { msg, ac, node: null, raf: 0 };
  renderMessages(); streaming.node = msgsEl.lastChild; setBusy(true);
  try {
    let system = BASE_SYSTEM; const extra = S.ai.systemPrompt; if (extra) system += '\n\nUser instructions:\n' + extra;
    if (includePage) { const t = await tab(); const c = t && !isRestricted(t.url) ? await pageContext(t.id, 12000) : null; if (c) system += `\n\nThe user is viewing: ${c.title} (${c.url})\n${c.selection ? `Selected text: """${c.selection}"""\n` : ''}Page content (may be truncated):\n"""\n${c.text}\n"""`; }
    const history = chat.messages.slice(0, -1).filter(m => !m.error && !m.web).map(m => ({ role: m.role, content: m.content }));
    await ai.chat({ provider: p, apiKey: await getKey(p.id), messages: history, system, temperature: S.ai.temperature, maxTokens: S.ai.maxTokens, signal: ac.signal,
      onToken: t => { msg.content += t; if (!streaming.raf) streaming.raf = requestAnimationFrame(() => { streaming.raf = 0; const n = streaming && streaming.node; if (!n) return; const st = stick(); n.querySelector('.md').innerHTML = AXMarkdown.render(msg.content); if (st) msgsEl.scrollTop = msgsEl.scrollHeight; }); } });
    finish();
  } catch (e) { finish(ac.signal.aborted ? '' : e.message); }
}
async function finish(err) {
  if (!streaming) return; const m = streaming.msg; cancelAnimationFrame(streaming.raf); streaming = null; setBusy(false);
  if (err) { if (!m.content) chat.messages.pop(); chat.messages.push({ role: 'assistant', content: err, error: true }); } else if (!m.content) chat.messages.pop();
  renderMessages(); const { chats = [] } = await chrome.storage.local.get('chats'); const saved = { ...chat, messages: chat.messages.filter(x => !x.error), updated: Date.now() };
  const i = chats.findIndex(c => c.id === chat.id); if (i >= 0) chats[i] = saved; else chats.push(saved); await chrome.storage.local.set({ chats: chats.slice(-40) });
}
function stop() { if (streaming) { streaming.ac.abort(); finish(); } }
function regenerate() { if (streaming) return; while (chat.messages.length && chat.messages[chat.messages.length - 1].role !== 'user') chat.messages.pop(); if (chat.messages.length) stream($('#inc-page').checked); }
sendBtn.onclick = () => (streaming ? stop() : send(promptEl.value));
promptEl.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!streaming) send(promptEl.value); } });
const autosize = () => { promptEl.style.height = 'auto'; promptEl.style.height = Math.min(180, promptEl.scrollHeight) + 'px'; }; promptEl.addEventListener('input', autosize);
function renderQuote() { const q = $('#quote'); q.hidden = !quote; q.replaceChildren(); if (!quote) return; const s = el('span'); s.textContent = quote; const x = el('button', 'ib sm', I('close')); x.onclick = () => { quote = ''; renderQuote(); }; q.append(s, x); }
$('#sb-hist').onclick = async () => {
  const hp = $('#histpanel'); if (!hp.hidden) { hp.hidden = true; return; } const { chats = [] } = await chrome.storage.local.get('chats'); hp.replaceChildren(); hp.hidden = false;
  const h = el('div', null, 'Recent chats'); h.style.cssText = 'color:var(--faint);font-size:12px;padding:4px 10px 8px'; hp.appendChild(h); if (!chats.length) { const e = el('div', null, 'No saved chats yet.'); e.style.cssText = 'color:var(--muted);padding:10px'; hp.appendChild(e); }
  for (const c of chats.slice().reverse()) { const r = el('div', 'hrow'); const t = el('span'); t.textContent = c.title || 'Untitled chat'; const d = el('button', 'ib sm', I('trash')); r.append(t, d);
    r.onclick = () => { chat = c; renderMessages(); hp.hidden = true; }; d.onclick = async ev => { ev.stopPropagation(); const cur = (await chrome.storage.local.get('chats')).chats || []; await chrome.storage.local.set({ chats: cur.filter(x => x.id !== c.id) }); r.remove(); }; hp.appendChild(r); }
};
async function updateIncludeLabel() { const t = await tab(); const lbl = $('#inc-label'); if (!t) return; const bad = isRestricted(t.url); $('#inc-page').disabled = bad; lbl.textContent = bad ? 'Include this page' : 'Include “' + (t.title || t.url).slice(0, 26) + '”'; }

/* ------------------------------------------------------------------ agent */
const Agent = (() => {
  const log = $('#a-log'), task = $('#a-task'), go = $('#a-go'); let run = null, rows = new Map(), inited = false;
  const EXAMPLES = ['Find the top result for “best budget laptops 2026” and summarize it', 'Open GitHub and show me trending repositories', 'Look at this page and fill the search box with “returns policy”'];
  const stickA = () => log.scrollHeight - log.scrollTop - log.clientHeight < 90; const add = (n, keep) => { const st = stickA(); log.appendChild(n); if (st || keep) log.scrollTop = log.scrollHeight; return n; };
  const autosizeA = () => { task.style.height = 'auto'; task.style.height = Math.min(160, task.scrollHeight) + 'px'; }; task.addEventListener('input', autosizeA);
  function setRunning(r) { go.classList.toggle('stop', !!r); go.innerHTML = I(r ? 'stop' : 'send'); go.title = r ? 'Stop (Esc)' : 'Start (Enter)'; $('#a-approval').disabled = !!r; }
  async function info() { let i; try { const r = await resolveAgentProvider(); i = { ok: true, provider: r.provider.label, model: r.provider.model, vision: r.vision }; } catch (e) { i = { ok: false, error: e.message }; }
    $('#a-info').textContent = i.ok ? `${i.provider} · ${i.model}${i.vision ? ' · sees screenshots' : ' · text only'}` : 'No API key for Agent mode'; return i; }
  function empty() { log.replaceChildren(); const e = el('div', 'ag-empty', '<h2>Let AX Agent do it</h2><p>Describe a task and the agent will look at the page, click, type and scroll for you — in the tab you’re on.</p>'); const c = el('div', 'chips');
    for (const x of EXAMPLES) { const b = el('button', null, x); b.onclick = () => { task.value = x; autosizeA(); task.focus(); }; c.appendChild(b); } e.appendChild(c);
    e.appendChild(el('div', 'ag-safety', 'It works only in web pages, asks before risky steps like buying or sending, never types passwords, and can’t touch browser settings. Press <b>Stop</b> (or Esc on the page) any time. Chrome will show a “debugging” bar while it works — that’s how it clicks for you.')); log.appendChild(e); }
  async function show() {
    if (!inited) { inited = true; $('#a-approval').value = (S.ai.agent || {}).approval || 'sensitive'; empty(); }
    const i = await info(); log.querySelector('.ag-nokey')?.remove();
    if (!i.ok) { const n = el('div', 'ag-end bad ag-nokey', `<b>Agent mode needs an API key.</b><div style="color:var(--muted);margin-top:4px">${isWeb() ? 'Claude on a subscription chats on claude.ai, which AX can’t drive. Add a Claude API key (or any provider) — your chat can stay on your subscription.' : esc(i.error || '')}</div>`); const b = el('button', 'btn small primary', 'Add an API key'); b.style.marginTop = '8px'; b.onclick = () => chrome.runtime.openOptionsPage(); n.appendChild(b); log.appendChild(n); }
  }
  $('#a-approval').onchange = e => patchSettings({ ai: { agent: { approval: e.target.value } } });
  async function start(text) {
    const t = (text ?? task.value).trim(); if (!t || run) return; let r; try { r = await resolveAgentProvider(); } catch (e) { const n = el('div', 'ag-end bad'); n.textContent = e.message; add(n, true); return; }
    const tb = await tab(); if (!tb) { const n = el('div', 'ag-end bad'); n.textContent = 'Open a web page in a tab first.'; add(n, true); return; }
    log.querySelector('.ag-empty')?.remove(); log.querySelector('.ag-nokey')?.remove(); task.value = ''; autosizeA();
    run = new AgentRun({ tabId: tb.id, task: t, provider: r.provider, key: r.key, vision: r.vision, settings: S, emit: onEvent }); setRunning(true); run.run().finally(() => { run = null; });
  }
  function onEvent(type, ev) {
    switch (type) {
      case 'start': { const t = el('div', 'ag-task'); t.textContent = ev.task; add(t, true); add(el('div', 'ag-meta', `${esc(ev.provider)} · ${esc(ev.model)} · ${ev.vision ? 'screenshots on' : 'text only'}`), true); break; }
      case 'say': { const s = el('div', 'ag-say'); s.textContent = ev.text; add(s); break; }
      case 'action': { const r = el('div', 'ag-act', '<span class="ic"><span class="spin"></span></span><span class="t"></span>'); r.querySelector('.t').textContent = ev.summary; rows.set(ev.id, r); add(r); break; }
      case 'result': { const r = rows.get(ev.id); if (!r) break; r.classList.add(ev.error ? 'bad' : 'ok'); r.querySelector('.ic').innerHTML = I(ev.error ? 'close' : 'check'); if (ev.error) { const d = el('span', 'r'); d.textContent = ev.text; r.querySelector('.t').appendChild(d); } break; }
      case 'approval': { const n = el('div', 'ag-ask', `<b>${ev.risk === 'risky' ? 'This looks like a risky step' : 'Approval needed'}</b><p></p><div class="row"></div>`); n.querySelector('p').textContent = ev.summary; const row = n.querySelector('.row');
        const dec = (allow, rem) => { n.classList.add('done'); n.querySelector('b').textContent = allow ? 'Allowed' : 'Denied'; run && run.decide(ev.approvalId, allow, rem); };
        const a = el('button', 'btn small primary', 'Allow'); a.onclick = () => dec(true, false); const d = el('button', 'btn small', 'Deny'); d.onclick = () => dec(false, false); const s = el('button', 'btn small ghost', 'Allow on this site'); s.onclick = () => dec(true, true); row.append(a, d, s); add(n, true); break; }
      case 'done': { const n = el('div', 'ag-end ' + (ev.success ? 'ok' : 'bad'), `<div class="md">${AXMarkdown.render(ev.summary || '')}</div><small>${ev.success ? 'Done' : 'Could not finish'} · ${ev.steps} step${ev.steps === 1 ? '' : 's'}</small>`); add(n, true); break; }
      case 'error': { const n = el('div', 'ag-end bad'); n.textContent = ev.message; add(n, true); break; }
      case 'note': add(el('div', 'ag-meta', esc(ev.text))); break;
      case 'stopped': add(el('div', 'ag-meta', 'Stopped by you.'), true); break;
      case 'idle': setRunning(false); rows = new Map(); break;
    }
  }
  go.onclick = () => (run ? run.stop() : start());
  task.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!run) start(); } else if (e.key === 'Escape' && run) run.stop(); });
  return { show, focus: () => task.focus(), start: async t => { await show(); if (t) { task.value = t; start(t); } else task.focus(); }, running: () => !!run };
})();

/* ------------------------------------------------------------------ requests from menus / the new tab page */
async function handlePending(p) {
  if (!p || Date.now() - p.ts > 15000) return; await chrome.storage.session.remove('ax.pending');
  if (p.kind === 'agent') { setMode('agent'); return Agent.start(p.task); }
  setMode('chat'); const prompt = (PROMPTS[p.action] || PROMPTS.ask)(p.quote || '');
  if (p.autoSend || p.text) { if (streaming) stop(); if (chat.messages.length) chat = newChat(); const shown = p.quote && prompt.includes(p.quote) ? prompt.split('\n\n"""')[0] : (p.text || prompt); return send(p.text || prompt, { page: !!p.page, quote: p.text ? '' : (p.quote || ''), shown }); }
  quote = (p.quote || '').slice(0, 4000); $('#inc-page').checked = !!p.page || S.ai.includePage; renderQuote(); promptEl.focus();
}
chrome.storage.session.onChanged.addListener(c => { if (c['ax.pending'] && c['ax.pending'].newValue) handlePending(c['ax.pending'].newValue); });
chrome.storage.onChanged.addListener(async (c, area) => { if (area === 'local' && (c.settings || c.secrets)) { S = await publicSettings(); AXTheme.apply(S); renderHead(); if (mode === 'chat' && !streaming) renderMessages(); else if (mode === 'agent') Agent.show(); } });
for (const ev of ['onActivated', 'onUpdated']) chrome.tabs[ev].addListener(updateIncludeLabel);

/* ------------------------------------------------------------------ go */
$('#inc-page').checked = S.ai.includePage; setBusy(false); renderHead(); renderMessages(); updateIncludeLabel();
{ const { 'ax.pending': p } = await chrome.storage.session.get('ax.pending'); handlePending(p); }
