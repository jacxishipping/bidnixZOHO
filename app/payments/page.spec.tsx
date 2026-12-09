import { fireEvent, render, screen, within } from '@testing-library/react';

import PaymentsPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

type Payment = {
  id: string;
  invoiceId: string;
  dealerId: string;
  customerId: string | null;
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
    vehicle: { auctionAccountId: string | null } | null;
  };
  customer: { id: string; customerCode: string | null; user: { name: string } } | null;
};

const mockUseGet = jest.fn();
const mockShowToast = jest.fn();

let mockRole = 'admin';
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

const payments: Payment[] = [
  {
    id: 'payment-1',
    invoiceId: 'invoice-1',
    dealerId: 'dealer-1',
    customerId: 'customer-1',
    amount: '1500.5',
    method: 'wire',
    reference: 'REF-100',
    status: 'posted',
    receivedAt: '2026-02-01T00:00:00.000Z',
    createdAt: '2026-01-30T00:00:00.000Z',
    invoice: {
      id: 'invoice-abcdef12',
      total: '3000',
      status: 'partial',
      auctionAccountId: null,
      vehicle: null,
    },
    customer: { id: 'customer-1', customerCode: 'C-1', user: { name: 'Customer One' } },
  },
  {
    id: 'payment-2',
    invoiceId: 'invoice-2',
    dealerId: 'dealer-1',
    customerId: null,
    amount: 250,
    method: null,
    reference: null,
    status: 'pending',
    receivedAt: null,
    createdAt: '2026-02-02T00:00:00.000Z',
    invoice: {
      id: 'invoice-2abcdef1',
      total: '500',
      status: 'open',
      auctionAccountId: 'aa-1',
      vehicle: { auctionAccountId: 'aa-1' },
    },
    customer: null,
  },
  {
    id: 'payment-3',
    invoiceId: 'invoice-3',
    dealerId: 'dealer-1',
    customerId: 'customer-2',
    amount: 100,
    method: 'cash',
    reference: 'REF-300',
    status: 'reversed',
    receivedAt: '2026-02-03T00:00:00.000Z',
    createdAt: '2026-02-03T00:00:00.000Z',
    invoice: {
      id: 'invoice-3abcdef1',
      total: '100',
      status: 'paid',
      auctionAccountId: null,
      vehicle: null,
    },
    customer: { id: 'customer-2', customerCode: 'C-2', user: { name: 'Customer Two' } },
  },
];

const lastPaymentsUrl = () => mockUseGet.mock.calls.at(-1)?.[0] as string;

const summaryValue = (label: string) => {
  const card = screen.getByText(label).parentElement as HTMLElement;
  return card.querySelectorAll('p')[1].textContent;
};

beforeEach(() => {
  mockRole = 'admin';
  mockUseGet.mockReset();
  mockShowToast.mockReset();

  mockPaymentsState = {
    data: { data: payments, total: 23, limit: 10, offset: 0 },
    loading: false,
    error: null,
  };
  mockUseGet.mockImplementation(() => mockPaymentsState);
});

