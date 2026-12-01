const { launch, ok, SCR } = require('./e2e-base.cjs');
(async () => {
  const { ctx, id, sw, url } = await launch(); const errors = [];
  ctx.on('page', p => { p.on('pageerror', e => errors.push(p.url().split('/').pop() + ': ' + e.message)); });
  // configure: chat → SSE mock (8787); agent → scripted agent mock (8789) via a second provider
  const cfg = await ctx.newPage(); await cfg.goto(url('pages/options.html'));
  await cfg.evaluate(() => chrome.storage.local.set({ secrets: { custom: 'k1', openrouter: 'k2' }, settings: { ai: { active: 'custom', providers: { custom: { baseUrl: 'http://127.0.0.1:8787/v1', model: 'mock-small' }, openrouter: { baseUrl: 'http://127.0.0.1:8789/v1', model: 'mock-agent' } }, agent: { provider: 'openrouter', approval: 'sensitive', vision: 'on' } } } }));
  await cfg.close();
  const site = await ctx.newPage(); await site.goto('http://127.0.0.1:8788/agent'); await site.waitForTimeout(800);
  const siteId = await sw.evaluate(async () => (await chrome.tabs.query({ url: 'http://127.0.0.1:8788/agent' }))[0].id);
  const panel = await ctx.newPage(); await panel.goto(url('pages/sidepanel.html', '?tab=' + siteId)); await panel.waitForTimeout(1200);
  ok('panel shows provider chip for the custom provider', /AI/.test(await panel.locator('#sb-provider').innerText()));
  ok('include-page label names the target tab', /Shopping list/.test(await panel.locator('#inc-label').innerText()), await panel.locator('#inc-label').innerText());
  // ---- chat streaming
  await panel.fill('#prompt', 'Hello there'); await panel.click('#send'); await panel.waitForTimeout(2500);
  const chatTxt = await panel.locator('#msgs').innerText(); ok('chat streams and renders markdown', /Summary/.test(chatTxt) && /point one/.test(chatTxt) && (await panel.locator('.md h2').count()) === 1 && (await panel.locator('.md pre code').count()) === 1);
  ok('chat saved to history', (await panel.evaluate(() => chrome.storage.local.get('chats'))).chats?.length === 1);
  await panel.screenshot({ path: SCR + '/ext-panel-chat.png' });
  // ---- agent: add milk
  await panel.click('#m-agent'); await panel.waitForTimeout(600);
  console.log('agent info:', await panel.locator('#a-info').innerText());
  await panel.fill('#a-task', 'Add Milk to the list'); await panel.click('#a-go');
  const t0 = Date.now(); while (Date.now() - t0 < 40000 && !(await panel.locator('.ag-end').count())) await panel.waitForTimeout(400);
  console.log('AGENT LOG:', (await panel.locator('#a-log').innerText()).replace(/\n+/g, ' | ').slice(-520));
  const dom = await site.evaluate(() => ({ list: [...document.querySelectorAll('#list li')].map(l => l.textContent), title: document.title, banner: !!document.getElementById('__ax_agent'), marks: !!document.getElementById('__ax_marks') }));
  console.log('PAGE:', JSON.stringify(dom));
  ok('typed + chose dropdown + clicked Add', dom.list.length === 1 && dom.list[0] === 'Milk (Large)'); ok('scrolled and clicked the bottom button', dom.title === 'Reached bottom');
  ok('banner and marks cleaned up', !dom.banner && !dom.marks); ok('password field refused', /password/i.test(await panel.locator('#a-log').innerText()));
  const tabs = await sw.evaluate(async () => (await chrome.tabs.query({})).map(t => t.url)); ok('target=_blank link followed into a new tab', tabs.some(u => u.endsWith(':8788/two')), JSON.stringify(tabs.filter(u => u.includes('8788'))));
  await panel.screenshot({ path: SCR + '/ext-panel-agent.png' });
  // ---- agent approvals: deny then allow
  await site.bringToFront(); await site.evaluate(() => { document.getElementById('n').value = 'Eggs'; add(); });
  const runRisky = async (choice) => { await panel.fill('#a-task', 'Delete everything now'); await panel.click('#a-go'); await panel.locator('.ag-ask:not(.done)').waitFor({ timeout: 20000 }); const q = await panel.locator('.ag-ask:not(.done) p').innerText();
    await panel.locator('.ag-ask:not(.done) button', { hasText: new RegExp('^' + choice + '$') }).click(); const t = Date.now(); while (Date.now() - t < 20000 && (await panel.locator('#a-go.stop').count())) await panel.waitForTimeout(300); return q; };
  const q1 = await runRisky('Deny'); ok('risky click asks first', /Delete all/.test(q1), q1); ok('deny: nothing was deleted', (await site.locator('#list li').count()) === 2);
  await runRisky('Allow'); ok('allow: deleted', (await site.locator('#list li').count()) === 0);
  console.log('ERRORS:', JSON.stringify(errors));
  await ctx.close();
})().catch(e => { console.log('FAIL scenario crashed:', e.message); process.exitCode = 1; });
