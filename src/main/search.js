'use strict';
/**
 * AX Search backend. AX Search is a privacy-first meta-search: it has no index of its own,
 * it asks open web sources, strips tracking, and adds instant answers (calculator, Wikipedia, !bangs).
 */
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

let fetchImpl = (...a) => globalThis.fetch(...a);
function setFetch(fn) { fetchImpl = fn; }

const decode = s => String(s || '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'")
  .replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
const strip = s => decode(String(s || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
const attr = (tag, name) => { const m = new RegExp(name + '="([^"]*)"', 'i').exec(tag); return m ? decode(m[1]) : ''; };

function cleanUrl(href) {
  if (!href) return '';
  let h = decode(href);
  if (h.startsWith('//')) h = 'https:' + h;
  try {
    const u = new URL(h, 'https://duckduckgo.com');
    const real = u.searchParams.get('uddg'); if (real) return real;
    return u.toString();
  } catch { return ''; }
}

/** Parse DuckDuckGo's HTML endpoint. */
function parseDDG(html) {
  const out = [];
  const re = /<a\b[^>]*class="[^"]*\bresult__a\b[^"]*"[^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(html))) {
    const tag = m[0].slice(0, m[0].indexOf('>') + 1);
    const url = cleanUrl(attr(tag, 'href'));
    if (!url || /duckduckgo\.com\/y\.js/.test(url)) continue;               // sponsored
    const rest = html.slice(re.lastIndex, re.lastIndex + 2500);
    const next = rest.search(/class="[^"]*\bresult__a\b/);
    const scope = next > 0 ? rest.slice(0, next) : rest;
    const sn = /<(?:a|div|td)\b[^>]*class="[^"]*\bresult__snippet\b[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|td)>/.exec(scope);
    out.push({ title: strip(m[1]), url, snippet: sn ? strip(sn[1]) : '' });
  }
  return out;
}

/** Parse Mojeek (fallback source). */
function parseMojeek(html) {
  const out = [];
  const re = /<li[^>]*>\s*(?:<[^>]+>\s*)*?<a\b[^>]*class="[^"]*\btitle\b[^"]*"[^>]*>([\s\S]*?)<\/a>([\s\S]*?)<\/li>/g;
  let m;
  while ((m = re.exec(html))) {
    const tag = m[0].slice(m[0].indexOf('<a'), m[0].indexOf('>', m[0].indexOf('<a')) + 1);
    const url = attr(tag, 'href'); if (!/^https?:/.test(url)) continue;
    const sn = /<p\b[^>]*class="[^"]*\bs\b[^"]*"[^>]*>([\s\S]*?)<\/p>/.exec(m[2]);
    out.push({ title: strip(m[1]), url, snippet: sn ? strip(sn[1]) : '' });
  }
  return out;
}

const BANGS = {
  g: 'https://www.google.com/search?q=%s', google: 'https://www.google.com/search?q=%s', b: 'https://www.bing.com/search?q=%s',
  ddg: 'https://duckduckgo.com/?q=%s', yt: 'https://www.youtube.com/results?search_query=%s', w: 'https://en.wikipedia.org/w/index.php?search=%s',
  gh: 'https://github.com/search?q=%s', so: 'https://stackoverflow.com/search?q=%s', a: 'https://www.amazon.com/s?k=%s',
  r: 'https://www.reddit.com/search/?q=%s', mdn: 'https://developer.mozilla.org/en-US/search?q=%s', npm: 'https://www.npmjs.com/search?q=%s',
  maps: 'https://www.google.com/maps/search/%s', gi: 'https://www.google.com/search?tbm=isch&q=%s', imdb: 'https://www.imdb.com/find/?q=%s',
  tw: 'https://twitter.com/search?q=%s', ebay: 'https://www.ebay.com/sch/i.html?_nkw=%s', mal: 'https://myanimelist.net/search/all?q=%s'
};
/** "!yt cats" → target URL, otherwise null. Bang may be first or last word. */
function bang(q) {
  const m = /^!(\w+)\s+(.+)$/.exec(q.trim()) || /^(.+?)\s+!(\w+)$/.exec(q.trim());
  if (!m) return null;
  const [name, term] = /^!/.test(q.trim()) ? [m[1], m[2]] : [m[2], m[1]];
  const t = BANGS[name.toLowerCase()]; return t ? t.replace('%s', encodeURIComponent(term)) : null;
}

