const test = require('node:test'); const assert = require('node:assert/strict');
const { classify, install } = require('../src/main/blocker');

test('classify matches hosts and their subdomains only', () => {
  assert.equal(classify('doubleclick.net'), 'ad'); assert.equal(classify('stats.g.doubleclick.net'), 'ad');
  assert.equal(classify('www.google-analytics.com'), 'tracker'); assert.equal(classify('example.com'), ''); assert.equal(classify('notdoubleclick.net'), '');
});
function fakeSession() { const h = {}; return { h, webRequest: { onBeforeRequest: f => { h.before = f; }, onBeforeSendHeaders: f => { h.headers = f; }, onHeadersReceived: f => { h.recv = f; } } }; }
const call = (fn, d) => new Promise(r => fn(d, r));

test('blocks ad subresources but never the main frame, and counts blocks', async () => {
  const s = fakeSession(); const blocked = []; install(s, () => ({ blockAds: true, blockTrackers: true }), (id, url, k) => blocked.push([id, k]));
  assert.deepEqual(await call(s.h.before, { url: 'https://ads.doubleclick.net/x.js', resourceType: 'script', webContentsId: 7 }), { cancel: true });
  assert.deepEqual(await call(s.h.before, { url: 'https://doubleclick.net/', resourceType: 'mainFrame' }), {});
  assert.deepEqual(await call(s.h.before, { url: 'https://cdn.example.com/a.js', resourceType: 'script' }), {});
  assert.deepEqual(blocked, [[7, 'ad']]);
});
test('toggles are respected live', async () => {
  const cfg = { blockAds: false, blockTrackers: true }; const s = fakeSession(); install(s, () => cfg);
  assert.deepEqual(await call(s.h.before, { url: 'https://doubleclick.net/a.js', resourceType: 'script' }), {});
  assert.deepEqual(await call(s.h.before, { url: 'https://google-analytics.com/a.js', resourceType: 'script' }), { cancel: true });
});
test('HTTPS-only upgrades http main frames except localhost', async () => {
  const s = fakeSession(); install(s, () => ({ httpsOnly: true }));
  assert.deepEqual(await call(s.h.before, { url: 'http://example.com/a?b=1', resourceType: 'mainFrame' }), { redirectURL: 'https://example.com/a?b=1' });
  assert.deepEqual(await call(s.h.before, { url: 'http://localhost:3000/', resourceType: 'mainFrame' }), {});
});
test('DNT/GPC headers and third-party cookie stripping', async () => {
  const s = fakeSession(); install(s, () => ({ dnt: true, blockThirdPartyCookies: true }));
  const r = await call(s.h.headers, { url: 'https://tracker.net/p', referrer: 'https://site.com/', resourceType: 'image', requestHeaders: { Cookie: 'a=1' } });
  assert.equal(r.requestHeaders.DNT, '1'); assert.equal(r.requestHeaders['Sec-GPC'], '1'); assert.equal(r.requestHeaders.Cookie, undefined);
  const same = await call(s.h.headers, { url: 'https://cdn.site.com/p', referrer: 'https://www.site.com/', resourceType: 'image', requestHeaders: { Cookie: 'a=1' } });
  assert.equal(same.requestHeaders.Cookie, 'a=1');
  const h = await call(s.h.recv, { url: 'https://tracker.net/p', referrer: 'https://site.com/', resourceType: 'image', responseHeaders: { 'Set-Cookie': ['x=1'], 'Content-Type': ['image/png'] } });
  assert.equal(h.responseHeaders['Set-Cookie'], undefined); assert.ok(h.responseHeaders['Content-Type']);
});

test('per-site exemption lets ads through for that tab only', async () => {
  const s = fakeSession(); install(s, () => ({ blockAds: true, blockTrackers: true }), null, id => id === 5);
  assert.deepEqual(await call(s.h.before, { url: 'https://doubleclick.net/a.js', resourceType: 'script', webContentsId: 5 }), {});
  assert.deepEqual(await call(s.h.before, { url: 'https://doubleclick.net/a.js', resourceType: 'script', webContentsId: 6 }), { cancel: true });
});
