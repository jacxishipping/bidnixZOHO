import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { useGet } from '@/hooks/useApi';
import { delete as deleteRequest, get, patch, post } from '@/lib/api';
import { useToast } from '@/components/ui/toast-provider';
import { useAuthStore } from '@/store/auth-store';
import type { AppRole, PaginatedResponse } from '@/shared/types';
import type { AuctionAccount, CopartRunResult, Dealer } from './settings-shared';
import { AuctionAccountsTab } from './auction-accounts-tab';

jest.mock('@/hooks/useApi', () => ({ useGet: jest.fn() }));
jest.mock('@/lib/api', () => ({
  get: jest.fn(),
  post: jest.fn(),
  patch: jest.fn(),
  delete: jest.fn(),
}));
jest.mock('@/components/ui/toast-provider', () => ({ useToast: jest.fn() }));
jest.mock('@/store/auth-store', () => ({ useAuthStore: jest.fn() }));

const ACCOUNTS_URL = '/auction-accounts?dealerId=dealer-1&limit=8&offset=0';

const dealers: Dealer[] = [
  {
    id: 'dealer-1',
    name: 'Dealer One',
    owner: { id: 'owner-1', name: 'Owner One', email: 'owner1@example.com' },
  },
  {
    id: 'dealer-2',
    name: 'Dealer Two',
    owner: { id: 'owner-2', name: 'Owner Two', email: 'owner2@example.com' },
  },
];

const accounts: AuctionAccount[] = [
  {
    id: 'acc-1',
    dealerId: 'dealer-1',
    platform: 'copart',
    email: 'copart@example.com',
    isDefault: true,
    status: 'active',
    lastRunStatus: 'success',
    lastExtractedValue: null,
    lastRunDetails: null,
    lastSessionExpiresAt: '2026-01-01T00:00:00.000Z',
    lastRunAt: '2025-12-31T00:00:00.000Z',
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  },
  {
    id: 'acc-2',
    dealerId: 'dealer-1',
    platform: 'iaai',
    email: 'iaai@example.com',
    isDefault: false,
    status: 'active',
    lastRunStatus: null,
    lastExtractedValue: null,
    lastRunDetails: null,
    lastSessionExpiresAt: null,
    lastRunAt: null,
    createdAt: '2025-01-02T00:00:00.000Z',
    updatedAt: '2025-01-02T00:00:00.000Z',
  },
];

const runResult: CopartRunResult = {
  accountId: 'acc-1',
  authenticated: true,
  usedCachedSession: false,
  extractedData: 'Logged into Copart dashboard',
  checkedAt: '2026-01-02T10:00:00.000Z',
  currentUrl: 'https://copart.com/dashboard',
  cookieExpiresAt: '2026-01-03T10:00:00.000Z',
  lastRunStatus: 'success',
  details: {
    platform: 'copart',
    authenticated: true,
    usedCachedSession: false,
    extractedData: 'Logged into Copart dashboard',
    currentUrl: 'https://copart.com/dashboard',
    checkedAt: '2026-01-02T10:00:00.000Z',
    cookieExpiresAt: '2026-01-03T10:00:00.000Z',
    loginMode: 'fresh',
    syncSummary: {
      synced: true,
      dealerId: 'dealer-1',
      brokerId: null,
      customerId: null,
      vehiclesCreated: 2,
      vehiclesUpdated: 1,
      bidsCreated: 1,
      bidsSkipped: 0,
      skippedRows: 0,
      warnings: [],
    },
  },
};

const showToast = jest.fn();
let dealersPage: PaginatedResponse<Dealer>;
let accountsPage: PaginatedResponse<AuctionAccount>;
let responseCache: Map<string, { data: unknown; loading: boolean; error: string | null }>;

