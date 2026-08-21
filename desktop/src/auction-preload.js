'use strict';

const { ipcRenderer } = require('electron');

const EARLY_COPART_STYLE_ID = 'jxb-copart-early-focus-style';
const EARLY_COPART_STYLE_TEXT = [
  'html, body { width: 100% !important; min-height: 100% !important; overflow-x: hidden !important; }',
  'header, #header, .header-wrapper, [data-uname="header"],',
  'footer, #footer, .footer-wrapper, [data-uname="footer"],',
  '.cookie-consent-banner, #cookie-consent, .cookie-banner,',
  '.smart-banner, .app-banner, .global-header, .global-footer,',
  '.site-header, .site-footer, .navbar, .top-nav, .subnav, .main-nav,',
  '.breadcrumb, .breadcrumbs { display: none !important; }',
].join('\n');

function injectEarlyCopartStyle() {
  if (!document.documentElement || document.getElementById(EARLY_COPART_STYLE_ID)) {
    return;
  }

  const style = document.createElement('style');
  style.id = EARLY_COPART_STYLE_ID;
  style.textContent = EARLY_COPART_STYLE_TEXT;
  (document.head || document.documentElement).appendChild(style);
}

injectEarlyCopartStyle();

if (!document.getElementById(EARLY_COPART_STYLE_ID)) {
  window.addEventListener('DOMContentLoaded', injectEarlyCopartStyle, { once: true });
}

window.addEventListener('message', (event) => {
  if (event.source !== window || event.origin !== window.location.origin) {
    return;
  }

  if (typeof event.data === 'string' && event.data.startsWith('JOINAUCTION__')) {
    ipcRenderer.send('auction:join-request', event.data);
  }

  if (typeof event.data === 'string' && event.data.startsWith('BIDCONFIRMED__')) {
    try {
      ipcRenderer.send(
        'auction:bid-confirmed',
        JSON.parse(event.data.slice('BIDCONFIRMED__'.length)),
      );
    } catch {
      // Ignore malformed confirmation messages from the remote page.
    }
  }
});
