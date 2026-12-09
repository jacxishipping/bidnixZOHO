import { drillDownBase64, parseG2WebSocketMessage } from './websocketParser';

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64');

describe('drillDownBase64', () => {
  it('leaves plain values untouched', () => {
    expect(drillDownBase64('hello')).toBe('hello');
    expect(drillDownBase64(42)).toBe(42);
    expect(drillDownBase64(null)).toBeNull();
    expect(drillDownBase64(true)).toBe(true);
  });

  it('decodes and parses a base64 JSON payload', () => {
    expect(drillDownBase64(encode({ type: 'bid', amount: 1200 }))).toEqual({
      type: 'bid',
      amount: 1200,
    });
  });

  it('decodes nested payloads inside arrays and objects', () => {
    const nested = {
      messages: [encode({ lot: '123', bid: 500 }), 'plain'],
      meta: { inner: encode({ deep: true }) },
    };

    expect(drillDownBase64(nested)).toEqual({
      messages: [{ lot: '123', bid: 500 }, 'plain'],
      meta: { inner: { deep: true } },
    });
  });

  it('returns the decoded text when the payload is not valid JSON', () => {
    const notJson = Buffer.from('{"broken":').toString('base64');
    expect(notJson.startsWith('ey')).toBe(true);
    expect(drillDownBase64(notJson)).toBe('{"broken":');
  });

  it('ignores base64-looking strings that do not start with a JSON marker', () => {
    const encoded = Buffer.from('hello world').toString('base64');
    expect(encoded.startsWith('ey')).toBe(false);
    expect(drillDownBase64(encoded)).toBe(encoded);
  });
});

describe('parseG2WebSocketMessage', () => {
  it('passes through non-JSON input', () => {
    expect(parseG2WebSocketMessage('not json')).toBe('not json');
  });

  it('parses plain JSON', () => {
    expect(parseG2WebSocketMessage('{"type":"timer","seconds":30}')).toEqual({
      type: 'timer',
      seconds: 30,
    });
  });

  it('drills into wrapped base64 payloads', () => {
    const raw = JSON.stringify([['x', encode({ type: 'update', currentBid: 900 })]]);
    expect(parseG2WebSocketMessage(raw)).toEqual([['x', { type: 'update', currentBid: 900 }]]);
  });
});
