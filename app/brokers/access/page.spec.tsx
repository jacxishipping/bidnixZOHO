import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import BrokerAccessPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

type Grant = {
  id: string;
  status: 'active' | 'suspended' | 'revoked';
  canPlacePreBids: boolean;
  canPlaceLiveBids: boolean;
  canViewInvoices: boolean;
  canViewPayments: boolean;
  hideMaxBidFromCustomer: boolean;
  requireLogoutCode: boolean;
  createdAt: string;
  startsAt: string | null;
  endsAt: string | null;
  customer: { id: string; customerCode: string | null; user: { name: string } } | null;
  auctionAccount: { id: string; platform: string; email: string } | null;
};

type GrantPage = { data: Grant[]; total: number; limit: number; offset: number };
type BrokerOption = { id: string; brokerCode: string; user: { name: string } };
type DealerOption = { id: string; name: string };

const mockUseGet = jest.fn();
const mockPost = jest.fn();
const mockShowToast = jest.fn();

let mockRole = 'admin';
let grantsState: QueryState<GrantPage>;
let brokersState: QueryState<{
  data: BrokerOption[];
  total: number;
  limit: number;
  offset: number;
}>;
let dealersState: QueryState<{
  data: DealerOption[];
  total: number;
  limit: number;
  offset: number;
}>;

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('@/components/shared/page-skeleton', () => ({
  PageSkeleton: () => <div data-testid="page-skeleton" />,
}));

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string) => mockUseGet(url),
}));

