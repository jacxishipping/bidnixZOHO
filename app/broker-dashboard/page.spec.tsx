import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import BrokerControlCenterPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

type BidStatus = 'pending' | 'submitted' | 'outbid' | 'won' | 'lost' | 'cancelled';

type Bid = {
  id: string;
  amount: number | string | null;
  vehicleId: string;
  status: BidStatus;
  createdAt: string;
  approvedAmount: number | string | null;
  vehicle: { lotNumber: string; year: number | null; make: string | null; model: string | null };
  customer: { id: string; name: string } | null;
};

type GrantStatus = 'active' | 'suspended' | 'revoked';

type GrantSummary = {
  id: string;
  status: GrantStatus;
  endsAt: string | null;
  requireLogoutCode: boolean;
  customer: { id: string; user: { name: string }; customerCode: string | null } | null;
  auctionAccount: { platform: string; email: string } | null;
};

type CustomerItem = {
  id: string;
  customerCode: string | null;
  user: { name: string; email: string };
};

const mockUseGet = jest.fn();
const mockShowToast = jest.fn();
const mockPatch = jest.fn();

let mockBidsState: QueryState<{ data: Bid[]; total: number; limit: number; offset: number }>;
let mockGrantsState: QueryState<{
  data: GrantSummary[];
  total: number;
  limit: number;
  offset: number;
}>;
let mockCustomersState: QueryState<{
  data: CustomerItem[];
  total: number;
  limit: number;
  offset: number;
}>;

const DAY_MS = 24 * 60 * 60 * 1000;

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string, deps?: unknown[]) => mockUseGet(url, deps),
}));

