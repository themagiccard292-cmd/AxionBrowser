'use strict';
/** Provider-agnostic chat client: Anthropic, Google Gemini, and anything OpenAI-compatible. */
const { AI_PRESETS } = require('./defaults');

let fetchImpl = (...a) => globalThis.fetch(...a);
function setFetch(fn) { fetchImpl = fn; }

function resolveProvider(id, overrides = {}) {
  const preset = AI_PRESETS.find(p => p.id === id) || { id, kind: 'openai', label: id, short: 'AI', needsKey: true };
  const o = overrides || {};
  return { ...preset, baseUrl: (o.baseUrl || preset.baseUrl || '').replace(/\/+$/, ''), model: o.model || preset.model || '', label: o.label || preset.label };
}

async function* sse(res) {
  const dec = new TextDecoder(); let buf = '';
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1);
      if (line.startsWith('data:')) yield line.slice(5).trim();
    }
  }
  if (buf.startsWith('data:')) yield buf.slice(5).trim();
}

async function fail(res) {
  let msg = '';
  try { const t = await res.text(); try { const j = JSON.parse(t); msg = j.error?.message || j.message || j.error || t; } catch { msg = t; } } catch { /* ignore */ }
  if (typeof msg !== 'string') msg = JSON.stringify(msg);
  const hint = res.status === 401 || res.status === 403 ? ' — check your API key' : res.status === 404 ? ' — check the model name and base URL' : res.status === 429 ? ' — rate limited or out of credit' : '';
  throw new Error(`${res.status} ${msg.slice(0, 300)}${hint}`.trim());
}

/** Streams a chat completion. `onToken(text)` is called per chunk; resolves with the full text. */
async function chat({ provider, apiKey, messages, system, temperature = 0.7, maxTokens = 4096, signal, onToken }) {
  const p = provider; let full = '';
  const emit = t => { if (t) { full += t; onToken && onToken(t); } };
  if (p.needsKey && !apiKey) throw new Error('No API key saved for ' + p.label + '. Add one in Settings → AI.');
  if (!p.baseUrl) throw new Error('This provider needs a base URL. Add one in Settings → AI.');
  if (!p.model) throw new Error('Pick a model for ' + p.label + ' in Settings → AI.');

  if (p.kind === 'anthropic') {
    const res = await fetchImpl(p.baseUrl + '/v1/messages', {
      method: 'POST', signal,
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: p.model, max_tokens: maxTokens, temperature, stream: true, system: system || undefined, messages })
    });
    if (!res.ok) await fail(res);
    for await (const d of sse(res)) {
      if (d === '[DONE]') break;
      try {
        const j = JSON.parse(d);
        if (j.type === 'content_block_delta' && j.delta?.text) emit(j.delta.text);
        else if (j.type === 'error') throw new Error(j.error?.message || 'Anthropic stream error');
      } catch (e) { if (e.message && !/JSON/.test(e.message)) throw e; }
    }
  } else if (p.kind === 'gemini') {
    const url = `${p.baseUrl}/v1beta/models/${encodeURIComponent(p.model)}:streamGenerateContent?alt=sse`;
    const res = await fetchImpl(url, {
      method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        systemInstruction: system ? { parts: [{ text: system }] } : undefined,
        generationConfig: { temperature, maxOutputTokens: maxTokens }
      })
    });
    if (!res.ok) await fail(res);
    for await (const d of sse(res)) {
      try { for (const part of JSON.parse(d).candidates?.[0]?.content?.parts || []) emit(part.text); } catch { /* keep-alive */ }
    }
  } else {
    const headers = { 'content-type': 'application/json' };
    if (apiKey) headers.authorization = 'Bearer ' + apiKey;
    const res = await fetchImpl(p.baseUrl + '/chat/completions', {
      method: 'POST', signal, headers,
      body: JSON.stringify({ model: p.model, stream: true, temperature, max_tokens: maxTokens, messages: system ? [{ role: 'system', content: system }, ...messages] : messages })
    });
    if (!res.ok) await fail(res);
    for await (const d of sse(res)) {
      if (d === '[DONE]') break;
      try { emit(JSON.parse(d).choices?.[0]?.delta?.content); } catch { /* ignore non-JSON keep-alives */ }
    }
  }
  return full;
}

