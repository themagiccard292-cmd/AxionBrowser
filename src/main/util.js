'use strict';
/** URL helpers — pure, no Electron imports so they can be unit-tested. */

const ALLOWED_SCHEMES = new Set(['http:', 'https:', 'ax:', 'file:', 'about:', 'view-source:', 'data:', 'blob:', 'devtools:']);

function isInternal(url) { return typeof url === 'string' && url.startsWith('ax://'); }

/** Turn whatever the user typed in the address bar into either a URL or a search URL. */
function resolveInput(input, searchTemplate) {
  const s = String(input || '').trim();
  if (!s) return '';
  if (/^[a-z]:[\\/]/i.test(s)) return 'file:///' + s.replace(/\\/g, '/');
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(s);
  if (scheme && !/\s/.test(s) && !/^[a-z0-9.-]+:\d+(\/|$)/i.test(s)) {
    const p = scheme[1].toLowerCase() + ':';
    if (p === 'about:' && s.toLowerCase() === 'about:blank') return 'about:blank';
    if (ALLOWED_SCHEMES.has(p)) return s;
    if (p === 'mailto:' || p === 'tel:') return s;
  }
  if (!/\s/.test(s)) {
    if (/^localhost(:\d+)?([/?#].*)?$/i.test(s)) return 'http://' + s;
    if (/^(\d{1,3}\.){3}\d{1,3}(:\d+)?([/?#].*)?$/.test(s)) return 'http://' + s;
    if (/^\[[0-9a-f:]+\](:\d+)?([/?#].*)?$/i.test(s)) return 'http://' + s;
    if (/^[^\s/?#@]+\.[a-z]{2,}(:\d+)?([/?#].*)?$/i.test(s)) return 'https://' + s;
    if (/^[^\s/?#@]+\.[a-z]{2,}$/i.test(s)) return 'https://' + s;
  }
  return (searchTemplate || 'ax://search?q=%s').replace('%s', encodeURIComponent(s));
}

/** Text shown in the address bar for a given page URL. */
function displayUrl(url) {
  if (!url) return '';
  if (url.startsWith('ax://newtab')) return '';
  if (url.startsWith('ax://error')) {
    try { return new URL(url).searchParams.get('url') || ''; } catch { return ''; }
  }
  return url;
}

function hostOf(url) { try { return new URL(url).hostname; } catch { return ''; } }
function originOf(url) { try { const u = new URL(url); return u.protocol === 'ax:' ? '' : u.origin; } catch { return ''; } }

const TWO_PART_TLDS = new Set(['co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'com.au', 'net.au', 'org.au', 'co.nz', 'co.jp', 'co.in', 'com.br', 'com.mx', 'co.za', 'com.cn', 'com.tr', 'com.sg']);
/** Cheap "same site" key (registrable domain without the public-suffix list). */
function siteKey(host) {
  if (!host) return '';
  if (/^[\d.]+$/.test(host) || host.includes(':')) return host;
  const p = host.split('.');
  if (p.length <= 2) return host;
  const last2 = p.slice(-2).join('.');
  return TWO_PART_TLDS.has(last2) ? p.slice(-3).join('.') : last2;
}

function uniqueName(dir, name, exists) {
  if (!exists(require('path').join(dir, name))) return name;
  const ext = require('path').extname(name); const base = name.slice(0, name.length - ext.length);
  for (let i = 1; i < 1000; i++) { const n = `${base} (${i})${ext}`; if (!exists(require('path').join(dir, n))) return n; }
  return name;
}

module.exports = { resolveInput, displayUrl, isInternal, hostOf, originOf, siteKey, uniqueName, ALLOWED_SCHEMES };