describe('PaymentsPage', () => {
  it('renders the summary cards and ledger for an admin', () => {
    render(<PaymentsPage />);

    expect(screen.getByRole('heading', { name: 'Payments' })).toBeInTheDocument();
    expect(
      screen.getByText('Log and reconcile visible customer payments against invoices.'),
    ).toBeInTheDocument();
    expect(lastPaymentsUrl()).toBe('/payments?limit=10&offset=0');

    expect(summaryValue('Visible Payments')).toBe('23');
    expect(summaryValue('Visible Amount')).toBe('$1,850.50');
    expect(summaryValue('Posted Amount')).toBe('$1,500.50');
    expect(summaryValue('Pending / Reversed')).toBe('1 / 1');

    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Payment',
      'Status',
      'Customer',
      'Amount',
      'Method',
      'Invoice',
      'Received',
      'Details',
    ]);

    expect(screen.getByText('REF-100')).toBeInTheDocument();
    expect(screen.getByText('Customer One')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('$1,500.50')).toBeInTheDocument();
    expect(screen.getByText('wire')).toBeInTheDocument();
    expect(screen.getByText('invoice- · partial')).toBeInTheDocument();
    expect(screen.getByText('2/1/2026')).toBeInTheDocument();

    const ledger = within(screen.getByRole('table'));

    expect(ledger.getByText('posted')).toBeInTheDocument();
    expect(ledger.getByText('pending')).toBeInTheDocument();
    expect(ledger.getByText('reversed')).toBeInTheDocument();

    expect(screen.getByText('Payment payment-')).toBeInTheDocument();
    expect(screen.getByText('No customer')).toBeInTheDocument();
    expect(screen.getByText('Manual')).toBeInTheDocument();
    expect(screen.getByText('invoice- · open')).toBeInTheDocument();
    expect(screen.getByText('2/2/2026')).toBeInTheDocument();

    expect(screen.getAllByRole('link', { name: 'View details' })[0]).toHaveAttribute(
      'href',
      '/payments/payment-1',
    );
    expect(screen.getByText('Showing 1-3 of 23')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
  });

  it('uses the broker description', () => {
    mockRole = 'broker';
    render(<PaymentsPage />);

    expect(
      screen.getByText(
        'Review payment activity exposed through your assigned auction account grants and drill into individual receipts.',
      ),
    ).toBeInTheDocument();
  });

  it('uses the dealer description', () => {
    mockRole = 'dealer';
    render(<PaymentsPage />);

    expect(
      screen.getByText(
        'Track dealership payment posting, invoice linkage, and customer settlement visibility.',
      ),
    ).toBeInTheDocument();
  });

  it('shows the loading skeleton', () => {
    mockPaymentsState = { data: null, loading: true, error: null };
    const { container } = render(<PaymentsPage />);

    expect(container.querySelector('.animate-pulse')).not.toBeNull();
  });

  it('shows the error fallback', () => {
    mockPaymentsState = { data: null, loading: false, error: 'Payments down' };
    render(<PaymentsPage />);

    expect(screen.getByText('Unable to load payments')).toBeInTheDocument();
    expect(screen.getByText('Payments down')).toBeInTheDocument();
  });

  it('keeps the ledger visible and toasts when a refresh fails', () => {
    mockPaymentsState = { data: mockPaymentsState.data, loading: false, error: 'Stale data' };
    render(<PaymentsPage />);

    expect(screen.getByText('Payment Ledger')).toBeInTheDocument();
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Unable to fetch payments',
      description: 'Stale data',
      variant: 'error',
    });
  });

  it('renders the empty ledger row', () => {
    mockPaymentsState = {
      data: { data: [], total: 0, limit: 10, offset: 0 },
      loading: false,
      error: null,
    };
    render(<PaymentsPage />);

    expect(screen.getByText('No payments found for the current filters.')).toBeInTheDocument();
    expect(summaryValue('Visible Amount')).toBe('$0.00');
    expect(summaryValue('Posted Amount')).toBe('$0.00');
    expect(screen.getByText('Showing 0-0 of 0')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });

  it('applies the admin dealer filter', () => {
    render(<PaymentsPage />);

    fireEvent.change(screen.getByPlaceholderText('Filter by dealer ID'), {
      target: { value: ' dealer-9 ' },
    });

    expect(lastPaymentsUrl()).toBe('/payments?limit=10&offset=0&dealerId=dealer-9');
  });

  it('hides the dealer filter for non-admins', () => {
    mockRole = 'dealer';
    render(<PaymentsPage />);

    expect(screen.queryByPlaceholderText('Filter by dealer ID')).not.toBeInTheDocument();
  });

  it('applies the customer, invoice, and status filters', () => {
    render(<PaymentsPage />);

    fireEvent.change(screen.getByPlaceholderText('Filter by customer ID'), {
      target: { value: 'customer-7' },
    });
    fireEvent.change(screen.getByPlaceholderText('Filter by invoice ID'), {
      target: { value: 'invoice-8' },
    });
    fireEvent.change(screen.getByLabelText('Payment status'), { target: { value: 'failed' } });

    expect(lastPaymentsUrl()).toBe(
      '/payments?limit=10&offset=0&customerId=customer-7&invoiceId=invoice-8&status=failed',
    );

    fireEvent.change(screen.getByLabelText('Payment status'), { target: { value: 'all' } });

    expect(lastPaymentsUrl()).toBe(
      '/payments?limit=10&offset=0&customerId=customer-7&invoiceId=invoice-8',
    );
  });

  it('paginates and changes the page size', () => {
    render(<PaymentsPage />);

    const pager = screen.getByText('Page 1 of 3').parentElement as HTMLElement;
    const buttons = Array.from(pager.querySelectorAll('button'));

    expect(buttons[0]).toBeDisabled();
    fireEvent.click(buttons[1]);

    expect(lastPaymentsUrl()).toBe('/payments?limit=10&offset=10');
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
    expect(screen.getByText('Showing 11-13 of 23')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '20' } });

    expect(lastPaymentsUrl()).toBe('/payments?limit=20&offset=0');
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
  });
});
