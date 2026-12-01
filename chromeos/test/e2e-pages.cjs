const { launch, ok, SCR } = require('./e2e-base.cjs');
const DDG = `<div class="result"><h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.example.org%2F&amp;rut=a">Example Domain &amp; more</a></h2><a class="result__snippet" href="x">This domain is for use in <b>illustrative</b> examples.</a></div>
<div class="result"><h2 class="result__title"><a class="result__a" rel="nofollow" href="https://github.com/o/r">o/r on GitHub</a></h2><div class="result__snippet">Repository text</div></div>`;
(async () => {
  const { ctx, id, sw, url } = await launch(); const errors = []; ctx.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  // ---- AX Search page
  const s = await ctx.newPage(); await s.route('https://html.duckduckgo.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: DDG })); await s.route('https://en.wikipedia.org/**', r => r.fulfill({ status: 404, body: '{}' }));
  await s.goto(url('pages/search.html', '?q=example+domain')); await s.waitForTimeout(2000);
  ok('search renders results from the parsed HTML', (await s.locator('.res').count()) === 2 && /Example Domain & more/.test(await s.locator('.res a.t').first().innerText()), await s.locator('.res a.t').first().getAttribute('href'));
  ok('real URL extracted from the redirect link', (await s.locator('.res a.t').first().getAttribute('href')) === 'https://www.example.org/');
  await s.screenshot({ path: SCR + '/ext-search.png' });
  await s.goto(url('pages/search.html', '?q=' + encodeURIComponent('12*(3+4)'))); await s.waitForTimeout(1500); ok('calculator answer', /84/.test(await s.locator('#answer').innerText()));
  await s.route('https://www.youtube.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>yt</title>' })); await s.goto(url('pages/search.html', '?q=' + encodeURIComponent('!yt lofi'))); await s.waitForTimeout(1500); ok('bang redirects', /youtube\.com/.test(s.url()), s.url().slice(0, 60));
  // ---- new tab box submits to AX Search
  const n = await ctx.newPage(); await n.goto(url('pages/newtab.html')); await n.waitForTimeout(1000); await n.fill('#q', 'hello world'); await n.press('#q', 'Enter'); await n.waitForTimeout(1200);
  ok('new tab search goes to AX Search page', /pages\/search\.html\?q=hello%20world/.test(n.url()), n.url().split('/').slice(-2).join('/'));
  // ---- new tab calculator suggestion
  await n.goto(url('pages/newtab.html')); await n.waitForTimeout(800); await n.fill('#q', '5*5'); await n.waitForTimeout(700); ok('new tab shows calculator suggestion', /= 25/.test(await n.locator('#sug').innerText()));
  // ---- right-click handoff: simulate what the menu does, panel (already open) reacts
  const cfg = await ctx.newPage(); await cfg.goto(url('pages/options.html'));
  await cfg.evaluate(() => chrome.storage.local.set({ secrets: { custom: 'k' }, settings: { ai: { active: 'custom', providers: { custom: { baseUrl: 'http://127.0.0.1:8787/v1', model: 'm' } } } } })); await cfg.close();
  const site = await ctx.newPage(); await site.goto('http://127.0.0.1:8788/'); const siteId = await sw.evaluate(async () => (await chrome.tabs.query({ url: 'http://127.0.0.1:8788/' }))[0].id);
  const panel = await ctx.newPage(); await panel.goto(url('pages/sidepanel.html', '?tab=' + siteId)); await panel.waitForTimeout(1000);
  await sw.evaluate(() => chrome.storage.session.set({ 'ax.pending': { kind: 'ask', action: 'explain', quote: 'regional transport network', page: false, autoSend: true, ts: Date.now() } })); await panel.waitForTimeout(3000);
  const u = await panel.locator('.msg.user').first().innerText(); ok('"Explain this" sends with the quote attached', /regional transport network/.test(u) && /Explain/.test(u), u.replace(/\n/g, ' | ').slice(0, 90));
  ok('and streams an answer', /Summary/.test(await panel.locator('.msg.ai').first().innerText()));
  await sw.evaluate(() => chrome.storage.session.set({ 'ax.pending': { kind: 'ask', action: 'ask', quote: 'plan for the network', page: true, autoSend: false, ts: Date.now() } })); await panel.waitForTimeout(800);
  ok('"Ask AX about…" attaches a quote chip for you to finish', await panel.locator('#quote').isVisible() && /plan for the network/.test(await panel.locator('#quote').innerText()));
  // ---- ad blocking rules
  const rs = await sw.evaluate(async () => ({ enabled: await chrome.declarativeNetRequest.getEnabledRulesets(), ad: await chrome.declarativeNetRequest.testMatchOutcome({ url: 'https://ads.doubleclick.net/x.js', type: 'script', initiator: 'https://news.example' }), ok: await chrome.declarativeNetRequest.testMatchOutcome({ url: 'https://cdn.example.com/x.js', type: 'script', initiator: 'https://news.example' }) }));
  ok('ad ruleset enabled', rs.enabled.includes('ads')); ok('doubleclick blocked, normal CDN allowed', rs.ad.matchedRules.length === 1 && rs.ok.matchedRules.length === 0);
  await sw.evaluate(() => chrome.storage.local.set({ settings: { browsing: { blockAds: false, blockTrackers: false } } })); await panel.waitForTimeout(800);
  ok('turning both toggles off disables the ruleset', !(await sw.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets())).includes('ads'));
  // ---- manifest sanity
  const m = await sw.evaluate(() => chrome.runtime.getManifest()); ok('manifest v3, side panel + newtab override + omnibox', m.manifest_version === 3 && m.side_panel && m.chrome_url_overrides.newtab && m.omnibox.keyword === 'ax');
  console.log('ERRORS:', JSON.stringify(errors)); await ctx.close();
})().catch(e => { console.log('FAIL scenario crashed:', e.message); process.exitCode = 1; });
