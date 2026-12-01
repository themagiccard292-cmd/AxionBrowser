const { chromium } = require('playwright'); const path = require('path'), os = require('os');
let failures = 0; exports.failures = () => failures;
exports.ok = (n, c, x) => { if (!c) failures++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' ' + x : '')); };
exports.SCR = os.tmpdir();
exports.launch = async () => {
  const ext = path.resolve(__dirname, '..');
  const ctx = await chromium.launchPersistentContext(path.join(os.tmpdir(), 'ax-ext-profile-' + Date.now()), { headless: false, viewport: { width: 1280, height: 800 },
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext, '--no-sandbox'] });
  let sw = ctx.serviceWorkers()[0]; if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const id = new URL(sw.url()).host; return { ctx, id, sw, url: (p, q = '') => `chrome-extension://${id}/${p}${q}` };
};
process.on('exit', () => { if (failures) process.exitCode = 1; });
