'use strict';
const { app, Menu, session, dialog, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');

app.setName('AX Browser');
if (process.platform === 'win32') app.setAppUserModelId('com.dzadevs.axbrowser');
if (process.platform === 'linux' && process.getuid && process.getuid() === 0) app.commandLine.appendSwitch('no-sandbox');
try { // must be decided before `ready`, so peek at the settings file directly
  const raw = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'), 'utf8'));
  if (raw.browsing && raw.browsing.hardwareAcceleration === false) app.disableHardwareAcceleration();
} catch { /* first run */ }

const sessions = require('./sessions');
sessions.registerScheme();

if (!app.requestSingleInstanceLock()) { app.quit(); }
else {
  const urlsFromArgs = argv => argv.slice(1).filter(a => /^(https?:\/\/|file:\/\/)/i.test(a));

  app.on('second-instance', (_e, argv) => {
    const { AXWindow } = require('./window'); const urls = urlsFromArgs(argv); const w = AXWindow.last();
    if (!w) return AXWindow.create({ urls: urls.length ? urls : null });
    if (w.win.isMinimized()) w.win.restore(); w.win.focus(); urls.forEach(u => w.newTab(u));
  });

  app.on('certificate-error', (e, wc, url, error, cert, cb) => {
    let host = ''; try { host = new URL(url).hostname; } catch { /* ignore */ }
    e.preventDefault(); cb(require('./ctx').allowInsecure.has(host));
  });
  app.on('web-contents-created', (_e, contents) => { contents.on('will-attach-webview', e => e.preventDefault()); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('before-quit', () => {
    const ctx = require('./ctx'); ctx.quitting = true;
    for (const w of ctx.windows) w.saveSession();
    ctx.settings.flush(); ctx.bookmarks.flush(); ctx.history.flush(); ctx.chats.flush(); ctx.sites.flush(); ctx.downloadLog.flush();
    if (ctx.s('browsing.clearOnExit')) { ctx.history.data.length = 0; ctx.history.flush(); try { session.defaultSession.clearStorageData(); session.defaultSession.clearCache(); } catch { /* ignore */ } }
  });
  app.on('activate', () => { const { AXWindow } = require('./window'); if (!require('./ctx').windows.size) AXWindow.create({ restore: true }); });

  app.whenReady().then(async () => {
    const ctx = require('./ctx').init();
    Menu.setApplicationMenu(null);
    app.userAgentFallback = sessions.userAgent();
    sessions.setup(session.defaultSession);
    require('./ipc').register();
    for (const p of ctx.s('extensions') || []) { try { await session.defaultSession.extensions.loadExtension(p, { allowFileAccess: true }); } catch (e) { console.warn('[ext] failed to load', p, e.message); } }

    ctx.updater = require('./updater').createDefault(ctx);
    const { AXWindow } = require('./window'); const urls = urlsFromArgs(process.argv);
    AXWindow.create({ urls: urls.length ? urls : null, restore: true });
    ctx.updater.start();

    setInterval(() => { const m = ctx.s('browsing.sleepMinutes'); if (m > 0) for (const w of ctx.windows) w.sleepIdle(m); }, 60000);
  });
}
