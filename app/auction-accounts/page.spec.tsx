import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import AuctionAccountsPage from './page';

const mockPush = jest.fn();
const mockUseGet = jest.fn();
const mockDelete = jest.fn();
const mockGet = jest.fn();
const mockPatch = jest.fn();
const mockPost = jest.fn();
const mockWriteText = jest.fn();
let mockRole = 'admin';
let mockGetState: { data: unknown; loading: boolean; error: string | null } = {
  data: null,
  loading: false,
  error: null,
};

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('@/hooks/useApi', () => ({
  useGet: (...args: unknown[]) => mockUseGet(...args),
}));

jest.mock('@/lib/api', () => ({
  delete: (...args: unknown[]) => mockDelete(...args),
  get: (...args: unknown[]) => mockGet(...args),
  patch: (...args: unknown[]) => mockPatch(...args),
  post: (...args: unknown[]) => mockPost(...args),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (selector: (state: { user: { role: string } }) => unknown) =>
    selector({ user: { role: mockRole } }),
}));

jest.mock('@/components/auction-accounts/manage-access-modal', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    ManageAccessModal: (props: {
      accountEmail: string;
      grants: unknown[];
      onClose: () => void;
      onGrantAdded: () => void;
      onGrantRemoved: () => void;
    }) =>
      React.createElement(
        'div',
        { 'data-testid': 'manage-access-modal' },
        `${props.accountEmail}:${props.grants.length}`,
        React.createElement('button', { onClick: props.onGrantAdded }, 'grant added'),
        React.createElement('button', { onClick: props.onGrantRemoved }, 'grant removed'),
        React.createElement('button', { onClick: props.onClose }, 'close access modal'),
      ),
  };
});

jest.mock('@/components/auction-accounts/edit-account-modal', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    EditAccountModal: (props: {
      open: boolean;
      account: { id: string } | null;
      onClose: () => void;
      onSuccess: () => void;
    }) =>
      props.open && props.account
        ? React.createElement(
            'div',
            { 'data-testid': 'edit-modal' },
            `edit:${props.account.id}`,
            React.createElement(
              'button',
              {
                onClick: () => {
                  props.onSuccess();
                  props.onClose();
                },
              },
              'save edit',
            ),
          )
        : null,
  };
});

const grant = (index: number, type: 'broker' | 'customer' = 'broker') => ({
  id: `grant-${index}`,
  brokerId: type === 'broker' ? `broker-${index}` : null,
  customerId: type === 'customer' ? `customer-${index}` : null,
  status: 'active',
  canViewLiveBids: true,
  canPlacePreBids: true,
  canPlaceLiveBids: false,
  canViewInvoices: true,
  canViewPayments: false,
  hideAuctionCredentials: true,
  hideMaxBidFromCustomer: false,
  requireLogoutCode: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  broker:
    type === 'broker'
      ? {
          id: `broker-${index}`,
          brokerCode: `BR-${index}`,
          user: { id: `u-${index}`, name: `Broker ${index}`, email: `broker${index}@example.com` },
        }
      : null,
  customer:
    type === 'customer'
      ? {
          id: `customer-${index}`,
          customerCode: null,
          user: {
            id: `c-${index}`,
            name: `Customer ${index}`,
            email: `customer${index}@example.com`,
          },
        }
      : null,
});

