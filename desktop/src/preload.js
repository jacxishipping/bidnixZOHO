'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jxbiddingDesktop', {
  getMetadata: () => ipcRenderer.invoke('app:get-metadata'),
  reload: () => ipcRenderer.invoke('app:reload'),
  openAuctionWindow: (url, cookieHeader) => {
    try {
      const parsed = new URL(url);
      console.info('[desktop-bridge] openAuctionWindow request', {
        host: parsed.host,
        path: parsed.pathname,
        hasCookieHeader: Boolean(cookieHeader),
      });
    } catch {
      console.info('[desktop-bridge] openAuctionWindow request', {
        hasCookieHeader: Boolean(cookieHeader),
      });
    }

    return ipcRenderer.invoke('app:open-auction-window', { targetUrl: url, cookieHeader });
  },
  checkForUpdates: () => ipcRenderer.invoke('app:check-for-updates'),
  installUpdate: () => ipcRenderer.invoke('app:install-update'),
  showNotification: (title, body) => ipcRenderer.invoke('app:show-notification', { title, body }),
  onUpdateDownloaded: (callback) => {
    ipcRenderer.on('app:update-downloaded', (_event, info) => callback(info));
    return () => ipcRenderer.removeAllListeners('app:update-downloaded');
  },
});
