import test from 'node:test'; import assert from 'node:assert/strict';
import * as search from '../lib/search.js'; import * as ai from '../lib/ai.js'; import { resolveInput } from '../lib/util.js'; import { AI_PRESETS } from '../lib/presets.js';
import { readFileSync } from 'node:fs'; const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url)));

test('calculator works without eval and rejects everything else (extensions forbid eval)', () => {
  for (const [q, v] of [['12 * (3 + 4)', '84'], ['2^10 / 4', '256'], ['20% of 50', '10'], ['0.1 + 0.2', '0.3'], ['1,000 + 1', '1001'], ['-3 * -2', '6'], ['2 ** 3', '8']]) assert.equal(search.calc(q)?.value, v, q);
  for (const bad of ['hello', 'alert(1)', 'process.exit()', '2', '(1)', '1/0', '9**9999', 'a+b', 'require("fs")', '2+']) assert.equal(search.calc(bad), null, bad);
});
test('search lib has no eval / Function', () => { const src = readFileSync(new URL('../lib/search.js', import.meta.url), 'utf8'); assert.ok(!/\beval\(|new Function|Function\(/.test(src)); });
test('DDG parsing, bangs', () => {
  const r = search.parseDDG('<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fa.test%2F">A &amp; B</a><a class="result__snippet" href="x">snip <b>x</b></a>');
  assert.deepEqual(r, [{ title: 'A & B', url: 'https://a.test/', snippet: 'snip x' }]); assert.equal(search.bang('!gh electron'), 'https://github.com/search?q=electron');
});
test('browser calls to Anthropic carry the direct-access opt-in header', async () => {
  let h; ai.setFetch(async (u, o) => { h = o.headers; return new Response(JSON.stringify({ content: [{ type: 'text', text: 'hi' }] })); });
  await ai.chatTools({ provider: ai.resolveProvider('anthropic'), apiKey: 'k', system: 's', messages: [{ role: 'user', content: [{ type: 'text', text: 'x' }] }], tools: [] });
  assert.equal(h['anthropic-dangerous-direct-browser-access'], 'true'); assert.equal(h['x-api-key'], 'k');
});
test('URL resolution matches the desktop app', () => { assert.equal(resolveInput('example.com', 'x%s'), 'https://example.com'); assert.equal(resolveInput('best pizza', 'https://s.test/?q=%s'), 'https://s.test/?q=best%20pizza'); assert.ok(resolveInput('javascript:alert(1)', 'https://s.test/?q=%s').startsWith('https://s.test/')); });
test('manifest is MV3 and requests what the code uses', () => {
  assert.equal(manifest.manifest_version, 3); for (const p of ['sidePanel', 'storage', 'contextMenus', 'scripting', 'tabs', 'topSites', 'history', 'bookmarks', 'favicon', 'declarativeNetRequest', 'debugger']) assert.ok(manifest.permissions.includes(p), p);
  assert.equal(manifest.background.type, 'module'); assert.ok(manifest.host_permissions.includes('<all_urls>')); assert.equal(AI_PRESETS.find(p => p.id === 'claude-web').needsKey, false);
  for (const f of [manifest.side_panel.default_path, manifest.chrome_url_overrides.newtab, manifest.options_ui.page, manifest.background.service_worker, ...Object.values(manifest.icons)]) assert.ok(readFileSync(new URL('../' + f, import.meta.url)).length > 0, f);
});
test('no page uses inline scripts or handlers (extension CSP forbids them)', () => {
  for (const f of ['newtab', 'search', 'options', 'sidepanel']) { const h = readFileSync(new URL(`../pages/${f}.html`, import.meta.url), 'utf8'); assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>[^<]/.test(h), f + ' inline script'); assert.ok(!/\son\w+="/.test(h), f + ' inline handler'); }
});
test('generated files are in sync with the desktop app', async () => {
  const { execFileSync } = await import('node:child_process'); const before = ['lib/ai.js', 'lib/search.js', 'lib/presets.js', 'lib/util.js', 'lib/prompts.js', 'assets/themes.js', 'assets/widgets.js', 'rules/ads.json'].map(f => readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
  execFileSync(process.execPath, [new URL('../tools/sync.cjs', import.meta.url).pathname]);
  const after = ['lib/ai.js', 'lib/search.js', 'lib/presets.js', 'lib/util.js', 'lib/prompts.js', 'assets/themes.js', 'assets/widgets.js', 'rules/ads.json'].map(f => readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
  assert.deepEqual(after, before, 'run: node chromeos/tools/sync.cjs');
});
