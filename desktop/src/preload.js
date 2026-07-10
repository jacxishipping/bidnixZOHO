'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jxbiddingDesktop', {
  getMetadata: () => ipcRenderer.invoke('app:get-metadata'),
  reload: () => ipcRenderer.invoke('app:reload'),
  openAuctionWindow: (url, cookieHeader) =>
    ipcRenderer.invoke('app:open-auction-window', { targetUrl: url, cookieHeader }),
  checkForUpdates: () => ipcRenderer.invoke('app:check-for-updates'),
  installUpdate: () => ipcRenderer.invoke('app:install-update'),
  showNotification: (title, body) => ipcRenderer.invoke('app:show-notification', { title, body }),
  onUpdateDownloaded: (callback) => {
    ipcRenderer.on('app:update-downloaded', (_event, info) => callback(info));
    return () => ipcRenderer.removeAllListeners('app:update-downloaded');
  },
});
