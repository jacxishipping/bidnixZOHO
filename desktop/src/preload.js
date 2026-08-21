'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jxbiddingDesktop', {
  getMetadata: () => ipcRenderer.invoke('app:get-metadata'),
  reload: () => ipcRenderer.invoke('app:reload'),
  openAuctionWindow: (url, cookieHeader, options) => {
    const focusAuctionLayout = Boolean(options && options.focusAuctionLayout);
    const cookies = Array.isArray(options?.cookies) ? options.cookies : [];
    const navigateAfterLoadUrl =
      typeof options?.navigateAfterLoadUrl === 'string' ? options.navigateAfterLoadUrl : undefined;

    try {
      const parsed = new URL(url);
      console.info('[desktop-bridge] openAuctionWindow request', {
        host: parsed.host,
        path: parsed.pathname,
        hasCookieHeader: Boolean(cookieHeader),
        focusAuctionLayout,
      });
    } catch {
      console.info('[desktop-bridge] openAuctionWindow request', {
        hasCookieHeader: Boolean(cookieHeader),
        focusAuctionLayout,
      });
    }

    return ipcRenderer.invoke('app:open-auction-window', {
      targetUrl: url,
      cookieHeader,
      focusAuctionLayout,
      cookies,
      navigateAfterLoadUrl,
    });
  },
  checkForUpdates: () => ipcRenderer.invoke('app:check-for-updates'),
  installUpdate: () => ipcRenderer.invoke('app:install-update'),
  showNotification: (title, body) => ipcRenderer.invoke('app:show-notification', { title, body }),
  onAuctionBidConfirmed: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('auction:bid-confirmed', listener);
    return () => ipcRenderer.removeListener('auction:bid-confirmed', listener);
  },
  onUpdateDownloaded: (callback) => {
    ipcRenderer.on('app:update-downloaded', (_event, info) => callback(info));
    return () => ipcRenderer.removeAllListeners('app:update-downloaded');
  },
});
