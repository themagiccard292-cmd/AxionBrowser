const test = require('node:test'); const assert = require('node:assert/strict');
const S = require('../src/main/search');

const DDG = `<div class="results">
<div class="result results_links results_links_deep web-result">
 <h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.electronjs.org%2F&amp;rut=abc">Electron &amp; <b>Desktop</b> Apps</a></h2>
 <a class="result__snippet" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.electronjs.org%2F">Build cross-platform <b>desktop</b> apps with JavaScript, HTML, and CSS.</a>
</div>
<div class="result results_links result--ad">
 <h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/y.js?ad_provider=x">Sponsored thing</a></h2>
</div>
<div class="result results_links web-result">
 <h2 class="result__title"><a class="result__a" rel="nofollow" href="https://github.com/electron/electron">electron/electron</a></h2>
 <div class="result__snippet">Repository &quot;electron&quot; on GitHub</div>
</div></div>`;

test('parseDDG extracts titles, real URLs and snippets; skips ads', () => {
  const r = S.parseDDG(DDG);
  assert.equal(r.length, 2);
  assert.deepEqual(r[0], { title: 'Electron & Desktop Apps', url: 'https://www.electronjs.org/', snippet: 'Build cross-platform desktop apps with JavaScript, HTML, and CSS.' });
  assert.equal(r[1].url, 'https://github.com/electron/electron'); assert.equal(r[1].snippet, 'Repository "electron" on GitHub');
});
test('parseDDG returns [] for a bot-check page', () => assert.deepEqual(S.parseDDG('<html><body>anomaly</body></html>'), []));
test('parseMojeek extracts results', () => {
  const r = S.parseMojeek('<ul class="results-standard"><li><h2><a class="title" href="https://a.test/x">A &amp; B</a></h2><p class="s">Some <b>snippet</b></p></li><li><h2><a class="title" href="/relative">skip</a></h2></li></ul>');
  assert.equal(r.length, 1); assert.equal(r[0].title, 'A & B'); assert.equal(r[0].snippet, 'Some snippet');
});
test('calc handles arithmetic and refuses anything else', () => {
  assert.equal(S.calc('12 * (3 + 4)').value, '84'); assert.equal(S.calc('2^10 / 4').value, '256');
  assert.equal(S.calc('20% of 50').value, '10'); assert.equal(S.calc('1,000 + 1').value, '1001');
  assert.equal(S.calc('0.1 + 0.2').value, '0.3');
  for (const bad of ['hello', 'alert(1)', 'process.exit()', '2', '(1)', '1/0', '9**9999', 'a+b', 'require("fs")']) assert.equal(S.calc(bad), null, bad);
});
test('bangs redirect', () => {
  assert.equal(S.bang('!yt lofi beats'), 'https://www.youtube.com/results?search_query=lofi%20beats');
  assert.equal(S.bang('electron !gh'), 'https://github.com/search?q=electron');
  assert.equal(S.bang('!nope x'), null); assert.equal(S.bang('plain query'), null);
});
test('webSearch falls back to the second source and reports errors', async () => {
  const calls = [];
  S.setFetch(async (url) => { calls.push(String(url)); if (String(url).includes('duckduckgo')) return new Response('<html>blocked</html>', { status: 200 }); if (String(url).includes('mojeek')) return new Response('<li><a class="title" href="https://m.test/">M</a><p class="s">s</p></li>', { status: 200 }); return new Response('{}', { status: 404 }); });
  const r = await S.webSearch('hello world');
  assert.equal(r.source, 'Mojeek'); assert.equal(r.results[0].url, 'https://m.test/');
  S.setFetch(async () => { throw new Error('offline'); });
  const e = await S.webSearch('x y');
  assert.equal(e.results.length, 0); assert.match(e.error, /offline/);
});
test('suggest tolerates network failure', async () => { S.setFetch(async () => { throw new Error('x'); }); assert.deepEqual(await S.suggest('ddg', 'abc'), []); });
