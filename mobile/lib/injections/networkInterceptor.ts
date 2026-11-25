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

  const originalFetch = window.fetch.bind(window);
  const OriginalXHR = window.XMLHttpRequest;
  const OriginalWebSocket = window.WebSocket;
  const DEFAULT_BLOCKED_WS_EVENTS = ['LeaveAuctionEvent', 'LeaveVCBEvent'];
  const XHR_EVENT_TYPES = ['readystatechange', 'load', 'error', 'abort', 'loadend', 'loadstart', 'progress', 'timeout'];

  if (!(window.__BM_PENDING_REQUESTS__ instanceof Map)) {
    window.__BM_PENDING_REQUESTS__ = new Map();
  }

  if (!Array.isArray(window.__BM_BLOCKED_WS_EVENTS__)) {
    window.__BM_BLOCKED_WS_EVENTS__ = DEFAULT_BLOCKED_WS_EVENTS.slice();
  }

  // Safe wrapper to send messages to React Native
  function notifyRN(type, payload) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type, payload }));
    }
  }

  function createRequestId(prefix) {
    return prefix + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  }

  function normalizeBody(body) {
    if (body == null) {
      return null;
    }

    if (typeof body === 'string') {
      return body;
    }

    if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) {
      return body.toString();
    }

    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      var entries = [];
      body.forEach(function(value, key) {
        entries.push(key + '=' + String(value));
      });
      return entries.join('&');
    }

    if (typeof Blob !== 'undefined' && body instanceof Blob) {
      return '[blob]';
    }

    if (typeof ArrayBuffer !== 'undefined' && (body instanceof ArrayBuffer || ArrayBuffer.isView(body))) {
      return '[binary]';
    }

    try {
      return JSON.stringify(body);
    } catch (error) {
      return String(body);
    }
  }

  function extractHeaders(headersSource) {
    var normalized = {};

    if (!headersSource) {
      return normalized;
    }

    try {
      if (headersSource instanceof Headers) {
        headersSource.forEach(function(value, key) {
          normalized[String(key)] = String(value);
        });
        return normalized;
      }
    } catch (error) {
      // Ignore unsupported header containers.
    }

    if (Array.isArray(headersSource)) {
      headersSource.forEach(function(entry) {
        if (!Array.isArray(entry) || entry.length < 2) {
          return;
        }

        normalized[String(entry[0])] = String(entry[1]);
      });
      return normalized;
    }

    if (typeof headersSource === 'object') {
      Object.keys(headersSource).forEach(function(key) {
        normalized[String(key)] = String(headersSource[key]);
      });
    }

    return normalized;
  }

  function hasBypassHeader(headers) {
    return Object.keys(headers || {}).some(function(key) {
      return key.toLowerCase() === 'x-bidmanager-fetcher';
    });
  }

  function stripBypassHeader(headers) {
    if (!headers || typeof headers !== 'object') {
      return;
    }

    Object.keys(headers).forEach(function(key) {
      if (key.toLowerCase() === 'x-bidmanager-fetcher') {
        delete headers[key];
      }
    });
  }

  function parseHeadersString(headerText) {
    var headers = {};
    String(headerText || '').split(/\r?\n/).forEach(function(line) {
      var separatorIndex = line.indexOf(':');
      if (separatorIndex <= 0) {
        return;
      }

      var name = line.slice(0, separatorIndex).trim().toLowerCase();
      var value = line.slice(separatorIndex + 1).trim();
      if (name) {
        headers[name] = value;
      }
    });

    return headers;
  }

  function buildHeadersString(headers) {
    return Object.keys(headers || {}).map(function(key) {
      return key + ': ' + headers[key];
    }).join('\r\n');
  }

  function applyTransform(transform, body, context) {
    if (typeof transform !== 'string' || !transform.trim()) {
      return body;
    }

    try {
      var maybeFunction = window.eval('(' + transform + ')');
      if (typeof maybeFunction === 'function') {
        var directResult = maybeFunction(body, context);
        return directResult == null ? '' : String(directResult);
      }
    } catch (error) {
      // Fall through to expression mode.
    }

    try {
      var expression = transform.indexOf('return') >= 0
        ? transform
        : 'return (' + transform + ');';
      var evaluator = new Function('body', 'context', expression);
      var transformedResult = evaluator(body, context);
      return transformedResult == null ? '' : String(transformedResult);
    } catch (error) {
      notifyRN('error_detected', {
        reason: 'network_transform_error',
        detail: error && error.message ? error.message : String(error),
        transport: context && context.transport ? context.transport : 'unknown',
      });
      return body;
    }
  }

  function createSyntheticResponse(payload, fallbackStatus) {
    var status = payload && typeof payload.status === 'number' ? payload.status : fallbackStatus;
    var body = payload && payload.body != null ? String(payload.body) : '';
    var headers = new Headers(extractHeaders(payload && payload.headers));

    if (body && !headers.has('content-type')) {
      headers.set('content-type', 'text/plain;charset=UTF-8');
    }

    return new Response(body, {
      status: status,
      statusText: payload && payload.statusText ? payload.statusText : (status === 204 ? 'No Content' : 'OK'),
      headers: headers,
    });
  }

  function cloneResponseWithBody(response, body) {
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: new Headers(response.headers),
    });
  }

  function registerPendingRequest(meta, resolver) {
    window.__BM_PENDING_REQUESTS__.set(meta.requestId, {
      resolve: resolver,
    });
    notifyRN('NETWORK_REQUEST_PENDING', meta);
  }

  window.__BM_RESOLVE_REQUEST__ = function(requestId, action, payload) {
    var pending = window.__BM_PENDING_REQUESTS__.get(requestId);
    if (!pending) {
      return false;
    }

    window.__BM_PENDING_REQUESTS__.delete(requestId);
    pending.resolve({
      action: action || 'allow',
      payload: payload || null,
    });
    return true;
  };

  // ============== FETCH & XHR INTERCEPTORS (OPT-IN) ==============
  // Only intercept fetch/XHR when the host explicitly enables HTTP mediation
  // via window.__BM_INTERCEPT_HTTP__ = true. Leaving native fetch/XHR intact
  // preserves the backend proxy's XMLHttpRequest.prototype.open URL rewriter
  // and avoids stalling iOS WKWebView boot requests across the RN bridge.
  if (window.__BM_INTERCEPT_HTTP__ === true) {
  window.fetch = function() {
    var args = Array.prototype.slice.call(arguments);
    var input = args[0];
    var init = args[1] || {};
    var requestHeaders = input && typeof input === 'object' && input.headers ? extractHeaders(input.headers) : {};
    var initHeaders = extractHeaders(init.headers);
    var url = typeof input === 'string' ? input : (input && input.url) ? input.url : '';
    var method = init.method || (input && input.method) || 'GET';
    var body = normalizeBody(init.body);

    if (hasBypassHeader(requestHeaders) || hasBypassHeader(initHeaders)) {
      if (init.headers) {
        stripBypassHeader(init.headers);
      }
      return originalFetch.apply(window, args);
    }

    var requestId = createRequestId('fetch');
    var meta = {
      requestId: requestId,
      url: url,
      method: method,
      body: body,
      transport: 'fetch',
    };

    notifyRN('NETWORK_FETCH_INTERCEPTED', meta);

    return new Promise(function(resolve, reject) {
      registerPendingRequest(meta, function(decision) {
        var action = decision && decision.action ? decision.action : 'allow';
        var payload = decision ? decision.payload : null;

        Promise.resolve().then(async function() {
          if (action === 'block') {
            var blockedResponse = createSyntheticResponse({ status: 204, body: '' }, 204);
            notifyRN('NETWORK_FETCH_RESPONSE', {
              requestId: requestId,
              url: url,
              status: blockedResponse.status,
              blocked: true,
            });
            return blockedResponse;
          }

          if (action === 'replace') {
            var replacedResponse = createSyntheticResponse(payload, payload && typeof payload.status === 'number' ? payload.status : 200);
            notifyRN('NETWORK_FETCH_RESPONSE', {
              requestId: requestId,
              url: url,
              status: replacedResponse.status,
              replaced: true,
            });
            return replacedResponse;
          }

          if (action === 'filter') {
            var filteredOriginalResponse = await originalFetch.apply(window, args);
            var filteredBody = applyTransform(
              payload && payload.transform,
              await filteredOriginalResponse.clone().text(),
              { requestId: requestId, url: url, method: method, transport: 'fetch', status: filteredOriginalResponse.status }
            );
            var filteredResponse = cloneResponseWithBody(filteredOriginalResponse, filteredBody);
            notifyRN('NETWORK_FETCH_RESPONSE', {
              requestId: requestId,
              url: url,
              status: filteredResponse.status,
              filtered: true,
            });
            return filteredResponse;
          }

          var allowedResponse = await originalFetch.apply(window, args);
          notifyRN('NETWORK_FETCH_RESPONSE', {
            requestId: requestId,
            url: url,
            status: allowedResponse.status,
          });
          return allowedResponse;
        }).then(resolve).catch(reject);
      });
    });
  };

  // ============== XHR INTERCEPTOR ==============
  window.XMLHttpRequest = function() {
    var nativeXhr = new OriginalXHR();
    var listeners = {};
    var handlerStore = {};
    var requestId = '';
    var decisionAction = 'allow';
    var decisionPayload = null;
    var responseOverride = null;
    var nativeEventsBound = false;
    var state = {
      method: 'GET',
      url: '',
      body: null,
      requestHeaders: {},
      responseHeaders: '',
      readyState: 0,
      status: 0,
      statusText: '',
      responseText: '',
      response: null,
      responseURL: '',
    };

    function buildSyntheticEvent(type, originalEvent) {
      return {
        type: type,
        target: xhr,
        currentTarget: xhr,
        timeStamp: Date.now(),
        originalEvent: originalEvent || null,
      };
    }

    function dispatch(type, originalEvent) {
      var event = buildSyntheticEvent(type, originalEvent);
      var propertyHandler = handlerStore['on' + type];
      if (typeof propertyHandler === 'function') {
        propertyHandler.call(xhr, event);
      }

      var queue = listeners[type];
      if (queue) {
        queue.slice().forEach(function(listener) {
          listener.call(xhr, event);
        });
      }

      return true;
    }

    function syncNativeState() {
      state.readyState = nativeXhr.readyState;
      state.status = nativeXhr.status;
      state.statusText = nativeXhr.statusText;
      state.responseURL = nativeXhr.responseURL || state.url;

      try {
        state.responseText = nativeXhr.responseText || '';
      } catch (error) {
        state.responseText = '';
      }

      try {
        state.response = nativeXhr.response;
      } catch (error) {
        state.response = state.responseText;
      }

      try {
        state.responseHeaders = nativeXhr.getAllResponseHeaders ? nativeXhr.getAllResponseHeaders() : '';
      } catch (error) {
        state.responseHeaders = '';
      }
    }

    function getResponseText() {
      return responseOverride ? String(responseOverride.body || '') : state.responseText;
    }

    function getResponseValue() {
      if (!responseOverride) {
        return state.response;
      }

      if (xhr.responseType === 'json') {
        try {
          return JSON.parse(getResponseText() || 'null');
        } catch (error) {
          return null;
        }
      }

      return getResponseText();
    }

    function finalizeSyntheticResponse(override, flags) {
      var headers = extractHeaders(override && override.headers);
      responseOverride = {
        status: override && typeof override.status === 'number' ? override.status : 200,
        statusText: override && override.statusText ? override.statusText : 'OK',
        body: override && override.body != null ? String(override.body) : '',
        headers: headers,
        headersString: buildHeadersString(headers),
      };

      state.readyState = 4;
      state.status = responseOverride.status;
      state.statusText = responseOverride.statusText;
      state.responseText = responseOverride.body;
      state.response = responseOverride.body;
      state.responseURL = state.url;
      state.responseHeaders = responseOverride.headersString;

      notifyRN('NETWORK_XHR_RESPONSE', {
        requestId: requestId,
        url: state.url,
        status: state.status,
        blocked: !!(flags && flags.blocked),
        replaced: !!(flags && flags.replaced),
        filtered: !!(flags && flags.filtered),
      });

      dispatch('readystatechange');
      dispatch('load');
      dispatch('loadend');
    }

    function maybeApplyFilterOverride() {
      if (decisionAction !== 'filter' || responseOverride || nativeXhr.readyState !== 4) {
        return;
      }

      syncNativeState();
      responseOverride = {
        status: state.status || 200,
        statusText: state.statusText || 'OK',
        body: applyTransform(
          decisionPayload && decisionPayload.transform,
          state.responseText || '',
          { requestId: requestId, url: state.url, method: state.method, transport: 'xhr', status: state.status }
        ),
        headers: parseHeadersString(state.responseHeaders),
        headersString: state.responseHeaders || '',
      };

      state.responseText = responseOverride.body;
      state.response = responseOverride.body;

      notifyRN('NETWORK_XHR_RESPONSE', {
        requestId: requestId,
        url: state.url,
        status: responseOverride.status,
        filtered: true,
      });
    }

    function bindNativeEvents() {
      if (nativeEventsBound) {
        return;
      }

      nativeEventsBound = true;

      XHR_EVENT_TYPES.forEach(function(type) {
        nativeXhr.addEventListener(type, function(event) {
          syncNativeState();
          maybeApplyFilterOverride();

          if (type === 'load' && decisionAction !== 'filter' && !responseOverride) {
            notifyRN('NETWORK_XHR_RESPONSE', {
              requestId: requestId,
              url: state.url,
              status: state.status,
            });
          }

          dispatch(type, event);
        });
      });
    }

    function resolveHeaders() {
      return responseOverride ? responseOverride.headersString : state.responseHeaders;
    }

    function resolveHeader(name) {
      var normalizedName = String(name || '').toLowerCase();
      if (!normalizedName) {
        return null;
      }

      if (responseOverride) {
        return responseOverride.headers[normalizedName] || responseOverride.headers[name] || null;
      }

      return nativeXhr.getResponseHeader ? nativeXhr.getResponseHeader(name) : null;
    }

    function handleDecision(decision) {
      decisionAction = decision && decision.action ? decision.action : 'allow';
      decisionPayload = decision ? decision.payload : null;

      if (decisionAction === 'block') {
        try {
          nativeXhr.abort();
        } catch (error) {
          // Ignore abort failures.
        }

        finalizeSyntheticResponse({ status: 204, statusText: 'No Content', body: '', headers: {} }, { blocked: true });
        return;
      }

      if (decisionAction === 'replace') {
        finalizeSyntheticResponse({
          status: decisionPayload && typeof decisionPayload.status === 'number' ? decisionPayload.status : 200,
          statusText: decisionPayload && decisionPayload.statusText ? decisionPayload.statusText : 'OK',
          body: decisionPayload && decisionPayload.body != null ? decisionPayload.body : '',
          headers: decisionPayload && decisionPayload.headers ? decisionPayload.headers : {},
        }, { replaced: true });
        return;
      }

      bindNativeEvents();
      nativeXhr.send(state.body);
    }

    var xhr = {
      UNSENT: 0,
      OPENED: 1,
      HEADERS_RECEIVED: 2,
      LOADING: 3,
      DONE: 4,
      upload: nativeXhr.upload,
      open: function(method, url, async, user, password) {
        state.method = method || 'GET';
        state.url = String(url || '');
        state.readyState = 1;
        nativeXhr.open(method, url, async !== false, user, password);
        dispatch('readystatechange');
      },
      send: function(body) {
        state.body = body;
        requestId = createRequestId('xhr');

        var meta = {
          requestId: requestId,
          url: state.url,
          method: state.method,
          body: normalizeBody(body),
          transport: 'xhr',
        };

        notifyRN('NETWORK_XHR_INTERCEPTED', meta);
        registerPendingRequest(meta, handleDecision);
      },
      abort: function() {
        nativeXhr.abort();
        dispatch('abort');
        dispatch('loadend');
      },
      addEventListener: function(type, listener) {
        if (!listeners[type]) {
          listeners[type] = [];
        }

        listeners[type].push(listener);
      },
      removeEventListener: function(type, listener) {
        if (!listeners[type]) {
          return;
        }

        listeners[type] = listeners[type].filter(function(entry) {
          return entry !== listener;
        });
      },
      dispatchEvent: function(event) {
        return dispatch(event && event.type ? event.type : 'readystatechange', event || null);
      },
      setRequestHeader: function(name, value) {
        state.requestHeaders[name] = value;
        nativeXhr.setRequestHeader(name, value);
      },
      getAllResponseHeaders: function() {
        return resolveHeaders();
      },
      getResponseHeader: function(name) {
        return resolveHeader(name);
      },
      overrideMimeType: function(type) {
        if (nativeXhr.overrideMimeType) {
          nativeXhr.overrideMimeType(type);
        }
      },
    };

    Object.defineProperties(xhr, {
      readyState: {
        get: function() {
          return responseOverride ? 4 : state.readyState;
        },
      },
      status: {
        get: function() {
          return responseOverride ? responseOverride.status : state.status;
        },
      },
      statusText: {
        get: function() {
          return responseOverride ? responseOverride.statusText : state.statusText;
        },
      },
      responseText: {
        get: function() {
          return getResponseText();
        },
      },
      response: {
        get: function() {
          return getResponseValue();
        },
      },
      responseURL: {
        get: function() {
          return responseOverride ? state.url : state.responseURL;
        },
      },
      responseType: {
        get: function() {
          return nativeXhr.responseType;
        },
        set: function(value) {
          nativeXhr.responseType = value;
        },
      },
      timeout: {
        get: function() {
          return nativeXhr.timeout;
        },
        set: function(value) {
          nativeXhr.timeout = value;
        },
      },
      withCredentials: {
        get: function() {
          return nativeXhr.withCredentials;
        },
        set: function(value) {
          nativeXhr.withCredentials = value;
        },
      },
    });

    XHR_EVENT_TYPES.forEach(function(type) {
      Object.defineProperty(xhr, 'on' + type, {
        get: function() {
          return handlerStore['on' + type] || null;
        },
        set: function(handler) {
          handlerStore['on' + type] = typeof handler === 'function' ? handler : null;
        },
      });
    });

    return xhr;
  };
  }

  // ============== WEBSOCKET INTERCEPTOR ==============
  var WrappedWebSocket = function(...args) {
    const url = args[0];
    const ws = new OriginalWebSocket(...args);
    
    const originalSend = ws.send;
    const originalAddEventListener = ws.addEventListener;
    const originalRemoveEventListener = ws.removeEventListener;
    var activeOnMessageHandler = null;
    var activeOnMessageWrapper = null;
    
    notifyRN('WEBSOCKET_CREATED', { url });

    originalAddEventListener.call(ws, 'close', function(event) {
      notifyRN('WEBSOCKET_CLOSED', {
        url,
        code: event && typeof event.code === 'number' ? event.code : 0,
        reason: event && event.reason ? event.reason : '',
        wasClean: !!(event && event.wasClean),
      });
    });

    originalAddEventListener.call(ws, 'error', function() {
      notifyRN('WEBSOCKET_ERROR', { url });
    });

    ws.send = function(data) {
      notifyRN('WEBSOCKET_SEND', { url, data: typeof data === 'string' ? data : 'binary_data' });
      return originalSend.call(ws, data);
    };

    function createMessageWrapper(handler) {
      return function(event) {
        let shouldBlock = false;
        let eventData = event.data;
        let blockedEventName = '';

        try {
          if (typeof eventData === 'string') {
            var blockedEvents = Array.isArray(window.__BM_BLOCKED_WS_EVENTS__)
              ? window.__BM_BLOCKED_WS_EVENTS__
              : DEFAULT_BLOCKED_WS_EVENTS;

            blockedEventName = blockedEvents.find(function(eventName) {
              return eventData.indexOf(String(eventName)) >= 0;
            }) || '';

            if (blockedEventName) {
              shouldBlock = true;
              notifyRN('WEBSOCKET_BLOCKED', { url, event: blockedEventName });
            }
            
            if (!shouldBlock) {
              notifyRN('WEBSOCKET_RECEIVE', { url, data: eventData });
            }
          }
        } catch (error) {
          notifyRN('WEBSOCKET_ERROR', {
            url,
            detail: error && error.message ? error.message : String(error),
          });
        }

        if (!shouldBlock) {
          return handler.call(this, event);
        }
      };
    }

    ws.addEventListener = function(type, handler, ...rest) {
      if (type === 'message' && typeof handler === 'function') {
        return originalAddEventListener.call(ws, type, createMessageWrapper(handler), ...rest);
      }
      return originalAddEventListener.call(ws, type, handler, ...rest);
    };

    // To intercept properties like .onmessage if set directly
    Object.defineProperty(ws, 'onmessage', {
      configurable: true,
      get: function() {
        return activeOnMessageHandler;
      },
      set: function(handler) {
        if (activeOnMessageWrapper) {
          originalRemoveEventListener.call(ws, 'message', activeOnMessageWrapper);
          activeOnMessageWrapper = null;
        }
        activeOnMessageHandler = typeof handler === 'function' ? handler : null;
        if (activeOnMessageHandler) {
          activeOnMessageWrapper = createMessageWrapper(activeOnMessageHandler);
          originalAddEventListener.call(ws, 'message', activeOnMessageWrapper);
        }
      },
    });

    return ws;
  };
  WrappedWebSocket.prototype = OriginalWebSocket.prototype;
  WrappedWebSocket.CONNECTING = OriginalWebSocket.CONNECTING;
  WrappedWebSocket.OPEN = OriginalWebSocket.OPEN;
  WrappedWebSocket.CLOSING = OriginalWebSocket.CLOSING;
  WrappedWebSocket.CLOSED = OriginalWebSocket.CLOSED;
  window.WebSocket = WrappedWebSocket;

  notifyRN('INTERCEPTOR_READY', {});
})();
true;
`;
