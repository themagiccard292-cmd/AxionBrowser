const test = require('node:test'); const assert = require('node:assert/strict'); const Module = require('module'); const path = require('path');

// agent.js imports ./ctx (which needs Electron). Give it a small fake so the decision logic can be tested in plain Node.
const { AI_PRESETS } = require('../src/main/defaults'); const ai = require('../src/main/ai');
function load(settings = {}, keys = {}) {
  const ctxPath = path.resolve(__dirname, '../src/main/ctx.js'); delete require.cache[require.resolve('../src/main/agent.js')];
  const fake = { s: p => p.split('.').reduce((o, k) => o && o[k], { ai: { active: 'none', agent: {}, providers: {}, ...settings.ai } }), provider() { const id = this.s('ai.active'); return id && id !== 'none' ? ai.resolveProvider(id, this.s('ai.providers')[id]) : null; },
    providerPresets: () => AI_PRESETS, secrets: { has: id => !!keys[id], get: id => keys[id] || '' } };
  require.cache[ctxPath] = { id: ctxPath, filename: ctxPath, loaded: true, exports: fake };
  return require('../src/main/agent.js');
}

test('sensitive-action detector: flags money/messaging/destructive buttons, ignores everyday ones', () => {
  const { SENSITIVE_TEXT: R } = load();
  for (const t of ['Buy now', 'Place order', 'Place your order', 'Pay $20', 'Checkout', 'Check out', 'Send message', 'Post', 'Publish', 'Submit', 'Delete account', 'Remove item', 'Confirm purchase', 'Transfer funds', 'Sign out', 'Log out', 'Subscribe', 'Donate', 'Unsubscribe', 'Cancel my subscription', 'Authorize app']) assert.ok(R.test(t), t);
  for (const t of ['Search', 'Next page', 'Add to list', 'Read more', 'Open menu', 'Sign in', 'Accept all cookies', 'Filter', 'Show details']) assert.ok(!R.test(t), t);
});
test('provider choice: active API provider wins; subscription chat falls back to a saved Claude API key', () => {
  let a = load({ ai: { active: 'openai' } }, { openai: 'k' }); let r = a.resolveAgentProvider(); assert.equal(r.provider.id, 'openai'); assert.equal(r.vision, true); assert.equal(r.key, 'k');
  a = load({ ai: { active: 'claude-web' } }, { anthropic: 'ak' }); r = a.resolveAgentProvider(); assert.equal(r.provider.id, 'anthropic');
  a = load({ ai: { active: 'claude-web', agent: { provider: 'gemini' } } }, { anthropic: 'ak', gemini: 'gk' }); assert.equal(a.resolveAgentProvider().provider.id, 'gemini');
  a = load({ ai: { active: 'groq' } }, { groq: 'k' }); assert.equal(a.resolveAgentProvider().vision, false);                       // groq preset has no vision flag
  a = load({ ai: { active: 'groq', agent: { vision: 'on' } } }, { groq: 'k' }); assert.equal(a.resolveAgentProvider().vision, true);
  a = load({ ai: { active: 'openai', agent: { vision: 'off' } } }, { openai: 'k' }); assert.equal(a.resolveAgentProvider().vision, false);
});
test('subscription-only users get a clear, actionable error (no key anywhere)', () => {
  assert.throws(() => load({ ai: { active: 'claude-web' } }).resolveAgentProvider(), /needs an API key.*claude\.ai/s);
  assert.throws(() => load({ ai: { active: 'none' } }).resolveAgentProvider(), /needs an API key/);
});
const fakeRun = (a, mode, extra = {}) => { const run = new a.AgentRun({ activeId: 1, send() {}, tab: () => ({ url: 'https://shop.test/cart' }), active: () => ({ url: 'https://shop.test/cart' }) }, 'task'); run.cfg = { approval: mode }; return Object.assign(run, extra); };
test('approval policy: sensitive mode only asks for risky clicks; always asks for acting tools; never asks for none', () => {
  const a = load(); const risky = { label: 'Place order' }, plain = { label: 'Add to list' };
  let r = fakeRun(a, 'sensitive'); assert.equal(r.needsApproval('click', risky), 'risky'); assert.equal(r.needsApproval('click', plain), null); assert.equal(r.needsApproval('scroll', null), null); assert.equal(r.needsApproval('navigate', null), null);
  r = fakeRun(a, 'always'); for (const n of ['click', 'type', 'navigate', 'new_tab', 'select_option', 'click_at']) assert.equal(r.needsApproval(n, plain), 'ask', n); assert.equal(r.needsApproval('scroll', null), null); assert.equal(r.needsApproval('read_page', null), null);
  r = fakeRun(a, 'never'); assert.equal(r.needsApproval('click', risky), null);
});
test('typing + Enter into a multi-line box (chat/comment) counts as sending; a search box does not', () => {
  const a = load(); const r = fakeRun(a, 'sensitive');
  assert.equal(r.needsApproval('type', { tag: 'textarea', editable: true }, { submit: true }), 'risky'); assert.equal(r.needsApproval('type', { tag: 'div', editable: true }, { submit: true }), 'risky');
  assert.equal(r.needsApproval('type', { tag: 'input', editable: true }, { submit: true }), null); assert.equal(r.needsApproval('type', { tag: 'textarea', editable: true }, { submit: false }), null);
});
test('"Allow on this site" skips prompts for that host in sensitive mode, but not in always mode', () => {
  const a = load(); let r = fakeRun(a, 'sensitive'); r.allowSites.add('shop.test'); assert.equal(r.needsApproval('click', { label: 'Buy now' }), null);
  r = fakeRun(a, 'always'); r.allowSites.add('shop.test'); assert.equal(r.needsApproval('click', { label: 'Buy now' }), 'ask');
});
test('approvals resolve through decide(), and stop() denies everything pending', async () => {
  const a = load(); const sent = []; const run = fakeRun(a, 'sensitive'); run.win.send = (c, e) => sent.push(e);
  const p1 = run.approve('Click Buy', 'risky'); const id1 = sent.find(e => e.type === 'approval').approvalId; run.decide(id1, true, false); assert.equal(await p1, true);
  const p2 = run.approve('Click Delete', 'risky'); run.stop(); assert.equal(await p2, false); assert.equal(run.aborted, true);
});
test('history compaction keeps only the newest screenshot and observation, never drops tool results', () => {
  const a = load(); const run = fakeRun(a, 'sensitive');
  const obs = n => [{ type: 'text', obs: true, text: 'STATE ' + n }, { type: 'image', obs: true, mime: 'image/jpeg', data: 'IMG' + n }];
  run.history = [{ role: 'user', content: [{ type: 'text', text: 'Task: x' }, ...obs(1)] }, { role: 'assistant', content: [{ type: 'tool_use', id: 'a', name: 'click', input: { ref: 1 } }] },
    { role: 'user', content: [{ type: 'tool_result', id: 'a', name: 'click', text: 'Clicked' }, ...obs(2)] }, { role: 'assistant', content: [{ type: 'tool_use', id: 'b', name: 'click', input: { ref: 2 } }] },
    { role: 'user', content: [{ type: 'tool_result', id: 'b', name: 'click', text: 'Clicked again' }, ...obs(3)] }];
  const c = JSON.stringify(run.compact()); assert.ok(c.includes('STATE 3') && c.includes('IMG3')); assert.ok(!c.includes('STATE 1') && !c.includes('STATE 2') && !c.includes('IMG1') && !c.includes('IMG2'));
  assert.ok(c.includes('Task: x') && c.includes('Clicked again') && c.includes('"text":"Clicked"')); assert.equal(c.split('earlier page state omitted').length - 1, 2);
  assert.ok(JSON.stringify(run.history).includes('IMG1'), 'original history is untouched');
});
test('tool list is complete and every tool has a JSON schema', () => {
  const { TOOLS } = load(); const names = TOOLS.map(t => t.name); for (const n of ['click', 'type', 'press_key', 'scroll', 'navigate', 'new_tab', 'switch_tab', 'read_page', 'select_option', 'click_at', 'go_back', 'wait', 'done']) assert.ok(names.includes(n), n);
  for (const t of TOOLS) { assert.equal(t.parameters.type, 'object'); assert.ok(t.description.length > 10); }
});
