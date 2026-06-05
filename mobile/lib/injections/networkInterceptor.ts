/**
 * Core Network Interceptor Injection Script
 * 
 * This script is injected into the WebView via injectedJavaScriptBeforeContentLoaded.
 * It monkey-patches fetch, XMLHttpRequest, and WebSocket to allow React Native 
 * to intercept, block, modify, or allow network traffic natively.
 */

export const NETWORK_INTERCEPTOR_SCRIPT = `
(function() {
  if (window.__BM_INTERCEPTOR_ACTIVE__) return;
  window.__BM_INTERCEPTOR_ACTIVE__ = true;

  const originalFetch = window.fetch;
  const originalXHR = window.XMLHttpRequest;
  const OriginalWebSocket = window.WebSocket;

  // Safe wrapper to send messages to React Native
  function notifyRN(type, payload) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type, payload }));
    }
  }

  // ============== FETCH INTERCEPTOR ==============
  window.fetch = async function(...args) {
    const url = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) ? args[0].url : '';
    
    // Check if this request has the bypass header
    const init = args[1] || {};
    if (init.headers && init.headers['X-BidManager-Fetcher']) {
      delete init.headers['X-BidManager-Fetcher'];
      return originalFetch.apply(this, args);
    }

    notifyRN('NETWORK_FETCH_INTERCEPTED', { url, method: init.method || 'GET' });

    // Allow sync pass-through for now, but a full implementation would 
    // pause here, ask React Native what to do via a deferred Promise mechanism,
    // and then resolve.
    return originalFetch.apply(this, args).then(response => {
      // Intercept response
      notifyRN('NETWORK_FETCH_RESPONSE', { url, status: response.status });
      return response;
    });
  };

  // ============== XHR INTERCEPTOR ==============
  window.XMLHttpRequest = function() {
    const xhr = new originalXHR();
    const originalOpen = xhr.open;
    const originalSend = xhr.send;
    let requestUrl = '';
    let requestMethod = '';

    xhr.open = function(method, url, ...rest) {
      requestMethod = method;
      requestUrl = url;
      return originalOpen.call(xhr, method, url, ...rest);
    };

    xhr.send = function(body) {
      notifyRN('NETWORK_XHR_INTERCEPTED', { url: requestUrl, method: requestMethod, body });
      return originalSend.call(xhr, body);
    };

    return xhr;
  };

  // ============== WEBSOCKET INTERCEPTOR ==============
  window.WebSocket = function(...args) {
    const url = args[0];
    const ws = new OriginalWebSocket(...args);
    
    const originalSend = ws.send;
    const originalAddEventListener = ws.addEventListener;
    
    notifyRN('WEBSOCKET_CREATED', { url });

    ws.send = function(data) {
      notifyRN('WEBSOCKET_SEND', { url, data: typeof data === 'string' ? data : 'binary_data' });
      return originalSend.call(ws, data);
    };

    ws.addEventListener = function(type, handler, ...rest) {
      if (type === 'message') {
        const wrapHandler = function(event) {
          let shouldBlock = false;
          let eventData = event.data;

          try {
            // Very basic parse assuming text/json
            if (typeof eventData === 'string') {
              // Block specific events like LeaveAuctionEvent to prevent kick
              if (eventData.includes('LeaveAuctionEvent') || eventData.includes('LeaveVCBEvent')) {
                shouldBlock = true;
                notifyRN('WEBSOCKET_BLOCKED', { url, event: 'LeaveAuctionEvent' });
              }
              
              if (!shouldBlock) {
                notifyRN('WEBSOCKET_RECEIVE', { url, data: eventData });
              }
            }
          } catch(e) {}

          if (!shouldBlock) {
            return handler.call(this, event);
          }
        };
        return originalAddEventListener.call(ws, type, wrapHandler, ...rest);
      }
      return originalAddEventListener.call(ws, type, handler, ...rest);
    };

    // To intercept properties like .onmessage if set directly
    Object.defineProperty(ws, 'onmessage', {
      set: function(handler) {
        this.addEventListener('message', handler);
      }
    });

    return ws;
  };

  notifyRN('INTERCEPTOR_READY', {});
})();
true;
`;
