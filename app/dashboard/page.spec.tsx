import { render, screen } from '@testing-library/react';

import HomePage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

type DashboardPayload = {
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
};

type GrantPayload = {
  activeGrantsCount: number;
  customersWithGrants: number;
  accountsShared: number;
  suspendedGrantsCount: number;
  revokedGrantsCount: number;
};

const mockRole = jest.fn<string | undefined, []>();
const mockUseGet = jest.fn();

let dashboardState: QueryState<DashboardPayload>;
let grantState: QueryState<GrantPayload>;

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string) => mockUseGet(url),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (selector: (state: { user?: { role?: string } }) => unknown) =>
    selector({ user: mockRole() ? { role: mockRole() } : undefined }),
}));

jest.mock('recharts', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    ResponsiveContainer: ({ children }: { children?: React.ReactNode }) =>
      React.createElement('div', { 'data-chart-name': 'responsive' }, children),
    AreaChart: ({ data, children }: { data?: unknown[]; children?: React.ReactNode }) =>
      React.createElement(
        'div',
        { 'data-chart-name': 'area', 'data-chart': JSON.stringify(data ?? []) },
        children,
      ),
    Area: () => null,
    CartesianGrid: () => null,
    Tooltip: () => null,
    XAxis: () => null,
    YAxis: () => null,
  };
});

const dashboardPayload: DashboardPayload = {
  overview: {
    totalDealers: 12,
    totalBrokers: 7,
    bidsToday: 34,
    winsToday: 5,
  },
  charts: {
    bidsOverTime: [{ date: '2026-01-15T12:00:00.000Z', bids: 4 }],
    winsVsLosses: { wins: 1500, losses: 500 },
  },
};

const grantPayload: GrantPayload = {
  activeGrantsCount: 13,
  customersWithGrants: 9,
  accountsShared: 3,
  suspendedGrantsCount: 2,
  revokedGrantsCount: 4,
};

beforeEach(() => {
  mockRole.mockReset();
  mockRole.mockReturnValue('admin');
  mockUseGet.mockReset();

  dashboardState = { data: dashboardPayload, loading: false, error: null };
  grantState = { data: grantPayload, loading: false, error: null };

  mockUseGet.mockImplementation((url: string) => {
    if (url === '/analytics/dashboard') {
      return dashboardState;
    }
    if (url === '/analytics/broker-overview') {
      return grantState;
    }
    return { data: null, loading: false, error: null };
  });
});

