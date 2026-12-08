import type { AppRole } from '@/shared/types';

export const DEFAULT_PAGE_SIZE = 8;

export type SettingsTab = 'users' | 'auction-accounts' | 'notifications';

export type AuctionPlatform = 'copart' | 'iaai';

export type Dealer = {
  id: string;
  name: string;
  owner: {
    id: string;
    name: string;
    email: string;
  };
};

export type PersistedCopartRunDetails = {
  platform: 'copart';
  authenticated: boolean;
  usedCachedSession: boolean;
  extractedData: string;
  currentUrl: string;
  checkedAt: string;
  cookieExpiresAt: string | null;
  loginMode: 'cached' | 'fresh';
  greeting?: string | null;
  selectorHits?: Array<{ selector: string; value: string }>;
  modules?: Array<{ key: string; label: string; url: string | null; available: boolean }>;
  dashboardCounters?: Array<{ label: string; value: string; url: string | null }>;
  visibleSections?: string[];
  pageSnapshots?: Array<{
    key: string;
    label: string;
    url: string;
    headers: string[];
    rows: Array<{
      values: Record<string, string>;
      primaryUrl: string | null;
      imageUrl?: string | null;
      normalized?: Record<string, string | number | string[] | null>;
    }>;
    rowCount: number;
    emptyMessage: string | null;
  }>;
  syncSummary?: {
    synced: boolean;
    dealerId: string;
    brokerId: string | null;
    customerId: string | null;
    brokerCode?: string | null;
    customerCode?: string | null;
    vehiclesCreated: number;
    vehiclesUpdated: number;
    bidsCreated: number;
    bidsSkipped: number;
    skippedRows: number;
    warnings: string[];
  };
};

export type AuctionAccount = {
  id: string;
  dealerId: string;
  platform: AuctionPlatform;
  email: string;
  isDefault: boolean;
  status: string;
  lastRunStatus: string | null;
  lastExtractedValue: string | null;
  lastRunDetails: PersistedCopartRunDetails | null;
  lastSessionExpiresAt: string | null;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CopartRunResult = {
  accountId: string;
  authenticated: boolean;
  usedCachedSession: boolean;
  extractedData: string;
  checkedAt: string;
  currentUrl: string;
  cookieExpiresAt: string | null;
  lastRunStatus: string;
  details: PersistedCopartRunDetails;
};

export type CreateAuctionAccountPayload = {
  dealerId: string;
  platform: AuctionPlatform;
  email: string;
  password: string;
  status: 'active' | 'inactive' | 'suspended';
};

export type NotificationPreferences = {
  bidEvents: boolean;
  saleChanges: boolean;
  approvalRequests: boolean;
  paymentDue: boolean;
  syncFailures: boolean;
};

export type UserEntry = {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  emailVerifiedAt: string | null;
  createdAt: string;
  activeSessionCount: number;
  lastSessionAt: string | null;
};
