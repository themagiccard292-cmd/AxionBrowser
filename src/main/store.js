'use strict';
const fs = require('fs');
const path = require('path');

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
function deepMerge(base, over) {
  if (!isObj(base) || !isObj(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const k of Object.keys(over)) out[k] = isObj(base[k]) && isObj(over[k]) ? deepMerge(base[k], over[k]) : over[k];
  return out;
}

/** Tiny JSON-file store with debounced writes. `dir` is injected so it works outside Electron (tests). */
class Store {
  constructor(dir, name, defaults) {
    this.file = path.join(dir, name + '.json');
    this.defaults = defaults;
    this.data = isObj(defaults) ? structuredClone(defaults) : structuredClone(defaults);
    this.timer = null;
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.data = isObj(defaults) ? deepMerge(defaults, raw) : raw;
    } catch { /* first run or corrupt file → defaults */ }
  }
  get(p, fallback) {
    if (p == null) return this.data;
    let cur = this.data;
    for (const k of String(p).split('.')) { if (cur == null) return fallback; cur = cur[k]; }
    return cur === undefined ? fallback : cur;
  }
  set(p, v) {
    const keys = String(p).split('.');
    let cur = this.data;
    for (let i = 0; i < keys.length - 1; i++) { if (!isObj(cur[keys[i]])) cur[keys[i]] = {}; cur = cur[keys[i]]; }
    cur[keys[keys.length - 1]] = v;
    this.save();
  }
  patch(obj) { this.data = deepMerge(this.data, obj); this.save(); }
  replace(data) { this.data = data; this.save(); }
  reset() { this.data = structuredClone(this.defaults); this.save(); }
  save() { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 250); }
  flush() {
    clearTimeout(this.timer);
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data));
      fs.renameSync(tmp, this.file);
    } catch (e) { console.error('[store] write failed', this.file, e.message); }
  }
}

module.exports = { Store, deepMerge, isObj };