describe('HomePage', () => {
  it('shows the dashboard skeleton while loading', () => {
    dashboardState = { data: dashboardPayload, loading: true, error: null };

    const { container } = render(<HomePage />);

    expect(screen.queryByText('Bids over time')).not.toBeInTheDocument();
    expect(screen.queryByText('Live workspace')).not.toBeInTheDocument();
    expect(container.querySelectorAll('.h-80')).toHaveLength(2);
  });

  it('shows the retry card when the overview fails', () => {
    dashboardState = { data: null, loading: false, error: 'Overview unavailable' };

    render(<HomePage />);

    expect(screen.getByRole('heading', { name: 'Unable to load overview' })).toBeInTheDocument();
    expect(screen.getByText('Overview unavailable')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('renders the admin overview with stats, chart, and outcomes', () => {
    render(<HomePage />);

    expect(screen.getByRole('heading', { name: 'Operations overview' })).toBeInTheDocument();
    expect(
      screen.getByText('Dealer network activity, broker seats, and daily auction outcomes'),
    ).toBeInTheDocument();
    expect(screen.getByText('Live workspace')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /Dealers/ })).toHaveAttribute('href', '/dealers');
    expect(screen.getByRole('link', { name: /Brokers/ })).toHaveAttribute('href', '/brokers');
    expect(screen.getAllByRole('link', { name: /Bids today/ })[0]).toHaveAttribute('href', '/bids');
    expect(screen.getByRole('link', { name: /Wins today/ })).toHaveAttribute('href', '/bids');
    expect(screen.getByText('34')).toBeInTheDocument();

    expect(screen.getByText('Bids over time')).toBeInTheDocument();
    expect(screen.getByText('Daily bid submissions across lanes')).toBeInTheDocument();
    expect(screen.getByText('Last 14 days')).toBeInTheDocument();

    const chart = document.querySelector('[data-chart-name="area"]') as HTMLElement;
    const chartData = JSON.parse(chart.getAttribute('data-chart') ?? '[]');
    expect(chartData).toHaveLength(1);
    expect(chartData[0].bids).toBe(4);
    expect(typeof chartData[0].time).toBe('string');

    expect(screen.getByText('Auction outcomes')).toBeInTheDocument();
    expect(screen.getByText('All time')).toBeInTheDocument();
    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByText('Win rate across 2,000 resolved bids')).toBeInTheDocument();
    expect(screen.getByText('Won lots')).toBeInTheDocument();
    expect(screen.getByText('1,500')).toBeInTheDocument();
    expect(screen.getByText('Outbid or lost')).toBeInTheDocument();
    expect(screen.getByText('500')).toBeInTheDocument();
    expect(screen.getByText('Total resolved')).toBeInTheDocument();
    expect(screen.getByText('2,000')).toBeInTheDocument();
    expect(screen.getByText('Decisions queue')).toBeInTheDocument();
    expect(screen.getByText('Quick actions')).toBeInTheDocument();
    expect(screen.getByText('4 shortcuts')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Add dealer/ })).toHaveAttribute('href', '/dealers');

    expect(screen.queryByText('Grant health')).not.toBeInTheDocument();
    expect(screen.queryByText('My account')).not.toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith('');
  });

  it('renders zeroed defaults when the overview payload is missing', () => {
    dashboardState = { data: null, loading: false, error: null };

    render(<HomePage />);

    expect(screen.getByRole('heading', { name: 'Operations overview' })).toBeInTheDocument();
    expect(screen.getAllByText('0').length).toBeGreaterThanOrEqual(4);
    expect(screen.getByText('0%')).toBeInTheDocument();
    expect(screen.getByText('Win rate across 0 resolved bids')).toBeInTheDocument();
  });

  it('renders dealer copy with the decisions queue', () => {
    mockRole.mockReturnValue('dealer');

    render(<HomePage />);

    expect(screen.getByRole('heading', { name: 'Dealership overview' })).toBeInTheDocument();
    expect(screen.getByText('Dealerships')).toBeInTheDocument();
    expect(screen.getByText('Network brokers')).toBeInTheDocument();
    expect(screen.getByText('Decisions queue')).toBeInTheDocument();
    expect(screen.getByText('Pending verifications')).toBeInTheDocument();
    expect(screen.getByText('Overdue invoices')).toBeInTheDocument();
    expect(screen.getByText('Active bids')).toBeInTheDocument();
    expect(screen.getByText('Recent losses')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Manage brokers/ })).toHaveAttribute(
      'href',
      '/brokers',
    );
    expect(screen.queryByText('My account')).not.toBeInTheDocument();
  });

  it('renders broker grant stats and health', () => {
    mockRole.mockReturnValue('broker');

    render(<HomePage />);

    expect(screen.getByRole('heading', { name: 'Broker desk overview' })).toBeInTheDocument();
    expect(screen.getByText('Accounts shared')).toBeInTheDocument();
    expect(screen.getByText('Customers assigned')).toBeInTheDocument();
    expect(screen.getAllByText('Active grants').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: /Accounts shared/ })).toHaveAttribute(
      'href',
      '/auction-accounts',
    );
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('9')).toBeInTheDocument();
    expect(screen.getByText('Grant health')).toBeInTheDocument();
    const assignmentLinks = screen.getAllByRole('link', { name: /Manage assignments/ });
    expect(assignmentLinks).toHaveLength(2);
    for (const link of assignmentLinks) {
      expect(link).toHaveAttribute('href', '/auction-accounts/assignments');
    }
    expect(screen.getByText('Suspended')).toBeInTheDocument();
    expect(screen.getByText('Revoked')).toBeInTheDocument();
    expect(screen.getAllByText('13').length).toBeGreaterThan(0);
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith('/analytics/broker-overview');
    expect(screen.queryByText('Decisions queue')).not.toBeInTheDocument();
  });

  it('hides grant health when broker grants are unavailable', () => {
    mockRole.mockReturnValue('broker');
    grantState = { data: null, loading: false, error: null };

    render(<HomePage />);

    expect(screen.queryByText('Grant health')).not.toBeInTheDocument();
  });

  it('renders customer account links', () => {
    mockRole.mockReturnValue('customer');

    render(<HomePage />);

    expect(screen.getByRole('heading', { name: 'Buyer overview' })).toBeInTheDocument();
    expect(screen.getByText('My account')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /My bids/ })).toHaveAttribute('href', '/my-bids');
    expect(screen.getByRole('link', { name: /My purchases/ })).toHaveAttribute(
      'href',
      '/my-purchases',
    );
    expect(screen.getByRole('link', { name: /My watchlist/ })).toHaveAttribute(
      'href',
      '/watchlist',
    );
    expect(screen.getByRole('link', { name: /Browse vehicles/ })).toHaveAttribute(
      'href',
      '/vehicle-search',
    );
    expect(screen.queryByText('Decisions queue')).not.toBeInTheDocument();
    expect(screen.queryByText('Grant health')).not.toBeInTheDocument();
  });

  it('falls back to admin copy and actions for unknown roles', () => {
    mockRole.mockReturnValue('viewer');

    render(<HomePage />);

    expect(screen.getByRole('heading', { name: 'Operations overview' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Add dealer/ })).toHaveAttribute('href', '/dealers');
    expect(screen.queryByText('Decisions queue')).not.toBeInTheDocument();
  });
});
