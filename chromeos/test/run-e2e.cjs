// End-to-end tests in real Chromium with the extension loaded. Needs: npm i -D playwright && npx playwright install chromium
// (a display is required — on a server use: xvfb-run -a node chromeos/test/run-e2e.cjs)
const { spawn } = require('child_process'); const path = require('path');
const fixtures = spawn(process.execPath, [path.join(__dirname, 'fixtures.cjs')], { stdio: 'ignore' });
const run = f => new Promise(res => spawn(process.execPath, [path.join(__dirname, f)], { stdio: 'inherit' }).on('exit', c => res(c)));
(async () => { await new Promise(r => setTimeout(r, 800)); let bad = 0; for (const f of ['e2e-agent.cjs', 'e2e-pages.cjs']) { console.log('\n== ' + f); bad += (await run(f)) ? 1 : 0; } fixtures.kill(); process.exit(bad ? 1 : 0); })();