function mockSignedInUser(role: AppRole = 'admin', id = 'owner-1') {
  (useAuthStore as unknown as jest.Mock).mockImplementation(
    (selector: (state: { user: { id: string; role: AppRole } }) => unknown) =>
      selector({ user: { id, role } }),
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  dealersPage = { data: dealers, total: dealers.length, limit: 100, offset: 0 };
  accountsPage = { data: accounts, total: accounts.length, limit: 8, offset: 0 };
  responseCache = new Map();
  mockSignedInUser();
  (useToast as jest.Mock).mockReturnValue({ showToast });
  (useGet as jest.Mock).mockImplementation((url: string | null) => {
    if (!url) {
      return { data: null, loading: false, error: null };
    }
    if (!responseCache.has(url)) {
      responseCache.set(url, {
        data: url.startsWith('/dealers') ? dealersPage : accountsPage,
        loading: false,
        error: null,
      });
    }
    return responseCache.get(url);
  });
  (get as jest.Mock).mockImplementation(() => Promise.resolve(accountsPage));
  (post as jest.Mock).mockResolvedValue({ id: 'new-account', platform: 'iaai' });
  (patch as jest.Mock).mockResolvedValue({ ...accounts[1], isDefault: true });
  (deleteRequest as jest.Mock).mockResolvedValue({ message: 'removed' });
});

