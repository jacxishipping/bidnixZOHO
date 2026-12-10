/**
 * @jest-environment jsdom
 */
import { renderHook } from '@testing-library/react';
import { useWebViewMessage, type WebViewMessageType } from './useWebViewMessage';

const messageEvent = (data: string) =>
  ({ nativeEvent: { data } }) as unknown as Parameters<
    ReturnType<typeof useWebViewMessage>['onMessage']
  >[0];

let consoleLog: jest.SpyInstance;
let consoleWarn: jest.SpyInstance;

beforeEach(() => {
  consoleLog = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  consoleLog.mockRestore();
  consoleWarn.mockRestore();
});

describe('useWebViewMessage', () => {
  it('routes a parsed message to its handler', () => {
    const loginSuccess = jest.fn();
    const { result } = renderHook(() =>
      useWebViewMessage({ LOGIN_SUCCESS: loginSuccess } as Partial<
        Record<WebViewMessageType, (payload: unknown) => void>
      >),
    );

    result.current.onMessage(
      messageEvent(JSON.stringify({ type: 'LOGIN_SUCCESS', payload: { id: 1 } })),
    );

    expect(loginSuccess).toHaveBeenCalledWith({ id: 1 });
  });

  it('ignores message types without a handler', () => {
    const handler = jest.fn();
    const { result } = renderHook(() =>
      useWebViewMessage({ LOGIN_SUCCESS: handler } as Partial<
        Record<WebViewMessageType, (payload: unknown) => void>
      >),
    );

    expect(() =>
      result.current.onMessage(messageEvent(JSON.stringify({ type: 'SPY_READY' }))),
    ).not.toThrow();
    expect(handler).not.toHaveBeenCalled();
  });

  it('works without a handlers object', () => {
    const { result } = renderHook(() => useWebViewMessage());

    result.current.onMessage(messageEvent(JSON.stringify({ type: 'SPY_READY' })));

    expect(consoleLog).toHaveBeenCalledWith('[WEBVIEW MSG]', 'SPY_READY', undefined);
  });

  it.each([
    ['WEBSOCKET_SEND', 'websocket send'],
    ['WEBSOCKET_BLOCKED', 'websocket blocked'],
    ['WEBSOCKET_CLOSED', 'websocket closed'],
    ['WEBSOCKET_ERROR', 'websocket error'],
  ])('logs %s messages', (type) => {
    const { result } = renderHook(() => useWebViewMessage());

    result.current.onMessage(messageEvent(JSON.stringify({ type, payload: { detail: 1 } })));

    expect(consoleLog).toHaveBeenCalled();
  });

  it('logs network request and response summaries', () => {
    const { result } = renderHook(() => useWebViewMessage());

    result.current.onMessage(
      messageEvent(
        JSON.stringify({
          type: 'NETWORK_REQUEST_PENDING',
          payload: { method: 'GET', url: 'https://copart.com/api' },
        }),
      ),
    );
    expect(consoleLog).toHaveBeenCalledWith('[NETWORK REQ]', 'GET', 'https://copart.com/api');

    result.current.onMessage(
      messageEvent(
        JSON.stringify({
          type: 'NETWORK_XHR_RESPONSE',
          payload: { status: 200, url: 'https://copart.com/api' },
        }),
      ),
    );
    expect(consoleLog).toHaveBeenCalledWith('[NETWORK RES]', 200, 'https://copart.com/api');
  });

  it('warns and does not throw on malformed JSON', () => {
    const handler = jest.fn();
    const { result } = renderHook(() =>
      useWebViewMessage({ LOGIN_SUCCESS: handler } as Partial<
        Record<WebViewMessageType, (payload: unknown) => void>
      >),
    );

    result.current.onMessage(messageEvent('not-json'));

    expect(consoleWarn).toHaveBeenCalledWith('Failed to parse WebView message:', 'not-json');
    expect(handler).not.toHaveBeenCalled();
  });

  it('uses the latest handlers after a rerender', () => {
    const first = jest.fn();
    const second = jest.fn();
    const { result, rerender } = renderHook(
      ({
        handlers,
      }: {
        handlers: Partial<Record<WebViewMessageType, (payload: unknown) => void>>;
      }) => useWebViewMessage(handlers),
      { initialProps: { handlers: { BID_CONFIRMED: first } } },
    );

    rerender({ handlers: { BID_CONFIRMED: second } });
    result.current.onMessage(messageEvent(JSON.stringify({ type: 'BID_CONFIRMED' })));

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalled();
  });
});
