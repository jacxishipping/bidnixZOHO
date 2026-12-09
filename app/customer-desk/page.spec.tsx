import { render, screen } from '@testing-library/react';

import CustomerDeskPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

type BidItem = {
  id: string;
  vehicleId: string;
  amount: number | string;
  status: string;
  createdAt: string;
};
type VehicleItem = {
  id: string;
  lotNumber: string;
  year: number | null;
  make: string | null;
  model: string | null;
  status: string;
};
type PurchaseItem = {
  id: string;
  vehicleId: string;
  totalCost: number | string;
  createdAt: string;
};
type Profile = {
  customerProfile: { customerCode: string | null; dealer: { name: string } } | null;
};

const mockUseGet = jest.fn();

let mockProfileState: QueryState<Profile>;
let mockBidsState: QueryState<{ data: BidItem[]; total: number; limit: number; offset: number }>;
let mockVehiclesState: QueryState<{
  data: VehicleItem[];
  total: number;
  limit: number;
  offset: number;
}>;
let mockPurchasesState: QueryState<{
  data: PurchaseItem[];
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

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string) => mockUseGet(url),
}));

const bids: BidItem[] = [
  {
    id: 'bid-1',
    vehicleId: 'veh-1111',
    amount: 1500,
    status: 'won',
    createdAt: '2026-03-01T10:00:00.000Z',
  },
];

const vehicles: VehicleItem[] = [
  {
    id: 'vehicle-1',
    lotNumber: '555',
    year: 2019,
    make: 'Toyota',
    model: 'Camry',
    status: 'available',
  },
  { id: 'vehicle-2', lotNumber: '666', year: null, make: null, model: null, status: 'sold' },
];

const purchases: PurchaseItem[] = [
  {
    id: 'purchase-1',
    vehicleId: 'veh-9999',
    totalCost: 2500.5,
    createdAt: '2026-02-10T10:00:00.000Z',
  },
];

const summaryValue = (label: string) =>
  screen.getByText(label).parentElement?.querySelectorAll('p')[1].textContent;

const summaryHelper = (label: string) =>
  screen.getByText(label).parentElement?.querySelectorAll('p')[2]?.textContent;

beforeEach(() => {
  mockUseGet.mockReset();

  mockProfileState = {
    data: { customerProfile: { customerCode: 'CUST-9', dealer: { name: 'Dealer Nine' } } },
    loading: false,
    error: null,
  };
  mockBidsState = {
    data: { data: bids, total: 7, limit: 5, offset: 0 },
    loading: false,
    error: null,
  };
  mockVehiclesState = {
    data: { data: vehicles, total: 12, limit: 5, offset: 0 },
    loading: false,
    error: null,
  };
  mockPurchasesState = {
    data: { data: purchases, total: 3, limit: 5, offset: 0 },
    loading: false,
    error: null,
  };

  mockUseGet.mockImplementation((url: string) => {
    if (url === '/profile') return mockProfileState;
    if (url.startsWith('/bids/my')) return mockBidsState;
    if (url.startsWith('/vehicles/my')) return mockVehiclesState;
    if (url.startsWith('/purchases/my')) return mockPurchasesState;
    return { data: null, loading: false, error: null };
  });
});

