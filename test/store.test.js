const test = require('node:test'); const assert = require('node:assert/strict');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { Store, deepMerge } = require('../src/main/store'); const { Secrets } = require('../src/main/secrets'); const { DEFAULT_SETTINGS } = require('../src/main/defaults');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ax-'));

test('Store merges defaults, persists atomically, supports dotted paths', () => {
  const d = tmp(); const s = new Store(d, 'settings', { a: { b: 1, c: 2 }, list: [1] });
  s.set('a.b', 5); s.set('x.y.z', 'deep'); s.flush();
  const s2 = new Store(d, 'settings', { a: { b: 1, c: 2, n: 9 }, list: [1] });
  assert.equal(s2.get('a.b'), 5); assert.equal(s2.get('a.c'), 2); assert.equal(s2.get('a.n'), 9); assert.equal(s2.get('x.y.z'), 'deep'); assert.equal(s2.get('nope.nada', 'dflt'), 'dflt');
  assert.deepEqual(fs.readdirSync(d), ['settings.json']);
});
test('Store survives a corrupt file and patch replaces arrays', () => {
  const d = tmp(); fs.writeFileSync(path.join(d, 'x.json'), '{oops'); const s = new Store(d, 'x', { k: [1, 2] });
  assert.deepEqual(s.get('k'), [1, 2]); s.patch({ k: [9] }); assert.deepEqual(s.get('k'), [9]);
});
test('default settings are valid and self-consistent', () => {
  assert.equal(DEFAULT_SETTINGS.searchEngine, 'ax'); assert.equal(DEFAULT_SETTINGS.setupDone, false); assert.equal(DEFAULT_SETTINGS.ai.active, 'none');
  assert.deepEqual(deepMerge({ a: { b: 1 } }, { a: { c: 2 } }), { a: { b: 1, c: 2 } });
});
test('Secrets round-trip (encrypted when the OS keychain exists, otherwise obfuscated file)', () => {
  const d = tmp(); const fake = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from('E:' + s), decryptString: b => b.toString().slice(2) };
  const sec = new Secrets(d, fake); sec.set('openai', 'sk-abc'); sec.store.flush();
  assert.equal(sec.get('openai'), 'sk-abc'); assert.equal(sec.has('openai'), true); assert.equal(sec.encrypted(), true);
  assert.ok(!fs.readFileSync(path.join(d, 'secrets.json'), 'utf8').includes('sk-abc'));
  sec.set('openai', ''); assert.equal(sec.has('openai'), false);
  const plain = new Secrets(tmp(), { isEncryptionAvailable: () => false }); plain.set('k', 'v'); assert.equal(plain.get('k'), 'v'); assert.equal(plain.encrypted(), false);
});
