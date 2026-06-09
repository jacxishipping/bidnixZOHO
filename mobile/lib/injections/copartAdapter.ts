/**
 * Copart Specific Adapter Script
 *
 * Injects UI elements to join the auction and handles Copart-specific
 * API/WebSocket payloads.
 */

import { COPART_WEBVIEW_TARGET_WIDTH } from '@/lib/injections/webviewConstants';

export const COPART_ADAPTER_SCRIPT = `
(function() {
  if (window.__COPART_ADAPTER_ACTIVE__) return;
  window.__COPART_ADAPTER_ACTIVE__ = true;

  function escapeXPathText(value) {
    if (value.indexOf("'") === -1) {
      return "'" + value + "'";
    }

    if (value.indexOf('"') === -1) {
      return '"' + value + '"';
    }

    return "concat('" + value.split("'").join("', \"'\", '") + "')";
  }

  function normalizeText(value) {
    return (value || '').replace(/\s+/g, ' ').trim();
  }

  function getText(selectors, root) {
    var host = root || document;
    for (var index = 0; index < selectors.length; index += 1) {
      var node = host.querySelector(selectors[index]);
      var text = normalizeText(node && (node.textContent || node.innerText || ''));
      if (text) {
        return text;
      }
    }

    return '';
  }

  function getLaneMetadata(container) {
    return {
      auctionId: normalizeText(container.getAttribute('data-auction-id') || container.getAttribute('data-sale-id') || ''),
      branchName: getText([
        '.event__name',
        '[data-uname*="branch" i]',
        '[class*="branch" i]',
        '[class*="yard" i]',
        '.location',
        '.branch-name'
      ], container),
      lane: normalizeText(container.getAttribute('data-lane') || getText([
        '[data-bind*="Lane" i]',
        '[data-uname*="lane" i]',
        '[class*="lane" i]',
        '.lane-name'
      ], container)) || 'UNKNOWN_LANE'
    };
  }

  function getAutoJoinTarget() {
    var target = window.__JXB_AUTO_JOIN_TARGET__ || {};
    return {
      enabled: !!target.enabled,
      yardNumber: normalizeText(target.yardNumber || ''),
      lane: normalizeText(target.lane || '')
    };
  }

  function containerMatchesTarget(container, target) {
    if (!target.enabled) {
      return false;
    }

    var metadata = getLaneMetadata(container);
    var haystack = normalizeText([
      metadata.branchName,
      metadata.lane,
      container.getAttribute('data-auction-id') || '',
      container.textContent || ''
    ].join(' ')).toLowerCase();

    if (target.lane && haystack.indexOf(target.lane.toLowerCase()) === -1) {
      return false;
    }

    if (target.yardNumber && haystack.indexOf(target.yardNumber.toLowerCase()) === -1) {
      return false;
    }

    return !!findNativeJoinButton(container, metadata);
  }

  function findNativeJoinButton(container, metadata) {
    var localButton =
      container.querySelector('.js-add-item') ||
      container.querySelector('button[data-uname*="join" i]') ||
      container.querySelector('button[class*="join" i]') ||
      container.querySelector('[role="button"][data-uname*="join" i]') ||
      container.querySelector('a[href*="join" i]');

    if (localButton) {
      return localButton;
    }

    if (metadata.branchName && metadata.lane) {
      var xpath = "//div[contains(@class, 'list-view__row')]" +
        "[.//span[contains(@class, 'event__name') and normalize-space()=" + escapeXPathText(metadata.branchName) + "]]" +
        "[.//*[contains(@data-bind, 'Lane') or contains(@data-uname, 'lane') or contains(@class, 'lane')]" +
        "[normalize-space()=" + escapeXPathText(metadata.lane) + "]]";
      var match = document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
      if (match) {
        return match.querySelector('.js-add-item') ||
          match.querySelector('button[data-uname*="join" i]') ||
          match.querySelector('button[class*="join" i]') ||
          match.querySelector('[role="button"][data-uname*="join" i]') ||
          match.querySelector('a[href*="join" i]');
      }
    }

    return null;
  }

  function triggerNativeJoin(container, metadata) {
    if (!container) return false;

    var nativeTarget = findNativeJoinButton(container, metadata) || container.querySelector('a[href]') || container;

    ['pointerdown', 'mousedown', 'mouseup', 'click'].forEach(function(type) {
      nativeTarget.dispatchEvent(
        new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          view: window,
        })
      );
    });

    if (typeof nativeTarget.click === 'function') {
      nativeTarget.click();
    }

    return true;
  }

  function attemptAutoJoin() {
    var target = getAutoJoinTarget();
    if (!target.enabled || window.__JXB_AUTO_JOIN_DONE__) {
      return false;
    }

    var containers = Array.prototype.slice.call(
      document.querySelectorAll('.list-view__row, .auction-lane-container, .widget-container, .lane-widget')
    );
    var matchedContainer = containers.find(function(container) {
      return containerMatchesTarget(container, target);
    });

    if (!matchedContainer) {
      return false;
    }

    var metadata = getLaneMetadata(matchedContainer);
    window.__JXB_TRIGGER_JOIN__ = function() {
      var joined = triggerNativeJoin(matchedContainer, metadata);
      if (joined) {
        window.__JXB_AUTO_JOIN_DONE__ = true;
        notifyRN('AUTO_JOIN_DONE', {
          auctionId: metadata.auctionId || 'UNKNOWN_AUCTION',
          lane: metadata.lane || target.lane || 'UNKNOWN_LANE',
          branchName: metadata.branchName || target.yardNumber || '',
          autoJoined: true
        });
      }
      return joined;
    };

    notifyRN('JOIN_AUCTION_CLICK', {
      auctionId: metadata.auctionId || 'UNKNOWN_AUCTION',
      lane: metadata.lane || target.lane || 'UNKNOWN_LANE',
      branchName: metadata.branchName || target.yardNumber || '',
      autoJoined: true
    });

    return true;
  }

  function notifyRN(type, payload) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type, payload }));
    }
  }

  // 1. Viewport / Hide unnecessary UI
  // Run this IMMEDIATELY to catch any Copart JS running during parse
  function defineDimension(target, property) {
    try {
      Object.defineProperty(target, property, {
        configurable: true,
        get: function() {
          return ${COPART_WEBVIEW_TARGET_WIDTH};
        }
      });
    } catch (error) {}
  }

  defineDimension(window, 'innerWidth');
  defineDimension(window, 'outerWidth');
  defineDimension(screen, 'width');
  defineDimension(screen, 'availWidth');
  if (document.documentElement) {
    defineDimension(document.documentElement, 'clientWidth');
  }

  var originalMatchMedia = window.matchMedia ? window.matchMedia.bind(window) : null;
  window.matchMedia = function(query) {
    var minMatch = /min-width\s*:\s*(\d+)px/i.exec(query || '');
    var maxMatch = /max-width\s*:\s*(\d+)px/i.exec(query || '');
    var matches = true;

    if (minMatch) {
      matches = matches && ${COPART_WEBVIEW_TARGET_WIDTH} >= Number(minMatch[1]);
    }

    if (maxMatch) {
      matches = matches && ${COPART_WEBVIEW_TARGET_WIDTH} <= Number(maxMatch[1]);
    }

    if (!minMatch && !maxMatch && originalMatchMedia) {
      return originalMatchMedia(query);
    }

    return {
      matches: matches,
      media: query,
      onchange: null,
      addListener: function() {},
      removeListener: function() {},
      addEventListener: function() {},
      removeEventListener: function() {},
      dispatchEvent: function() {
        return false;
      }
    };
  };

  function setupViewportDOM() {
    var meta = document.querySelector('meta[name="viewport"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'viewport';
      if (document.head) {
        document.head.appendChild(meta);
      }
    }
    meta.content = 'width=${COPART_WEBVIEW_TARGET_WIDTH}, initial-scale=1.0, user-scalable=no';

    var originalOpen = window.open;
    window.open = function(targetUrl) {
      if (!targetUrl || targetUrl === 'about:blank' || targetUrl.indexOf('about:srcdoc') === 0) {
        return window;
      }

      window.location.assign(targetUrl);
      return window;
    };

    var style = document.createElement('style');
    style.textContent = [
      'header, #header, .header-wrapper, [data-uname="header"],',
      'footer, #footer, .footer-wrapper, [data-uname="footer"],',
      '.cookie-consent-banner, #cookie-consent, .cookie-banner,',
      '.smart-banner, .app-banner, .back-to-top, .image-gallery,',
      '.vehicle-gallery, .vehicle-image-gallery, .lot-details, .lot-information,',
      '.search-header, .global-nav, .top-nav, .bottom-nav, .breadcrumbs,',
      '.g2-header, .g2-footer, .auction-wrapper-header, .lane-header-top {',
      '  display: none !important;',
      '}',
      'html, body, #root, #app, .auction-app {',
      '  width: ${COPART_WEBVIEW_TARGET_WIDTH}px !important;',
      '  max-width: 100% !important;',
      '  margin: 0 auto !important;',
      '  height: 100% !important;',
      '  overflow-x: hidden !important;',
      '  background: #0b1020 !important;',
      '}',
      '.list-view__row, .auction-lane-container, .widget-container, .lane-widget {',
      '  border-radius: 14px !important;',
      '  overflow: hidden !important;',
      '  margin: 8px 12px !important;',
      '}',
      '/* Bid Status Badges */',
      '[class*="bid-status" i], [class*="live-status" i], .status-indicator {',
      '  border-radius: 8px !important;',
      '  padding: 4px 10px !important;',
      '  font-weight: 800 !important;',
      '  text-transform: uppercase !important;',
      '  font-size: 12px !important;',
      '}',
      '/* Custom Join Button Style */',
      '.jxb-join-auction-btn {',
      '  background: linear-gradient(135deg, #007aff, #19b5ff);',
      '  color: white;',
      '  padding: 12px 16px;',
      '  border-radius: 12px;',
      '  font-weight: bold;',
      '  text-align: center;',
      '  margin: 10px;',
      '  display: flex;',
      '  justify-content: center;',
      '  align-items: center;',
      '  cursor: pointer;',
      '  z-index: 9999;',
      '  box-shadow: 0 10px 24px rgba(0, 122, 255, 0.35);',
      '}'
    ].join('\n');

    if (document.head) {
      if (meta && !meta.parentNode) {
         document.head.appendChild(meta);
      }
      document.head.appendChild(style);
    } else {
      var headObserver = new MutationObserver(function() {
        if (document.head) {
          if (meta && !meta.parentNode) document.head.appendChild(meta);
          document.head.appendChild(style);
          headObserver.disconnect();
        }
      });
      headObserver.observe(document.documentElement, { childList: true });
    }
  }

  // 2. Inject "Join Auction" button in G2 Auction containers
  function tryInsertJoinButton() {
    // This selector targets Copart's G2 auction lane containers
    const containers = document.querySelectorAll('.list-view__row, .auction-lane-container, .widget-container, .lane-widget');
    if (!containers.length) return false;
    
    containers.forEach((container) => {
      if (container.querySelector('.jxb-join-auction-btn')) return;
      var metadata = getLaneMetadata(container);
      var hasNativeJoin = !!findNativeJoinButton(container, metadata);
      if (!hasNativeJoin) return;
      
      const button = document.createElement('div');
      button.className = 'jxb-join-auction-btn';
      button.innerHTML = '<span>Join Auction via App</span>';
      
      button.addEventListener('click', function(event) {
        if (event) {
          event.preventDefault();
          event.stopPropagation();
          if (typeof event.stopImmediatePropagation === 'function') {
            event.stopImmediatePropagation();
          }
        }

        var latestMetadata = getLaneMetadata(container);
        const auctionId = latestMetadata.auctionId || 'UNKNOWN_AUCTION';
        const lane = latestMetadata.lane || 'UNKNOWN_LANE';

        window.__JXB_TRIGGER_JOIN__ = function() {
          return triggerNativeJoin(container, getLaneMetadata(container));
        };
        
        notifyRN('JOIN_AUCTION_CLICK', {
          auctionId: auctionId,
          lane: lane,
          branchName: latestMetadata.branchName || ''
        });
        return false;
      }, true);
      
      container.prepend(button);
    });

    attemptAutoJoin();
  }

  // 3. Inject numeric keyboard mode for bid inputs
  function enhanceBidInputs() {
    var inputs = document.querySelectorAll('input[type="text"][class*="bid" i], input[title*="bid" i], input[placeholder*="bid" i], input[name*="bid" i]');
    for (var i = 0; i < inputs.length; i++) {
      var input = inputs[i];
      if (input.getAttribute('type') !== 'tel') {
        input.setAttribute('type', 'tel');
        input.setAttribute('pattern', '[0-9]*');
        input.setAttribute('inputmode', 'numeric');
      }
    }
  }

  // Set up observers
  function initCopartAdapter() {
    setupViewportDOM();
    window.__JXB_ATTEMPT_AUTO_JOIN__ = attemptAutoJoin;
    
    // Clear cookie popup / consent
    document.cookie = "OptanonAlertBoxClosed=true; path=/;";

    const observer = new MutationObserver(() => {
      tryInsertJoinButton();
      enhanceBidInputs();
    });
    observer.observe(document.body, { childList: true, subtree: true });

    attemptAutoJoin();
    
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
