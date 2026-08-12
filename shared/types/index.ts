// ── Roles ──────────────────────────────────────────────────────
export type AppRole = 'admin' | 'dealer' | 'broker' | 'customer';

// ── Pagination ─────────────────────────────────────────────────
export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  limit: number;
  offset: number;
}

// ── Auth ───────────────────────────────────────────────────────
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  emailVerifiedAt: string | null;
  createdAt: string;
  impersonatedBy: {
    id: string;
    name: string;
    email: string;
  } | null;
  supportReason: string | null;
}

export interface AuthSession {
  id: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt: string;
  ipAddress: string | null;
  userAgent: string | null;
  impersonatedByUserId: string | null;
  supportReason: string | null;
}

export interface NotificationEvent {
  id: string;
  type: string;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  data?: Record<string, unknown> | null;
}

export interface SystemHealthResponse {
  status: 'ok' | 'degraded';
  timestamp: string;
  dependencies: {
    redis: {
      status: string;
      latencyMs?: number;
    };
    browserless: {
      status: string;
      latencyMs?: number;
    };
  };
}

export interface CurrentUserProfile {
  user: {
    id: string;
    name: string;
    email: string;
    role: AppRole;
    emailVerifiedAt: string | null;
    mfaEnabledAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  dealerProfile: {
    ownedDealers: Array<{
      id: string;
      name: string;
      createdAt: string;
      updatedAt: string;
    }>;
  } | null;
  brokerProfile: {
    id: string;
    brokerCode: string;
    createdAt: string;
    updatedAt: string;
    dealer: {
      id: string;
      name: string;
    };
  } | null;
  customerProfile: {
    id: string;
    customerCode: string | null;
    createdAt: string;
    updatedAt: string;
    dealer: {
      id: string;
      name: string;
    };
  } | null;
}

export interface UpdateProfilePayload {
  name?: string;
  email?: string;
  currentPassword?: string;
  newPassword?: string;
  ownedDealers?: Array<{
    id: string;
    name: string;
  }>;
}

export interface AuthResponse {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
  session: AuthSession;
}

// ── Enums (string unions matching Prisma enums) ────────────────
export type BidStatus = 'pending' | 'submitted' | 'outbid' | 'won' | 'lost' | 'cancelled';
export type VehicleStatus = 'watching' | 'bidding' | 'won' | 'lost';
export type AuctionPlatform = 'copart' | 'iaai';

// ── Dealer ─────────────────────────────────────────────────────
export interface DealerOwner {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
}

export interface DealerAuctionAccountSummary {
  id: string;
  platform: AuctionPlatform;
  status: string;
  email: string;
  createdAt: string;
}

export interface Dealer {
  id: string;
  name: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  owner: DealerOwner;
  auctionAccounts: DealerAuctionAccountSummary[];
}

export interface CreateDealerPayload {
  name: string;
  ownerName: string;
  ownerEmail: string;
  ownerPassword: string;
}

export interface UpdateDealerPayload {
  name: string;
  ownerId: string;
}

// ── Broker ─────────────────────────────────────────────────────
export interface BrokerPerformance {
  totalBids: number;
  winRate: number;
}

export interface BrokerListItem {
  id: string;
  brokerCode: string;
  userId: string;
  dealerId: string;
  user: { name: string; email: string };
  dealer: { name: string };
  performance: BrokerPerformance;
}

export interface CreateBrokerPayload {
  name: string;
  email: string;
  password: string;
  dealerId: string;
}

export interface UpdateBrokerPayload {
  dealerId: string;
}

// ── Customer ───────────────────────────────────────────────────
export interface CustomerHistory {
  totalVehicles: number;
  totalPurchases: number;
  totalSpent: number;
}

export interface CustomerProfile {
  id: string;
  customerCode: string | null;
  user: { id: string; name: string; email: string; role: string };
  dealer: { id: string; name: string };
  history: CustomerHistory;
}

export interface CreateCustomerPayload {
  name: string;
  email: string;
  password: string;
  dealerId: string;
}

export interface UpdateCustomerPayload {
  dealerId: string;
}

// ── Vehicle ────────────────────────────────────────────────────
export interface Vehicle {
  id: string;
  lotNumber: string;
  year?: number | null;
  make?: string | null;
  model?: string | null;
  vin?: string | null;
  location?: string | null;
  titleCode?: string | null;
  damage?: string | null;
  odometer?: string | null;
  estimatedValue?: number | null;
  auctionDate?: string | null;
  description?: string | null;
  sourceUrl?: string | null;
  imageUrl?: string | null;
  imageUrls?: string[];
  sellerName?: string | null;
  saleTitle?: string | null;
  sellerHighlights?: string[];
  platform: AuctionPlatform;
  status: VehicleStatus;
  dealerId: string;
  brokerId: string;
  customerId: string;
  auctionAccountId?: string | null;
  purchase?: VehiclePurchaseDetails | null;
  dealer?: { id: string; name: string };
  auctionAccount?: { id: string; platform: AuctionPlatform | string } | null;
  broker?: { id: string; brokerCode: string; user: { id?: string; name: string } };
  customer?: { id: string; customerCode: string | null; user: { id?: string; name: string } };
  bids?: VehicleBidSummary[];
  createdAt: string;
  updatedAt?: string;
  deletedAt?: string | null;
}

export interface VehicleBidSummary {
  id: string;
  amount: number | string;
  status: BidStatus;
  createdAt: string;
  broker?: { id: string; user: { name: string } } | null;
}

export interface VehiclePurchaseDetails {
  id: string;
  finalPrice: number | string;
  fees: number | string;
  totalCost: number | string;
  createdAt: string;
  invoice?: VehiclePurchaseInvoiceSummary | null;
}

export interface VehiclePurchaseInvoiceSummary {
  id: string;
  externalInvoiceNo: string | null;
  status: string;
  subtotal: number | string | null;
  fees: number | string | null;
  total: number | string;
  amountPaid: number;
  balanceDue: number;
  dueAt: string | null;
  issuedAt: string | null;
  paidAt: string | null;
  paymentsCount: number;
}

export interface CreateVehiclePayload {
  lotNumber: string;
  platform: AuctionPlatform;
  status: VehicleStatus;
  dealerId: string;
  brokerId: string;
  customerId: string;
}

export interface LotWatchlistOwner {
  id: string;
  name: string;
  email: string;
  role: AppRole;
}

export interface LotWatchlistItem {
  id: string;
  userId: string;
  platform: AuctionPlatform;
  lotNumber: string;
  sourceUrl: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  vin: string | null;
  location: string | null;
  titleCode: string | null;
  damage: string | null;
  odometer: string | null;
  estimatedValue: number | null;
  auctionDate: string | null;
  description: string | null;
  imageUrl: string | null;
  imageUrls: string[];
  sellerName: string | null;
  saleTitle: string | null;
  sellerHighlights: string[];
  createdAt: string;
  updatedAt: string;
  user: LotWatchlistOwner;
  isOwnItem: boolean;
}

// ── Bid ────────────────────────────────────────────────────────
export interface Bid {
  id: string;
  amount: number | string;
  vehicleId: string;
  brokerId: string;
  customerId: string;
  status: BidStatus;
  createdAt: string;
  auctionAccountId?: string | null;
  accessGrantId?: string | null;
  enteredByUserId?: string | null;
  submittedBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
  dealer?: {
    id: string;
    name: string;
  } | null;
}

export interface CreateBidPayload {
  amount: number;
  vehicleId: string;
  brokerId: string;
  customerId: string;
  status?: BidStatus;
}

// ── Purchase ───────────────────────────────────────────────────
export interface Purchase {
  id: string;
  vehicleId: string;
  finalPrice: number | string;
  fees: number | string;
  totalCost: number | string;
  customerId: string;
  dealerId: string;
  createdAt: string;
}

export interface PurchaseSummary {
  totalRevenue: number;
  totalPurchases: number;
}

export interface PurchaseListResponse extends PaginatedResponse<Purchase> {
  summary?: PurchaseSummary;
}

export interface CreatePurchasePayload {
  vehicleId: string;
  customerId: string;
  dealerId: string;
  finalPrice: number;
  fees: number;
}

// ── Billing ────────────────────────────────────────────────────
export type InvoiceStatus =
  | 'draft'
  | 'issued'
  | 'partially_paid'
  | 'paid'
  | 'overdue'
  | 'cancelled';
export type PaymentStatus = 'pending' | 'posted' | 'failed' | 'reversed';

export interface InvoiceRecord {
  id: string;
  dealerId: string;
  auctionAccountId: string | null;
  vehicleId: string | null;
  purchaseId: string | null;
  brokerId: string | null;
  customerId: string | null;
  externalInvoiceNo: string | null;
  status: InvoiceStatus;
  subtotal: number | string | null;
  fees: number | string | null;
  total: number | string;
  dueAt: string | null;
  issuedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt?: string;
  auctionAccount: { id: string; platform: string } | null;
  broker: { id: string; user: { name: string } } | null;
  customer: { id: string; customerCode: string | null; user: { name: string } } | null;
  purchase: { id: string; vehicleId: string } | null;
  vehicle: { id: string; lotNumber: string; auctionAccountId: string | null } | null;
}

export interface PaymentRecord {
  id: string;
  invoiceId: string;
  dealerId: string;
  customerId: string | null;
  amount: number | string;
  method: string | null;
  reference: string | null;
  status: PaymentStatus;
  receivedAt: string | null;
  createdAt: string;
  updatedAt?: string;
  invoice: {
    id: string;
    total: number | string;
    status: InvoiceStatus;
    auctionAccountId: string | null;
    vehicle: { auctionAccountId: string | null } | null;
  };
  customer: { id: string; customerCode: string | null; user: { name: string } } | null;
}

// ── Analytics ──────────────────────────────────────────────────
export interface DashboardAnalytics {
  overview: {
    totalDealers: number;
    totalBrokers: number;
    bidsToday: number;
    winsToday: number;
  };
  charts: {
    bidsOverTime: Array<{ date: string; bids: number }>;
    winsVsLosses: { wins: number; losses: number };
  };
}

// ── Dealer option (dropdown) ───────────────────────────────────
export interface DealerOption {
  id: string;
  name: string;
}

// ── API Error ──────────────────────────────────────────────────
export interface ApiErrorResponse {
  statusCode: number;
  message: string | string[];
  error?: string;
  fields?: Record<string, string[]>;
}
