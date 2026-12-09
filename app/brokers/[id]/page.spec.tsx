import { act, fireEvent, render, screen } from '@testing-library/react';

import BrokerDetailPage from './page';

type QueryState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  errorInfo?: { status: number } | null;
};

type Broker = {
  id: string;
  brokerCode: string;
  dealerId: string;
  dealer: { name: string };
  userId: string;
  user: { name: string; email: string };
  performance: { totalBids: number; winRate: number };
};

type Bid = {
  id: string;
  amount: number | string;
  status: string;
  vehicleId: string;
  customerId: string;
  createdAt: string;
};

const mockUseGet = jest.fn();
const mockShowToast = jest.fn();
const mockNotFound = jest.fn();

let mockBrokerState: QueryState<Broker>;
let mockBidsState: QueryState<{ data: Bid[]; total: number; limit: number; offset: number }>;

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('next/navigation', () => ({
  notFound: () => mockNotFound(),
}));

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string | null) => mockUseGet(url),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

const broker: Broker = {
  id: 'broker-1234567890',
  brokerCode: 'BRK-1',
  dealerId: 'dealer-1',
  dealer: { name: 'Dealer One' },
  userId: 'user-1',
  user: { name: 'Broker Bob', email: 'bob@example.com' },
  performance: { totalBids: 12, winRate: 0.5 },
};

const bids: Bid[] = [
  {
    id: 'bid-1',
    amount: 1500,
    status: 'won',
    vehicleId: 'veh-12345678',
    customerId: 'cust-12345678',
    createdAt: '2026-03-01T10:00:00.000Z',
  },
  {
    id: 'bid-2',
    amount: 250,
    status: 'outbid',
    vehicleId: 'veh-87654321',
    customerId: 'cust-87654321',
    createdAt: '2026-03-02T10:00:00.000Z',
  },
];

const formatDate = (value: string) =>
  new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value));

// React resolves thenables that already carry a fulfilled status synchronously,
// which keeps the spec free of a Suspense boundary and act() retries.
const resolvedParams = (id: string) =>
  Object.assign(Promise.resolve({ id }), {
    status: 'fulfilled',
    value: { id },
  }) as unknown as Promise<{
    id: string;
  }>;

const renderPage = (id = broker.id) => render(<BrokerDetailPage params={resolvedParams(id)} />);

beforeEach(() => {
  mockUseGet.mockReset();
  mockShowToast.mockReset();
  mockNotFound.mockReset();

  mockBrokerState = { data: broker, loading: false, error: null, errorInfo: null };
  mockBidsState = {
    data: { data: bids, total: 2, limit: 50, offset: 0 },
    loading: false,
    error: null,
    errorInfo: null,
  };

  mockUseGet.mockImplementation((url: string | null) => {
    if (url === `/brokers/${broker.id}`) return mockBrokerState;
    if (url === `/bids?brokerId=${broker.id}&limit=50&offset=0`) return mockBidsState;
    return { data: null, loading: false, error: null, errorInfo: null };
  });
});

afterEach(() => {
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
});

describe('BrokerDetailPage', () => {
  it('renders the broker with its bid history', () => {
    renderPage();

    expect(screen.getByRole('heading', { name: 'Broker Bob' })).toBeInTheDocument();
    expect(screen.getByText('bob@example.com')).toBeInTheDocument();
    expect(screen.getByText('Broker')).toBeInTheDocument();

    expect(mockUseGet).toHaveBeenCalledWith(`/brokers/${broker.id}`);
    expect(mockUseGet).toHaveBeenCalledWith(`/bids?brokerId=${broker.id}&limit=50&offset=0`);

    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('50.0%')).toBeInTheDocument();
    expect(screen.getByText('$1,750.00')).toBeInTheDocument();
    // One won bid in the loaded history.
    expect(screen.getByText('1')).toBeInTheDocument();

    expect(screen.getByText('broker-1234567890')).toBeInTheDocument();
    expect(screen.getByText('BRK-1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dealer One' })).toHaveAttribute(
      'href',
      '/dealers/dealer-1',
    );
    expect(screen.getByText('user-1')).toBeInTheDocument();

    expect(screen.getByText('Recent Bids')).toBeInTheDocument();
    ['Amount', 'Status', 'Vehicle ID', 'Customer ID', 'Date'].forEach((header) => {
      expect(screen.getByRole('columnheader', { name: header })).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: '$1,500.00' })).toHaveAttribute('href', '/bids/bid-1');
    expect(screen.getAllByText('won')).toHaveLength(1);
    expect(screen.getAllByText('outbid')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'veh-1234...' })).toHaveAttribute(
      'href',
      '/vehicles/veh-12345678',
    );
    expect(screen.getByRole('link', { name: 'cust-123...' })).toHaveAttribute(
      'href',
      '/customers/cust-12345678',
    );
    expect(screen.getByText(formatDate(bids[0].createdAt))).toBeInTheDocument();
  });

  it('shows an empty bid history', () => {
    mockBidsState = {
      data: { data: [], total: 0, limit: 50, offset: 0 },
      loading: false,
      error: null,
      errorInfo: null,
    };
    renderPage();

    expect(screen.getByText('No bids have been placed by this broker.')).toBeInTheDocument();
    expect(screen.getByText('$0.00')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Amount' })).not.toBeInTheDocument();
  });

  it('copies the broker code', async () => {
    jest.useFakeTimers();
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderPage();

    await act(async () => {
      fireEvent.click(screen.getByTitle('Copy code'));
    });

    expect(writeText).toHaveBeenCalledWith('BRK-1');
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Code copied',
      description: 'Broker code BRK-1 copied.',
      variant: 'success',
    });
    expect(screen.getByTitle('Copied')).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(screen.getByTitle('Copy code')).toBeInTheDocument();
    jest.useRealTimers();
  });

  it('reports a clipboard failure', async () => {
    renderPage();

    await act(async () => {
      fireEvent.click(screen.getByTitle('Copy code'));
    });

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Copy failed',
      description: 'Unable to copy broker code.',
      variant: 'error',
    });
  });

  it('shows the skeleton while loading without a broker', () => {
    mockBrokerState = { data: null, loading: true, error: null, errorInfo: null };
    const { container } = renderPage();

    expect(container.querySelector('.animate-pulse')).not.toBeNull();
  });

  it('keeps showing the broker while it refreshes', () => {
    mockBrokerState = { data: broker, loading: true, error: null, errorInfo: null };
    renderPage();

    expect(screen.getByRole('heading', { name: 'Broker Bob' })).toBeInTheDocument();
  });

  it('shows the error fallback', () => {
    mockBrokerState = {
      data: null,
      loading: false,
      error: 'Server error',
      errorInfo: { status: 500 },
    };
    renderPage();

    expect(screen.getByText('Unable to load broker')).toBeInTheDocument();
    expect(screen.getByText('Server error')).toBeInTheDocument();
    expect(mockNotFound).not.toHaveBeenCalled();
  });

  it('renders not found for a missing broker', () => {
    mockBrokerState = {
      data: null,
      loading: false,
      error: 'Broker not found',
      errorInfo: { status: 404 },
    };
    renderPage();

    expect(mockNotFound).toHaveBeenCalled();
    expect(screen.getByText('Unable to load broker')).toBeInTheDocument();
  });
});
