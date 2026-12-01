const test = require('node:test'); const assert = require('node:assert/strict'); const { EventEmitter } = require('events');
const { Updater, cmpVersion, DEFAULT_REPO } = require('../src/main/updater');

test('cmpVersion orders releases, prereleases and double digits correctly', () => {
  assert.equal(cmpVersion('1.1.0', '1.0.9'), 1); assert.equal(cmpVersion('1.10.0', '1.9.0'), 1); assert.equal(cmpVersion('v2.0.0', '1.99.99'), 1);
  assert.equal(cmpVersion('1.1.0', '1.1.0'), 0); assert.equal(cmpVersion('1.1.0-beta.1', '1.1.0'), -1); assert.equal(cmpVersion('1.1.0-beta.2', '1.1.0-beta.10'), -1);
  assert.equal(cmpVersion('1.1.0-rc.1', '1.1.0-beta.9'), 1); assert.equal(cmpVersion('garbage', '1.0.0'), 0);
});
const jsonRes = (o, status = 200) => new Response(JSON.stringify(o), { status });
const mk = (over = {}) => {
  const opened = []; let last = 0;
  const d = { version: '1.1.0', isPackaged: false, portable: false, getSettings: () => ({ auto: true, download: true, beta: false, repo: '' }), setLastCheck: t => { last = t; },
    fetch: async () => jsonRes({ tag_name: 'v1.2.0', html_url: 'https://github.com/o/r/releases/tag/v1.2.0', body: '## What’s new\n- **Faster** `tabs`', prerelease: false, draft: false }), openExternal: async u => opened.push(u), now: () => 1234, ...over };
  return { u: new Updater(d), opened, last: () => last, d };
};

test('manual mode: newer release → available with link; opens GitHub on download', async () => {
  const { u, opened, last } = mk(); const states = []; u.on('state', s => states.push(s.status));
  const s = await u.check();
  assert.equal(s.status, 'available'); assert.equal(s.version, '1.2.0'); assert.equal(s.mode, 'manual'); assert.equal(s.notes, 'What’s new\n• Faster tabs'); assert.equal(last(), 1234); assert.deepEqual(states.slice(0, 2), ['checking', 'available']);
  await u.download(); assert.deepEqual(opened, ['https://github.com/o/r/releases/tag/v1.2.0']); assert.equal(u.install(), false);
});
test('manual mode: same or older release → current; uses the default repo unless overridden', async () => {
  let url = ''; const { u } = mk({ fetch: async x => { url = x; return jsonRes({ tag_name: 'v1.1.0', html_url: 'x' }); } });
  assert.equal((await u.check()).status, 'current'); assert.match(url, new RegExp('repos/' + DEFAULT_REPO + '/releases/latest'));
  const o = mk({ getSettings: () => ({ repo: 'me/fork' }), fetch: async x => { url = x; return jsonRes({ tag_name: 'v0.9.0' }); } }); await o.u.check(); assert.match(url, /repos\/me\/fork\//);
});
test('beta channel considers prereleases, ignores drafts and picks the highest', async () => {
  const { u } = mk({ getSettings: () => ({ beta: true }), fetch: async () => jsonRes([{ tag_name: 'v1.3.0-beta.1', prerelease: true, html_url: 'b' }, { tag_name: 'v1.4.0', draft: true, html_url: 'd' }, { tag_name: 'v1.2.0', html_url: 's' }]) });
  const s = await u.check(); assert.equal(s.version, '1.3.0-beta.1');
});
test('errors are friendly: no release yet, offline, rate-limited; silent checks stay quiet', async () => {
  let r = await mk({ fetch: async () => jsonRes({}, 404) }).u.check(); assert.equal(r.status, 'error'); assert.match(r.error, /No release has been published/);
  r = await mk({ fetch: async () => { throw new Error('getaddrinfo ENOTFOUND api.github.com'); } }).u.check(); assert.match(r.error, /reach GitHub/);
  r = await mk({ fetch: async () => jsonRes({}, 403) }).u.check(); assert.match(r.error, /rate-limiting/);
  r = await mk({ fetch: async () => { throw new Error('ENOTFOUND'); } }).u.check({ silent: true }); assert.notEqual(r.status, 'error'); assert.equal(r.error, '');
});
test('a second check while one runs is ignored', async () => { let calls = 0; const { u } = mk({ fetch: async () => { calls++; await new Promise(r => setTimeout(r, 30)); return jsonRes({ tag_name: 'v1.1.0' }); } }); await Promise.all([u.check(), u.check(), u.check()]); assert.equal(calls, 1); });

class FakeAU extends EventEmitter { constructor() { super(); this.calls = []; } setFeedURL(f) { this.feed = f; } async checkForUpdates() { this.calls.push('check'); this.emit('checking-for-update'); this.emit('update-available', { version: '1.2.0', releaseNotes: '<p>Fixes &amp; features</p>' }); }
  async downloadUpdate() { this.calls.push('download'); this.emit('download-progress', { percent: 42.4 }); this.emit('update-downloaded', { version: '1.2.0' }); } quitAndInstall(a, b) { this.calls.push(['install', a, b]); } }
test('native mode: feed URL from repo, progress → ready → quitAndInstall (after saving state)', async () => {
  const au = new FakeAU(); let saved = false; const { u } = mk({ isPackaged: true, autoUpdater: au, getSettings: () => ({ download: false, beta: false, repo: 'o/r' }), beforeInstall: () => { saved = true; } });
  assert.equal(u.state().mode, 'native'); let s = await u.check(); assert.deepEqual(au.feed, { provider: 'github', owner: 'o', repo: 'r' }); assert.equal(au.autoDownload, false); assert.equal(au.autoInstallOnAppQuit, true);
  assert.equal(s.status, 'available'); assert.equal(s.version, '1.2.0'); assert.equal(s.notes, 'Fixes & features');
  const seen = []; u.on('state', x => seen.push(x.status + ':' + x.percent)); s = await u.download(); assert.equal(s.status, 'ready'); assert.ok(seen.includes('downloading:42'));
  assert.equal(u.install(), true); assert.equal(saved, true); assert.deepEqual(au.calls.at(-1), ['install', false, true]);
});
test('native mode: update-not-available and updater errors surface', async () => {
  const au = new FakeAU(); au.checkForUpdates = async () => { au.emit('checking-for-update'); au.emit('update-not-available', {}); }; const { u } = mk({ isPackaged: true, autoUpdater: au });
  assert.equal((await u.check()).status, 'current');
  const au2 = new FakeAU(); au2.checkForUpdates = async () => { throw new Error('HttpError: 404 Not Found'); }; assert.match((await mk({ isPackaged: true, autoUpdater: au2 }).u.check()).error, /No release/);
});
test('portable builds fall back to manual mode even when packaged', () => assert.equal(mk({ isPackaged: true, portable: true, autoUpdater: new FakeAU() }).u.state().mode, 'manual'));

test('native mode: an inactive updater (checkForUpdates → null) is reported, not mistaken for "up to date"', async () => {
  const au = new FakeAU(); au.checkForUpdates = async () => null; const r = await mk({ isPackaged: true, autoUpdater: au }).u.check();
  assert.equal(r.status, 'error'); assert.match(r.error, /aren’t available for this kind of install/);
});
