import { render, screen } from '@testing-library/react';

import BidDetailPage from './page';

type QueryState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  errorInfo?: { status: number } | null;
};

type Bid = {
  id: string;
  vehicleId: string;
  brokerId: string;
  customerId: string;
  auctionAccountId: string | null;
  accessGrantId: string | null;
  enteredByUserId: string | null;
  amount: number | string;
  status: string;
  createdAt: string;
  submittedBy: { name: string; email: string } | null;
};

type Vehicle = {
  id: string;
  lotNumber: string;
  year: number | null;
  make: string | null;
  model: string | null;
  platform: string;
  vin: string | null;
  location: string | null;
  estimatedValue: number | null;
};

const mockUseGet = jest.fn();
const mockNotFound = jest.fn();

let mockBidState: QueryState<Bid>;
let mockVehicleState: QueryState<Vehicle>;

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

const bid: Bid = {
  id: 'bid-1234567890',
  vehicleId: 'veh-1',
  brokerId: 'broker-1',
  customerId: 'cust-1',
  auctionAccountId: 'acct-1',
  accessGrantId: 'grant-1',
  enteredByUserId: 'user-1',
  amount: 1500,
  status: 'won',
  createdAt: '2026-03-01T10:00:00.000Z',
  submittedBy: { name: 'Broker Bob', email: 'bob@example.com' },
};

const vehicle: Vehicle = {
  id: 'vehicle-9',
  lotNumber: '555',
  year: 2019,
  make: 'Toyota',
  model: 'Camry',
  platform: 'copart',
  vin: '1HGCM82633A004352',
  location: 'Dallas, TX',
  estimatedValue: 12500,
};

const formatCreatedAt = (value: string) =>
  new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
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

const renderPage = (id = bid.id) => render(<BidDetailPage params={resolvedParams(id)} />);

beforeEach(() => {
  mockUseGet.mockReset();
  mockNotFound.mockReset();

  mockBidState = { data: bid, loading: false, error: null, errorInfo: null };
  mockVehicleState = { data: vehicle, loading: false, error: null, errorInfo: null };

  mockUseGet.mockImplementation((url: string | null) => {
    if (url === `/bids/${bid.id}`) return mockBidState;
    if (url === `/vehicles/${bid.vehicleId}`) return mockVehicleState;
    return { data: null, loading: false, error: null, errorInfo: null };
  });
});

describe('BidDetailPage', () => {
  it('renders the bid with its linked vehicle', () => {
    renderPage();

    expect(screen.getByRole('heading', { name: 'Bid #bid-1234' })).toBeInTheDocument();
    expect(screen.getByText(/^Placed for 2019 Toyota Camry\./)).toBeInTheDocument();
    expect(screen.getAllByText('won')).toHaveLength(2);

    expect(mockUseGet).toHaveBeenCalledWith('/bids/bid-1234567890');
    expect(mockUseGet).toHaveBeenCalledWith('/vehicles/veh-1');

    expect(screen.getAllByText('$1,500.00')).toHaveLength(2);
    expect(screen.getByText(formatCreatedAt(bid.createdAt))).toBeInTheDocument();
    expect(screen.getByText('Broker Bob')).toBeInTheDocument();
    expect(screen.getByText('bob@example.com')).toBeInTheDocument();

    expect(screen.getByText('bid-1234567890')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'veh-1' })).toHaveAttribute('href', '/vehicles/veh-1');
    expect(screen.getByRole('link', { name: 'broker-1' })).toHaveAttribute(
      'href',
      '/brokers/broker-1',
    );
    expect(screen.getByRole('link', { name: 'cust-1' })).toHaveAttribute(
      'href',
      '/customers/cust-1',
    );
    expect(screen.getByText('acct-1')).toBeInTheDocument();
    expect(screen.getByText('grant-1')).toBeInTheDocument();
    expect(screen.getByText('user-1')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /View activity for this auction account/ }),
    ).toHaveAttribute('href', '/activity?auctionAccountId=acct-1');

    expect(screen.getByText('Linked Vehicle')).toBeInTheDocument();
    expect(screen.getByText('555')).toBeInTheDocument();
    expect(screen.getAllByText('2019 Toyota Camry')).toHaveLength(2);
    expect(screen.getByText('COPART')).toBeInTheDocument();
    expect(screen.getByText('1HGCM82633A004352')).toBeInTheDocument();
    expect(screen.getByText('Dallas, TX')).toBeInTheDocument();
    expect(screen.getByText('$12,500.00')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View full vehicle details/ })).toHaveAttribute(
      'href',
      '/vehicles/vehicle-9',
    );
  });

  it('falls back when the bid has no vehicle, submitter or optional ids', () => {
    mockVehicleState = { data: null, loading: false, error: null, errorInfo: null };
    mockBidState = {
      data: {
        ...bid,
        submittedBy: null,
        auctionAccountId: null,
        accessGrantId: null,
        enteredByUserId: null,
      },
      loading: false,
      error: null,
      errorInfo: null,
    };
    renderPage();

    expect(screen.getByText(/^Placed for veh-1\./)).toBeInTheDocument();
    expect(screen.getByText('System / Unknown')).toBeInTheDocument();
    expect(screen.getByText('No user attached')).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(3);
    expect(
      screen.queryByRole('link', { name: /View activity for this auction account/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Linked Vehicle')).not.toBeInTheDocument();
  });

  it('labels a vehicle without year, make or model by its lot number', () => {
    mockVehicleState = {
      data: {
        ...vehicle,
        year: null,
        make: null,
        model: null,
        vin: null,
        location: null,
        estimatedValue: null,
      },
      loading: false,
      error: null,
      errorInfo: null,
    };
    renderPage();

    expect(screen.getByText(/^Placed for Lot 555\./)).toBeInTheDocument();
    expect(screen.getByText('Lot 555')).toBeInTheDocument();
    // The linked-vehicle card shows a dash for the empty description and VIN.
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(3);
  });

  it('shows the skeleton while loading without a bid', () => {
    mockBidState = { data: null, loading: true, error: null, errorInfo: null };
    const { container } = renderPage();

    expect(container.querySelector('.animate-pulse')).not.toBeNull();
    // The vehicle request waits for the bid.
    expect(mockUseGet).toHaveBeenCalledWith(null);
  });

  it('keeps showing the bid while it refreshes', () => {
    mockBidState = { data: bid, loading: true, error: null, errorInfo: null };
    renderPage();

    expect(screen.getByRole('heading', { name: 'Bid #bid-1234' })).toBeInTheDocument();
  });

  it('shows the error fallback', () => {
    mockBidState = {
      data: null,
      loading: false,
      error: 'Server error',
      errorInfo: { status: 500 },
    };
    renderPage();

    expect(screen.getByText('Unable to load bid')).toBeInTheDocument();
    expect(screen.getByText('Server error')).toBeInTheDocument();
    expect(mockNotFound).not.toHaveBeenCalled();
  });

  it('renders not found for a missing bid', () => {
    mockBidState = {
      data: null,
      loading: false,
      error: 'Bid not found',
      errorInfo: { status: 404 },
    };
    renderPage();

    expect(mockNotFound).toHaveBeenCalled();
    expect(screen.getByText('Unable to load bid')).toBeInTheDocument();
  });
});