const buildAccount = (overrides: Record<string, unknown> = {}) => ({
  id: 'acct-1',
  platform: 'copart',
  email: 'buyer@example.com',
  isDefault: true,
  status: 'active',
  lastRunStatus: 'success',
  lastExtractedValue: 'Hi, Acme Copart',
  lastRunDetails: {
    accountName: 'Acme Copart',
    authenticated: true,
    loginMode: 'cached',
    cookieExpiresAt: '2026-02-01T00:00:00.000Z',
    pageSnapshots: [
      {
        key: 'todays-auctions',
        rowCount: 12,
        rows: [
          { normalized: { auctionState: 'live-now' } },
          { normalized: { auctionState: 'later-today' } },
          { normalized: { auctionState: 'live-now' } },
        ],
      },
    ],
  },
  lastSessionExpiresAt: null,
  lastRunAt: '2026-01-05T10:00:00.000Z',
  createdAt: '2025-12-01T00:00:00.000Z',
  dealer: {
    id: 'dealer-1',
    name: 'Acme Motors',
    owner: { id: 'owner-1', name: 'Ada Owner', email: 'ada@example.com' },
  },
  accessGrants: [grant(1), grant(2), grant(3), grant(4, 'customer')],
  ...overrides,
});

const diagnostics = {
  browserlessUrl: 'https://browserless.example.com',
  browserlessOrigin: 'https://browserless.example.com',
  tokenSource: 'BROWSERLESS_TOKEN',
  tokenConfigured: true,
  tokenPreview: 'abc…123',
  probe: {
    checkedAt: '2026-01-05T10:00:00.000Z',
    status: 'ok',
    httpStatus: 200,
    message: 'Browserless responded successfully.',
    endpoint: '/pressure',
  },
};

const lastListUrl = () => mockUseGet.mock.calls.at(-1)?.[0];