describe('AuctionAccountsTab', () => {
  it('renders stored accounts scoped to the selected dealer', () => {
    render(<AuctionAccountsTab />);

    expect(useGet).toHaveBeenCalledWith('/dealers?limit=100&offset=0');
    expect(useGet).toHaveBeenCalledWith(ACCOUNTS_URL);
    expect(screen.getByText('copart@example.com')).toBeInTheDocument();
    expect(screen.getByText('iaai@example.com')).toBeInTheDocument();
    expect(screen.getAllByText('Default')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Default' })).toBeDisabled();
    expect(screen.getByText('success')).toBeInTheDocument();
    expect(screen.getByText('not run')).toBeInTheDocument();
    expect(screen.getByText('No session')).toBeInTheDocument();
    expect(screen.getByText('Showing 1-2 of 2')).toBeInTheDocument();

    const runButtons = screen.getAllByRole('button', { name: 'Run Copart check' });
    expect(runButtons[0]).toBeEnabled();
    expect(runButtons[1]).toBeDisabled();
  });

  it('limits a dealer user to their own dealership', () => {
    mockSignedInUser('dealer', 'owner-2');
    render(<AuctionAccountsTab />);

    const [headerDealerSelect] = screen.getAllByLabelText('Dealer');
    expect(headerDealerSelect).toHaveValue('dealer-2');
    expect(headerDealerSelect).toBeDisabled();
    expect(screen.getByText('Managing Dealer Two auction integrations.')).toBeInTheDocument();
    expect(useGet).toHaveBeenCalledWith('/auction-accounts?dealerId=dealer-2&limit=8&offset=0');
  });

  it('explains to a dealer without a dealership why no account can be connected', () => {
    mockSignedInUser('dealer', 'owner-2');
    dealersPage = { data: [], total: 0, limit: 100, offset: 0 };
    render(<AuctionAccountsTab />);

    expect(screen.getByText(/No dealership is linked to your account yet/)).toBeInTheDocument();
  });

  it('stores a non-Copart account, normalizes the email, and reports success', async () => {
    (post as jest.Mock).mockResolvedValue({
      ...accounts[1],
      id: 'new-iaai',
      email: 'new@example.com',
    });
    render(<AuctionAccountsTab />);

    fireEvent.change(screen.getByLabelText('Platform'), { target: { value: 'iaai' } });
    fireEvent.change(screen.getByPlaceholderText('Account email'), {
      target: { value: '  New@Example.com  ' },
    });
    fireEvent.change(screen.getByPlaceholderText('Account password'), {
      target: { value: 'secret' },
    });
    fireEvent.submit(screen.getByPlaceholderText('Account email').closest('form')!);

    expect(
      await screen.findByText('Account saved. It is ready to manage from the stored account list.'),
    ).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/auction-accounts', {
      dealerId: 'dealer-1',
      platform: 'iaai',
      email: 'new@example.com',
      password: 'secret',
      status: 'active',
    });
    expect(screen.getByText('new@example.com')).toBeInTheDocument();
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Auction account added', variant: 'success' }),
    );
    expect(get).not.toHaveBeenCalled();
  });

  it('waits for Copart verification before marking the account saved', async () => {
    (post as jest.Mock).mockResolvedValue({ ...accounts[0], id: 'new-copart' });
    (get as jest.Mock).mockImplementation((url: string) =>
      url.endsWith('/setup-status')
        ? Promise.resolve({ setupStatus: 'succeeded', setupLastError: null })
        : Promise.resolve(accountsPage),
    );
    render(<AuctionAccountsTab />);

    fireEvent.change(screen.getByPlaceholderText('Account email'), {
      target: { value: 'copart@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('Account password'), {
      target: { value: 'secret' },
    });
    fireEvent.submit(screen.getByPlaceholderText('Account email').closest('form')!);

    expect(
      await screen.findByText(
        'Copart verification completed. Session token/cookies and account health are now stored.',
      ),
    ).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/auction-accounts/new-copart/setup-status');
    expect(get).toHaveBeenLastCalledWith(ACCOUNTS_URL);
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Auction account added',
        description: 'Copart verification completed and session details are available.',
        variant: 'success',
      }),
    );
  });

  it('surfaces a Copart verification failure', async () => {
    (post as jest.Mock).mockResolvedValue({ ...accounts[0], id: 'new-copart' });
    (get as jest.Mock).mockResolvedValue({
      setupStatus: 'failed',
      setupLastError: 'Invalid Copart credentials',
    });
    render(<AuctionAccountsTab />);

    fireEvent.change(screen.getByPlaceholderText('Account email'), {
      target: { value: 'copart@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('Account password'), {
      target: { value: 'secret' },
    });
    fireEvent.submit(screen.getByPlaceholderText('Account email').closest('form')!);

    expect(await screen.findByText('Invalid Copart credentials')).toBeInTheDocument();
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Create failed',
        description: 'Invalid Copart credentials',
        variant: 'error',
      }),
    );
  });

  it('runs the Copart check and shows the live result', async () => {
    (post as jest.Mock).mockResolvedValue(runResult);
    render(<AuctionAccountsTab />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Run Copart check' })[0]);

    expect(await screen.findByText('🔑 Fresh login')).toBeInTheDocument();
    expect(screen.getByText('3 vehicles · 1 bids')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/auction-accounts/acc-1/copart-session', {});
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Copart login completed', variant: 'success' }),
    );
  });

  it('sets a stored account as the default', async () => {
    render(<AuctionAccountsTab />);

    fireEvent.click(screen.getByRole('button', { name: 'Set default' }));

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Default auction account updated', variant: 'success' }),
      ),
    );
    expect(patch).toHaveBeenCalledWith('/auction-accounts/acc-2', { isDefault: true });
    expect(get).toHaveBeenCalledWith(ACCOUNTS_URL);
  });

  it('deletes an account and removes its row', async () => {
    (get as jest.Mock).mockResolvedValue({ ...accountsPage, data: [accounts[0]], total: 1 });
    render(<AuctionAccountsTab />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[1]);

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Auction account removed' }),
      ),
    );
    expect(deleteRequest).toHaveBeenCalledWith('/auction-accounts/acc-2');
    expect(screen.queryByText('iaai@example.com')).not.toBeInTheDocument();
  });

  it('pages through stored accounts', () => {
    accountsPage = { data: accounts, total: 20, limit: 8, offset: 0 };
    render(<AuctionAccountsTab />);

    const pager = screen.getByText('Page 1 of 3').parentElement!;
    fireEvent.click(within(pager).getAllByRole('button')[1]);

    expect(useGet).toHaveBeenCalledWith('/auction-accounts?dealerId=dealer-1&limit=8&offset=8');
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
    expect(screen.getByText('Showing 9-10 of 20')).toBeInTheDocument();
  });
});
