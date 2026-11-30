const test = require('node:test'); const assert = require('node:assert/strict');
const ai = require('../src/main/ai'); const { AI_PRESETS } = require('../src/main/defaults');

const sseStream = (lines) => new Response(new ReadableStream({ start(c) { const e = new TextEncoder(); for (const l of lines) c.enqueue(e.encode(l)); c.close(); } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
const run = async (id, over, lines, key = 'k') => {
  let seen; ai.setFetch(async (url, opts) => { seen = { url: String(url), opts, body: JSON.parse(opts.body) }; return sseStream(lines); });
  const out = []; const text = await ai.chat({ provider: ai.resolveProvider(id, over), apiKey: key, messages: [{ role: 'user', content: 'hi' }], system: 'sys', onToken: t => out.push(t) });
  return { text, out, seen };
};

test('OpenAI-compatible: auth header, system message, SSE parsing across chunk boundaries', async () => {
  const { text, seen } = await run('groq', {}, ['data: {"choices":[{"delta":{"content":"Hel"}}]}\n\nda', 'ta: {"choices":[{"delta":{"content":"lo"}}]}\n\n', 'data: [DONE]\n\n']);
  assert.equal(text, 'Hello'); assert.equal(seen.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(seen.opts.headers.authorization, 'Bearer k'); assert.deepEqual(seen.body.messages[0], { role: 'system', content: 'sys' }); assert.equal(seen.body.stream, true);
});
test('Anthropic: x-api-key, version header, system field, content_block_delta', async () => {
  const { text, seen } = await run('anthropic', {}, ['event: message_start\ndata: {"type":"message_start"}\n\n', 'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hi "}}\n\n', 'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"there"}}\n\n']);
  assert.equal(text, 'Hi there'); assert.equal(seen.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(seen.opts.headers['x-api-key'], 'k'); assert.equal(seen.opts.headers['anthropic-version'], '2023-06-01'); assert.equal(seen.body.system, 'sys'); assert.equal(seen.body.messages[0].role, 'user');
  assert.equal(seen.opts.headers.authorization, undefined);
});
test('Gemini: key in header, role mapping, systemInstruction', async () => {
  let seen; ai.setFetch(async (u, o) => { seen = { u: String(u), o, b: JSON.parse(o.body) }; return sseStream(['data: {"candidates":[{"content":{"parts":[{"text":"A"},{"text":"B"}]}}]}\n\n']); });
  const t = await ai.chat({ provider: ai.resolveProvider('gemini'), apiKey: 'gk', messages: [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'a' }], system: 'S' });
  assert.equal(t, 'AB'); assert.match(seen.u, /models\/gemini-2\.5-flash:streamGenerateContent\?alt=sse$/); assert.equal(seen.o.headers['x-goog-api-key'], 'gk');
  assert.deepEqual(seen.b.contents.map(c => c.role), ['user', 'model']); assert.equal(seen.b.systemInstruction.parts[0].text, 'S');
});
test('Local providers need no key; custom base URL is honoured and trailing slash trimmed', async () => {
  const { seen } = await run('ollama', {}, ['data: [DONE]\n\n'], '');
  assert.equal(seen.opts.headers.authorization, undefined); assert.equal(seen.url, 'http://localhost:11434/v1/chat/completions');
  const c = await run('custom', { baseUrl: 'https://llm.example.com/v1/', model: 'm1' }, ['data: [DONE]\n\n']);
  assert.equal(c.seen.url, 'https://llm.example.com/v1/chat/completions'); assert.equal(c.seen.body.model, 'm1');
});
test('errors are specific and actionable', async () => {
  await assert.rejects(ai.chat({ provider: ai.resolveProvider('openai'), apiKey: '', messages: [] }), /No API key saved for OpenAI/);
  await assert.rejects(ai.chat({ provider: ai.resolveProvider('custom'), apiKey: 'k', messages: [] }), /base URL/);
  ai.setFetch(async () => new Response(JSON.stringify({ error: { message: 'Incorrect API key' } }), { status: 401 }));
  await assert.rejects(ai.chat({ provider: ai.resolveProvider('openai'), apiKey: 'bad', messages: [] }), /401 Incorrect API key.*check your API key/);
  ai.setFetch(async () => new Response('nope', { status: 404 }));
  await assert.rejects(ai.chat({ provider: ai.resolveProvider('openai'), apiKey: 'k', messages: [] }), /check the model name/);
});
test('listModels parses each provider shape', async () => {
  ai.setFetch(async () => new Response(JSON.stringify({ data: [{ id: 'b' }, { id: 'a' }] })));
  assert.deepEqual(await ai.listModels(ai.resolveProvider('openai'), 'k'), ['a', 'b']);
  ai.setFetch(async () => new Response(JSON.stringify({ models: [{ name: 'models/gemini-x', supportedGenerationMethods: ['generateContent'] }, { name: 'models/emb', supportedGenerationMethods: ['embedContent'] }] })));
  assert.deepEqual(await ai.listModels(ai.resolveProvider('gemini'), 'k'), ['gemini-x']);
});
test('every preset is usable', () => {
  for (const p of AI_PRESETS) { assert.ok(p.id && p.label && p.kind); if (p.kind !== 'claude-web' && p.id !== 'custom') { assert.ok(p.baseUrl, p.id + ' baseUrl'); assert.ok(p.model, p.id + ' model'); } }
  assert.equal(AI_PRESETS.find(p => p.id === 'claude-web').needsKey, false);
});
