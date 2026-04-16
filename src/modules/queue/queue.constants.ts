export const QUEUE_NAMES = {
  COPART_BID: 'copart-bid',
  AUCTION_SYNC: 'auction-sync',
} as const;

export interface CopartBidJobData {
  accountId: string;
  vehicleId: string;
  lotNumber?: string;
  amount: number;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  dealerId: string;
}

export interface AuctionSyncJobData {
  accountId: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  dealerId: string;
  source: 'manual' | 'cron';
}
