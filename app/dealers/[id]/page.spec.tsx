import { act, fireEvent, render, screen } from '@testing-library/react';

import DealerDetailPage from './page';

type QueryState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  errorInfo?: { status: number } | null;
};

type Dealer = {
  id: string;
  name: string;
  owner: { id: string; name: string; email: string };
  createdAt: string;
  updatedAt: string;
  auctionAccounts: Array<{
    id: string;
    platform: string;
    email: string;
    status: string;
    createdAt: string;
  }>;
};

type TeamMember = {
  id: string;
  name: string;
  email: string;
  role: 'dealer' | 'broker' | 'customer';
  profileId: string | null;
  profileCode: string | null;
  createdAt: string;
};

type Broker = {
  id: string;
  user: { name: string; email: string };
  brokerCode: string;
  performance: { totalBids: number; winRate: number };
};

type Bid = {
  id: string;
  amount: number | string;
  status: string;
  vehicleId: string;
  brokerId: string;
  createdAt: string;
};

type Vehicle = {
  id: string;
  lotNumber: string;
  year: number | null;
  make: string | null;
  model: string | null;
  platform: string;
  status: string;
  purchase: { totalCost: number | string } | null;
  createdAt: string;
};

const mockUseGet = jest.fn();
const mockPatch = jest.fn();
const mockShowToast = jest.fn();
const mockNotFound = jest.fn();
let mockUser: { role: string } | null = { role: 'admin' };

let mockDealerState: QueryState<Dealer>;
let mockTeamState: QueryState<TeamMember[]>;
let mockBrokersState: QueryState<{ data: Broker[]; total: number }>;
let mockBidsState: QueryState<{ data: Bid[]; total: number }>;
let mockWonBidsState: QueryState<{ data: Bid[]; total: number }>;
let mockWonLotsState: QueryState<{ data: Vehicle[]; total: number }>;
let mockPurchasesState: QueryState<{
  data: Array<Record<string, unknown>>;
  total: number;
  summary?: { totalRevenue: number };
}>;

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('@/components/shared/page-header', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    PageHeader: ({
      title,
      description,
      badge,
    }: {
      title: string;
      description?: string;
      badge?: { label: string };
    }) =>
      React.createElement(
        'div',
        null,
        React.createElement('h1', null, title),
        description ? React.createElement('p', null, description) : null,
        badge ? React.createElement('span', null, badge.label) : null,
      ),
  };
});

jest.mock('@/components/shared/page-skeleton', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    PageSkeleton: () => React.createElement('div', { 'data-testid': 'page-skeleton' }),
  };
});

jest.mock('@/components/shared/api-fallback', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    ApiFallback: ({ title, message }: { title: string; message?: string }) =>
      React.createElement(
        'div',
        { 'data-testid': 'api-fallback' },
        message ? `${title}: ${message}` : title,
      ),
  };
});

jest.mock('next/navigation', () => ({
  notFound: () => mockNotFound(),
}));

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string | null) => mockUseGet(url),
}));