async function listModels(provider, apiKey) {
  const p = provider; if (!p.baseUrl) return [];
  let url, headers = {};
  if (p.kind === 'anthropic') { url = p.baseUrl + '/v1/models?limit=100'; headers = { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }; }
  else if (p.kind === 'gemini') { url = p.baseUrl + '/v1beta/models?pageSize=100'; headers = { 'x-goog-api-key': apiKey }; }
  else { url = p.baseUrl + '/models'; if (apiKey) headers.authorization = 'Bearer ' + apiKey; }
  const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(8000) });
  if (!res.ok) await fail(res);
  const j = await res.json();
  let ids;
  if (p.kind === 'gemini') ids = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models\//, ''));
  else ids = (j.data || j.models || []).map(m => m.id || m.name).filter(Boolean);
  return [...new Set(ids)].sort();
}


/* ------------------------------------------------------------------------------------------------
 * Tool-calling turn (used by Agent mode). Non-streaming. One neutral message format, three adapters.
 *
 * Neutral message:  { role: 'user' | 'assistant', content: Block[] }
 * Block:            { type: 'text', text }
 *                   { type: 'image', mime, data }                        (base64, user messages only)
 *                   { type: 'tool_use', id, name, input, raw? }           (assistant)
 *                   { type: 'tool_result', id, name, text, images?: [{mime, data}], error? }   (user)
 * ---------------------------------------------------------------------------------------------- */
const upperTypes = s => Array.isArray(s) ? s.map(upperTypes) : s && typeof s === 'object'
  ? Object.fromEntries(Object.entries(s).map(([k, v]) => [k, k === 'type' && typeof v === 'string' ? v.toUpperCase() : upperTypes(v)])) : s;

function toAnthropic(messages, vision) {
  const img = i => ({ type: 'image', source: { type: 'base64', media_type: i.mime, data: i.data } });
  return messages.map(m => ({ role: m.role, content: m.content.flatMap(b => {
    if (b.type === 'text') return [{ type: 'text', text: b.text }];
    if (b.type === 'image') return vision ? [img(b)] : [];
    if (b.type === 'tool_use') return [{ type: 'tool_use', id: b.id, name: b.name, input: b.input || {} }];
    if (b.type === 'tool_result') return [{ type: 'tool_result', tool_use_id: b.id, is_error: !!b.error, content: [{ type: 'text', text: b.text || '(no output)' }, ...(vision ? (b.images || []).map(img) : [])] }];
    return [];
  }) }));
}

function toOpenAI(messages, vision) {
  const out = [];
  for (const m of messages) {
    if (m.role === 'assistant') {
      const text = m.content.filter(b => b.type === 'text').map(b => b.text).join('\n');
      const calls = m.content.filter(b => b.type === 'tool_use').map(b => ({ id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input || {}) } }));
      out.push({ role: 'assistant', content: text || (calls.length ? null : ''), ...(calls.length ? { tool_calls: calls } : {}) });
      continue;
    }
    const results = m.content.filter(b => b.type === 'tool_result');
    for (const r of results) out.push({ role: 'tool', tool_call_id: r.id, content: r.text || '(no output)' });
    const parts = [];
    for (const b of m.content) {
      if (b.type === 'text') parts.push({ type: 'text', text: b.text });
      else if (b.type === 'image' && vision) parts.push({ type: 'image_url', image_url: { url: `data:${b.mime};base64,${b.data}` } });
      else if (b.type === 'tool_result' && vision) for (const i of b.images || []) parts.push({ type: 'image_url', image_url: { url: `data:${i.mime};base64,${i.data}` } });
    }
    if (parts.length) out.push({ role: 'user', content: parts.every(p => p.type === 'text') ? parts.map(p => p.text).join('\n') : parts });
  }
  return out;
}

function toGemini(messages, vision) {
  return messages.map(m => {
    const parts = [];
    for (const b of m.content) {
      if (b.type === 'text') parts.push({ text: b.text });
      else if (b.type === 'image' && vision) parts.push({ inlineData: { mimeType: b.mime, data: b.data } });
      else if (b.type === 'tool_use') parts.push(b.raw || { functionCall: { name: b.name, args: b.input || {} } });
      else if (b.type === 'tool_result') {
        parts.push({ functionResponse: { name: b.name, response: { result: b.text || '(no output)', ...(b.error ? { error: true } : {}) } } });
        if (vision) for (const i of b.images || []) parts.push({ inlineData: { mimeType: i.mime, data: i.data } });
      }
    }
    return { role: m.role === 'assistant' ? 'model' : 'user', parts };
  });
}

