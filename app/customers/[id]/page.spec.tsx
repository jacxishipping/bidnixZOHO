import { act, fireEvent, render, screen } from '@testing-library/react';

import CustomerDetailPage from './page';

type QueryState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  errorInfo?: { status: number } | null;
};

type CustomerProfile = {
  id: string;
  customerCode: string | null;
  user: { id: string; name: string; email: string; role: string };
  dealer: { id: string; name: string };
  vehicles: Array<{
    id: string;
    lotNumber: string;
    platform: 'copart' | 'iaai';
    status: 'watching' | 'bidding' | 'won' | 'lost';
    createdAt: string;
  }>;
  purchases: Array<{
    id: string;
    vehicleId: string;
    finalPrice: number | string;
    fees: number | string;
    totalCost: number | string;
    createdAt: string;
  }>;
  history: { totalVehicles: number; totalPurchases: number; totalSpent: number };
};

type CustomerPolicy = {
  id: string;
  maxBidAmount: number | string | null;
  maxActiveVehicles: number | null;
  maxDailyBids: number | null;
  allowLiveBidding: boolean;
  allowPreBidding: boolean;
  requireBrokerApproval: boolean;
  canSeeAuctionName: boolean;
  canSeeSellerName: boolean;
  canSeeExactFees: boolean;
  canSeeMaxBid: boolean;
  canSeeUnscheduledVehicles: boolean;
  notes: string | null;
  updatedAt: string;
};

type ActivityEvent = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  createdAt: string;
};

type CustomerGrant = {
  id: string;
  status: 'active' | 'suspended' | 'revoked';
  canPlacePreBids: boolean;
  canPlaceLiveBids: boolean;
  canViewInvoices: boolean;
  canViewPayments: boolean;
  hideMaxBidFromCustomer: boolean;
  hideAuctionCredentials: boolean;
  requireLogoutCode: boolean;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
  auctionAccount: { id: string; platform: string; email: string } | null;
};

const mockUseGet = jest.fn();
const mockPost = jest.fn();
const mockShowToast = jest.fn();
const mockNotFound = jest.fn();
const mockConfirm = jest.fn();
const mockWriteText = jest.fn();

let mockProfileState: QueryState<CustomerProfile>;
let mockPolicyState: QueryState<{ data: CustomerPolicy[]; total: number }>;
let mockActivityState: QueryState<{ data: ActivityEvent[]; total: number }>;
let mockGrantsState: QueryState<{ data: CustomerGrant[]; total: number }>;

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
  post: (...args: unknown[]) => mockPost(...args),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

const customer: CustomerProfile = {
  id: 'cust-1',
  customerCode: 'CUST-CODE-1',
  user: { id: 'user-1', name: 'Jane Customer', email: 'jane@example.com', role: 'customer' },
  dealer: { id: 'dealer-1', name: 'Acme Motors' },
  vehicles: [
    {
      id: 'veh-1',
      lotNumber: '111',
      platform: 'copart',
      status: 'watching',
      createdAt: '2026-01-02T10:00:00.000Z',
    },
  ],
  purchases: [
    {
      id: 'purch-1',
      vehicleId: 'veh-9',
      finalPrice: 10000,
      fees: 500,
      totalCost: 10500,
      createdAt: '2026-01-03T10:00:00.000Z',
    },
  ],
  history: { totalVehicles: 3, totalPurchases: 2, totalSpent: 45000 },
};

const policy: CustomerPolicy = {
  id: 'pol-1',
  maxBidAmount: 50000,
  maxActiveVehicles: 5,
  maxDailyBids: 10,
  allowLiveBidding: true,
  allowPreBidding: false,
  requireBrokerApproval: true,
  canSeeAuctionName: true,
  canSeeSellerName: false,
  canSeeExactFees: true,
  canSeeMaxBid: false,
  canSeeUnscheduledVehicles: false,
  notes: 'VIP',
  updatedAt: '2026-02-01T10:00:00.000Z',
};

