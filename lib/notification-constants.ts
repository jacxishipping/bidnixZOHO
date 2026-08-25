/** Notification event types that require immediate user action. */
export const ACTIONABLE_NOTIFICATION_TYPES = new Set([
  'bid_outbid',
  'bid_approval_requested',
  'invoice_due',
  'auction_sync_failed',
]);