const safeJson = s => { try { return JSON.parse(s || '{}'); } catch { return {}; } };

/** One request/response with tool definitions. Resolves { text, toolCalls: [{id,name,input,raw?}], blocks } */
async function chatTools({ provider, apiKey, system, messages, tools, temperature = 0.2, maxTokens = 2048, signal, vision = true }) {
  const p = provider;
  if (p.kind === 'claude-web') throw new Error('Agent mode needs an API key — Claude on a subscription runs on claude.ai, which AX cannot drive.');
  if (p.needsKey && !apiKey) throw new Error('No API key saved for ' + p.label + '. Add one in Settings → AI.');
  if (!p.baseUrl) throw new Error('This provider needs a base URL. Add one in Settings → AI.');
  if (!p.model) throw new Error('Pick a model for ' + p.label + ' in Settings → AI.');
  let text = '', toolCalls = [];

  if (p.kind === 'anthropic') {
    const res = await fetchImpl(p.baseUrl + '/v1/messages', {
      method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: p.model, max_tokens: maxTokens, temperature, system, messages: toAnthropic(messages, vision),
        tools: tools.map(t => ({ name: t.name, description: t.description, input_schema: t.parameters })) })
    });
    if (!res.ok) await fail(res);
    const j = await res.json();
    for (const b of j.content || []) { if (b.type === 'text') text += b.text; else if (b.type === 'tool_use') toolCalls.push({ id: b.id, name: b.name, input: b.input || {} }); }
  } else if (p.kind === 'gemini') {
    const res = await fetchImpl(`${p.baseUrl}/v1beta/models/${encodeURIComponent(p.model)}:generateContent`, {
      method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ systemInstruction: system ? { parts: [{ text: system }] } : undefined, contents: toGemini(messages, vision),
        tools: [{ functionDeclarations: tools.map(t => ({ name: t.name, description: t.description, parameters: upperTypes(t.parameters) })) }],
        generationConfig: { temperature, maxOutputTokens: maxTokens } })
    });
    if (!res.ok) await fail(res);
    const j = await res.json(); let n = 0;
    for (const part of j.candidates?.[0]?.content?.parts || []) {
      if (part.text && !part.thought) text += part.text;
      if (part.functionCall) toolCalls.push({ id: 'g' + Date.now().toString(36) + (n++), name: part.functionCall.name, input: part.functionCall.args || {}, raw: part });
    }
  } else {
    const body = { model: p.model, messages: [{ role: 'system', content: system }, ...toOpenAI(messages, vision)], temperature, max_tokens: maxTokens, tool_choice: 'auto',
      tools: tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })) };
    const headers = { 'content-type': 'application/json' }; if (apiKey) headers.authorization = 'Bearer ' + apiKey;
    let res;
    for (let attempt = 0; attempt < 3; attempt++) {
      res = await fetchImpl(p.baseUrl + '/chat/completions', { method: 'POST', signal, headers, body: JSON.stringify(body) });
      if (res.ok || res.status !== 400) break;
      // Newer OpenAI-style models renamed max_tokens and only accept the default temperature.
      const msg = await res.clone().text();
      if (/max_completion_tokens/.test(msg) && body.max_tokens) { body.max_completion_tokens = body.max_tokens; delete body.max_tokens; }
      else if (/temperature/.test(msg) && 'temperature' in body) delete body.temperature;
      else break;
    }
    if (!res.ok) await fail(res);
    const msg = (await res.json()).choices?.[0]?.message || {};
    text = typeof msg.content === 'string' ? msg.content : Array.isArray(msg.content) ? msg.content.map(c => c.text || '').join('') : '';
    for (const c of msg.tool_calls || []) toolCalls.push({ id: c.id, name: c.function?.name, input: safeJson(c.function?.arguments) });
  }
  const blocks = [...(text ? [{ type: 'text', text }] : []), ...toolCalls.map(c => ({ type: 'tool_use', id: c.id, name: c.name, input: c.input, ...(c.raw ? { raw: c.raw } : {}) }))];
  return { text, toolCalls, blocks };
}

module.exports = { chat, chatTools, listModels, resolveProvider, setFetch, sse, toAnthropic, toOpenAI, toGemini };
