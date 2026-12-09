import { fireEvent, render, screen } from '@testing-library/react';

import AnalyticsPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

const mockRole = jest.fn<string | undefined, []>();
const mockUseGet = jest.fn();

let analyticsState: QueryState<{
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
}>;
let brokersState: QueryState<{ data: Array<Record<string, unknown>> }>;
let bidsState: QueryState<{ data: Array<Record<string, unknown>>; total: number }>;
let purchasesState: QueryState<{
  data: Array<Record<string, unknown>>;
  summary?: { totalPurchases: number; totalRevenue: number };
}>;
let vehiclesState: QueryState<{ data: Array<Record<string, unknown>>; total: number }>;

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('@/components/shared/page-skeleton', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    PageSkeleton: () => React.createElement('div', { 'data-testid': 'page-skeleton' }),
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

  const passthrough = (name: string) =>
    function ChartStub({ children }: { children?: React.ReactNode }) {
      return React.createElement('div', { 'data-chart-name': name }, children);
    };

  const withData = (name: string) =>
    function ChartStub({ data, children }: { data?: unknown[]; children?: React.ReactNode }) {
      return React.createElement(
        'div',
        { 'data-chart-name': name, 'data-chart': JSON.stringify(data ?? []) },
        children,
      );
    };

  return {
    ResponsiveContainer: passthrough('responsive'),
    LineChart: withData('line'),
    BarChart: withData('bar'),
    PieChart: passthrough('pie-chart'),
    AreaChart: withData('area'),
    Line: passthrough('line-series'),
    Bar: passthrough('bar-series'),
    Pie: withData('pie'),
    Area: passthrough('area-series'),
    XAxis: passthrough('x-axis'),
    YAxis: passthrough('y-axis'),
    CartesianGrid: passthrough('grid'),
    Tooltip: passthrough('tooltip'),
    Cell: passthrough('cell'),
    Legend: passthrough('legend'),
  };
});

const analyticsPayload = {
  overview: {
    totalDealers: 12,
    totalBrokers: 7,
    bidsToday: 34,
    winsToday: 5,
  },
  charts: {
    bidsOverTime: [{ date: 'Jan 1', bids: 3 }],
    winsVsLosses: { wins: 3, losses: 1 },
  },
};

const brokersPayload = {
  data: [
    {
      id: 'br1',
      user: { name: 'Low Performer', email: 'low@example.com' },
      dealer: { name: 'Dealer A' },
      performance: { winRate: 0.25, totalBids: 4 },
    },
    {
      id: 'br2',
      user: { name: 'High Performer', email: 'high@example.com' },
      dealer: { name: 'Dealer B' },
      performance: { winRate: 0.75, totalBids: 8 },
    },
  ],
};

const bidsPayload = {
  data: [
    {
      id: 'b1',
      vehicleId: 'v9',
      amount: '1000',
      status: 'won',
      createdAt: '2026-01-02T12:00:00.000Z',
    },
    {
      id: 'b2',
      vehicleId: 'v9',
      amount: '1500',
      status: 'won',
      createdAt: '2026-01-02T13:00:00.000Z',
    },
    {
      id: 'b3',
      vehicleId: 'v1',
      amount: '500',
      status: 'active',
      createdAt: '2026-01-02T14:00:00.000Z',
    },
  ],
  total: 3,
};

const purchasesPayload = {
  data: [{ id: 'p1', vehicleId: 'v1', totalCost: '5000' }],
  summary: { totalPurchases: 1, totalRevenue: 5000 },
};

const vehiclesPayload = {
  data: [
    { id: 'v1', status: 'available', platform: 'copart' },
    { id: 'v2', status: 'sold', platform: 'iaai' },
  ],
  total: 2,
};

beforeEach(() => {
  mockRole.mockReset();
  mockRole.mockReturnValue('admin');
  mockUseGet.mockReset();

  analyticsState = { data: analyticsPayload, loading: false, error: null };
  brokersState = { data: brokersPayload, loading: false, error: null };
  bidsState = { data: bidsPayload, loading: false, error: null };
  purchasesState = { data: purchasesPayload, loading: false, error: null };
  vehiclesState = { data: vehiclesPayload, loading: false, error: null };

  mockUseGet.mockImplementation((url: string) => {
    if (url === '/analytics/dashboard') {
      return analyticsState;
    }
    if (url.startsWith('/brokers')) {
      return brokersState;
    }
    if (url.startsWith('/bids')) {
      return bidsState;
    }
    if (url.startsWith('/purchases')) {
      return purchasesState;
    }
    if (url.startsWith('/vehicles')) {
      return vehiclesState;
    }
    return { data: null, loading: false, error: null };
  });
});

