'use strict';

const { ipcRenderer } = require('electron');

window.addEventListener('message', (event) => {
  if (event.source !== window || event.origin !== window.location.origin) {
    return;
  }

  if (typeof event.data === 'string' && event.data.startsWith('JOINAUCTION__')) {
    ipcRenderer.send('auction:join-request', event.data);
  }
});