jest.mock('@/lib/api', () => ({
  patch: (...args: unknown[]) => mockPatch(...args),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

const bid = (overrides: Partial<Bid> = {}): Bid => ({
  id: 'bid-1',
  amount: 1000,
  vehicleId: 'lot-1111-aaaa',
  status: 'pending',
  createdAt: '2026-03-01T10:00:00.000Z',
  approvedAmount: null,
  vehicle: { lotNumber: '111', year: 2020, make: 'Ford', model: 'F-150' },
  customer: { id: 'customer-1', name: 'Customer One' },
  ...overrides,
});

const bids: Bid[] = [
  bid(),
  bid({
    id: 'bid-2',
    amount: null,
    vehicleId: 'lot-2222-bbbb',
    status: 'won',
    createdAt: '2026-03-03T10:00:00.000Z',
    approvedAmount: 500,
    vehicle: { lotNumber: '222', year: null, make: null, model: null },
    customer: null,
  }),
  bid({
    id: 'bid-3',
    amount: 250,
    vehicleId: 'lot-3333-cccc',
    status: 'outbid',
    createdAt: '2026-03-02T10:00:00.000Z',
    vehicle: { lotNumber: '333', year: 2021, make: 'Kia', model: 'Rio' },
  }),
  bid({
    id: 'bid-4',
    amount: 99,
    vehicleId: 'lot-4444-dddd',
    status: 'cancelled',
    createdAt: '2026-02-20T10:00:00.000Z',
    vehicle: { lotNumber: '444', year: 2018, make: 'GMC', model: 'Sierra' },
  }),
];

const grant = (overrides: Partial<GrantSummary> = {}): GrantSummary => ({
  id: 'grant-1',
  status: 'active',
  endsAt: new Date(Date.now() + 3 * DAY_MS).toISOString(),
  requireLogoutCode: true,
  customer: { id: 'customer-1', user: { name: 'Grant One' }, customerCode: 'C-1' },
  auctionAccount: { platform: 'copart', email: 'one@copart.com' },
  ...overrides,
});

const grants: GrantSummary[] = [
  grant(),
  grant({
    id: 'grant-2',
    endsAt: null,
    requireLogoutCode: false,
    customer: null,
    auctionAccount: null,
  }),
];

const customers: CustomerItem[] = [
  { id: 'customer-1', customerCode: 'C-1', user: { name: 'Customer One', email: 'c1@x.com' } },
  { id: 'customer-2', customerCode: null, user: { name: 'Customer Two', email: 'c2@x.com' } },
];

const statCard = (label: string) => screen.getAllByText(label)[0].closest('a') as HTMLElement;

const bidRequestsCard = () =>
  screen.getByText('Customer Bid Requests').parentElement?.parentElement as HTMLElement;

const alertContaining = (text: RegExp) => screen.getByText(text).closest('div') as HTMLElement;

beforeEach(() => {
  mockUseGet.mockReset();
  mockShowToast.mockReset();
  mockPatch.mockReset();

  mockBidsState = {
    data: { data: bids, total: bids.length, limit: 100, offset: 0 },
    loading: false,
    error: null,
  };
  mockGrantsState = {
    data: { data: grants, total: 6, limit: 50, offset: 0 },
    loading: false,
    error: null,
  };
  mockCustomersState = {
    data: { data: customers, total: 12, limit: 100, offset: 0 },
    loading: false,
    error: null,
  };

  mockUseGet.mockImplementation((url: string) => {
    if (url.startsWith('/bids')) return mockBidsState;
    if (url.startsWith('/auction-account-access-grants')) return mockGrantsState;
    if (url.startsWith('/customers')) return mockCustomersState;
    return { data: null, loading: false, error: null };
  });
});

describe('BrokerControlCenterPage', () => {
  it('renders the header, stats, grants, bids, and quick actions', () => {
    render(<BrokerControlCenterPage />);

    expect(screen.getByRole('heading', { name: 'Control Center' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Manage your auction access grants, monitor bids, and serve your customers.',
      ),
    ).toBeInTheDocument();

    expect(mockUseGet).toHaveBeenCalledWith('/bids?limit=100&offset=0', [0]);
    expect(mockUseGet).toHaveBeenCalledWith(
      '/auction-account-access-grants?status=active&limit=50&offset=0',
      undefined,
    );
    expect(mockUseGet).toHaveBeenCalledWith('/customers?limit=100&offset=0', undefined);

    expect(within(statCard('Active Grants')).getByText('6')).toBeInTheDocument();
    expect(within(statCard('Customers')).getByText('12')).toBeInTheDocument();
    expect(within(statCard('Open Bids')).getByText('2')).toBeInTheDocument();
    expect(within(statCard('Won Bids')).getByText('1')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Review Requests (1)' })).toHaveAttribute(
      'href',
      '/bids?status=pending',
    );
    expect(screen.getAllByRole('link', { name: 'Search Vehicles' })).toHaveLength(2);

    // Grants card
    expect(screen.getByText('Grant One')).toBeInTheDocument();
    expect(screen.getByText('#C-1')).toBeInTheDocument();
    expect(screen.getByText('Logout code')).toBeInTheDocument();
    expect(screen.getByText('Copart — one@copart.com')).toBeInTheDocument();
    expect(screen.getByText('Global')).toBeInTheDocument();
    expect(screen.getByText('Unknown account')).toBeInTheDocument();
    expect(
      screen.getByText(`Expires ${new Date(grants[0].endsAt as string).toLocaleDateString()}`),
    ).toBeInTheDocument();

    // Recent bids card
    const recentBids = screen.getByText('Recent Bids').parentElement?.parentElement as HTMLElement;
    const recentItems = within(recentBids).getAllByRole('listitem');

    expect(recentItems).toHaveLength(4);
    expect(within(recentItems[0]).getByText('Vehicle lot-2222')).toBeInTheDocument();
    expect(within(recentItems[0]).getByText('Hidden')).toBeInTheDocument();
    expect(
      within(recentItems[0]).getByText(
        new Date(bids[1].createdAt).toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        }),
      ),
    ).toBeInTheDocument();
    expect(within(recentItems[1]).getByText('Vehicle lot-3333')).toBeInTheDocument();
    expect(within(recentItems[2]).getByText('Vehicle lot-1111')).toBeInTheDocument();
    expect(within(recentItems[2]).getAllByText('$1,000')).toHaveLength(1);

    // Quick actions
    expect(screen.getByRole('link', { name: 'Manage Assignments' })).toHaveAttribute(
      'href',
      '/auction-accounts/assignments',
    );
    expect(screen.getByRole('link', { name: 'My Watchlist' })).toHaveAttribute(
      'href',
      '/watchlist',
    );
  });

  it('shows the loading skeleton while every request is loading', () => {
    const empty = { data: null, loading: true, error: null };

    mockBidsState = empty;
    mockGrantsState = empty;
    mockCustomersState = empty;

    const { container } = render(<BrokerControlCenterPage />);

    expect(container.querySelector('.animate-pulse')).not.toBeNull();
  });

  it('shows the error fallback when bids fail without data', () => {
    mockBidsState = { data: null, loading: false, error: 'Bids exploded' };
    mockGrantsState = { data: null, loading: false, error: null };
    render(<BrokerControlCenterPage />);

    expect(screen.getByText('Unable to load control center')).toBeInTheDocument();
    expect(screen.getByText('Bids exploded')).toBeInTheDocument();
  });

  it('keeps rendering when only the customers request fails', () => {
    mockCustomersState = { data: null, loading: false, error: 'Customers exploded' };
    render(<BrokerControlCenterPage />);

    expect(screen.queryByText('Unable to load control center')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Control Center' })).toBeInTheDocument();
    expect(within(statCard('Customers')).getByText('0')).toBeInTheDocument();
  });

  it('hides the alerts when nothing is expiring or locked', () => {
    mockGrantsState = {
      data: {
        data: [
          grant({
            endsAt: new Date(Date.now() + 30 * DAY_MS).toISOString(),
            requireLogoutCode: false,
          }),
        ],
        total: 1,
        limit: 50,
        offset: 0,
      },
      loading: false,
      error: null,
    };
    render(<BrokerControlCenterPage />);

    expect(screen.queryByText(/expiring within 7 days/)).not.toBeInTheDocument();
    expect(screen.queryByText(/logout code/)).not.toBeInTheDocument();
  });

  it('pluralizes the expiring and logout alerts', () => {
    mockGrantsState = {
      data: {
        data: [grant(), grant({ id: 'grant-3', customer: { ...grants[0].customer!, id: 'c3' } })],
        total: 2,
        limit: 50,
        offset: 0,
      },
      loading: false,
      error: null,
    };
    render(<BrokerControlCenterPage />);

    expect(screen.getByText('access grants expiring within 7 days.')).toBeInTheDocument();
    expect(within(alertContaining(/expiring within 7 days/)).getByText('2')).toBeInTheDocument();
    expect(screen.getByText('customers require a logout code.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review' })).toHaveAttribute(
      'href',
      '/auction-accounts/assignments',
    );
  });

  it('lists only the first five grants with a link to the rest', () => {
    mockGrantsState = {
      data: {
        data: Array.from({ length: 6 }, (_, index) => grant({ id: `grant-${index}` })),
        total: 6,
        limit: 50,
        offset: 0,
      },
      loading: false,
      error: null,
    };
    render(<BrokerControlCenterPage />);

    expect(screen.getByText('+1 more grants')).toHaveAttribute(
      'href',
      '/auction-accounts/assignments',
    );
    expect(screen.getAllByText('Grant One')).toHaveLength(5);
  });

  it('renders a single expiring grant with singular wording', () => {
    mockGrantsState = {
      data: { data: [grant()], total: 1, limit: 50, offset: 0 },
      loading: false,
      error: null,
    };
    render(<BrokerControlCenterPage />);

    expect(screen.getByText('access grant expiring within 7 days.')).toBeInTheDocument();
    expect(screen.getByText('customer requires a logout code.')).toBeInTheDocument();
  });

  it('lists pending bid requests and caps them at five', () => {
    const pending = Array.from({ length: 7 }, (_, index) =>
      bid({
        id: `pending-${index}`,
        vehicle: { lotNumber: `90${index}`, year: null, make: null, model: null },
        amount: index === 0 ? null : index * 100,
        customer: index === 1 ? null : { id: `customer-${index}`, name: `Customer ${index}` },
      }),
    );

    mockBidsState = {
      data: { data: pending, total: pending.length, limit: 100, offset: 0 },
      loading: false,
      error: null,
    };
    render(<BrokerControlCenterPage />);

    const card = within(bidRequestsCard());

    expect(card.getByText('7 awaiting review')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review Requests (7)' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review all pending requests' })).toHaveAttribute(
      'href',
      '/bids?status=pending',
    );
    expect(screen.getAllByRole('button', { name: 'Approve' })).toHaveLength(5);
    expect(screen.getByText('Lot 900 - Lot 900')).toBeInTheDocument();
    expect(screen.getByText(/requested an undisclosed amount/)).toBeInTheDocument();
    expect(screen.getByText(/Customer requested/)).toBeInTheDocument();
    expect(screen.getByText(/requested \$100/)).toBeInTheDocument();
  });

  it('approves a pending request and refreshes the bids', async () => {
    mockPatch.mockResolvedValueOnce({ id: 'bid-1' });
    render(<BrokerControlCenterPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));

    await waitFor(() =>
      expect(mockPatch).toHaveBeenCalledWith('/bids/bid-1/approval', { approved: true }),
    );
    await waitFor(() => expect(mockUseGet).toHaveBeenCalledWith('/bids?limit=100&offset=0', [1]));

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Bid approved',
      description: 'Lot 111 has been approved.',
      variant: 'success',
    });
  });

  it('rejects a pending request', async () => {
    mockPatch.mockResolvedValueOnce({ id: 'bid-1' });
    render(<BrokerControlCenterPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));

    await waitFor(() =>
      expect(mockPatch).toHaveBeenCalledWith('/bids/bid-1/approval', { approved: false }),
    );

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Bid rejected',
      description: 'Lot 111 has been rejected.',
      variant: 'info',
    });
  });

  it('reports a review failure and re-enables the buttons', async () => {
    mockPatch.mockRejectedValueOnce(new Error('Grant expired'));
    render(<BrokerControlCenterPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Review failed',
        description: 'Grant expired',
        variant: 'error',
      }),
    );

    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
    expect(mockUseGet).toHaveBeenCalledWith('/bids?limit=100&offset=0', [0]);
  });

  it('renders the empty states', () => {
    mockBidsState = {
      data: { data: [], total: 0, limit: 100, offset: 0 },
      loading: false,
      error: null,
    };
    mockGrantsState = {
      data: { data: [], total: 0, limit: 50, offset: 0 },
      loading: false,
      error: null,
    };
    mockCustomersState = {
      data: { data: [], total: 0, limit: 100, offset: 0 },
      loading: false,
      error: null,
    };
    render(<BrokerControlCenterPage />);

    expect(screen.queryByText('Customer Bid Requests')).not.toBeInTheDocument();
    expect(screen.getByText(/No active access grants\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Set one up' })).toHaveAttribute(
      'href',
      '/auction-accounts/assignments',
    );
    expect(screen.getByText('No bids placed yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review Requests' })).toHaveAttribute(
      'href',
      '/bids?status=pending',
    );
  });
});