describe('AnalyticsPage', () => {
  it('shows a skeleton while loading', () => {
    analyticsState = { data: null, loading: true, error: null };

    render(<AnalyticsPage />);

    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
  });

  it('shows the API fallback when analytics fails', () => {
    analyticsState = { data: null, loading: false, error: 'Analytics service down' };

    render(<AnalyticsPage />);

    expect(screen.getByText('Unable to load analytics')).toBeInTheDocument();
    expect(screen.getByText('Analytics service down')).toBeInTheDocument();
  });

  it('renders nothing when analytics has no data', () => {
    analyticsState = { data: null, loading: false, error: null };

    const { container } = render(<AnalyticsPage />);

    expect(container).toBeEmptyDOMElement();
  });

  it('renders the admin overview stats, bid trend, and win ratio', () => {
    render(<AnalyticsPage />);

    expect(screen.getByRole('heading', { name: 'Advanced Analytics' })).toBeInTheDocument();
    expect(
      screen.getByText('Comprehensive performance insights across all operations.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');

    expect(screen.getByText('Dealers')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('Brokers')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText('Bids Today')).toBeInTheDocument();
    expect(screen.getByText('34')).toBeInTheDocument();
    expect(screen.getByText('Wins Today')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();

    expect(screen.getByText('Bid Volume Trend')).toBeInTheDocument();
    expect(screen.getByText('Last 14 days')).toBeInTheDocument();
    expect(screen.getByText('Win Ratio')).toBeInTheDocument();
    expect(screen.getByText('Won bids')).toBeInTheDocument();
    expect(screen.getByText('Lost bids')).toBeInTheDocument();
    expect(screen.getByText('Overall Win Rate')).toBeInTheDocument();
    expect(screen.getByText('75.0%')).toBeInTheDocument();

    const line = document.querySelector('[data-chart-name="line"]') as HTMLElement;
    expect(JSON.parse(line.getAttribute('data-chart') ?? '[]')).toEqual([
      { date: 'Jan 1', bids: 3 },
    ]);
  });

  it('renders dealer copy for owned dealerships', () => {
    mockRole.mockReturnValue('dealer');

    render(<AnalyticsPage />);

    expect(screen.getByRole('heading', { name: 'Dealer Analytics' })).toBeInTheDocument();
    expect(screen.getByText('My Dealerships')).toBeInTheDocument();
    expect(screen.getByText('Network Brokers')).toBeInTheDocument();
    expect(screen.getByText('Dealer Bid Volume Trend')).toBeInTheDocument();
  });

  it('renders broker and customer copy with scoped labels', () => {
    mockRole.mockReturnValue('broker');
    const brokerView = render(<AnalyticsPage />);

    expect(screen.getByRole('heading', { name: 'Broker Analytics' })).toBeInTheDocument();
    expect(screen.getByText('Assigned Dealers')).toBeInTheDocument();
    expect(screen.getByText('Dealer Brokers')).toBeInTheDocument();
    expect(screen.getByText('Broker Bid Volume Trend')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Value' }));
    expect(screen.getByText('Broker-Scope Win Rate')).toBeInTheDocument();
    brokerView.unmount();

    mockRole.mockReturnValue('customer');
    render(<AnalyticsPage />);

    expect(screen.getByRole('heading', { name: 'Customer Analytics' })).toBeInTheDocument();
    expect(screen.getByText('Customer Bid Volume Trend')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Value' }));
    expect(screen.getByText('Customer-Scope Win Rate')).toBeInTheDocument();
  });

  it('adds unreconciled won bid revenue to the purchase total', () => {
    render(<AnalyticsPage />);

    fireEvent.click(screen.getByRole('tab', { name: 'Value' }));

    expect(screen.getByText('Total Revenue')).toBeInTheDocument();
    expect(screen.getByText('$6,500.00')).toBeInTheDocument();
    expect(screen.getByText('Total Purchases')).toBeInTheDocument();
    expect(screen.getByText('Total Vehicles')).toBeInTheDocument();
    expect(screen.getByText('Win Rate')).toBeInTheDocument();
    expect(screen.getByText('Bid Amount Trend')).toBeInTheDocument();
    expect(screen.getByText('Avg Bid: $1,000.00')).toBeInTheDocument();

    const area = document.querySelector('[data-chart-name="area"]') as HTMLElement;
    const areaData = JSON.parse(area.getAttribute('data-chart') ?? '[]');
    expect(areaData).toHaveLength(1);
    expect(areaData[0]).toMatchObject({ total: 3000, avg: 1000 });
  });

  it('falls back to purchase totals and hides the bid trend without bids', () => {
    bidsState = { data: null, loading: false, error: null };
    purchasesState = {
      data: { data: [{ id: 'p1', vehicleId: 'v1', totalCost: '1200' }] },
      loading: false,
      error: null,
    };
    vehiclesState = { data: null, loading: false, error: null };

    render(<AnalyticsPage />);

    fireEvent.click(screen.getByRole('tab', { name: 'Value' }));

    expect(screen.getByText('$1,200.00')).toBeInTheDocument();
    expect(screen.queryByText('Bid Amount Trend')).not.toBeInTheDocument();
  });

  it('renders inventory distributions only when there is data', () => {
    const populated = render(<AnalyticsPage />);

    fireEvent.click(screen.getByRole('tab', { name: 'Inventory' }));

    expect(screen.getByText('Bid Status Distribution')).toBeInTheDocument();
    expect(screen.getByText('Vehicle Status Distribution')).toBeInTheDocument();
    expect(screen.getByText('Platform Distribution')).toBeInTheDocument();

    const pies = Array.from(document.querySelectorAll('[data-chart-name="pie"]')).map((element) =>
      JSON.parse(element.getAttribute('data-chart') ?? '[]'),
    );
    expect(pies).toEqual([
      [
        { name: 'won', value: 2 },
        { name: 'active', value: 1 },
      ],
      [
        { name: 'available', value: 1 },
        { name: 'sold', value: 1 },
      ],
      [
        { name: 'COPART', value: 1 },
        { name: 'IAAI', value: 1 },
      ],
    ]);
    populated.unmount();

    bidsState = { data: null, loading: false, error: null };
    vehiclesState = { data: null, loading: false, error: null };
    render(<AnalyticsPage />);

    fireEvent.click(screen.getByRole('tab', { name: 'Inventory' }));

    expect(screen.queryByText('Bid Status Distribution')).not.toBeInTheDocument();
    expect(screen.queryByText('Vehicle Status Distribution')).not.toBeInTheDocument();
    expect(screen.queryByText('Platform Distribution')).not.toBeInTheDocument();
  });

  it('renders bid outcomes and a win-rate sorted broker leaderboard', () => {
    render(<AnalyticsPage />);

    fireEvent.click(screen.getByRole('tab', { name: 'Performance' }));

    expect(screen.getByText('Bid Outcomes')).toBeInTheDocument();
    expect(screen.getByText('Current won versus lost totals')).toBeInTheDocument();
    expect(screen.getByText('Broker Leaderboard')).toBeInTheDocument();
    expect(screen.getByText('Top 2')).toBeInTheDocument();

    const bar = document.querySelector('[data-chart-name="bar"]') as HTMLElement;
    expect(JSON.parse(bar.getAttribute('data-chart') ?? '[]')).toEqual([
      { label: 'Won', total: 3 },
      { label: 'Lost', total: 1 },
    ]);

    const rows = screen.getAllByRole('row');
    expect(rows[1]).toHaveTextContent('🥇');
    expect(rows[1]).toHaveTextContent('High Performer');
    expect(rows[1]).toHaveTextContent('high@example.com');
    expect(rows[1]).toHaveTextContent('Dealer B');
    expect(rows[1]).toHaveTextContent('8');
    expect(rows[1]).toHaveTextContent('75.0%');
    expect(rows[2]).toHaveTextContent('🥈');
    expect(rows[2]).toHaveTextContent('Low Performer');
    expect(rows[2]).toHaveTextContent('25.0%');
  });

  it('uses dealer leaderboard copy and hides the leaderboard without brokers', () => {
    mockRole.mockReturnValue('dealer');
    brokersState = { data: { data: [] }, loading: false, error: null };

    render(<AnalyticsPage />);

    fireEvent.click(screen.getByRole('tab', { name: 'Performance' }));

    expect(
      screen.getByText('Current won versus lost totals inside your dealer scope'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Broker Network Leaderboard')).not.toBeInTheDocument();
  });

  it('labels the dealership column for dealer leaderboards', () => {
    mockRole.mockReturnValue('dealer');

    render(<AnalyticsPage />);

    fireEvent.click(screen.getByRole('tab', { name: 'Performance' }));

    expect(screen.getByText('Broker Network Leaderboard')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Dealership' })).toBeInTheDocument();
  });
});
