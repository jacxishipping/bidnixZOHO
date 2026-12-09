import { act, fireEvent, render, screen } from '@testing-library/react';

import InvoiceDetailPage from './page';

type QueryState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  errorInfo?: { status: number } | null;
};

type Invoice = {
  id: string;
  externalInvoiceNo: string | null;
  status: string;
  subtotal: number | string | null;
  fees: number | string | null;
  total: number | string;
  dueAt: string | null;
  issuedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  auctionAccount: { id: string; platform: string } | null;
  customer: { customerCode: string | null; user: { name: string } } | null;
  broker: { user: { name: string } } | null;
  vehicle: { lotNumber: string } | null;
  purchase: { id: string } | null;
};

type Payment = {
  id: string;
  amount: number | string;
  status: string;
  method: string | null;
  reference: string | null;
  receivedAt: string | null;
  createdAt: string;
};

const mockUseGet = jest.fn();
const mockPatch = jest.fn();
const mockPost = jest.fn();
const mockShowToast = jest.fn();
const mockNotFound = jest.fn();
const mockPrint = jest.fn();
const mockUser: { role: string } = { role: 'admin' };

let mockInvoiceState: QueryState<Invoice>;
let mockPaymentsState: QueryState<{
  data: Payment[];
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

jest.mock('next/navigation', () => ({
  notFound: () => mockNotFound(),
}));

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string | null, deps?: unknown[]) => mockUseGet(url, deps),
}));

jest.mock('@/lib/api', () => ({
  patch: (...args: unknown[]) => mockPatch(...args),
  post: (...args: unknown[]) => mockPost(...args),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (selector: (state: { user: { role: string } }) => unknown) =>
    selector({ user: mockUser }),
}));

const invoice: Invoice = {
  id: 'inv-1',
  externalInvoiceNo: 'INV-EXT-1',
  status: 'partially_paid',
  subtotal: 3900,
  fees: 100,
  total: 4000,
  dueAt: '2026-04-01T10:00:00.000Z',
  issuedAt: '2026-03-02T10:00:00.000Z',
  paidAt: null,
  createdAt: '2026-03-01T10:00:00.000Z',
  auctionAccount: { id: 'acct-00112233', platform: 'copart' },
  customer: { customerCode: 'CUST-1', user: { name: 'Customer One' } },
  broker: { user: { name: 'Broker Bob' } },
  vehicle: { lotNumber: '555' },
  purchase: { id: 'purchase-1' },
};

const payments: Payment[] = [
  {
    id: 'pay-1',
    amount: 1250,
    status: 'posted',
    method: 'ACH',
    reference: 'PMT-1',
    receivedAt: '2026-03-05T10:00:00.000Z',
    createdAt: '2026-03-04T10:00:00.000Z',
  },
  {
    id: 'pay-2',
    amount: 500,
    status: 'pending',
    method: null,
    reference: null,
    receivedAt: null,
    createdAt: '2026-03-06T10:00:00.000Z',
  },
];

const cardValue = (label: string) =>
  screen.getAllByText(label)[0].parentElement?.querySelectorAll('p')[1].textContent;

// React resolves thenables that already carry a fulfilled status synchronously,
// which keeps the spec free of a Suspense boundary and act() retries.
const resolvedParams = (id: string) =>
  Object.assign(Promise.resolve({ id }), {
    status: 'fulfilled',
    value: { id },
  }) as unknown as Promise<{
    id: string;
  }>;

const renderPage = () => render(<InvoiceDetailPage params={resolvedParams('inv-1')} />);

beforeEach(() => {
  mockUseGet.mockReset();
  mockPatch.mockReset();
  mockPost.mockReset();
  mockShowToast.mockReset();
  mockNotFound.mockReset();
  mockPrint.mockReset();
  mockUser.role = 'admin';
  Object.defineProperty(window, 'print', { value: mockPrint, writable: true });

  mockInvoiceState = { data: invoice, loading: false, error: null, errorInfo: null };
  mockPaymentsState = {
    data: { data: payments, total: 2, limit: 20, offset: 0 },
    loading: false,
    error: null,
    errorInfo: null,
  };

  mockUseGet.mockImplementation((url: string | null) => {
    if (url === '/invoices/inv-1') return mockInvoiceState;
    if (url === '/payments?invoiceId=inv-1&limit=20&offset=0') return mockPaymentsState;
    return { data: null, loading: false, error: null, errorInfo: null };
  });
});

