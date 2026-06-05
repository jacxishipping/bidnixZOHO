/**
 * Copart Specific Adapter Script
 * 
 * Injects UI elements to join the auction and handles Copart-specific
 * API/WebSocket payloads.
 */

export const COPART_ADAPTER_SCRIPT = `
(function() {
  if (window.__COPART_ADAPTER_ACTIVE__) return;
  window.__COPART_ADAPTER_ACTIVE__ = true;

  function notifyRN(type, payload) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type, payload }));
    }
  }

  // 1. Viewport / Hide unnecessary UI
  function setupViewport() {
    var meta = document.createElement('meta');
    meta.name = 'viewport';
    meta.content = 'width=device-width, initial-scale=1.0, maximum-scale=3.0, user-scalable=yes';

    var style = document.createElement('style');
    style.textContent = \`
      header, #header, .header-wrapper, [data-uname="header"],
      footer, #footer, .footer-wrapper, [data-uname="footer"],
      .cookie-consent-banner, #cookie-consent, .cookie-banner,
      .smart-banner, .app-banner {
        display: none !important;
      }
      html, body, #root, #app, .auction-app {
        width: 100% !important;
        height: 100% !important;
        overflow-x: hidden !important;
      }
      /* Custom Join Button Style */
      .jxb-join-auction-btn {
        background-color: #0066cc;
        color: white;
        padding: 10px 16px;
        border-radius: 8px;
        font-weight: bold;
        text-align: center;
        margin: 10px;
        display: flex;
        justify-content: center;
        align-items: center;
        cursor: pointer;
        z-index: 9999;
      }
    \`;

    if (document.head) {
      document.head.appendChild(meta);
      document.head.appendChild(style);
    }
  }

  // 2. Inject "Join Auction" button in G2 Auction containers
  function tryInsertJoinButton() {
    // This selector targets Copart's G2 auction lane containers
    const containers = document.querySelectorAll('.auction-lane-container, .widget-container, .lane-widget');
    if (!containers.length) return false;
    
    containers.forEach((container) => {
      if (container.querySelector('.jxb-join-auction-btn')) return;
      
      const button = document.createElement('div');
      button.className = 'jxb-join-auction-btn';
      button.innerHTML = \`<span>Join Auction via App</span>\`;
      
      button.addEventListener('click', function() {
        // Try to extract auction ID and lane from the container's attributes or DOM
        // e.g. data-auction-id="12345" data-lane="A"
        const auctionId = container.getAttribute('data-auction-id') || 'UNKNOWN_AUCTION';
        const lane = container.getAttribute('data-lane') || 'UNKNOWN_LANE';
        
        notifyRN('JOIN_AUCTION_CLICK', { auctionId, lane });
      });
      
      container.prepend(button);
    });
  }

  // Set up observers
  function initCopartAdapter() {
    setupViewport();
    
    // Clear cookie popup / consent
    document.cookie = "OptanonAlertBoxClosed=true; path=/;";

    const observer = new MutationObserver(() => {
      tryInsertJoinButton();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    
    notifyRN('COPART_ADAPTER_READY', {});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCopartAdapter);
  } else {
    initCopartAdapter();
  }

})();
true;
`;
