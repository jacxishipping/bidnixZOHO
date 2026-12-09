import { render, screen } from '@testing-library/react';

import PaymentDetailPage from './page';

type QueryState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  errorInfo?: { status: number } | null;
};

type Payment = {
  id: string;
  amount: number | string;
  method: string | null;
  reference: string | null;
  status: string;
  receivedAt: string | null;
  createdAt: string;
  invoice: {
    id: string;
    total: number | string;
    status: string;
    auctionAccountId: string | null;
  };
  customer: { id: string; customerCode: string | null; user: { name: string } } | null;
};

type Invoice = {
  id: string;
  status: string;
  subtotal: number | string | null;
  fees: number | string | null;
  total: number | string;
  dueAt: string | null;
  vehicle: { lotNumber: string } | null;
};

const mockUseGet = jest.fn();
const mockShowToast = jest.fn();
const mockNotFound = jest.fn();

let mockPaymentState: QueryState<Payment>;
let mockInvoiceState: QueryState<Invoice>;

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('next/navigation', () => ({
  notFound: (...args: unknown[]) => mockNotFound(...args),
}));

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string | null) => mockUseGet(url),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

const payment: Payment = {
  id: 'pay-12345678',
  amount: 1250,
  method: 'ACH',
  reference: 'PMT-001',
  status: 'pending',
  receivedAt: '2026-03-05T10:00:00.000Z',
  createdAt: '2026-03-01T10:00:00.000Z',
  invoice: {
    id: 'inv-0001abcd',
    total: 4000,
    status: 'issued',
    auctionAccountId: 'acct-00112233',
  },
  customer: { id: 'cust-1', customerCode: 'CUST-1', user: { name: 'Customer One' } },
};

// React resolves thenables that already carry a fulfilled status synchronously,
// which keeps the spec free of a Suspense boundary and act() retries.
const resolvedParams = (id: string) =>
  Object.assign(Promise.resolve({ id }), {
    status: 'fulfilled',
    value: { id },
  }) as unknown as Promise<{
    id: string;
  }>;

const renderPage = (id = 'pay-12345678') =>
  render(<PaymentDetailPage params={resolvedParams(id)} />);

beforeEach(() => {
  mockUseGet.mockReset();
  mockShowToast.mockReset();
  mockNotFound.mockReset();

  mockPaymentState = { data: payment, loading: false, error: null, errorInfo: null };
  mockInvoiceState = { data: null, loading: false, error: null, errorInfo: null };

  mockUseGet.mockImplementation((url: string | null) => {
    if (url === '/payments/pay-12345678') return mockPaymentState;
    if (url?.startsWith('/invoices/')) return mockInvoiceState;
    return { data: null, loading: false, error: null, errorInfo: null };
  });
});