jest.mock('@/lib/api', () => ({
  patch: (...args: unknown[]) => mockPatch(...args),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (selector: (state: { user: { role: string } | null }) => unknown) =>
    selector({ user: mockUser }),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

const dealer: Dealer = {
  id: 'dealer-1',
  name: 'Acme Motors',
  owner: { id: 'owner-1', name: 'Jane Owner', email: 'owner@example.com' },
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-02-01T10:00:00.000Z',
  auctionAccounts: [
    {
      id: 'acct-1',
      platform: 'copart',
      email: 'copart@example.com',
      status: 'active',
      createdAt: '2026-01-10T10:00:00.000Z',
    },
  ],
};

const teamMember: TeamMember = {
  id: 'tm-1',
  name: 'Janet Broker',
  email: 'janet@example.com',
  role: 'broker',
  profileId: 'bro-1',
  profileCode: 'BRK-1',
  createdAt: '2026-01-05T10:00:00.000Z',
};

const broker: Broker = {
  id: 'bro-1',
  user: { name: 'Bob Broker', email: 'bob@example.com' },
  brokerCode: 'BRK-9',
  performance: { totalBids: 12, winRate: 0.625 },
};

const bid: Bid = {
  id: 'bid-1',
  amount: 5000,
  status: 'won',
  vehicleId: 'vehicle-12345678',
  brokerId: 'broker-12345678',
  createdAt: '2026-01-20T10:00:00.000Z',
};

const wonLot: Vehicle = {
  id: 'veh-1',
  lotNumber: '555',
  year: 2019,
  make: 'Toyota',
  model: 'Camry',
  platform: 'copart',
  status: 'won',
  purchase: { totalCost: 8500 },
  createdAt: '2026-01-15T10:00:00.000Z',
};

const pendingLot: Vehicle = {
  ...wonLot,
  id: 'veh-2',
  lotNumber: '666',
  year: null,
  make: null,
  model: null,
  purchase: null,
};

const formatDate = (value: string) =>
  new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value));

const resolvedParams = (id: string) =>
  Object.assign(Promise.resolve({ id }), {
    status: 'fulfilled',
    value: { id },
  }) as unknown as Promise<{
    id: string;
  }>;

const renderPage = () => render(<DealerDetailPage params={resolvedParams('dealer-1')} />);

const summaryValue = (label: string) =>
  screen.getAllByText(label)[0].parentElement?.querySelectorAll('p')[1].textContent;

beforeEach(() => {
  mockUseGet.mockReset();
  mockPatch.mockReset();
  mockShowToast.mockReset();
  mockNotFound.mockReset();
  mockUser = { role: 'admin' };

  mockDealerState = { data: dealer, loading: false, error: null, errorInfo: null };
  mockTeamState = { data: [teamMember], loading: false, error: null };
  mockBrokersState = { data: { data: [broker], total: 1 }, loading: false, error: null };
  mockBidsState = { data: { data: [bid], total: 7 }, loading: false, error: null };
  mockWonBidsState = { data: { data: [], total: 4 }, loading: false, error: null };
  mockWonLotsState = {
    data: { data: [wonLot, pendingLot], total: 2 },
    loading: false,
    error: null,
  };
  mockPurchasesState = {
    data: { data: [], total: 0, summary: { totalRevenue: 12345 } },
    loading: false,
    error: null,
  };

  mockUseGet.mockImplementation((url: string | null) => {
    if (!url) return { data: null, loading: false, error: null };
    if (url === '/dealers/dealer-1') return mockDealerState;
    if (url === '/dealers/dealer-1/users') return mockTeamState;
    if (url.startsWith('/brokers')) return mockBrokersState;
    if (url.includes('status=won') && url.startsWith('/bids')) return mockWonBidsState;
    if (url.startsWith('/bids')) return mockBidsState;
    if (url.startsWith('/vehicles')) return mockWonLotsState;
    if (url.startsWith('/purchases')) return mockPurchasesState;
    return { data: null, loading: false, error: null };
  });
});

describe('DealerDetailPage', () => {
  it('renders the dealer overview and summary cards', () => {
    renderPage();

    expect(screen.getByRole('heading', { name: 'Acme Motors' })).toBeInTheDocument();
    expect(screen.getByText('Owner: Jane Owner (owner@example.com)')).toBeInTheDocument();
    expect(screen.getByText('Dealer')).toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith('/dealers/dealer-1');
    expect(mockUseGet).toHaveBeenCalledWith('/dealers/dealer-1/users');
    expect(mockUseGet).toHaveBeenCalledWith('/brokers?dealerId=dealer-1&limit=50&offset=0');
    expect(mockUseGet).toHaveBeenCalledWith('/bids?dealerId=dealer-1&limit=20&offset=0');
    expect(mockUseGet).toHaveBeenCalledWith('/bids?dealerId=dealer-1&status=won&limit=1&offset=0');
    expect(mockUseGet).toHaveBeenCalledWith(
      '/vehicles?dealerId=dealer-1&status=won&limit=20&offset=0',
    );
    expect(mockUseGet).toHaveBeenCalledWith(
      '/purchases?dealerId=dealer-1&includeSummary=true&limit=20&offset=0',
    );

    expect(summaryValue('Brokers')).toBe('1');
    expect(summaryValue('Total Bids')).toBe('7');
    expect(summaryValue('Won Bids')).toBe('4');
    expect(summaryValue('Won Lot Value')).toBe('$12,345.00');

    expect(screen.getByRole('tablist', { name: 'Dealer details tabs' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Overview/ })).toHaveAttribute('aria-selected', 'true');

    expect(screen.getByText('Dealer Overview')).toBeInTheDocument();
    expect(screen.getByText('dealer-1')).toBeInTheDocument();
    expect(screen.getByText('owner@example.com')).toBeInTheDocument();
    expect(screen.getByText(formatDate(dealer.createdAt))).toBeInTheDocument();
    expect(screen.getByText(formatDate(dealer.updatedAt))).toBeInTheDocument();
  });

  it('lists linked auction accounts', () => {
    renderPage();

    fireEvent.click(screen.getByRole('tab', { name: /Accounts/ }));

    expect(screen.getByText('Linked Auction Accounts')).toBeInTheDocument();
    expect(screen.getByText('COPART')).toBeInTheDocument();
    expect(screen.getByText('copart@example.com')).toBeInTheDocument();
    expect(screen.getByText('active')).toBeInTheDocument();
    expect(screen.getByText(formatDate(dealer.auctionAccounts[0].createdAt))).toBeInTheDocument();
  });

  it('shows empty states for accounts, brokers, won lots and bids', () => {
    mockDealerState = {
      data: { ...dealer, auctionAccounts: [] },
      loading: false,
      error: null,
      errorInfo: null,
    };
    mockBrokersState = { data: { data: [], total: 0 }, loading: false, error: null };
    mockBidsState = { data: { data: [], total: 0 }, loading: false, error: null };
    mockWonLotsState = { data: { data: [], total: 0 }, loading: false, error: null };
    renderPage();

    fireEvent.click(screen.getByRole('tab', { name: /Accounts/ }));
    expect(screen.getByText('No auction accounts are linked to this dealer.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Brokers/ }));
    expect(screen.getByText('No brokers are assigned to this dealer.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Won Lots/ }));
    expect(screen.getByText('No won lots found for this dealer.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Bids/ }));
    expect(screen.getByText('No bids found for this dealer.')).toBeInTheDocument();
  });

  it('renders the brokers tab', () => {
    renderPage();

    fireEvent.click(screen.getByRole('tab', { name: /Brokers/ }));

    expect(screen.getByRole('heading', { name: 'Brokers (1)' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bob Broker' })).toHaveAttribute(
      'href',
      '/brokers/bro-1',
    );
    expect(screen.getByText('bob@example.com')).toBeInTheDocument();
    expect(screen.getByText('BRK-9')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('62.5%')).toBeInTheDocument();
  });

  it('renders the won lots tab with purchase totals', () => {
    renderPage();

    fireEvent.click(screen.getByRole('tab', { name: /Won Lots/ }));

    expect(screen.getByRole('link', { name: '555' })).toHaveAttribute('href', '/vehicles/veh-1');
    expect(screen.getByText('2019 Toyota Camry')).toBeInTheDocument();
    expect(screen.getByText('$8,500.00')).toBeInTheDocument();
    expect(screen.getByText('Vehicle record')).toBeInTheDocument();
    expect(screen.getByText('Pending')).toBeInTheDocument();
    expect(screen.getAllByText('won')).toHaveLength(2);
  });

  it('renders the bids tab with shortened ids', () => {
    renderPage();

    fireEvent.click(screen.getByRole('tab', { name: /Bids/ }));

    expect(screen.getByRole('heading', { name: 'Recent Bids' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '$5,000.00' })).toHaveAttribute('href', '/bids/bid-1');
    expect(screen.getByRole('link', { name: 'vehicle-...' })).toHaveAttribute(
      'href',
      '/vehicles/vehicle-12345678',
    );
    expect(screen.getByText('broker-1...')).toBeInTheDocument();
    expect(screen.getByText(formatDate(bid.createdAt))).toBeInTheDocument();
  });

  it('edits a team member', async () => {
    mockPatch.mockResolvedValue({
      ...teamMember,
      name: 'Janet Updated',
      email: 'janet.new@example.com',
    });
    renderPage();

    fireEvent.click(screen.getByRole('tab', { name: /Team/ }));
    expect(screen.getByRole('heading', { name: 'Team Members' })).toBeInTheDocument();
    expect(screen.getByText('Janet Broker')).toBeInTheDocument();
    expect(screen.getByText('BRK-1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Edit/ }));
    expect(screen.getByText('Edit Team Member')).toBeInTheDocument();
    expect(screen.getByLabelText('Full name')).toHaveValue('Janet Broker');

    fireEvent.change(screen.getByLabelText('Full name'), {
      target: { value: 'Janet Updated' },
    });
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'janet.new@example.com' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save Member' }));
    });

    expect(mockPatch).toHaveBeenCalledWith('/dealers/dealer-1/users/tm-1', {
      name: 'Janet Updated',
      email: 'janet.new@example.com',
    });
    expect(screen.getByText('Janet Updated')).toBeInTheDocument();
    expect(screen.queryByText('Edit Team Member')).not.toBeInTheDocument();
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Team member updated',
      description: 'Profile updated. A verification email was sent to the new address.',
      variant: 'success',
    });
  });

  it('reports a team member update failure', async () => {
    mockPatch.mockRejectedValue(new Error('Email already in use'));
    renderPage();

    fireEvent.click(screen.getByRole('tab', { name: /Team/ }));
    fireEvent.click(screen.getByRole('button', { name: /Edit/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save Member' }));
    });

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Update failed',
      description: 'Email already in use',
      variant: 'error',
    });
    expect(screen.getByText('Edit Team Member')).toBeInTheDocument();
  });

  it('hides team management from roles that cannot manage it', () => {
    mockUser = { role: 'broker' };
    renderPage();

    expect(mockUseGet).toHaveBeenCalledWith(null);

    fireEvent.click(screen.getByRole('tab', { name: /Team/ }));

    expect(screen.queryByRole('heading', { name: 'Team Members' })).not.toBeInTheDocument();
  });

  it('shows the team load error', () => {
    mockTeamState = { data: null, loading: false, error: 'Team offline' };
    renderPage();

    fireEvent.click(screen.getByRole('tab', { name: /Team/ }));

    expect(screen.getByTestId('api-fallback')).toHaveTextContent(
      'Unable to load team members: Team offline',
    );
  });

  it('shows the skeleton while loading', () => {
    mockDealerState = { data: null, loading: true, error: null };
    renderPage();

    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
  });

  it('shows the API fallback on error', () => {
    mockDealerState = { data: null, loading: false, error: 'Boom', errorInfo: { status: 500 } };
    renderPage();

    expect(screen.getByTestId('api-fallback')).toHaveTextContent('Unable to load dealer: Boom');
    expect(mockNotFound).not.toHaveBeenCalled();
  });

  it('renders not found for a missing dealer', () => {
    mockDealerState = {
      data: null,
      loading: false,
      error: 'Dealer not found',
      errorInfo: { status: 404 },
    };
    renderPage();

    expect(mockNotFound).toHaveBeenCalled();
  });
});
