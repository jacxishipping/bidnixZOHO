import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import BidsPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

type BidItem = {
  id: string;
  amount: number | string;
  vehicleId: string;
  brokerId: string;
  customerId: string;
  status: string;
  createdAt: string;
  source: 'desk' | 'mobile' | 'web' | 'automation' | 'sync' | 'live_lane';
  dealer: { id: string; name: string } | null;
  vehicle: { lotNumber: string; year: number | null; make: string | null; model: string | null };
  broker: { id: string; name: string } | null;
  customer: { id: string; name: string } | null;
  submittedBy: { id: string; name: string; email: string } | null;
  approvedAmount: number | string | null;
};

const mockUseGet = jest.fn();
const mockShowToast = jest.fn();
const mockPost = jest.fn();
const mockExportToCsv = jest.fn();

let mockRole = 'admin';
let mockSearchQuery = '';
let mockBidsState: QueryState<{ data: BidItem[]; total: number; limit: number; offset: number }>;

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(mockSearchQuery),
}));

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string | null, deps?: unknown[]) => mockUseGet(url, deps),
}));

jest.mock('@/lib/api', () => ({
  post: (...args: unknown[]) => mockPost(...args),
}));

jest.mock('@/lib/export-csv', () => ({
  exportToCsv: (...args: unknown[]) => mockExportToCsv(...args),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (selector: (state: { user: { role: string } }) => unknown) =>
    selector({ user: { role: mockRole } }),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

const bid = (overrides: Partial<BidItem> = {}): BidItem => ({
  id: 'bid-1',
  amount: 12000,
  vehicleId: 'vehicle-1',
  brokerId: 'broker-1',
  customerId: 'customer-1',
  status: 'pending',
  createdAt: '2026-03-01T10:00:00.000Z',
  source: 'desk',
  dealer: { id: 'dealer-1', name: 'Alpha Dealer' },
  vehicle: { lotNumber: '111', year: 2019, make: 'Toyota', model: 'Camry' },
  broker: { id: 'broker-1', name: 'Broker One' },
  customer: { id: 'customer-1', name: 'Customer One' },
  submittedBy: { id: 'user-1', name: 'Jane Doe', email: 'jane@example.com' },
  approvedAmount: null,
  ...overrides,
});

const bids: BidItem[] = [
  bid(),
  bid({
    id: 'bid-2',
    amount: '8000',
    status: 'won',
    createdAt: '2026-03-02T10:00:00.000Z',
    source: 'sync',
    dealer: null,
    broker: null,
    customer: null,
    submittedBy: null,
    vehicle: { lotNumber: '222', year: 2018, make: 'Honda', model: null },
    approvedAmount: 8000,
  }),
  bid({
    id: 'bid-3',
    amount: 500,
    status: 'outbid',
    createdAt: '2026-03-03T10:00:00.000Z',
    source: 'live_lane',
    dealer: { id: 'dealer-2', name: 'Beta Dealer' },
    broker: { id: 'broker-2', name: 'Broker Two' },
    customer: { id: 'customer-2', name: 'Customer Two' },
    submittedBy: { id: 'user-2', name: 'Sam Smith', email: 'sam@example.com' },
    vehicle: { lotNumber: '333', year: 2020, make: 'Ford', model: 'F-150' },
  }),
];

const lastBidsUrl = () => mockUseGet.mock.calls.at(-1)?.[0] as string;
const lastBidsDeps = () => mockUseGet.mock.calls.at(-1)?.[1] as unknown[];

beforeEach(() => {
  mockRole = 'admin';
  mockSearchQuery = '';
  mockUseGet.mockReset();
  mockShowToast.mockReset();
  mockPost.mockReset();
  mockExportToCsv.mockReset();

  mockBidsState = {
    data: { data: bids, total: 42, limit: 10, offset: 0 },
    loading: false,
    error: null,
  };
  mockUseGet.mockImplementation(() => mockBidsState);
});

describe('BidsPage', () => {
  it('renders the bid directory for an admin', () => {
    render(<BidsPage />);

    expect(screen.getByRole('heading', { name: 'Bid Directory' })).toBeInTheDocument();
    expect(
      screen.getByText('Monitor bid amounts and bidder activity within your scoped inventory.'),
    ).toBeInTheDocument();
    expect(lastBidsUrl()).toBe('/bids?limit=10&offset=0');
    expect(lastBidsDeps()).toEqual([0]);

    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      '',
      'Bid amount',
      'Dealer',
      'Broker',
      'Customer',
      'Submitted by',
      'Vehicle',
      'Source',
      'Time',
      'Status',
      'Review',
      'View',
    ]);

    const table = within(screen.getByRole('table'));

    expect(screen.getByText('$12,000.00')).toBeInTheDocument();
    expect(screen.getByText('$8,000.00')).toBeInTheDocument();
    expect(screen.getByText('$500.00')).toBeInTheDocument();
    expect(screen.getByText('Alpha Dealer')).toBeInTheDocument();
    expect(screen.getByText('Beta Dealer')).toBeInTheDocument();
    expect(screen.getAllByText('Not assigned')).toHaveLength(3);
    expect(screen.getByText('Broker One')).toBeInTheDocument();
    expect(screen.getByText('Customer Two')).toBeInTheDocument();
    expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    expect(screen.getByText('jane@example.com')).toBeInTheDocument();
    expect(screen.getByText('System / Unknown')).toBeInTheDocument();
    expect(screen.getByText('No user attached')).toBeInTheDocument();
    expect(screen.getByText('2019 Toyota Camry')).toBeInTheDocument();
    expect(screen.getByText('2018 Honda')).toBeInTheDocument();
    expect(screen.getByText('Lot 333')).toBeInTheDocument();
    expect(screen.getAllByText('Placed through JX Bidding')).toHaveLength(2);
    expect(screen.getByText('Imported from Copart - needs review')).toBeInTheDocument();
    expect(
      screen.getByText(new Date(bids[0].createdAt).toLocaleString('en-US')),
    ).toBeInTheDocument();
    expect(table.getByText('pending')).toBeInTheDocument();
    expect(table.getByText('won')).toBeInTheDocument();
    expect(table.getByText('outbid')).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(2);

    expect(screen.getByText('Showing 1-3 of 42')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 5')).toBeInTheDocument();
  });

  it('uses the customer and broker headings', () => {
    mockRole = 'customer';
    const { unmount } = render(<BidsPage />);

    expect(screen.getByRole('heading', { name: 'My Bids' })).toBeInTheDocument();
    expect(
      screen.getByText('Review the bids placed for your purchased and active auction records.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.getByText('Broker review pending')).toBeInTheDocument();

    unmount();
    mockRole = 'broker';
    render(<BidsPage />);

    expect(screen.getByRole('heading', { name: 'My Bids' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Track bids placed through your shared Copart account. Only your bids and lots are shown.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
  });

  it('applies the search and status from the URL', () => {
    mockSearchQuery = 'search=camry&status=won';
    render(<BidsPage />);

    expect(screen.getByPlaceholderText('Search lot, vehicle, broker, or customer')).toHaveValue(
      'camry',
    );
    expect(screen.getByLabelText('Filter by status')).toHaveValue('won');
    expect(lastBidsUrl()).toBe('/bids?search=camry&status=won&limit=10&offset=0');
  });

  it('ignores an unknown status from the URL', () => {
    mockSearchQuery = 'status=bogus';
    render(<BidsPage />);

    expect(screen.getByLabelText('Filter by status')).toHaveValue('all');
    expect(lastBidsUrl()).toBe('/bids?limit=10&offset=0');
  });

  it('debounces the search and resets the page', async () => {
    render(<BidsPage />);

    const pager = screen.getByText('Page 1 of 5').parentElement as HTMLElement;
    fireEvent.click(Array.from(pager.querySelectorAll('button'))[1]);
    expect(lastBidsUrl()).toBe('/bids?limit=10&offset=10');

    fireEvent.change(screen.getByPlaceholderText('Search lot, vehicle, broker, or customer'), {
      target: { value: ' ford ' },
    });

    // The page resets immediately, the search term only after the debounce.
    expect(lastBidsUrl()).toBe('/bids?limit=10&offset=0');

    await waitFor(() => expect(lastBidsUrl()).toBe('/bids?search=ford&limit=10&offset=0'));
  });

  it('filters by status and sorts by time', () => {
    render(<BidsPage />);

    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'won' } });

    expect(lastBidsUrl()).toBe('/bids?status=won&limit=10&offset=0');

    fireEvent.change(screen.getByLabelText('Sort by time'), { target: { value: 'asc' } });

    const rows = screen.getAllByRole('row');

    expect(within(rows[1]).getByText('2019 Toyota Camry')).toBeInTheDocument();
    expect(within(rows[3]).getByText('2020 Ford F-150')).toBeInTheDocument();
  });

  it('shows the loading skeleton', () => {
    mockBidsState = { data: null, loading: true, error: null };
    const { container } = render(<BidsPage />);

    expect(container.querySelector('.animate-pulse')).not.toBeNull();
  });

  it('shows the error fallback and toast', () => {
    mockBidsState = { data: null, loading: false, error: 'Bids down' };
    render(<BidsPage />);

    expect(screen.getByText('Unable to load bids')).toBeInTheDocument();
    expect(screen.getByText('Bids down')).toBeInTheDocument();
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Unable to fetch bids',
      description: 'Bids down',
      variant: 'error',
    });
  });

  it('renders the empty state', () => {
    mockBidsState = {
      data: { data: [], total: 0, limit: 10, offset: 0 },
      loading: false,
      error: null,
    };
    render(<BidsPage />);

    expect(screen.getByText('No bids found for the selected filters.')).toBeInTheDocument();
    expect(screen.getByText('Showing 0-0 of 0')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Select all (0)' })).toBeInTheDocument();
  });

  it('exports every visible bid to CSV', () => {
    render(<BidsPage />);

    fireEvent.click(screen.getByRole('button', { name: /Export CSV/ }));

    expect(mockExportToCsv).toHaveBeenCalledTimes(1);

    const [fileName, rows, columns] = mockExportToCsv.mock.calls[0] as [
      string,
      Array<Record<string, unknown>>,
      Array<{ key: string; label: string }>,
    ];

    expect(fileName).toBe('bids');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      bidId: 'bid-3',
      lotNumber: '333',
      dealer: 'Beta Dealer',
      source: 'Placed through JX Bidding',
    });
    expect(rows[1]).toMatchObject({
      bidId: 'bid-2',
      dealer: 'Not assigned',
      submittedBy: 'System / Unknown',
      source: 'Imported from Copart - needs review',
    });
    expect(columns.map((column) => column.key)).toContain('createdAt');
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Export complete',
      description: '3 bids exported.',
      variant: 'success',
    });
  });

  it('exports only the selected bids', () => {
    render(<BidsPage />);

    const checkboxes = screen.getAllByRole('checkbox');

    expect(checkboxes).toHaveLength(3);
    fireEvent.click(checkboxes[2]);

    expect(screen.getByText('1 selected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Select all (3)' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Export CSV/ }));

    const rows = mockExportToCsv.mock.calls[0][1] as Array<Record<string, unknown>>;

    expect(rows).toHaveLength(1);
    expect(rows[0].bidId).toBe('bid-1');

    fireEvent.click(screen.getByRole('button', { name: 'Select all (3)' }));

    expect(screen.getByText('3 selected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deselect all' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    expect(screen.getByRole('button', { name: 'Select all (3)' })).toBeInTheDocument();
  });

  it('approves a pending bid and refreshes the list', async () => {
    mockPost.mockResolvedValueOnce({ id: 'bid-1' });
    render(<BidsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/bids/bid-1/approval', { approved: true }),
    );
    await waitFor(() => expect(lastBidsDeps()).toEqual([1]));

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Bid approved',
      description: 'Lot 111 is now ready for approved bid handling.',
      variant: 'success',
    });
  });

  it('rejects a pending bid', async () => {
    mockPost.mockResolvedValueOnce({ id: 'bid-1' });
    render(<BidsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/bids/bid-1/approval', { approved: false }),
    );

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Bid rejected',
      description: 'Lot 111 request was declined.',
      variant: 'info',
    });
  });

  it('reports a review failure', async () => {
    mockPost.mockRejectedValueOnce(new Error('Approval window closed'));
    render(<BidsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Review failed',
        description: 'Approval window closed',
        variant: 'error',
      }),
    );

    expect(lastBidsDeps()).toEqual([0]);
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
  });

  it('paginates and changes the page size', () => {
    render(<BidsPage />);

    const pager = screen.getByText('Page 1 of 5').parentElement as HTMLElement;
    const [previous, next] = Array.from(pager.querySelectorAll('button'));

    expect(previous).toBeDisabled();
    fireEvent.click(next);

    expect(lastBidsUrl()).toBe('/bids?limit=10&offset=10');
    expect(screen.getByText('Page 2 of 5')).toBeInTheDocument();
    expect(screen.getByText('Showing 11-13 of 42')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '20' } });

    expect(lastBidsUrl()).toBe('/bids?limit=20&offset=0');
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
  });
});