describe('PaymentDetailPage', () => {
  it('renders the payment record', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'PMT-001' })).toBeInTheDocument();
    expect(
      screen.getByText('Settlement record for Customer One against invoice inv-0001.'),
    ).toBeInTheDocument();
    expect(screen.getByText('pending')).toBeInTheDocument();

    expect(mockUseGet).toHaveBeenCalledWith('/payments/pay-12345678');
    expect(mockUseGet).toHaveBeenCalledWith('/invoices/inv-0001abcd');

    expect(screen.getByText('$1,250.00')).toBeInTheDocument();
    expect(screen.getByText('ACH')).toBeInTheDocument();
    expect(screen.getByText('$4,000.00')).toBeInTheDocument();
    expect(
      screen.getByText(new Date(payment.receivedAt as string).toLocaleDateString('en-US')),
    ).toBeInTheDocument();

    expect(screen.getAllByText('PMT-001')).toHaveLength(3);
    expect(screen.getByText('Customer One')).toBeInTheDocument();
    expect(screen.getByText('CUST-1')).toBeInTheDocument();
    expect(
      screen.getByText(new Date(payment.createdAt).toLocaleString('en-US')),
    ).toBeInTheDocument();

    expect(screen.getByText('inv-0001abcd')).toBeInTheDocument();
    expect(screen.getByText('issued')).toBeInTheDocument();
    expect(screen.getByText('acct-001')).toBeInTheDocument();
    expect(screen.getByText('Not loaded')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open invoice details' })).toHaveAttribute(
      'href',
      '/invoices/inv-0001abcd',
    );
    expect(screen.queryByText('Invoice Billing Context')).not.toBeInTheDocument();
  });

  it('falls back for missing references, methods, customers and receipt dates', async () => {
    mockPaymentState = {
      data: {
        ...payment,
        reference: null,
        method: null,
        receivedAt: null,
        customer: null,
        invoice: { ...payment.invoice, auctionAccountId: null },
      },
      loading: false,
      error: null,
      errorInfo: null,
    };
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Payment pay-1234' })).toBeInTheDocument();
    expect(
      screen.getByText('Settlement record for an unassigned customer against invoice inv-0001.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Manual')).toBeInTheDocument();
    expect(screen.getByText('No ref provided')).toBeInTheDocument();
    expect(screen.getByText('No customer')).toBeInTheDocument();
    expect(screen.getByText('No account linked')).toBeInTheDocument();

    // Receipt date falls back to the creation date.
    expect(
      screen.getByText(new Date(payment.createdAt).toLocaleDateString('en-US')),
    ).toBeInTheDocument();
  });

  it('renders the billing context once the invoice loads', async () => {
    mockInvoiceState = {
      data: {
        id: 'inv-0001abcd',
        status: 'issued',
        subtotal: 3900,
        fees: 100,
        total: 4000,
        dueAt: '2026-04-01T10:00:00.000Z',
        vehicle: { lotNumber: 'LOT-77' },
      },
      loading: false,
      error: null,
      errorInfo: null,
    };
    renderPage();

    expect(await screen.findByText('Invoice Billing Context')).toBeInTheDocument();
    expect(screen.getByText('LOT-77')).toBeInTheDocument();
    expect(screen.getByText('$3,900.00')).toBeInTheDocument();
    expect(screen.getByText('$100.00')).toBeInTheDocument();
    expect(screen.getAllByText('$4,000.00')).toHaveLength(2);
    expect(
      screen.getByText(new Date('2026-04-01T10:00:00.000Z').toLocaleDateString('en-US')),
    ).toBeInTheDocument();
  });

  it('marks restricted invoice fields and an open due date', async () => {
    mockInvoiceState = {
      data: {
        id: 'inv-0001abcd',
        status: 'draft',
        subtotal: null,
        fees: null,
        total: 0,
        dueAt: null,
        vehicle: null,
      },
      loading: false,
      error: null,
      errorInfo: null,
    };
    renderPage();

    expect(await screen.findByText('Invoice Billing Context')).toBeInTheDocument();
    expect(screen.getAllByText('Restricted')).toHaveLength(2);
    expect(screen.getByText('Open')).toBeInTheDocument();
  });

  it('shows the skeleton while loading without a payment', () => {
    mockPaymentState = { data: null, loading: true, error: null, errorInfo: null };
    const { container } = renderPage();

    expect(container.querySelector('.animate-pulse')).not.toBeNull();
  });

  it('keeps showing the payment while it refreshes', async () => {
    mockPaymentState = { data: payment, loading: true, error: null, errorInfo: null };
    renderPage();

    expect(await screen.findByRole('heading', { name: 'PMT-001' })).toBeInTheDocument();
  });

  it('shows the error fallback and a toast', async () => {
    mockPaymentState = {
      data: null,
      loading: false,
      error: 'Server error',
      errorInfo: { status: 500 },
    };
    renderPage();

    expect(await screen.findByText('Unable to load payment')).toBeInTheDocument();
    expect(screen.getByText('Server error')).toBeInTheDocument();
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Unable to load payment',
      description: 'Server error',
      variant: 'error',
    });
    expect(mockNotFound).not.toHaveBeenCalled();
  });

  it('renders not found for a missing payment', async () => {
    mockPaymentState = {
      data: null,
      loading: false,
      error: 'Payment not found',
      errorInfo: { status: 404 },
    };
    renderPage();

    expect(await screen.findByText('Unable to load payment')).toBeInTheDocument();
    expect(mockNotFound).toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Unable to load payment' }),
    );
  });
});
