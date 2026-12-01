'use strict';
// Exposes the internal API only to ax:// pages (the browser UI and its settings/new-tab/etc. pages).
const { contextBridge, ipcRenderer, webUtils } = require('electron');

if (location.protocol === 'ax:') {
  contextBridge.exposeInMainWorld('ax', {
    invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
    on: (channel, cb) => { const h = (_e, ...a) => cb(...a); ipcRenderer.on(channel, h); return () => ipcRenderer.removeListener(channel, h); },
    pathFor: file => { try { return webUtils.getPathForFile(file); } catch { return ''; } },
    platform: process.platform
  });
}
