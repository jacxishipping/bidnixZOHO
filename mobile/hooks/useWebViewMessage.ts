import { useCallback } from 'react';
import { WebViewMessageEvent } from 'react-native-webview';

export type WebViewMessageType =
  | 'INTERCEPTOR_READY'
  | 'NETWORK_REQUEST_PENDING'
  | 'NETWORK_FETCH_INTERCEPTED'
  | 'NETWORK_FETCH_RESPONSE'
  | 'NETWORK_XHR_INTERCEPTED'
  | 'NETWORK_XHR_RESPONSE'
  | 'LOGIN_ATTEMPT_START'
  | 'LOGIN_SUCCESS'
  | 'LOGIN_REDIRECTING'
  | 'WEBSOCKET_CREATED'
  | 'WEBSOCKET_SEND'
  | 'WEBSOCKET_RECEIVE'
  | 'WEBSOCKET_BLOCKED'
  | 'WEBSOCKET_CLOSED'
  | 'WEBSOCKET_ERROR'
  | 'BID_ATTEMPT_BLOCKED'
  | 'BID_CONFIRMED'
  | 'SPY_READY'
  | 'COPART_ADAPTER_READY'
  | 'JOIN_AUCTION_CLICK'
  | 'AUTO_JOIN_DONE'
  | 'COPART_PAGE_DEBUG'
  | 'error_detected';

export interface ParsedWebViewMessage {
  type: WebViewMessageType;
  payload?: any;
}

export function useWebViewMessage(
  handlers?: Partial<Record<WebViewMessageType, (payload: any) => void>>,
) {
  const onMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const data: ParsedWebViewMessage = JSON.parse(event.nativeEvent.data);

        // Log based on type to assist with debugging the proxy
        switch (data.type) {
          case 'WEBSOCKET_RECEIVE':
            // Optionally debug WebSocket traffic
            // console.log('[WS IN]', data.payload);
            break;
          case 'WEBSOCKET_SEND':
            console.log('[WS OUT]', data.payload);
            break;
          case 'WEBSOCKET_BLOCKED':
            console.log('[WS BLOCKED]', data.payload);
            break;
          case 'WEBSOCKET_CLOSED':
          case 'WEBSOCKET_ERROR':
            console.log('[WS STATE]', data.type, data.payload);
            break;
          case 'NETWORK_REQUEST_PENDING':
          case 'NETWORK_FETCH_INTERCEPTED':
          case 'NETWORK_XHR_INTERCEPTED':
            console.log('[NETWORK REQ]', data.payload.method, data.payload.url);
            break;
          case 'NETWORK_FETCH_RESPONSE':
          case 'NETWORK_XHR_RESPONSE':
            console.log('[NETWORK RES]', data.payload.status, data.payload.url);
            break;
          default:
            console.log('[WEBVIEW MSG]', data.type, data.payload);
        }

        // Route to specific handlers if provided
        if (handlers && handlers[data.type]) {
          handlers[data.type]!(data.payload);
        }
      } catch {
        console.warn('Failed to parse WebView message:', event.nativeEvent.data);
      }
    },
    [handlers],
  );

  return { onMessage };
}
