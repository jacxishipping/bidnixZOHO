import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import PurchasesPage from './page';
import type { Purchase, PurchaseListResponse } from '@/shared/types';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

type InvoiceRow = {
  id: string;
  status: string;
  subtotal: number | null;
  fees: number | null;
  total: number;
  dueAt: string | null;
  createdAt: string;
  customer: { id: string; user: { name: string } } | null;
  vehicle: { id: string; lotNumber: string } | null;
};

type PaymentRow = {
  id: string;
  amount: number;
  method: string | null;
  reference: string | null;
  status: string;
  receivedAt: string | null;
  createdAt: string;
  customer: { id: string; user: { name: string } } | null;
  invoice: { id: string; total: number; status: string };
};

const mockUseGet = jest.fn();
const mockPost = jest.fn();
const mockShowToast = jest.fn();

let mockRole = 'admin';
let purchasesState: QueryState<PurchaseListResponse>;
let invoicesState: QueryState<{ data: InvoiceRow[]; total: number; limit: number; offset: number }>;
let paymentsState: QueryState<{ data: PaymentRow[]; total: number; limit: number; offset: number }>;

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

const makePurchase = (id: string, overrides: Partial<Purchase> = {}): Purchase => ({
  id,
  vehicleId: `veh-${id}`,
  finalPrice: 1000,
  fees: 100,
  totalCost: 1100,
  customerId: `cust-${id}`,
  dealerId: `dealer-${id}`,
  createdAt: '2026-01-15T12:00:00.000Z',
  ...overrides,
});

const invoices: InvoiceRow[] = [
  {
    id: 'inv-1',
    status: 'issued',
    subtotal: 950,
    fees: 50,
    total: 1000,
    dueAt: '2026-02-01T00:00:00.000Z',
    createdAt: '2026-01-20T00:00:00.000Z',
    customer: { id: 'cust-1', user: { name: 'Alice Buyer' } },
    vehicle: { id: 'veh-1', lotNumber: 'LOT-100' },
  },
  {
    id: 'inv-2',
    status: 'paid',
    subtotal: 500,
    fees: 0,
    total: 500,
    dueAt: '2026-02-02T00:00:00.000Z',
    createdAt: '2026-01-21T00:00:00.000Z',
    customer: { id: 'cust-2', user: { name: 'Paid Buyer' } },
    vehicle: { id: 'veh-2', lotNumber: 'LOT-200' },
  },
  {
    id: 'inv-3',
    status: 'cancelled',
    subtotal: 300,
    fees: 0,
    total: 300,
    dueAt: null,
    createdAt: '2026-01-22T00:00:00.000Z',
    customer: { id: 'cust-3', user: { name: 'Cancelled Buyer' } },
    vehicle: { id: 'veh-3', lotNumber: 'LOT-300' },
  },
  {
    id: 'inv-4',
    status: 'partially_paid',
    subtotal: null,
    fees: null,
    total: 200,
    dueAt: null,
    createdAt: '2026-01-23T00:00:00.000Z',
    customer: null,
    vehicle: null,
  },
];

const payments: PaymentRow[] = [
  {
    id: 'pay-1',
    amount: 250.5,
    method: 'ach',
    reference: 'REF-1',
    status: 'posted',
    receivedAt: '2026-01-25T00:00:00.000Z',
    createdAt: '2026-01-24T00:00:00.000Z',
    customer: { id: 'cust-1', user: { name: 'Bob Payer' } },
    invoice: { id: 'inv-1', total: 1000, status: 'partially_paid' },
  },
  {
    id: 'pay-2',
    amount: 75,
    method: null,
    reference: null,
    status: 'pending',
    receivedAt: null,
    createdAt: '2026-01-10T00:00:00.000Z',
    customer: null,
    invoice: { id: 'inv-2', total: 500, status: 'paid' },
  },
];

const statCard = (label: string) => screen.getByText(label).closest('.rounded-xl') as HTMLElement;

beforeEach(() => {
  mockRole = 'admin';
  mockUseGet.mockReset();
  mockPost.mockReset();
  mockShowToast.mockReset();

  purchasesState = {
    data: {
      data: [makePurchase('1'), makePurchase('2')],
      total: 12,
      limit: 10,
      offset: 0,
      summary: { totalPurchases: 12, totalRevenue: 34567.89 },
    },
    loading: false,
    error: null,
  };
  invoicesState = {
    data: { data: invoices, total: invoices.length, limit: 20, offset: 0 },
    loading: false,
    error: null,
  };
  paymentsState = {
    data: { data: payments, total: payments.length, limit: 20, offset: 0 },
    loading: false,
    error: null,
  };

  mockUseGet.mockImplementation((url: string) => {
    if (url.startsWith('/purchases')) return purchasesState;
    if (url.startsWith('/invoices')) return invoicesState;
    if (url.startsWith('/payments')) return paymentsState;
    return { data: null, loading: false, error: null };
  });
});