const activity: ActivityEvent[] = [
  {
    id: 'evt-1',
    type: 'bid_placed',
    title: 'Bid placed',
    body: 'On lot 111',
    createdAt: '2026-02-02T10:00:00.000Z',
  },
];

const activeGrant: CustomerGrant = {
  id: 'grant-1',
  status: 'active',
  canPlacePreBids: true,
  canPlaceLiveBids: true,
  canViewInvoices: true,
  canViewPayments: false,
  hideMaxBidFromCustomer: true,
  hideAuctionCredentials: false,
  requireLogoutCode: true,
  startsAt: '2026-01-01T00:00:00.000Z',
  endsAt: '2026-12-31T00:00:00.000Z',
  createdAt: '2026-01-01T00:00:00.000Z',
  auctionAccount: { id: 'acct-1', platform: 'copart', email: 'copart@example.com' },
};

const resolvedParams = (id: string) =>
  Object.assign(Promise.resolve({ id }), {
    status: 'fulfilled',
    value: { id },
  }) as unknown as Promise<{
    id: string;
  }>;

const renderPage = () => render(<CustomerDetailPage params={resolvedParams('cust-1')} />);

const toggle = (label: string) => screen.getByRole('button', { name: new RegExp(label) });

beforeEach(() => {
  mockUseGet.mockReset();
  mockPost.mockReset();
  mockShowToast.mockReset();
  mockNotFound.mockReset();
  mockConfirm.mockReset();
  mockWriteText.mockReset();
  mockWriteText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: mockWriteText },
    configurable: true,
  });
  Object.defineProperty(window, 'confirm', { value: mockConfirm, writable: true });

  mockProfileState = { data: customer, loading: false, error: null, errorInfo: null };
  mockPolicyState = { data: { data: [policy], total: 1 }, loading: false, error: null };
  mockActivityState = { data: { data: activity, total: 1 }, loading: false, error: null };
  mockGrantsState = { data: { data: [activeGrant], total: 1 }, loading: false, error: null };

  mockUseGet.mockImplementation((url: string | null) => {
    if (!url) return { data: null, loading: false, error: null };
    if (url.startsWith('/customers/')) return mockProfileState;
    if (url.startsWith('/customer-policies')) return mockPolicyState;
    if (url.startsWith('/activity')) return mockActivityState;
    if (url.startsWith('/auction-account-access-grants')) return mockGrantsState;
    return { data: null, loading: false, error: null };
  });
});

afterEach(() => {
  delete (navigator as { clipboard?: unknown }).clipboard;
});

