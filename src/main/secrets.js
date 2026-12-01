'use strict';
/** API keys live in their own file, encrypted with the OS keychain (DPAPI on Windows) when available. */
const { Store } = require('./store');

class Secrets {
  constructor(dir, safeStorage) { this.store = new Store(dir, 'secrets', {}); this.safe = safeStorage; }
  has(id) { return !!this.store.get(id); }
  get(id) {
    const v = this.store.get(id); if (!v) return '';
    try {
      if (v.startsWith('enc:')) return this.safe.decryptString(Buffer.from(v.slice(4), 'base64'));
      if (v.startsWith('raw:')) return Buffer.from(v.slice(4), 'base64').toString('utf8');
    } catch { /* keychain changed → treat as missing */ }
    return '';
  }
  set(id, value) {
    if (!value) { delete this.store.data[id]; this.store.save(); return; }
    const ok = this.safe && this.safe.isEncryptionAvailable && this.safe.isEncryptionAvailable();
    this.store.data[id] = ok ? 'enc:' + this.safe.encryptString(value).toString('base64') : 'raw:' + Buffer.from(value).toString('base64');
    this.store.save();
  }
  encrypted() { return !!(this.safe && this.safe.isEncryptionAvailable && this.safe.isEncryptionAvailable()); }
}
module.exports = { Secrets };
