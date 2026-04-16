export enum AccessResource {
  DEALER = 'dealer',
  BROKER = 'broker',
  CUSTOMER = 'customer',
  VEHICLE = 'vehicle',
  BID = 'bid',
  PURCHASE = 'purchase',
  INVOICE = 'invoice',
  PAYMENT = 'payment',
  AUCTION_ACCOUNT = 'auction_account',
  AUCTION_ACCOUNT_ACCESS_GRANT = 'auction_account_access_grant',
  CUSTOMER_POLICY = 'customer_policy',
  ACTIVITY = 'activity',
  ANALYTICS = 'analytics',
}

export type AccessAction = 'read' | 'write';