describe('PurchasesPage', () => {
  it('renders the admin purchases workspace', () => {
    render(<PurchasesPage />);

    expect(screen.getByRole('heading', { name: 'Purchases' })).toBeInTheDocument();
    expect(
      screen.getByText('Track finalized deals with transparent pricing, fees, and total cost.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Create purchase' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Vehicle ID')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Customer ID')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Dealer ID')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Final price')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Fees')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Filter by dealer ID')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Filter by customer ID')).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText('Search by purchase, vehicle, customer, or dealer ID'),
    ).toBeInTheDocument();

    expect(within(statCard('Total Purchases')).getByText('12')).toBeInTheDocument();
    expect(screen.getByText('$34,567.89')).toBeInTheDocument();
    expect(screen.getByText('Outstanding Invoices')).toBeInTheDocument();
    expect(screen.getByText('Payments Recorded')).toBeInTheDocument();

    expect(screen.getByText('veh-1')).toBeInTheDocument();
    expect(screen.getByText('veh-2')).toBeInTheDocument();
    expect(screen.getByText('Showing 1-2 of 12')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
  });

  it('uses dealership copy for dealers and hides the dealer filter', () => {
    mockRole = 'dealer';
    render(<PurchasesPage />);

    expect(screen.getByRole('heading', { name: 'Dealership Purchases' })).toBeInTheDocument();
    expect(screen.getByText('Dealership Revenue')).toBeInTheDocument();
    expect(screen.getByText('Open Invoice Balance')).toBeInTheDocument();
    expect(screen.getByText('Payments Posted')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Track finalized deals, fees, invoice exposure, and posted payments for your dealership inventory.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText('Search by purchase, vehicle, or customer ID'),
    ).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Filter by dealer ID')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create purchase' })).toBeInTheDocument();
  });

  it('hides the create form for customers', () => {
    mockRole = 'customer';
    render(<PurchasesPage />);

    expect(screen.getByRole('heading', { name: 'Purchases' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Create purchase' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create purchase' })).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Filter by customer ID')).toBeInTheDocument();
  });

  it('shows the loading skeleton while purchases load', () => {
    purchasesState = { data: null, loading: true, error: null };
    render(<PurchasesPage />);

    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
    expect(screen.queryByText('No purchases found.')).not.toBeInTheDocument();
  });

  it('shows the error fallback and a toast when purchases fail', () => {
    purchasesState = { data: null, loading: false, error: 'Server exploded' };
    render(<PurchasesPage />);

    expect(screen.getByText('Unable to load purchases')).toBeInTheDocument();
    expect(screen.getByText('Server exploded')).toBeInTheDocument();
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Unable to fetch purchases',
      description: 'Server exploded',
      variant: 'error',
    });
  });

  it('shows empty states when nothing is recorded', () => {
    purchasesState = {
      data: { data: [], total: 0, limit: 10, offset: 0 },
      loading: false,
      error: null,
    };
    invoicesState = {
      data: { data: [], total: 0, limit: 20, offset: 0 },
      loading: false,
      error: null,
    };
    paymentsState = {
      data: { data: [], total: 0, limit: 20, offset: 0 },
      loading: false,
      error: null,
    };
    render(<PurchasesPage />);

    expect(screen.getByText('No purchases found.')).toBeInTheDocument();
    expect(screen.getByText('No invoices found for the current filters.')).toBeInTheDocument();
    expect(screen.getByText('No payments found for the current filters.')).toBeInTheDocument();
    expect(screen.getByText('Showing 0-0 of 0')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });

  it('renders invoice and payment details with outstanding balances', () => {
    render(<PurchasesPage />);

    // Open invoices (issued 1000 + partially paid 200) exclude paid and cancelled rows.
    expect(screen.getByText('$1,200.00')).toBeInTheDocument();
    expect(screen.getByText('$325.50')).toBeInTheDocument();
    expect(screen.getByText('LOT-100')).toBeInTheDocument();
    expect(screen.getByText('Alice Buyer')).toBeInTheDocument();
    expect(screen.getAllByText('Restricted')).toHaveLength(2);
    expect(screen.getByText('Unassigned')).toBeInTheDocument();
    expect(screen.getAllByText('No customer')).toHaveLength(2);
    expect(screen.getAllByText('Open')).toHaveLength(2);
    expect(screen.getByText('partially paid · $1,000.00')).toBeInTheDocument();
    expect(screen.getByText('ach')).toBeInTheDocument();
    expect(screen.getByText('Manual')).toBeInTheDocument();
    expect(screen.getByText('No ref')).toBeInTheDocument();
    expect(
      screen.getByText(new Date('2026-01-10T00:00:00.000Z').toLocaleDateString('en-US')),
    ).toBeInTheDocument();
  });

  it('creates a purchase and prepends it to the ledger', async () => {
    mockPost.mockResolvedValue(
      makePurchase('new', { vehicleId: 'veh-new', customerId: 'cust-new', dealerId: 'deal-new' }),
    );
    render(<PurchasesPage />);

    fireEvent.change(screen.getByPlaceholderText('Vehicle ID'), {
      target: { value: 'veh-new' },
    });
    fireEvent.change(screen.getByPlaceholderText('Customer ID'), {
      target: { value: 'cust-new' },
    });
    fireEvent.change(screen.getByPlaceholderText('Dealer ID'), {
      target: { value: 'deal-new' },
    });
    fireEvent.change(screen.getByPlaceholderText('Final price'), {
      target: { value: '1234.5' },
    });
    fireEvent.change(screen.getByPlaceholderText('Fees'), { target: { value: '99' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create purchase' }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/purchases', {
        vehicleId: 'veh-new',
        customerId: 'cust-new',
        dealerId: 'deal-new',
        finalPrice: 1234.5,
        fees: 99,
      }),
    );
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Purchase created',
      description: 'The ledger has been updated.',
      variant: 'success',
    });
    expect(await screen.findByText('veh-new')).toBeInTheDocument();
    expect(screen.getByText('Showing 1-3 of 13')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Vehicle ID')).toHaveValue('');
  });

  it('reports a failed purchase creation', async () => {
    mockPost.mockRejectedValue(new Error('Ledger locked'));
    render(<PurchasesPage />);

    fireEvent.change(screen.getByPlaceholderText('Vehicle ID'), {
      target: { value: 'veh-fail' },
    });
    fireEvent.change(screen.getByPlaceholderText('Customer ID'), {
      target: { value: 'cust-fail' },
    });
    fireEvent.change(screen.getByPlaceholderText('Dealer ID'), {
      target: { value: 'deal-fail' },
    });
    fireEvent.change(screen.getByPlaceholderText('Final price'), {
      target: { value: '10' },
    });
    fireEvent.change(screen.getByPlaceholderText('Fees'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create purchase' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Create purchase failed',
        description: 'Ledger locked',
        variant: 'error',
      }),
    );
    expect(screen.getByPlaceholderText('Vehicle ID')).toHaveValue('veh-fail');
  });

  it('refilters the ledger from the dealer, customer and search inputs', async () => {
    render(<PurchasesPage />);

    fireEvent.change(screen.getByPlaceholderText('Filter by dealer ID'), {
      target: { value: 'dealer-9' },
    });
    fireEvent.change(screen.getByPlaceholderText('Filter by customer ID'), {
      target: { value: 'cust-7' },
    });
    fireEvent.change(
      screen.getByPlaceholderText('Search by purchase, vehicle, customer, or dealer ID'),
      { target: { value: 'LOT 42' } },
    );

    await waitFor(() =>
      expect(mockUseGet).toHaveBeenCalledWith(
        '/purchases?includeSummary=true&dealerId=dealer-9&customerId=cust-7&search=LOT+42&limit=10&offset=0',
      ),
    );
    expect(mockUseGet).toHaveBeenCalledWith(
      '/invoices?limit=20&offset=0&dealerId=dealer-9&customerId=cust-7',
    );
    expect(mockUseGet).toHaveBeenCalledWith(
      '/payments?limit=20&offset=0&dealerId=dealer-9&customerId=cust-7',
    );
  });

  it('paginates and changes the page size', () => {
    render(<PurchasesPage />);

    const pager = screen.getByText('Page 1 of 2').parentElement as HTMLElement;
    const [previous, next] = within(pager).getAllByRole('button');

    expect(previous).toBeDisabled();
    fireEvent.click(next);
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(screen.getByText('Showing 11-12 of 12')).toBeInTheDocument();
    expect(next).toBeDisabled();
    expect(mockUseGet).toHaveBeenCalledWith(expect.stringContaining('limit=10&offset=10'));

    fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '20' } });
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith(expect.stringContaining('limit=20&offset=0'));
  });
});