describe('InvoiceDetailPage', () => {
  it('renders the invoice with its payment ledger', () => {
    renderPage();

    expect(screen.getByRole('heading', { name: 'INV-EXT-1' })).toBeInTheDocument();
    expect(screen.getByText('Billing record for 555 and Customer One.')).toBeInTheDocument();
    expect(screen.getByText('partially paid')).toBeInTheDocument();

    expect(mockUseGet).toHaveBeenCalledWith('/invoices/inv-1', [0]);
    expect(mockUseGet).toHaveBeenCalledWith('/payments?invoiceId=inv-1&limit=20&offset=0', [0]);

    expect(cardValue('Invoice Total')).toBe('$4,000.00');
    expect(cardValue('Amount Paid')).toBe('$1,250.00');
    expect(cardValue('Balance Due')).toBe('$2,750.00');
    expect(cardValue('Related Payments')).toBe('2');

    expect(screen.getByText('$3,900.00')).toBeInTheDocument();
    expect(screen.getByText('$100.00')).toBeInTheDocument();
    expect(
      screen.getByText(new Date(invoice.dueAt as string).toLocaleDateString('en-US')),
    ).toBeInTheDocument();
    expect(
      screen.getByText(new Date(invoice.issuedAt as string).toLocaleDateString('en-US')),
    ).toBeInTheDocument();
    expect(screen.getByText('Unpaid')).toBeInTheDocument();
    expect(screen.getByText('COPART · acct-001')).toBeInTheDocument();

    expect(screen.getByText('Customer One')).toBeInTheDocument();
    expect(screen.getByText('CUST-1')).toBeInTheDocument();
    expect(screen.getByText('Broker Bob')).toBeInTheDocument();
    expect(screen.getAllByText('555').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('purchase-1')).toBeInTheDocument();
    expect(
      screen.getByText(new Date(invoice.createdAt).toLocaleString('en-US')),
    ).toBeInTheDocument();

    ['Status', 'Amount', 'Method', 'Reference', 'Received', 'Details'].forEach((header) => {
      expect(screen.getByRole('columnheader', { name: header })).toBeInTheDocument();
    });
    expect(screen.getByText('posted')).toBeInTheDocument();
    expect(screen.getByText('pending')).toBeInTheDocument();
    expect(screen.getByText('ACH')).toBeInTheDocument();
    expect(screen.getByText('PMT-1')).toBeInTheDocument();
    expect(screen.getByText('Manual')).toBeInTheDocument();
    expect(screen.getByText('No ref')).toBeInTheDocument();
    expect(screen.getAllByText('$1,250.00')).toHaveLength(2);
    expect(screen.getAllByRole('link', { name: 'View payment' })).toHaveLength(2);
    expect(screen.getAllByRole('link', { name: 'View payment' })[0]).toHaveAttribute(
      'href',
      '/payments/pay-1',
    );
    // Only the posted payment can be reversed.
    expect(screen.getAllByRole('button', { name: /Reverse/ })).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: /Download \/ Print PDF/ }));
    expect(mockPrint).toHaveBeenCalled();
  });

  it('hides payment actions from roles that cannot reverse', () => {
    mockUser.role = 'customer';
    renderPage();

    expect(screen.queryByRole('button', { name: /Email Invoice/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reverse/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'View payment' })).toHaveLength(2);
  });

  it('emails the invoice', async () => {
    let resolvePost: (value: unknown) => void = () => {};
    mockPost.mockReturnValue(
      new Promise((resolve) => {
        resolvePost = resolve;
      }),
    );
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: /Email Invoice/ }));

    expect(mockPost).toHaveBeenCalledWith('/invoices/inv-1/send-email', {});
    expect(screen.getByRole('button', { name: /Sending/ })).toBeDisabled();

    await act(async () => {
      resolvePost({ delivered: true, recipient: 'cust@example.com', message: 'Sent to customer' });
    });

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Invoice emailed',
      description: 'Sent to customer',
      variant: 'success',
    });
    expect(screen.getByRole('button', { name: /Email Invoice/ })).toBeEnabled();
  });

  it('reports an unconfigured mailer as info', async () => {
    mockPost.mockResolvedValue({
      delivered: false,
      recipient: 'cust@example.com',
      message: 'SMTP is not configured',
    });
    renderPage();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Email Invoice/ }));
    });

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'SMTP not configured',
      description: 'SMTP is not configured',
      variant: 'info',
    });
  });

  it('reports an email failure', async () => {
    mockPost.mockRejectedValue(new Error('Mailer down'));
    renderPage();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Email Invoice/ }));
    });

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Unable to email invoice',
      description: 'Mailer down',
      variant: 'error',
    });
  });

  it('reverses a payment and refreshes the ledger', async () => {
    mockPatch.mockResolvedValue({});
    renderPage();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Reverse/ }));
    });

    expect(mockPatch).toHaveBeenCalledWith('/payments/pay-1/status', {
      status: 'reversed',
      reason: 'Reversed from invoice ledger',
    });
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Payment reversed',
      description: 'Payment of $1,250.00 was reversed and the invoice balance was reconciled.',
      variant: 'success',
    });
    expect(mockUseGet).toHaveBeenCalledWith('/invoices/inv-1', [1]);
  });

  it('reports a reverse failure', async () => {
    mockPatch.mockRejectedValue(new Error('Payment locked'));
    renderPage();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Reverse/ }));
    });

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Unable to reverse payment',
      description: 'Payment locked',
      variant: 'error',
    });
  });

  it('falls back for missing links and restricted amounts', () => {
    mockInvoiceState = {
      data: {
        ...invoice,
        externalInvoiceNo: null,
        subtotal: null,
        fees: null,
        dueAt: null,
        issuedAt: null,
        paidAt: null,
        auctionAccount: null,
        customer: null,
        broker: null,
        vehicle: null,
        purchase: null,
      },
      loading: false,
      error: null,
      errorInfo: null,
    };
    mockPaymentsState = {
      data: { data: [], total: 0, limit: 20, offset: 0 },
      loading: false,
      error: null,
      errorInfo: null,
    };
    renderPage();

    expect(screen.getByRole('heading', { name: 'Invoice inv-1' })).toBeInTheDocument();
    expect(
      screen.getByText('Billing record for an unlinked lot and an unassigned customer.'),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Restricted')).toHaveLength(2);
    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(screen.getByText('Not issued')).toBeInTheDocument();
    expect(screen.getByText('Unpaid')).toBeInTheDocument();
    expect(screen.getByText('No account linked')).toBeInTheDocument();
    expect(screen.getByText('No customer')).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(1);
    expect(screen.getByText('No broker')).toBeInTheDocument();
    expect(screen.getByText('No lot linked')).toBeInTheDocument();
    expect(screen.getByText('No purchase linked')).toBeInTheDocument();
    expect(screen.getByText('No payments recorded for this invoice yet.')).toBeInTheDocument();
    expect(cardValue('Balance Due')).toBe('$4,000.00');
  });

  it('shows the skeleton while loading without an invoice', () => {
    mockInvoiceState = { data: null, loading: true, error: null, errorInfo: null };
    const { container } = renderPage();

    expect(container.querySelector('.animate-pulse')).not.toBeNull();
  });

  it('shows the error fallback and a toast', () => {
    mockInvoiceState = {
      data: null,
      loading: false,
      error: 'Server error',
      errorInfo: { status: 500 },
    };
    renderPage();

    expect(screen.getByText('Unable to load invoice')).toBeInTheDocument();
    expect(screen.getByText('Server error')).toBeInTheDocument();
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Unable to load invoice',
      description: 'Server error',
      variant: 'error',
    });
    expect(mockNotFound).not.toHaveBeenCalled();
  });

  it('renders not found for a missing invoice', () => {
    mockInvoiceState = {
      data: null,
      loading: false,
      error: 'Invoice not found',
      errorInfo: { status: 404 },
    };
    renderPage();

    expect(mockNotFound).toHaveBeenCalled();
    expect(screen.getByText('Unable to load invoice')).toBeInTheDocument();
  });
});
