import { fireEvent, render, screen, within } from '@testing-library/react';

import InvoicesPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

type Invoice = {
  id: string;
  dealerId: string;
  auctionAccountId: string | null;
  vehicleId: string | null;
  purchaseId: string | null;
  brokerId: string | null;
  customerId: string | null;
  externalInvoiceNo: string | null;
  status: string;
  subtotal: number | string | null;
  fees: number | string | null;
  total: number | string;
  dueAt: string | null;
  issuedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt?: string;
  auctionAccount: { id: string; platform: string } | null;
  broker: { id: string; user: { name: string } } | null;
  customer: { id: string; customerCode: string | null; user: { name: string } } | null;
  purchase: { id: string; vehicleId: string } | null;
  vehicle: { id: string; lotNumber: string; auctionAccountId: string | null } | null;
};

const mockUseGet = jest.fn();
const mockShowToast = jest.fn();

let mockRole = 'admin';
let mockInvoicesState: QueryState<{
  data: Invoice[];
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
  useGet: (url: string | null) => mockUseGet(url),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (selector: (state: { user: { role: string } }) => unknown) =>
    selector({ user: { role: mockRole } }),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

const baseInvoice = (overrides: Partial<Invoice> = {}): Invoice => ({
  id: 'invoice-1',
  dealerId: 'dealer-1',
  auctionAccountId: 'aa-1',
  vehicleId: 'vehicle-1',
  purchaseId: 'purchase-1',
  brokerId: 'broker-1',
  customerId: 'customer-1',
  externalInvoiceNo: 'INV-2026-01',
  status: 'issued',
  subtotal: '1000',
  fees: '100',
  total: '1100',
  dueAt: '2026-04-01T00:00:00.000Z',
  issuedAt: '2026-03-01T00:00:00.000Z',
  paidAt: null,
  createdAt: '2026-02-25T00:00:00.000Z',
  auctionAccount: { id: 'aa-12345678', platform: 'copart' },
  broker: { id: 'broker-1', user: { name: 'Broker One' } },
  customer: { id: 'customer-1', customerCode: 'C-1', user: { name: 'Customer One' } },
  purchase: { id: 'purchase-1', vehicleId: 'vehicle-1' },
  vehicle: { id: 'vehicle-1', lotNumber: '55512345', auctionAccountId: 'aa-1' },
  ...overrides,
});

const invoices: Invoice[] = [
  baseInvoice(),
  baseInvoice({
    id: 'invoice-2',
    externalInvoiceNo: null,
    status: 'paid',
    total: '200',
    dueAt: null,
    auctionAccount: null,
    customer: null,
    vehicle: null,
  }),
  baseInvoice({
    id: 'invoice-3',
    externalInvoiceNo: 'INV-2026-03',
    status: 'overdue',
    total: '300',
  }),
  baseInvoice({
    id: 'invoice-4',
    externalInvoiceNo: 'INV-2026-04',
    status: 'cancelled',
    total: '50',
  }),
];

const lastInvoicesUrl = () => mockUseGet.mock.calls.at(-1)?.[0] as string;

const summaryValue = (label: string) => {
  const card = screen.getByText(label).parentElement as HTMLElement;
  return card.querySelectorAll('p')[1].textContent;
};

beforeEach(() => {
  mockRole = 'admin';
  mockUseGet.mockReset();
  mockShowToast.mockReset();

  mockInvoicesState = {
    data: { data: invoices, total: 42, limit: 10, offset: 0 },
    loading: false,
    error: null,
  };
  mockUseGet.mockImplementation(() => mockInvoicesState);
});

describe('InvoicesPage', () => {
  it('renders the summary cards and ledger for an admin', () => {
    render(<InvoicesPage />);

    expect(screen.getByRole('heading', { name: 'Invoices' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Track drafts, due invoices, and billing totals across the visible purchase ledger.',
      ),
    ).toBeInTheDocument();
    expect(lastInvoicesUrl()).toBe('/invoices?limit=10&offset=0');

    expect(summaryValue('Visible Invoices')).toBe('42');
    expect(summaryValue('Visible Invoice Total')).toBe('$1,650.00');
    expect(summaryValue('Open Balance')).toBe('$1,400.00');
    expect(summaryValue('Paid / Overdue')).toBe('1 / 1');

    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Invoice',
      'Status',
      'Customer',
      'Vehicle',
      'Account',
      'Total',
      'Due',
      'Details',
    ]);

    const ledger = within(screen.getByRole('table'));

    expect(screen.getByText('INV-2026-01')).toBeInTheDocument();
    expect(screen.getByText('Draft invoice-')).toBeInTheDocument();
    expect(ledger.getByText('issued')).toBeInTheDocument();
    expect(ledger.getByText('paid')).toBeInTheDocument();
    expect(ledger.getByText('overdue')).toBeInTheDocument();
    expect(ledger.getByText('cancelled')).toBeInTheDocument();
    expect(screen.getAllByText('Customer One')).toHaveLength(3);
    expect(screen.getByText('No customer')).toBeInTheDocument();
    expect(screen.getAllByText('55512345')).toHaveLength(3);
    expect(screen.getByText('No lot linked')).toBeInTheDocument();
    expect(screen.getAllByText('COPART · aa-12345')).toHaveLength(3);
    expect(screen.getByText('No account linked')).toBeInTheDocument();
    expect(ledger.getByText('$1,100.00')).toBeInTheDocument();
    expect(screen.getAllByText('4/1/2026')).toHaveLength(3);
    expect(screen.getByText('Open')).toBeInTheDocument();

    expect(screen.getAllByRole('link', { name: 'View details' })[0]).toHaveAttribute(
      'href',
      '/invoices/invoice-1',
    );
    expect(screen.getByText('Showing 1-4 of 42')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 5')).toBeInTheDocument();
  });

  it('uses the broker and dealer descriptions', () => {
    mockRole = 'broker';
    const { unmount } = render(<InvoicesPage />);

    expect(
      screen.getByText(
        'Review invoices exposed through your assigned auction account grants and drill into individual billing records.',
      ),
    ).toBeInTheDocument();

    unmount();
    mockRole = 'dealer';
    render(<InvoicesPage />);

    expect(
      screen.getByText(
        'Track dealership invoice totals, due dates, and payment state across your visible purchases.',
      ),
    ).toBeInTheDocument();
  });

  it('shows the loading skeleton', () => {
    mockInvoicesState = { data: null, loading: true, error: null };
    const { container } = render(<InvoicesPage />);

    expect(container.querySelector('.animate-pulse')).not.toBeNull();
  });

  it('shows the error fallback', () => {
    mockInvoicesState = { data: null, loading: false, error: 'Invoices down' };
    render(<InvoicesPage />);

    expect(screen.getByText('Unable to load invoices')).toBeInTheDocument();
    expect(screen.getByText('Invoices down')).toBeInTheDocument();
  });

  it('keeps the ledger and toasts when a refresh fails', () => {
    mockInvoicesState = { data: mockInvoicesState.data, loading: false, error: 'Stale data' };
    render(<InvoicesPage />);

    expect(screen.getByText('Invoice Ledger')).toBeInTheDocument();
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Unable to fetch invoices',
      description: 'Stale data',
      variant: 'error',
    });
  });

  it('renders the empty ledger row', () => {
    mockInvoicesState = {
      data: { data: [], total: 0, limit: 10, offset: 0 },
      loading: false,
      error: null,
    };
    render(<InvoicesPage />);

    expect(screen.getByText('No invoices found for the current filters.')).toBeInTheDocument();
    expect(summaryValue('Visible Invoice Total')).toBe('$0.00');
    expect(screen.getByText('Showing 0-0 of 0')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });

  it('applies the admin filters', () => {
    render(<InvoicesPage />);

    fireEvent.change(screen.getByPlaceholderText('Filter by dealer ID'), {
      target: { value: ' dealer-9 ' },
    });
    fireEvent.change(screen.getByPlaceholderText('Filter by customer ID'), {
      target: { value: 'customer-7' },
    });
    fireEvent.change(screen.getByPlaceholderText('Filter by broker ID'), {
      target: { value: 'broker-8' },
    });
    fireEvent.change(screen.getByPlaceholderText('Filter by auction account ID'), {
      target: { value: 'aa-5' },
    });
    fireEvent.change(screen.getByLabelText('Invoice status'), { target: { value: 'overdue' } });

    expect(lastInvoicesUrl()).toBe(
      '/invoices?limit=10&offset=0&dealerId=dealer-9&customerId=customer-7&brokerId=broker-8&auctionAccountId=aa-5&status=overdue',
    );

    fireEvent.change(screen.getByLabelText('Invoice status'), { target: { value: 'all' } });

    expect(lastInvoicesUrl()).toBe(
      '/invoices?limit=10&offset=0&dealerId=dealer-9&customerId=customer-7&brokerId=broker-8&auctionAccountId=aa-5',
    );
  });

  it('shows the dealer and broker filters for a dealer but hides the dealer filter', () => {
    mockRole = 'dealer';
    render(<InvoicesPage />);

    expect(screen.queryByPlaceholderText('Filter by dealer ID')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Filter by broker ID')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Filter by broker ID'), {
      target: { value: 'broker-2' },
    });

    expect(lastInvoicesUrl()).toBe('/invoices?limit=10&offset=0&brokerId=broker-2');
  });

  it('hides the broker filter for a broker', () => {
    mockRole = 'broker';
    render(<InvoicesPage />);

    expect(screen.queryByPlaceholderText('Filter by broker ID')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Filter by dealer ID')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Filter by customer ID')).toBeInTheDocument();
  });

  it('paginates and changes the page size', () => {
    render(<InvoicesPage />);

    const pager = screen.getByText('Page 1 of 5').parentElement as HTMLElement;
    const buttons = Array.from(pager.querySelectorAll('button'));

    expect(buttons[0]).toBeDisabled();
    fireEvent.click(buttons[1]);

    expect(lastInvoicesUrl()).toBe('/invoices?limit=10&offset=10');
    expect(screen.getByText('Page 2 of 5')).toBeInTheDocument();
    expect(screen.getByText('Showing 11-14 of 42')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '20' } });

    expect(lastInvoicesUrl()).toBe('/invoices?limit=20&offset=0');
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
  });
});
