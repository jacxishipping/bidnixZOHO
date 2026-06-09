import { useCallback, useState } from 'react';
import { parseG2WebSocketMessage } from '../lib/copart/websocketParser';

export interface CopartAuctionState {
  currentLot: string | null;
  currentBid: number;
  timeRemaining: number;
  status: string; // e.g. "BIDDING", "SOLD", "ON_BLOCK"
  myBidStatus: 'WINNING' | 'OUTBID' | 'NOT_BID' | 'PENDING';
  myBidAmount: number;
}

const INITIAL_AUCTION_STATE: CopartAuctionState = {
  currentLot: null,
  currentBid: 0,
  timeRemaining: 0,
  status: 'UNKNOWN',
  myBidStatus: 'NOT_BID',
  myBidAmount: 0,
};

const LOT_NUMBER_PATHS = [
  'lotNumber',
  'lotNo',
  'lot.lotNumber',
  'vehicle.lotNumber',
  'auctionLot.lotNumber',
  'item.lotNumber',
];
const CURRENT_BID_PATHS = [
  'currentBid',
  'currentBidAmount',
  'currentBid.amount',
  'currentBid.bidAmount',
  'currentHighBid',
  'bidAmount',
  'amount',
];
const STATUS_PATHS = ['status', 'lotStatus', 'auctionStatus', 'saleStatus'];
const TIMER_PATHS = [
  'millisecondsRemaining',
  'msRemaining',
  'timeRemainingMs',
  'timer.millisecondsRemaining',
];
const IS_HIGHEST_BIDDER_PATHS = ['isHighestBidder', 'highestBidder', 'isWinning', 'winningBid'];
const BID_AMOUNT_PATHS = ['bidAmount', 'amount', 'maxBid', 'currentBidAmount', 'currentBid.amount'];

function normalizeEventName(eventName: string | null) {
  return (eventName || '').trim().toUpperCase();
}

function readPath(source: any, path: string) {
  return path.split('.').reduce((value, key) => {
    if (value == null) {
      return undefined;
    }

    return value[key];
  }, source);
}

function getCandidateRoots(event: any) {
  return [
    event,
    event?.data,
    event?.payload,
    event?.eventData,
    event?.body,
    event?.message,
    event?.auctionState,
    event?.auctionData,
  ].filter(Boolean);
}

function readFirstValue(event: any, paths: string[]) {
  const candidates = getCandidateRoots(event);

  for (const candidate of candidates) {
    for (const path of paths) {
      const value = readPath(candidate, path);
      if (value != null && value !== '') {
        return value;
      }
    }
  }

  return undefined;
}

function asNumber(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string') {
    const normalized = Number(value.replace(/[^0-9.-]/g, ''));
    return Number.isFinite(normalized) ? normalized : undefined;
  }

  return undefined;
}

function asString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function asBoolean(value: unknown) {
  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'string') {
    if (value === 'true') {
      return true;
    }

    if (value === 'false') {
      return false;
    }
  }

  return undefined;
}

function getEventName(event: any): string | null {
  const value =
    event?.eventName ??
    event?.type ??
    event?.eventType ??
    event?.name ??
    event?.messageType ??
    null;

  return typeof value === 'string' ? value : null;
}

function collectEvents(input: any, bucket: any[] = []) {
  if (Array.isArray(input)) {
    input.forEach((entry) => collectEvents(entry, bucket));
    return bucket;
  }

  if (!input || typeof input !== 'object') {
    return bucket;
  }

  if (getEventName(input)) {
    bucket.push(input);
  }

  Object.values(input).forEach((value) => {
    if (value && typeof value === 'object') {
      collectEvents(value, bucket);
    }
  });

  return bucket;
}

export function useCopartWebSocket() {
  const [auctionState, setAuctionState] = useState<CopartAuctionState>(INITIAL_AUCTION_STATE);

  const handleWebSocketReceive = useCallback((_url: string, rawData: string) => {
    const parsedData = parseG2WebSocketMessage(rawData);

    const events = collectEvents(parsedData);
    const normalizedEvents =
      events.length > 0 ? events : Array.isArray(parsedData) ? parsedData : [parsedData];

    normalizedEvents.forEach((event) => {
      if (typeof event !== 'object' || !event) return;

      const eventName = normalizeEventName(getEventName(event));

      if (eventName === 'LOTSTATUSEVENT' || eventName === 'LOT_STATUS') {
        const lotNumber = asString(readFirstValue(event, LOT_NUMBER_PATHS));
        const currentBid = asNumber(readFirstValue(event, CURRENT_BID_PATHS));
        const status = asString(readFirstValue(event, STATUS_PATHS));

        setAuctionState((prev) => ({
          ...prev,
          currentLot: lotNumber ?? prev.currentLot,
          currentBid: currentBid ?? prev.currentBid,
          status: status ?? prev.status,
        }));
      }

      if (eventName === 'TIMEREVENT' || eventName === 'TIMER') {
        const millisecondsRemaining = asNumber(readFirstValue(event, TIMER_PATHS));

        setAuctionState((prev) => ({
          ...prev,
          timeRemaining: millisecondsRemaining ?? prev.timeRemaining,
        }));
      }

      if (eventName === 'BIDSTATUSEVENT' || eventName === 'MY_BID_STATUS') {
        const isHighestBidder = asBoolean(readFirstValue(event, IS_HIGHEST_BIDDER_PATHS));
        const bidAmount = asNumber(readFirstValue(event, BID_AMOUNT_PATHS));

        setAuctionState((prev) => ({
          ...prev,
          myBidStatus:
            isHighestBidder === true
              ? 'WINNING'
              : isHighestBidder === false
                ? 'OUTBID'
                : prev.myBidStatus,
          myBidAmount: bidAmount ?? prev.myBidAmount,
          currentBid: bidAmount ?? prev.currentBid,
        }));
      }

      if (eventName === 'AUTOBIDPLACEDEVENT' || eventName === 'AUTOBIDMODIFIEDEVENT') {
        const bidAmount = asNumber(readFirstValue(event, BID_AMOUNT_PATHS));

        setAuctionState((prev) => ({
          ...prev,
          myBidStatus: 'PENDING',
          myBidAmount: bidAmount ?? prev.myBidAmount,
        }));
      }

      if (eventName === 'AUTOBIDREMOVEDEVENT') {
        setAuctionState((prev) => ({
          ...prev,
          myBidStatus: 'NOT_BID',
          myBidAmount: 0,
        }));
      }
    });
  }, []);

  const resetAuctionState = useCallback(() => {
    setAuctionState(INITIAL_AUCTION_STATE);
  }, []);

  return {
    auctionState,
    handleWebSocketReceive,
    resetAuctionState,
  };
}
