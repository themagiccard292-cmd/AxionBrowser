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

module.exports = { chat, listModels, resolveProvider, setFetch, sse };
