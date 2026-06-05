import { useCallback, useState } from 'react';
import { parseG2WebSocketMessage } from '../lib/copart/websocketParser';

export interface CopartAuctionState {
  currentLot: string | null;
  currentBid: number;
  timeRemaining: number;
  status: string; // e.g. "BIDDING", "SOLD", "ON_BLOCK"
  myBidStatus: 'WINNING' | 'OUTBID' | 'NOT_BID' | 'PENDING';
}

export function useCopartWebSocket() {
  const [auctionState, setAuctionState] = useState<CopartAuctionState>({
    currentLot: null,
    currentBid: 0,
    timeRemaining: 0,
    status: 'UNKNOWN',
    myBidStatus: 'NOT_BID'
  });

  const handleWebSocketReceive = useCallback((url: string, rawData: string) => {
    // 1. Decode multi-layered base64 payload
    const parsedData = parseG2WebSocketMessage(rawData);

    // 2. Identify Event Type
    // Note: The actual Copart events might be structured differently depending on the region/version.
    // This is a boilerplate heuristic based on typical G2 payloads.
    
    // Check if it's an array of events
    const events = Array.isArray(parsedData) ? parsedData : [parsedData];

    events.forEach((event) => {
      // Typically, event.type or event.eventName will identify what happened.
      if (typeof event !== 'object' || !event) return;

      if (event.eventName === 'LotStatusEvent' || event.type === 'LOT_STATUS') {
        setAuctionState(prev => ({
          ...prev,
          currentLot: event.data?.lotNumber || prev.currentLot,
          currentBid: event.data?.currentBid || prev.currentBid,
          status: event.data?.status || prev.status
        }));
      }

      if (event.eventName === 'TimerEvent' || event.type === 'TIMER') {
        setAuctionState(prev => ({
          ...prev,
          timeRemaining: event.data?.millisecondsRemaining || 0
        }));
      }
      
      // Look for MyBid status (if we placed a bid and server accepted/outbid us)
      if (event.eventName === 'BidStatusEvent' || event.type === 'MY_BID_STATUS') {
        const isWinning = event.data?.isHighestBidder;
        setAuctionState(prev => ({
          ...prev,
          myBidStatus: isWinning ? 'WINNING' : 'OUTBID'
        }));
      }
    });

  }, []);

  return {
    auctionState,
    handleWebSocketReceive
  };
}
