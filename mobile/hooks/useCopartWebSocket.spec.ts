/**
 * @jest-environment jsdom
 */
import { act, renderHook } from '@testing-library/react';
import { useCopartWebSocket } from './useCopartWebSocket';

jest.mock(
  '../lib/copart/websocketParser',
  () => ({
    parseG2WebSocketMessage: jest.fn(),
  }),
  { virtual: true },
);

const mockParser = jest.requireMock('../lib/copart/websocketParser') as {
  parseG2WebSocketMessage: jest.Mock;
};

const receive = (
  result: { current: ReturnType<typeof useCopartWebSocket> },
  event: unknown,
  url = 'wss://copart',
) => {
  mockParser.parseG2WebSocketMessage.mockReturnValueOnce(event);
  act(() => {
    result.current.handleWebSocketReceive(url, 'raw');
  });
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('useCopartWebSocket', () => {
  it('starts from the initial auction state', () => {
    const { result } = renderHook(() => useCopartWebSocket());

    expect(result.current.auctionState).toEqual({
      currentLot: null,
      currentBid: 0,
      timeRemaining: 0,
      status: 'UNKNOWN',
      myBidStatus: 'NOT_BID',
      myBidAmount: 0,
    });
  });

  it('applies lot status events', () => {
    const { result } = renderHook(() => useCopartWebSocket());

    receive(result, {
      eventName: 'lotStatusEvent',
      lotNumber: '5321',
      currentBid: '1,200',
      status: 'ON_BLOCK',
    });

    expect(result.current.auctionState).toMatchObject({
      currentLot: '5321',
      currentBid: 1200,
      status: 'ON_BLOCK',
    });
  });

  it('reads nested payload roots', () => {
    const { result } = renderHook(() => useCopartWebSocket());

    receive(result, {
      type: 'LOT_STATUS',
      payload: { vehicle: { lotNumber: '999' }, currentBidAmount: 4500 },
    });

    expect(result.current.auctionState).toMatchObject({ currentLot: '999', currentBid: 4500 });
  });

  it('applies timer events', () => {
    const { result } = renderHook(() => useCopartWebSocket());

    receive(result, { eventName: 'TIMER', millisecondsRemaining: 3500 });

    expect(result.current.auctionState.timeRemaining).toBe(3500);
  });

  it('maps bid status to WINNING or OUTBID', () => {
    const { result } = renderHook(() => useCopartWebSocket());

    receive(result, { eventName: 'bidStatusEvent', isHighestBidder: true, bidAmount: 800 });
    expect(result.current.auctionState).toMatchObject({ myBidStatus: 'WINNING', myBidAmount: 800 });

    receive(result, { eventName: 'MY_BID_STATUS', highestBidder: 'false', amount: 900 });
    expect(result.current.auctionState).toMatchObject({
      myBidStatus: 'OUTBID',
      myBidAmount: 900,
      currentBid: 900,
    });
  });

  it('keeps the previous bid status when the flag is missing', () => {
    const { result } = renderHook(() => useCopartWebSocket());

    receive(result, { eventName: 'bidStatusEvent', isHighestBidder: true });
    receive(result, { eventName: 'bidStatusEvent', bidAmount: 1000 });

    expect(result.current.auctionState.myBidStatus).toBe('WINNING');
    expect(result.current.auctionState.myBidAmount).toBe(1000);
  });

  it('marks autobid placement as PENDING and removal as NOT_BID', () => {
    const { result } = renderHook(() => useCopartWebSocket());

    receive(result, { eventName: 'autoBidPlacedEvent', maxBid: 7000 });
    expect(result.current.auctionState).toMatchObject({
      myBidStatus: 'PENDING',
      myBidAmount: 7000,
    });

    receive(result, { eventName: 'AUTOBIDMODIFIEDEVENT', maxBid: 7500 });
    expect(result.current.auctionState).toMatchObject({
      myBidStatus: 'PENDING',
      myBidAmount: 7500,
    });

    receive(result, { eventName: 'AUTOBIDREMOVEDEVENT' });
    expect(result.current.auctionState).toMatchObject({ myBidStatus: 'NOT_BID', myBidAmount: 0 });
  });

  it('handles arrays of events and ignores unknown ones', () => {
    const { result } = renderHook(() => useCopartWebSocket());

    receive(result, [
      { eventName: 'LOTSTATUSEVENT', lotNumber: '1' },
      { eventName: 'UNKNOWN_EVENT', lotNumber: '2' },
      { eventName: 'TIMEREVENT', timeRemainingMs: 10 },
    ]);

    expect(result.current.auctionState).toMatchObject({
      currentLot: '1',
      timeRemaining: 10,
    });
  });

  it('resets the auction state', () => {
    const { result } = renderHook(() => useCopartWebSocket());

    receive(result, { eventName: 'LOTSTATUSEVENT', lotNumber: '42', currentBid: 10 });

    act(() => result.current.resetAuctionState());

    expect(result.current.auctionState).toMatchObject({ currentLot: null, currentBid: 0 });
  });

  it('ignores primitive payloads', () => {
    const { result } = renderHook(() => useCopartWebSocket());

    receive(result, 'ping');

    expect(result.current.auctionState.currentLot).toBeNull();
  });
});