describe('CustomerDeskPage', () => {
  it('renders the customer desk', () => {
    render(<CustomerDeskPage />);

    expect(screen.getByRole('heading', { name: 'My Desk' })).toBeInTheDocument();
    expect(
      screen.getByText('Manage your bidding activity with Dealer Nine. Customer code: CUST-9.'),
    ).toBeInTheDocument();

    expect(mockUseGet).toHaveBeenCalledWith('/profile');
    expect(mockUseGet).toHaveBeenCalledWith('/bids/my?limit=5&offset=0');
    expect(mockUseGet).toHaveBeenCalledWith('/purchases/my?limit=5&offset=0');
    expect(mockUseGet).toHaveBeenCalledWith('/vehicles/my?limit=5&offset=0');

    expect(summaryValue('Customer Code')).toBe('CUST-9');
    expect(summaryHelper('Customer Code')).toBe('Dealer Nine');
    expect(summaryValue('My Vehicles')).toBe('12');
    expect(summaryValue('My Bids')).toBe('7');
    expect(summaryValue('My Purchases')).toBe('3');

    expect(screen.getByText('Vehicle veh-1111')).toBeInTheDocument();
    expect(
      screen.getByText(`Placed ${new Date(bids[0].createdAt).toLocaleDateString('en-US')}`),
    ).toBeInTheDocument();
    expect(screen.getByText('$1,500.00')).toBeInTheDocument();
    expect(screen.getAllByText('won').length).toBeGreaterThan(0);

    expect(screen.getByText('2019 Toyota Camry')).toBeInTheDocument();
    expect(screen.getByText('Lot #555')).toBeInTheDocument();
    expect(screen.getByText('available')).toBeInTheDocument();
    expect(screen.getByText('— Unknown')).toBeInTheDocument();
    expect(screen.getByText('sold')).toBeInTheDocument();

    expect(screen.getByText('Vehicle veh-9999')).toBeInTheDocument();
    expect(screen.getByText('$2,500.50')).toBeInTheDocument();
    expect(
      screen.getByText(`Purchased ${new Date(purchases[0].createdAt).toLocaleDateString('en-US')}`),
    ).toBeInTheDocument();

    expect(screen.getAllByRole('link', { name: 'View all' })).toHaveLength(3);
    expect(screen.getByRole('link', { name: /Review My Bids/ })).toHaveAttribute(
      'href',
      '/my-bids',
    );
    expect(screen.getByRole('link', { name: /Open My Vehicles/ })).toHaveAttribute(
      'href',
      '/my-vehicles',
    );
    expect(screen.getByRole('link', { name: /View My Purchases/ })).toHaveAttribute(
      'href',
      '/my-purchases',
    );
    expect(screen.getByRole('link', { name: /Manage Profile/ })).toHaveAttribute(
      'href',
      '/profile',
    );
  });

  it('falls back to the generic header and pending code without a customer profile', () => {
    mockProfileState = { data: { customerProfile: null }, loading: false, error: null };
    render(<CustomerDeskPage />);

    expect(
      screen.getByText('Your account snapshot, recent activity, and shortcuts.'),
    ).toBeInTheDocument();
    expect(summaryValue('Customer Code')).toBe('Pending');
    expect(summaryHelper('Customer Code')).toBeUndefined();
  });

  it('shows Not assigned when the customer code is missing', () => {
    mockProfileState = {
      data: { customerProfile: { customerCode: null, dealer: { name: 'Dealer Nine' } } },
      loading: false,
      error: null,
    };
    render(<CustomerDeskPage />);

    expect(
      screen.getByText(
        'Manage your bidding activity with Dealer Nine. Customer code: Not assigned.',
      ),
    ).toBeInTheDocument();
    expect(summaryValue('Customer Code')).toBe('Pending');
  });

  it('shows the loading skeleton only when every request is loading', () => {
    const empty = { data: null, loading: true, error: null };

    mockProfileState = empty;
    mockBidsState = empty;
    mockVehiclesState = empty;
    mockPurchasesState = empty;

    const { container, rerender } = render(<CustomerDeskPage />);

    expect(container.querySelector('.animate-pulse')).not.toBeNull();

    mockVehiclesState = { data: null, loading: false, error: null };
    rerender(<CustomerDeskPage />);

    expect(container.querySelector('.animate-pulse')).toBeNull();
    expect(screen.getByRole('heading', { name: 'My Desk' })).toBeInTheDocument();
  });

  it('shows the profile error fallback', () => {
    mockProfileState = { data: null, loading: false, error: 'Profile unavailable' };
    render(<CustomerDeskPage />);

    expect(screen.getByText('Unable to load your dashboard')).toBeInTheDocument();
    expect(screen.getByText('Profile unavailable')).toBeInTheDocument();
    expect(screen.queryByText('Recent Bids')).not.toBeInTheDocument();
  });

  it('renders inline errors for the secondary lists', () => {
    mockBidsState = { data: null, loading: false, error: 'Bids unavailable' };
    mockVehiclesState = { data: null, loading: false, error: 'Vehicles unavailable' };
    mockPurchasesState = { data: null, loading: false, error: 'Purchases unavailable' };
    render(<CustomerDeskPage />);

    expect(screen.getByText('Bids unavailable')).toBeInTheDocument();
    expect(screen.getByText('Vehicles unavailable')).toBeInTheDocument();
    expect(screen.getByText('Purchases unavailable')).toBeInTheDocument();
    expect(screen.getByText('Recent Bids')).toBeInTheDocument();
    expect(screen.queryByText('Unable to load your dashboard')).not.toBeInTheDocument();
  });

  it('renders the empty states', () => {
    mockBidsState = {
      data: { data: [], total: 0, limit: 5, offset: 0 },
      loading: false,
      error: null,
    };
    mockVehiclesState = {
      data: { data: [], total: 0, limit: 5, offset: 0 },
      loading: false,
      error: null,
    };
    mockPurchasesState = {
      data: { data: [], total: 0, limit: 5, offset: 0 },
      loading: false,
      error: null,
    };
    render(<CustomerDeskPage />);

    expect(screen.getByText('You have no bids yet.')).toBeInTheDocument();
    expect(screen.getByText('No vehicles are assigned to you yet.')).toBeInTheDocument();
    expect(screen.getByText('No purchases yet.')).toBeInTheDocument();
    expect(summaryValue('My Vehicles')).toBe('0');
    expect(summaryValue('My Bids')).toBe('0');
    expect(summaryValue('My Purchases')).toBe('0');
  });
});