/** Safe arithmetic: digits, operators, parens only. */
function calc(q) {
  let s = q.trim().replace(/^=\s*/, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/\^/g, '**').replace(/(\d),(\d{3})/g, '$1$2');
  s = s.replace(/(\d+(?:\.\d+)?)\s*%\s*of\s*(\d+(?:\.\d+)?)/gi, '($1/100*$2)');
  if (!/^[\d+\-*/().\s%e]+$/i.test(s) || !/[+\-*/%]/.test(s.replace(/^-/, '')) || !/\d/.test(s)) return null;
  if (/\*\*\s*\d{3,}/.test(s)) return null;
  try {
    const v = Function('"use strict";return (' + s + ')')();
    if (typeof v !== 'number' || !isFinite(v)) return null;
    return { expression: q.trim(), value: Math.abs(v) >= 1e15 || (Math.abs(v) < 1e-6 && v !== 0) ? v.toExponential(6) : String(+v.toFixed(10)) };
  } catch { return null; }
}

async function wiki(q) {
  const words = q.trim().split(/\s+/);
  if (words.length > 5 || q.length < 3) return null;
  const find = await fetchImpl('https://en.wikipedia.org/w/rest.php/v1/search/title?limit=1&q=' + encodeURIComponent(q), { headers: { 'User-Agent': UA } });
  if (!find.ok) return null;
  const hit = (await find.json()).pages?.[0]; if (!hit) return null;
  const a = hit.title.toLowerCase(), b = q.toLowerCase();
  if (!(a.includes(b) || b.includes(a) || words.every(w => a.includes(w.toLowerCase())))) return null;
  const r = await fetchImpl('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(hit.key), { headers: { 'User-Agent': UA } });
  if (!r.ok) return null;
  const j = await r.json();
  if (!j.extract || j.type === 'disambiguation') return null;
  return { title: j.title, description: j.description || '', extract: j.extract, url: j.content_urls?.desktop?.page || '', image: j.thumbnail?.source || '' };
}

async function fromDDG(q, page) {
  const body = new URLSearchParams({ q, kl: 'wt-wt' });
  if (page > 1) { body.set('s', String((page - 1) * 30)); body.set('dc', String((page - 1) * 30 + 1)); }
  const r = await fetchImpl('https://html.duckduckgo.com/html/', {
    method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'text/html' }, body: body.toString()
  });
  if (!r.ok) throw new Error('DuckDuckGo returned ' + r.status);
  return parseDDG(await r.text());
}
async function fromMojeek(q, page) {
  const r = await fetchImpl('https://www.mojeek.com/search?q=' + encodeURIComponent(q) + (page > 1 ? '&s=' + ((page - 1) * 10 + 1) : ''), { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error('Mojeek returned ' + r.status);
  return parseMojeek(await r.text());
}

/** Full results payload for the AX Search page. */
async function webSearch(q, { page = 1 } = {}) {
  q = String(q || '').trim();
  const out = { query: q, page, results: [], answer: null, knowledge: null, source: '', error: '', bang: bang(q) };
  if (!q || out.bang) return out;
  out.answer = calc(q);
  const [kn] = await Promise.allSettled([page === 1 ? wiki(q) : null]);
  if (kn.status === 'fulfilled') out.knowledge = kn.value;
  const sources = [['DuckDuckGo', fromDDG], ['Mojeek', fromMojeek]];
  const errs = [];
  for (const [name, fn] of sources) {
    try {
      const rs = await fn(q, page);
      if (rs.length) { out.results = rs; out.source = name; break; }
      errs.push(name + ' returned no results');
    } catch (e) { errs.push(name + ': ' + e.message); }
  }
  if (!out.results.length) out.error = errs.join(' · ') || 'No results';
  return out;
}

async function suggest(engine, q) {
  q = String(q || '').trim(); if (!q) return [];
  try {
    const url = engine === 'google' ? 'https://suggestqueries.google.com/complete/search?client=firefox&q=' + encodeURIComponent(q)
      : engine === 'bing' ? 'https://api.bing.com/osjson.aspx?query=' + encodeURIComponent(q)
      : 'https://duckduckgo.com/ac/?type=list&q=' + encodeURIComponent(q);
    const ctl = AbortSignal.timeout(2500);
    const r = await fetchImpl(url, { headers: { 'User-Agent': UA }, signal: ctl });
    const j = await r.json();
    return (Array.isArray(j[1]) ? j[1] : []).filter(x => typeof x === 'string').slice(0, 6);
  } catch { return []; }
}

module.exports = { webSearch, suggest, bang, calc, parseDDG, parseMojeek, setFetch, UA };