beforeEach(() => {
  jest.clearAllMocks();
  mockRole = 'admin';
  mockGetState = {
    data: { data: [buildAccount()], total: 1, limit: 10, offset: 0 },
    loading: false,
    error: null,
  };
  mockUseGet.mockImplementation(() => mockGetState);
  // Diagnostics checks stay pending unless a test resolves them, so their
  // state updates never leak past the assertions.
  mockGet.mockReturnValue(new Promise(() => {}));
  mockDelete.mockResolvedValue(undefined);
  mockPatch.mockResolvedValue(undefined);
  mockPost.mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: mockWriteText },
    configurable: true,
  });
  jest.spyOn(window, 'confirm').mockReturnValue(true);
  jest.spyOn(window, 'alert').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('AuctionAccountsPage', () => {
  it('checks the Browserless diagnostics once for privileged users', async () => {
    mockGet.mockResolvedValue(diagnostics);
    render(<AuctionAccountsPage />);

    expect(await screen.findByText('Browserless Auth OK')).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledWith('/auction-accounts/copart-live/browserless-diagnostics');
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(screen.getByText('HTTP 200')).toBeInTheDocument();
    expect(screen.getByText('https://browserless.example.com')).toBeInTheDocument();
    expect(screen.getByText('BROWSERLESS_TOKEN')).toBeInTheDocument();
    expect(screen.getByText('abc…123')).toBeInTheDocument();
    expect(screen.getByText('Browserless responded successfully.')).toBeInTheDocument();
  });

  it('renders the account summary, session health, and access grants', async () => {
    render(<AuctionAccountsPage />);

    expect(await screen.findByText('copart', { selector: 'h3' })).toBeInTheDocument();
    expect(screen.getAllByText('Default').length).toBeGreaterThan(0);
    expect(screen.getByText('Acme Copart')).toBeInTheDocument();
    expect(screen.getByText('buyer@example.com')).toBeInTheDocument();
    expect(screen.getByText('Valid')).toBeInTheDocument();
    expect(screen.getByText('Cached cookies')).toBeInTheDocument();
    expect(screen.getByText('2 live now · 1 later')).toBeInTheDocument();
    expect(screen.getByText('Stored lot snapshot count: 12')).toBeInTheDocument();
    expect(screen.getByText('Acme Motors')).toBeInTheDocument();
    expect(screen.getByText('Ada Owner')).toBeInTheDocument();
    expect(screen.getByText('Broker 1')).toBeInTheDocument();
    expect(screen.getByText('Broker 2')).toBeInTheDocument();
    expect(screen.getByText('Broker 3')).toBeInTheDocument();
    expect(screen.queryByText('Customer 4')).not.toBeInTheDocument();
    expect(screen.getByText('+1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Manage Access/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Default for sync' })).toBeDisabled();
  });

  it('falls back to the extracted greeting when no account name is stored', async () => {
    mockGetState.data = {
      data: [buildAccount({ lastRunDetails: null, lastExtractedValue: 'Hi,  Acme Dealer ' })],
      total: 1,
    };

    render(<AuctionAccountsPage />);

    expect(await screen.findByText('Acme Dealer')).toBeInTheDocument();
    expect(screen.getByText('Pending')).toBeInTheDocument();
  });

  it('gives brokers a read-only view with no diagnostics check', () => {
    mockRole = 'broker';
    mockGetState.data = { data: [buildAccount()], total: 1 };

    render(<AuctionAccountsPage />);

    expect(screen.queryByRole('button', { name: /Add Account/ })).not.toBeInTheDocument();
    expect(screen.queryByTitle('Refresh Copart Snapshot')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Edit Account')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Delete Account')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Manage Access/ })).not.toBeInTheDocument();
    expect(screen.getByText('Access Granted')).toBeInTheDocument();
    expect(
      screen.getByText(/Stored credentials stay hidden from broker users/),
    ).toBeInTheDocument();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('shows the empty state for each audience', () => {
    mockGetState.data = { data: [], total: 0 };
    const { unmount } = render(<AuctionAccountsPage />);
    expect(screen.getByText(/No auction accounts are connected yet/)).toBeInTheDocument();
    unmount();

    mockRole = 'broker';
    render(<AuctionAccountsPage />);
    expect(screen.getByText(/No connected auction accounts/)).toBeInTheDocument();
  });

  it('shows skeletons while the first page loads and an API fallback on error', () => {
    mockGetState = { data: null, loading: true, error: null };
    const { container, unmount } = render(<AuctionAccountsPage />);
    expect(container.querySelectorAll('.animate-pulse')).toHaveLength(4);
    unmount();

    mockGetState = { data: null, loading: false, error: 'Accounts service unavailable' };
    render(<AuctionAccountsPage />);
    expect(screen.getByText('Unable to load auction accounts')).toBeInTheDocument();
    expect(screen.getByText('Accounts service unavailable')).toBeInTheDocument();
  });

  it('copies the account email and clears the copied indicator', async () => {
    jest.useFakeTimers();
    render(<AuctionAccountsPage />);

    fireEvent.click(screen.getByTitle('Copy email'));
    expect(mockWriteText).toHaveBeenCalledWith('buyer@example.com');

    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    jest.useRealTimers();
  });

  it('deletes an account only after confirmation', async () => {
    render(<AuctionAccountsPage />);

    fireEvent.click(screen.getByTitle('Delete Account'));

    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith('/auction-accounts/acct-1'));
    await waitFor(() => expect(lastListUrl()).toContain('#t=1'));
  });

  it('does not delete when the confirmation is dismissed', () => {
    jest.spyOn(window, 'confirm').mockReturnValue(false);
    render(<AuctionAccountsPage />);

    fireEvent.click(screen.getByTitle('Delete Account'));

    expect(mockDelete).not.toHaveBeenCalled();
  });

  it('reports a failed delete', async () => {
    mockDelete.mockRejectedValue(new Error('Account is in use'));
    render(<AuctionAccountsPage />);

    fireEvent.click(screen.getByTitle('Delete Account'));

    await waitFor(() =>
      expect(window.alert).toHaveBeenCalledWith('Failed to delete account: Account is in use'),
    );
  });

  it('refreshes the Copart snapshot and refetches', async () => {
    render(<AuctionAccountsPage />);

    fireEvent.click(screen.getByTitle('Refresh Copart Snapshot'));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/auction-accounts/acct-1/copart-session', {}),
    );
    expect(window.alert).toHaveBeenCalledWith(
      expect.stringContaining('Copart refresh completed for buyer@example.com'),
    );
    await waitFor(() => expect(lastListUrl()).toContain('#t=1'));
  });

  it('reports a failed snapshot refresh', async () => {
    mockPost.mockRejectedValue(new Error('Session locked'));
    render(<AuctionAccountsPage />);

    fireEvent.click(screen.getByTitle('Refresh Copart Snapshot'));

    await waitFor(() =>
      expect(window.alert).toHaveBeenCalledWith('Failed to refresh account: Session locked'),
    );
  });

  it('marks a non-default account as the sync default and shows progress', async () => {
    mockGetState.data = { data: [buildAccount({ isDefault: false })], total: 1 };
    let resolvePatch: (value: unknown) => void = () => {};
    mockPatch.mockReturnValue(
      new Promise((resolve) => {
        resolvePatch = resolve;
      }),
    );
    render(<AuctionAccountsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Set as default' }));

    expect(mockPatch).toHaveBeenCalledWith('/auction-accounts/acct-1', { isDefault: true });
    expect(screen.getByRole('button', { name: 'Saving...' })).toBeDisabled();

    await act(async () => {
      resolvePatch(undefined);
    });
    expect(lastListUrl()).toContain('#t=1');
  });

  it('reports a failed default update', async () => {
    mockGetState.data = { data: [buildAccount({ isDefault: false })], total: 1 };
    mockPatch.mockRejectedValue(new Error('Permission denied'));
    render(<AuctionAccountsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Set as default' }));

    await waitFor(() =>
      expect(window.alert).toHaveBeenCalledWith(
        'Failed to set the default account: Permission denied',
      ),
    );
  });

  it('filters by platform and resets to the first page', () => {
    render(<AuctionAccountsPage />);

    fireEvent.change(screen.getByDisplayValue('All Platforms'), { target: { value: 'copart' } });

    expect(lastListUrl()).toContain('platform=copart');
    expect(lastListUrl()).toContain('offset=0');
  });

  it('pages through results', () => {
    mockGetState.data = { data: [buildAccount()], total: 25 };
    render(<AuctionAccountsPage />);

    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
    expect(lastListUrl()).toContain('offset=10');
  });

  it('opens access management and refetches after a grant is added', () => {
    render(<AuctionAccountsPage />);

    fireEvent.click(screen.getByRole('button', { name: /Manage Access/ }));
    expect(screen.getByTestId('manage-access-modal')).toHaveTextContent('buyer@example.com:4');

    fireEvent.click(screen.getByRole('button', { name: 'grant added' }));
    expect(screen.queryByTestId('manage-access-modal')).not.toBeInTheDocument();
    expect(lastListUrl()).toContain('#t=1');
  });

  it('opens the edit modal and refetches after saving', () => {
    render(<AuctionAccountsPage />);

    fireEvent.click(screen.getByTitle('Edit Account'));
    expect(screen.getByTestId('edit-modal')).toHaveTextContent('edit:acct-1');

    fireEvent.click(screen.getByRole('button', { name: 'save edit' }));
    expect(screen.queryByTestId('edit-modal')).not.toBeInTheDocument();
    expect(lastListUrl()).toContain('#t=1');
  });

  it('shows diagnostics failures and allows a manual retry', async () => {
    mockGet.mockRejectedValueOnce(new Error('Browserless down'));
    render(<AuctionAccountsPage />);

    expect(await screen.findByText('Browserless down')).toBeInTheDocument();

    mockGet.mockResolvedValueOnce(diagnostics);
    fireEvent.click(screen.getByRole('button', { name: 'Check Browserless' }));

    expect(await screen.findByText('Browserless Auth OK')).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledTimes(2);
  });

  it('navigates to the activity feed for an account', () => {
    render(<AuctionAccountsPage />);

    fireEvent.click(screen.getByTitle('View Account Activity'));

    expect(mockPush).toHaveBeenCalledWith('/activity?auctionAccountId=acct-1');
  });
});
