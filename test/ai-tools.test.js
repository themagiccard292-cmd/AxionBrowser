const test = require('node:test'); const assert = require('node:assert/strict');
const ai = require('../src/main/ai');

const TOOLS = [{ name: 'click', description: 'Click', parameters: { type: 'object', properties: { ref: { type: 'integer' } }, required: ['ref'] } }];
const history = [
  { role: 'user', content: [{ type: 'text', text: 'Task: open the first link' }, { type: 'image', mime: 'image/jpeg', data: 'AAA' }] },
  { role: 'assistant', content: [{ type: 'text', text: 'Clicking' }, { type: 'tool_use', id: 'call_1', name: 'click', input: { ref: 3 } }] },
  { role: 'user', content: [{ type: 'tool_result', id: 'call_1', name: 'click', text: 'Clicked [3]', images: [{ mime: 'image/jpeg', data: 'BBB' }] }, { type: 'text', text: 'OBSERVATION' }] }
];
const json = o => new Response(JSON.stringify(o), { status: 200 });
const run = async (id, over, reply, opts = {}) => {
  let seen; ai.setFetch(async (url, init) => { seen = { url: String(url), init, body: JSON.parse(init.body) }; return typeof reply === 'function' ? reply(seen) : json(reply); });
  const out = await ai.chatTools({ provider: ai.resolveProvider(id, over), apiKey: 'k', system: 'SYS', messages: history, tools: TOOLS, ...opts });
  return { out, seen };
};

test('Anthropic: tool_use/tool_result blocks, screenshot inside tool_result, input_schema', async () => {
  const { out, seen } = await run('anthropic', {}, { content: [{ type: 'text', text: 'ok' }, { type: 'tool_use', id: 'tu_9', name: 'click', input: { ref: 5 } }] });
  assert.equal(seen.url, 'https://api.anthropic.com/v1/messages'); assert.equal(seen.body.system, 'SYS'); assert.deepEqual(seen.body.tools[0].input_schema, TOOLS[0].parameters);
  assert.equal(seen.body.messages[0].content[1].type, 'image'); assert.equal(seen.body.messages[0].content[1].source.media_type, 'image/jpeg');
  assert.equal(seen.body.messages[1].content[1].type, 'tool_use'); assert.equal(seen.body.messages[1].content[1].id, 'call_1');
  const tr = seen.body.messages[2].content[0]; assert.equal(tr.type, 'tool_result'); assert.equal(tr.tool_use_id, 'call_1'); assert.equal(tr.content[1].type, 'image');
  assert.deepEqual(out.toolCalls, [{ id: 'tu_9', name: 'click', input: { ref: 5 } }]); assert.equal(out.text, 'ok'); assert.equal(out.blocks.length, 2);
});
test('OpenAI-compatible: tool role is text only, screenshot moves to a following user message', async () => {
  const { out, seen } = await run('openai', {}, { choices: [{ message: { content: null, tool_calls: [{ id: 'c2', function: { name: 'click', arguments: '{"ref": 7}' } }] } }] });
  const m = seen.body.messages; assert.equal(m[0].role, 'system');
  assert.equal(m[1].role, 'user'); assert.equal(m[1].content[1].image_url.url, 'data:image/jpeg;base64,AAA');
  assert.equal(m[2].role, 'assistant'); assert.equal(m[2].tool_calls[0].function.arguments, '{"ref":3}');
  assert.deepEqual(m[3], { role: 'tool', tool_call_id: 'call_1', content: 'Clicked [3]' });
  assert.equal(m[4].role, 'user'); assert.ok(m[4].content.some(p => p.type === 'image_url' && p.image_url.url.endsWith('BBB'))); assert.ok(m[4].content.some(p => p.text === 'OBSERVATION'));
  assert.equal(seen.body.tools[0].function.name, 'click'); assert.deepEqual(out.toolCalls, [{ id: 'c2', name: 'click', input: { ref: 7 } }]);
});
test('OpenAI-compatible: vision off drops every image, keeps text', async () => {
  const { seen } = await run('groq', {}, { choices: [{ message: { content: 'done' } }] }, { vision: false });
  assert.ok(!JSON.stringify(seen.body.messages).includes('image_url')); assert.ok(JSON.stringify(seen.body.messages).includes('OBSERVATION'));
});
test('OpenAI-compatible: retries with max_completion_tokens / without temperature when the model demands it', async () => {
  const bodies = []; let n = 0;
  ai.setFetch(async (u, init) => { bodies.push(JSON.parse(init.body)); n++; if (n === 1) return new Response('{"error":{"message":"Unsupported parameter: max_tokens. Use max_completion_tokens instead."}}', { status: 400 });
    if (n === 2) return new Response('{"error":{"message":"Unsupported value: temperature does not support 0.2"}}', { status: 400 }); return json({ choices: [{ message: { content: 'hi' } }] }); });
  const out = await ai.chatTools({ provider: ai.resolveProvider('openai'), apiKey: 'k', system: 's', messages: history, tools: TOOLS });
  assert.equal(out.text, 'hi'); assert.equal(n, 3); assert.ok('max_tokens' in bodies[0]); assert.ok(!('max_tokens' in bodies[1]) && bodies[1].max_completion_tokens); assert.ok(!('temperature' in bodies[2]));
});
test('Gemini: functionCall/functionResponse parts, uppercase schema types, raw parts (thought signatures) are preserved', async () => {
  const raw = { functionCall: { name: 'click', args: { ref: 4 } }, thoughtSignature: 'SIG' };
  const { out, seen } = await run('gemini', {}, { candidates: [{ content: { parts: [raw] } }] });
  assert.match(seen.url, /gemini-2\.5-flash:generateContent$/); assert.equal(seen.init.headers['x-goog-api-key'], 'k');
  assert.equal(seen.body.tools[0].functionDeclarations[0].parameters.type, 'OBJECT'); assert.equal(seen.body.tools[0].functionDeclarations[0].parameters.properties.ref.type, 'INTEGER');
  const c = seen.body.contents; assert.equal(c[0].parts[1].inlineData.mimeType, 'image/jpeg'); assert.deepEqual(c[1].parts[1].functionCall, { name: 'click', args: { ref: 3 } });
  assert.equal(c[2].role, 'user'); assert.equal(c[2].parts[0].functionResponse.name, 'click'); assert.equal(c[2].parts[1].inlineData.data, 'BBB');
  assert.equal(out.toolCalls[0].raw.thoughtSignature, 'SIG');
  // history round-trip keeps the raw part
  const rt = ai.toGemini([{ role: 'assistant', content: out.blocks }], true); assert.equal(rt[0].parts[0].thoughtSignature, 'SIG');
});
test('claude-web is refused with a clear reason; missing key / model are reported', async () => {
  await assert.rejects(ai.chatTools({ provider: ai.resolveProvider('claude-web'), messages: [], tools: [] }), /needs an API key/);
  await assert.rejects(ai.chatTools({ provider: ai.resolveProvider('openai'), apiKey: '', messages: [], tools: [] }), /No API key saved/);
});
test('malformed tool arguments do not crash the turn', async () => {
  const { out } = await run('openai', {}, { choices: [{ message: { content: '', tool_calls: [{ id: 'x', function: { name: 'click', arguments: '{oops' } }] } }] });
  assert.deepEqual(out.toolCalls[0].input, {});
});