jest.mock('@/lib/api', () => ({
  post: (...args: unknown[]) => mockPost(...args),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (selector: (state: { user: { role: string } }) => unknown) =>
    selector({ user: { role: mockRole } }),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

const makeGrant = (overrides: Partial<Grant> = {}): Grant => ({
  id: 'g1',
  status: 'active',
  canPlacePreBids: true,
  canPlaceLiveBids: false,
  canViewInvoices: true,
  canViewPayments: false,
  hideMaxBidFromCustomer: false,
  requireLogoutCode: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  startsAt: null,
  endsAt: null,
  customer: { id: 'cust-1', customerCode: 'CUST-1', user: { name: 'Alice Buyer' } },
  auctionAccount: { id: 'acct-1', platform: 'copart', email: 'alice@copart.test' },
  ...overrides,
});

const grants: Grant[] = [
  makeGrant({ startsAt: '2026-01-02T00:00:00.000Z', endsAt: '2026-06-02T00:00:00.000Z' }),
  makeGrant({
    id: 'g2',
    status: 'suspended',
    canPlacePreBids: false,
    canPlaceLiveBids: true,
    canViewInvoices: false,
    canViewPayments: true,
    hideMaxBidFromCustomer: true,
    requireLogoutCode: true,
    customer: null,
    auctionAccount: null,
  }),
  makeGrant({
    id: 'g3',
    status: 'revoked',
    canPlacePreBids: false,
    canViewInvoices: false,
    customer: { id: 'cust-3', customerCode: null, user: { name: 'Carol Buyer' } },
    auctionAccount: { id: 'acct-3', platform: 'iaai', email: 'carol@iaai.test' },
  }),
];

const summaryCard = (label: string) =>
  screen.getByText(label).closest('.rounded-xl') as HTMLElement;

const grantRow = (text: string) => screen.getByText(text).closest('.rounded-lg') as HTMLElement;

beforeEach(() => {
  mockRole = 'admin';
  mockUseGet.mockReset();
  mockPost.mockReset();
  mockShowToast.mockReset();

  grantsState = {
    data: { data: grants, total: 12, limit: 10, offset: 0 },
    loading: false,
    error: null,
  };
  brokersState = { data: null, loading: false, error: null };
  dealersState = { data: null, loading: false, error: null };

  mockUseGet.mockImplementation((url: string) => {
    if (url.startsWith('/auction-account-access-grants')) return grantsState;
    if (url.startsWith('/brokers')) return brokersState;
    if (url.startsWith('/dealers')) return dealersState;
    return { data: null, loading: false, error: null };
  });
});

describe('BrokerAccessPage', () => {
  it('renders the grant summary and rows', () => {
    render(<BrokerAccessPage />);

    expect(screen.getByRole('heading', { name: 'Broker Access Management' })).toBeInTheDocument();
    expect(within(summaryCard('Active (this page)')).getByText('1')).toBeInTheDocument();
    expect(within(summaryCard('Suspended (this page)')).getByText('1')).toBeInTheDocument();
    expect(within(summaryCard('Revoked (this page)')).getByText('1')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /Alice Buyer/ })).toHaveAttribute(
      'href',
      '/customers/cust-1',
    );
    expect(screen.getByText('COPART — alice@copart.test')).toBeInTheDocument();
    expect(screen.getByText('IAAI — carol@iaai.test')).toBeInTheDocument();
    expect(screen.getByText('Unknown customer')).toBeInTheDocument();
    expect(screen.getByText('Unknown account')).toBeInTheDocument();

    expect(screen.getByText('Pre-bids')).toBeInTheDocument();
    expect(screen.getByText('Live bids')).toBeInTheDocument();
    expect(screen.getAllByText('Invoices')).toHaveLength(1);
    expect(screen.getByText('Payments')).toBeInTheDocument();
    expect(screen.getByText('Max-bid hidden')).toBeInTheDocument();
    expect(screen.getByText('Logout code')).toBeInTheDocument();

    expect(screen.getByText('active')).toBeInTheDocument();
    expect(screen.getByText('suspended')).toBeInTheDocument();
    expect(screen.getByText('revoked')).toBeInTheDocument();

    expect(screen.getByText(/^From /)).toHaveTextContent(
      `From ${new Date('2026-01-02T00:00:00.000Z').toLocaleDateString()} · Expires ${new Date(
        '2026-06-02T00:00:00.000Z',
      ).toLocaleDateString()}`,
    );

    expect(within(grantRow('active')).getByRole('button', { name: 'Suspend' })).toBeInTheDocument();
    expect(within(grantRow('active')).getByRole('button', { name: 'Revoke' })).toBeInTheDocument();
    expect(
      within(grantRow('suspended')).getByRole('button', { name: 'Reinstate' }),
    ).toBeInTheDocument();
    expect(within(grantRow('revoked')).queryByRole('button')).not.toBeInTheDocument();

    expect(screen.getByText('12 total · page 1 of 2')).toBeInTheDocument();
  });

  it('shows the loading skeleton while grants load', () => {
    grantsState = { data: null, loading: true, error: null };
    render(<BrokerAccessPage />);

    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
    expect(screen.queryByText('No grants match the current filters.')).not.toBeInTheDocument();
  });

  it('shows the error fallback and toast when grants fail', () => {
    grantsState = { data: null, loading: false, error: 'Grants down' };
    render(<BrokerAccessPage />);

    expect(screen.getByText('Unable to load broker access grants')).toBeInTheDocument();
    expect(screen.getByText('Grants down')).toBeInTheDocument();
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Unable to load grants',
      description: 'Grants down',
      variant: 'error',
    });
  });

  it('shows an empty state when no grants match', () => {
    grantsState = {
      data: { data: [], total: 0, limit: 10, offset: 0 },
      loading: false,
      error: null,
    };
    render(<BrokerAccessPage />);

    expect(screen.getByText('No grants match the current filters.')).toBeInTheDocument();
    expect(screen.queryByText(/total · page/)).not.toBeInTheDocument();
  });

  it('falls back to id inputs when no broker or dealer options load', () => {
    render(<BrokerAccessPage />);

    expect(screen.getByPlaceholderText('Filter by broker ID')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Filter by dealer ID')).toBeInTheDocument();
  });

  it('filters grants by broker, dealer and status', () => {
    brokersState = {
      data: {
        data: [{ id: 'b1', brokerCode: 'BR-1', user: { name: 'Broker One' } }],
        total: 1,
        limit: 100,
        offset: 0,
      },
      loading: false,
      error: null,
    };
    dealersState = {
      data: { data: [{ id: 'd1', name: 'Dealer One' }], total: 1, limit: 100, offset: 0 },
      loading: false,
      error: null,
    };
    render(<BrokerAccessPage />);

    fireEvent.change(screen.getByLabelText('Broker'), { target: { value: 'b1' } });
    fireEvent.change(screen.getByLabelText('Dealer'), { target: { value: 'd1' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'active' } });

    expect(mockUseGet).toHaveBeenCalledWith(
      '/auction-account-access-grants?limit=10&offset=0&brokerId=b1&dealerId=d1&status=active&_v=0',
    );
    expect(screen.getByRole('option', { name: 'Broker One (BR-1)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Dealer One' })).toBeInTheDocument();
  });

  it('hides the dealer filter for non-admins', () => {
    mockRole = 'dealer';
    render(<BrokerAccessPage />);

    expect(screen.queryByPlaceholderText('Filter by dealer ID')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Filter by broker ID')).toBeInTheDocument();
  });

  it('suspends a grant and refetches the list', async () => {
    mockPost.mockResolvedValue(undefined);
    render(<BrokerAccessPage />);

    fireEvent.click(within(grantRow('active')).getByRole('button', { name: 'Suspend' }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/auction-account-access-grants/g1/suspend', {}),
    );
    expect(mockShowToast).toHaveBeenCalledWith({ title: 'Grant suspended', variant: 'success' });
    expect(mockUseGet).toHaveBeenCalledWith(expect.stringContaining('_v=1'));
  });

  it('reinstates a suspended grant', async () => {
    mockPost.mockResolvedValue(undefined);
    render(<BrokerAccessPage />);

    fireEvent.click(within(grantRow('suspended')).getByRole('button', { name: 'Reinstate' }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/auction-account-access-grants/g2/reinstate', {}),
    );
    expect(mockShowToast).toHaveBeenCalledWith({ title: 'Grant reinstated', variant: 'success' });
  });

  it('only revokes a grant after confirmation', async () => {
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false);
    mockPost.mockResolvedValue(undefined);
    render(<BrokerAccessPage />);

    const revoke = within(grantRow('active')).getByRole('button', { name: 'Revoke' });
    fireEvent.click(revoke);
    expect(confirmSpy).toHaveBeenCalledWith('Revoke this access grant? This cannot be undone.');
    expect(mockPost).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    fireEvent.click(revoke);
    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/auction-account-access-grants/g1/revoke', {}),
    );
    expect(mockShowToast).toHaveBeenCalledWith({ title: 'Grant revoked', variant: 'success' });
    confirmSpy.mockRestore();
  });

  it('reports a failed grant action', async () => {
    mockPost.mockRejectedValue(new Error('Not allowed'));
    render(<BrokerAccessPage />);

    fireEvent.click(within(grantRow('active')).getByRole('button', { name: 'Suspend' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Failed to suspend',
        description: 'Not allowed',
        variant: 'error',
      }),
    );
    expect(mockUseGet).not.toHaveBeenCalledWith(expect.stringContaining('_v=1'));
  });

  it('paginates the grant list', () => {
    render(<BrokerAccessPage />);

    const pager = screen.getByText('12 total · page 1 of 2').parentElement as HTMLElement;
    const [previous, next] = within(pager).getAllByRole('button');

    expect(previous).toBeDisabled();
    fireEvent.click(next);

    expect(screen.getByText('12 total · page 2 of 2')).toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith(
      '/auction-account-access-grants?limit=10&offset=10&_v=0',
    );
    expect(next).toBeDisabled();

    fireEvent.click(previous);
    expect(screen.getByText('12 total · page 1 of 2')).toBeInTheDocument();
  });
});
