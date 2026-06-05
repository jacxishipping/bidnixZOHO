import { useCallback } from 'react';
import { WebViewMessageEvent } from 'react-native-webview';

export type WebViewMessageType = 
  | 'INTERCEPTOR_READY'
  | 'NETWORK_FETCH_INTERCEPTED'
  | 'NETWORK_FETCH_RESPONSE'
  | 'NETWORK_XHR_INTERCEPTED'
  | 'WEBSOCKET_CREATED'
  | 'WEBSOCKET_SEND'
  | 'WEBSOCKET_RECEIVE'
  | 'WEBSOCKET_BLOCKED'
  | 'SPY_READY'
  | 'COPART_ADAPTER_READY'
  | 'JOIN_AUCTION_CLICK'
  | 'error_detected';

export interface ParsedWebViewMessage {
  type: WebViewMessageType;
  payload?: any;
}

export function useWebViewMessage(
  handlers?: Partial<Record<WebViewMessageType, (payload: any) => void>>
) {
  const onMessage = useCallback((event: WebViewMessageEvent) => {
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
        case 'NETWORK_FETCH_INTERCEPTED':
        case 'NETWORK_XHR_INTERCEPTED':
          console.log('[NETWORK REQ]', data.payload.method, data.payload.url);
          break;
        default:
          console.log('[WEBVIEW MSG]', data.type, data.payload);
      }

      // Route to specific handlers if provided
      if (handlers && handlers[data.type]) {
        handlers[data.type]!(data.payload);
      }

    } catch (e) {
      console.warn('Failed to parse WebView message:', event.nativeEvent.data);
    }
  }, [handlers]);

  return { onMessage };
}
