'use strict';
const { app, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const ctx = require('./ctx');
const { uniqueName } = require('./util');

const active = new Map(); let seq = 0, timer = null;

function all() {
  const live = [...active.values()].map(a => a.entry);
  return [...live, ...ctx.downloadLog.data.slice().reverse().filter(l => !active.has(l.id))];
}
function notify() {
  if (timer) return;
  timer = setTimeout(() => { timer = null; ctx.broadcast('downloads:update', { items: all(), active: active.size }); }, 250);
}

function track(ses, isPrivate) {
  ses.on('will-download', (_e, item, wc) => {
    const { AXWindow } = require('./window'); const w = wc && !wc.isDestroyed() ? AXWindow.fromWebContents(wc) : null;
    const id = 'd' + Date.now().toString(36) + (++seq);
    const entry = { id, name: item.getFilename(), url: item.getURL(), path: '', total: item.getTotalBytes(), received: 0, state: 'progressing', paused: false, ts: Date.now(), private: !!isPrivate };
    if (!ctx.s('browsing.askDownload')) {
      const dir = ctx.s('browsing.downloadDir') || app.getPath('downloads');
      try { fs.mkdirSync(dir, { recursive: true }); } catch { /* ignore */ }
      entry.path = path.join(dir, uniqueName(dir, entry.name, fs.existsSync)); item.setSavePath(entry.path);
    }
    active.set(id, { item, entry });
    item.on('updated', (_ev, state) => {
      entry.received = item.getReceivedBytes(); entry.total = item.getTotalBytes(); entry.paused = item.isPaused();
      entry.state = state === 'interrupted' ? 'interrupted' : 'progressing'; if (!entry.path) entry.path = item.getSavePath(); notify();
    });
    item.once('done', (_ev, state) => {
      entry.state = state; entry.path = item.getSavePath() || entry.path; entry.received = item.getReceivedBytes(); entry.name = path.basename(entry.path || entry.name);
      active.delete(id);
      if (!isPrivate && state !== 'cancelled') { ctx.downloadLog.data.push(entry); if (ctx.downloadLog.data.length > 300) ctx.downloadLog.data.shift(); ctx.downloadLog.save(); }
      if (w && state === 'completed') w.toast('Downloaded ' + entry.name);
      if (w && state === 'interrupted') w.toast('Download failed: ' + entry.name);
      ctx.broadcast('downloads:update', { items: all(), active: active.size });
    });
    ctx.broadcast('downloads:update', { items: all(), active: active.size });
  });
}

function act(id, action) {
  const a = active.get(id);
  if (a) {
    if (action === 'pause') a.item.pause(); else if (action === 'resume') a.item.resume(); else if (action === 'cancel') a.item.cancel();
    return;
  }
  const e = ctx.downloadLog.data.find(d => d.id === id); if (!e) return;
  if (action === 'open') shell.openPath(e.path); else if (action === 'show') shell.showItemInFolder(e.path);
  else if (action === 'remove') { ctx.downloadLog.data.splice(ctx.downloadLog.data.indexOf(e), 1); ctx.downloadLog.save(); notify(); }
}
function clearFinished() { ctx.downloadLog.data.length = 0; ctx.downloadLog.save(); notify(); }

module.exports = { track, act, all, clearFinished };
