'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jxbiddingDesktop', {
  getMetadata: () => ipcRenderer.invoke('app:get-metadata'),
  reload: () => ipcRenderer.invoke('app:reload'),
  openAuctionWindow: (url) => ipcRenderer.invoke('app:open-auction-window', url),
});