describe('CustomerDetailPage', () => {
  it('renders the customer workspace', () => {
    renderPage();

    expect(screen.getByRole('heading', { name: 'Jane Customer' })).toBeInTheDocument();
    expect(screen.getByText('jane@example.com · Dealer: Acme Motors')).toBeInTheDocument();
    expect(screen.getByText('Customer')).toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith('/customers/cust-1');
    expect(mockUseGet).toHaveBeenCalledWith(
      '/customer-policies?customerId=cust-1&limit=1&offset=0&_v=0',
    );
    expect(mockUseGet).toHaveBeenCalledWith('/activity?customerId=cust-1&limit=8&offset=0');
    expect(mockUseGet).toHaveBeenCalledWith(
      '/auction-account-access-grants?customerId=cust-1&limit=20&offset=0&_v=0',
    );

    expect(screen.getByText('Total vehicles').nextElementSibling).toHaveTextContent('3');
    expect(screen.getByText('Total purchases').nextElementSibling).toHaveTextContent('2');
    expect(screen.getByText('Total spent').nextElementSibling).toHaveTextContent('$45,000.00');

    expect(screen.getByText('cust-1')).toBeInTheDocument();
    expect(screen.getByText('CUST-CODE-1')).toBeInTheDocument();
    expect(screen.getAllByText('Acme Motors')).toHaveLength(1);
    expect(screen.getByText('customer')).toBeInTheDocument();

    expect(screen.getByText('Auction Account Access')).toBeInTheDocument();
    expect(screen.getByText('COPART — copart@example.com')).toBeInTheDocument();
    expect(screen.getByText('Pre-bids')).toBeInTheDocument();
    expect(screen.getByText('Live bids')).toBeInTheDocument();
    expect(screen.getByText('Invoices')).toBeInTheDocument();
    expect(screen.getByText('Max-bid hidden')).toBeInTheDocument();
    expect(screen.getByText('Logout code')).toBeInTheDocument();
    expect(screen.getByText('active')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suspend' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Revoke' })).toBeInTheDocument();

    expect(screen.getByText('Lot 111')).toBeInTheDocument();
    expect(screen.getByText('copart')).toBeInTheDocument();
    expect(screen.getByText('watching')).toBeInTheDocument();

    expect(screen.getByRole('columnheader', { name: 'Vehicle ID' })).toBeInTheDocument();
    expect(screen.getByText('veh-9')).toBeInTheDocument();
    expect(screen.getByText('$10,000.00')).toBeInTheDocument();
    expect(screen.getByText('$500.00')).toBeInTheDocument();
    expect(screen.getByText('$10,500.00')).toBeInTheDocument();

    expect(screen.getByPlaceholderText('Max bid amount')).toHaveValue(50000);
    expect(screen.getByPlaceholderText('Max active vehicles')).toHaveValue(5);
    expect(screen.getByPlaceholderText('Max daily bids')).toHaveValue(10);
    expect(screen.getByPlaceholderText('Policy notes')).toHaveValue('VIP');
    expect(toggle('Allow pre-bidding')).toHaveTextContent('Restricted');
    expect(toggle('Show exact fees')).toHaveTextContent('Enabled');
    expect(
      screen.getByText(
        `Updated ${new Date(policy.updatedAt).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })}`,
      ),
    ).toBeInTheDocument();

    expect(screen.getByText('Bid placed')).toBeInTheDocument();
    expect(screen.getByText('bid placed')).toBeInTheDocument();
    expect(screen.getByText('On lot 111')).toBeInTheDocument();
  });

  it('copies the customer access code', async () => {
    renderPage();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy access code for Jane Customer' }));
    });

    expect(mockWriteText).toHaveBeenCalledWith('CUST-CODE-1');
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Code copied',
      description: 'Customer code CUST-CODE-1 copied to clipboard.',
      variant: 'success',
    });
  });

  it('reports a clipboard failure', async () => {
    mockWriteText.mockRejectedValue(new Error('denied'));
    renderPage();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy access code for Jane Customer' }));
    });

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Copy failed',
      description: 'Unable to copy customer code. Please copy manually.',
      variant: 'error',
    });
  });

  it('saves the customer policy and refreshes it', async () => {
    mockPost.mockResolvedValue({});
    renderPage();

    fireEvent.change(screen.getByPlaceholderText('Max bid amount'), {
      target: { value: '60000' },
    });
    fireEvent.click(toggle('Show max bid'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save policy' }));
    });

    expect(mockPost).toHaveBeenCalledWith('/customer-policies', {
      customerId: 'cust-1',
      maxBidAmount: 60000,
      maxActiveVehicles: 5,
      maxDailyBids: 10,
      allowLiveBidding: true,
      allowPreBidding: false,
      requireBrokerApproval: true,
      canSeeAuctionName: true,
      canSeeSellerName: false,
      canSeeExactFees: true,
      canSeeMaxBid: true,
      canSeeUnscheduledVehicles: false,
      notes: 'VIP',
    });
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Policy saved',
      description: 'Customer controls were updated successfully.',
      variant: 'success',
    });
    expect(mockUseGet).toHaveBeenCalledWith(
      '/customer-policies?customerId=cust-1&limit=1&offset=0&_v=1',
    );
  });

  it('reports a policy save failure', async () => {
    mockPost.mockRejectedValue(new Error('Policy locked'));
    renderPage();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save policy' }));
    });

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Policy save failed',
      description: 'Policy locked',
      variant: 'error',
    });
    expect(screen.getByRole('button', { name: 'Save policy' })).toBeEnabled();
  });

  it('suspends a grant and refreshes the grant list', async () => {
    mockPost.mockResolvedValue({});
    renderPage();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Suspend' }));
    });

    expect(mockPost).toHaveBeenCalledWith('/auction-account-access-grants/grant-1/suspend', {});
    expect(mockShowToast).toHaveBeenCalledWith({ title: 'Grant suspended', variant: 'success' });
    expect(mockUseGet).toHaveBeenCalledWith(
      '/auction-account-access-grants?customerId=cust-1&limit=20&offset=0&_v=1',
    );
  });

  it('reinstates a suspended grant', async () => {
    mockGrantsState = {
      data: { data: [{ ...activeGrant, status: 'suspended' }], total: 1 },
      loading: false,
      error: null,
    };
    mockPost.mockResolvedValue({});
    renderPage();

    expect(screen.queryByRole('button', { name: 'Suspend' })).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Reinstate/ }));
    });

    expect(mockPost).toHaveBeenCalledWith('/auction-account-access-grants/grant-1/reinstate', {});
    expect(mockShowToast).toHaveBeenCalledWith({ title: 'Grant reinstated', variant: 'success' });
  });

  it('revokes a grant only after confirmation', async () => {
    mockPost.mockResolvedValue({});
    renderPage();

    mockConfirm.mockReturnValueOnce(false);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    });
    expect(mockPost).not.toHaveBeenCalled();

    mockConfirm.mockReturnValueOnce(true);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    });
    expect(mockConfirm).toHaveBeenCalledWith('Revoke this access grant? This cannot be undone.');
    expect(mockPost).toHaveBeenCalledWith('/auction-account-access-grants/grant-1/revoke', {});
    expect(mockShowToast).toHaveBeenCalledWith({ title: 'Grant revoked', variant: 'success' });
  });

  it('reports a grant action failure', async () => {
    mockPost.mockRejectedValue(new Error('Grant locked'));
    renderPage();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Suspend' }));
    });

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Failed to suspend',
      description: 'Grant locked',
      variant: 'error',
    });
  });

  it('falls back for missing code, policy and linked records', () => {
    mockProfileState = {
      data: {
        ...customer,
        customerCode: null,
        vehicles: [],
        purchases: [],
      },
      loading: false,
      error: null,
      errorInfo: null,
    };
    mockPolicyState = { data: { data: [], total: 0 }, loading: false, error: null };
    mockActivityState = { data: { data: [], total: 0 }, loading: false, error: null };
    mockGrantsState = { data: { data: [], total: 0 }, loading: false, error: null };
    renderPage();

    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Copy access code for Jane Customer' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('No auction account grants are assigned to this customer.'),
    ).toBeInTheDocument();
    expect(screen.getByText('No vehicles are linked to this customer yet.')).toBeInTheDocument();
    expect(screen.getByText('No purchases are linked to this customer yet.')).toBeInTheDocument();
    expect(screen.getByText('No activity has been recorded yet.')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Max bid amount')).toHaveValue(null);
    expect(toggle('Allow live bidding')).toHaveTextContent('Enabled');
    expect(toggle('Show exact fees')).toHaveTextContent('Restricted');
    expect(screen.queryByText(/^Updated /)).not.toBeInTheDocument();
  });

  it('shows the skeleton while loading', () => {
    mockProfileState = { data: null, loading: true, error: null };
    renderPage();

    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
  });

  it('shows the API fallback on error', () => {
    mockProfileState = { data: null, loading: false, error: 'Boom', errorInfo: { status: 500 } };
    renderPage();

    expect(screen.getByTestId('api-fallback')).toHaveTextContent('Unable to load customer: Boom');
    expect(mockNotFound).not.toHaveBeenCalled();
  });

  it('renders not found for a missing customer', () => {
    mockProfileState = {
      data: null,
      loading: false,
      error: 'Customer not found',
      errorInfo: { status: 404 },
    };
    renderPage();

    expect(mockNotFound).toHaveBeenCalled();
  });
});
