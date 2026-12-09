import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import CustomersPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

type CustomerProfile = {
  id: string;
  customerCode: string | null;
  user: { name: string; email: string };
  dealer: { id: string; name: string };
  history: { totalVehicles: number; totalPurchases: number; totalSpent: number };
};

type DealerOption = { id: string; name: string };

const mockUseGet = jest.fn();
const mockPost = jest.fn();
const mockPatch = jest.fn();
const mockDelete = jest.fn();
const mockShowToast = jest.fn();
const mockClipboardWrite = jest.fn();
const mockSearchParams = new URLSearchParams();

let mockRole = 'broker';
let mockCustomersState: QueryState<{
  data: CustomerProfile[];
  total: number;
  limit: number;
  offset: number;
}>;
let mockDealersState: QueryState<{
  data: DealerOption[];
  total: number;
  limit: number;
  offset: number;
}>;

jest.mock('next/navigation', () => ({
  useSearchParams: () => mockSearchParams,
}));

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
  patch: (...args: unknown[]) => mockPatch(...args),
  delete: (...args: unknown[]) => mockDelete(...args),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (selector: (state: { user: { role: string } }) => unknown) =>
    selector({ user: { role: mockRole } }),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

const makeCustomer = (overrides: Partial<CustomerProfile> = {}): CustomerProfile => ({
  id: 'cust-1',
  customerCode: 'CUST-1',
  user: { name: 'Alice Buyer', email: 'alice@example.com' },
  dealer: { id: 'd1', name: 'Dealer One' },
  history: { totalVehicles: 2, totalPurchases: 3, totalSpent: 15000 },
  ...overrides,
});

const customers: CustomerProfile[] = [
  makeCustomer(),
  makeCustomer({
    id: 'cust-2',
    customerCode: null,
    user: { name: 'Bob Buyer', email: 'bob@example.com' },
    dealer: { id: 'd2', name: 'Dealer Two' },
    history: { totalVehicles: 1, totalPurchases: 1, totalSpent: 2500 },
  }),
];

const columnHeaders = () => screen.getAllByRole('columnheader').map((header) => header.textContent);

const summaryValue = (label: string) =>
  within(screen.getByText(label).parentElement as HTMLElement).getByText(/^\d+$/).textContent;

const lastCustomersUrl = () =>
  mockUseGet.mock.calls
    .map(([url]) => url as string)
    .filter((url) => url.startsWith('/customers?'))
    .at(-1);

beforeEach(() => {
  mockRole = 'broker';
  mockUseGet.mockReset();
  mockPost.mockReset();
  mockPatch.mockReset();
  mockDelete.mockReset();
  mockShowToast.mockReset();
  mockClipboardWrite.mockReset();

  mockCustomersState = {
    data: { data: customers, total: 12, limit: 8, offset: 0 },
    loading: false,
    error: null,
  };
  mockDealersState = {
    data: { data: [{ id: 'd1', name: 'Dealer One' }], total: 1, limit: 100, offset: 0 },
    loading: false,
    error: null,
  };

  mockUseGet.mockImplementation((url: string) =>
    url.startsWith('/customers?') ? mockCustomersState : mockDealersState,
  );

  Object.defineProperty(window.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mockClipboardWrite },
  });
});

describe('CustomersPage', () => {
  it('renders the summary, rows and management form for a broker', () => {
    render(<CustomersPage />);

    expect(screen.getByRole('heading', { name: 'My Customers' })).toBeInTheDocument();
    expect(summaryValue('Managed Customers')).toBe('12');
    expect(summaryValue('Customer Vehicles')).toBe('3');
    expect(summaryValue('Customer Purchases')).toBe('4');

    expect(columnHeaders()).toEqual([
      'Name',
      'Access code',
      'Email',
      'Dealer',
      'Total vehicles',
      'Total purchases',
      'Spent',
      'Profile',
      'Actions',
    ]);
    expect(screen.getByText('Alice Buyer')).toBeInTheDocument();
    expect(screen.getByText('CUST-1')).toBeInTheDocument();
    expect(screen.getByText('alice@example.com')).toBeInTheDocument();
    expect(screen.getAllByText('Dealer One')[0]).toBeInTheDocument();
    expect(screen.getByText('$15,000')).toBeInTheDocument();
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /View details/ })[0]).toHaveAttribute(
      'href',
      '/customers/cust-1',
    );

    expect(screen.getByRole('button', { name: 'Create Customer' })).toBeDisabled();
    expect(
      screen.getByPlaceholderText('Search by code, customer name, or email'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Dealership')).not.toBeInTheDocument();
    expect(screen.getByText('Showing 1-2 of 12')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
  });

  it('shows the loading skeleton while customers load', () => {
    mockCustomersState = { data: null, loading: true, error: null };
    render(<CustomersPage />);

    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
  });

  it('shows the error fallback', () => {
    mockCustomersState = { data: null, loading: false, error: 'Customers down' };
    render(<CustomersPage />);

    expect(screen.getByText('Unable to load customers')).toBeInTheDocument();
    expect(screen.getByText('Customers down')).toBeInTheDocument();
  });

  it('renders the customer directory read-only for dealers and filters by dealer', () => {
    mockRole = 'dealer';
    mockDealersState = {
      data: {
        data: [
          { id: 'd1', name: 'Dealer One' },
          { id: 'd2', name: 'Dealer Two' },
        ],
        total: 2,
        limit: 100,
        offset: 0,
      },
      loading: false,
      error: null,
    };
    render(<CustomersPage />);

    expect(screen.getByRole('heading', { name: 'Customer Directory' })).toBeInTheDocument();
    expect(screen.getByText('Visible Customers')).toBeInTheDocument();
    expect(columnHeaders()).not.toContain('Actions');
    expect(screen.queryByRole('button', { name: 'Create Customer' })).not.toBeInTheDocument();
    expect(
      screen.getByPlaceholderText('Search by code, customer name, email, or dealer'),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Dealership'), { target: { value: 'd2' } });

    expect(lastCustomersUrl()).toBe('/customers?limit=8&offset=0&dealerId=d2');
  });

  it('shows the customer-specific empty message for customers', () => {
    mockRole = 'customer';
    mockCustomersState = {
      data: { data: [], total: 0, limit: 8, offset: 0 },
      loading: false,
      error: null,
    };
    render(<CustomersPage />);

    expect(screen.getByText('Your customer profile is not available yet.')).toBeInTheDocument();
  });

  it('shows the generic empty message when the search has no matches', () => {
    mockCustomersState = {
      data: { data: [], total: 0, limit: 8, offset: 0 },
      loading: false,
      error: null,
    };
    render(<CustomersPage />);

    expect(screen.getByText('No customers found for the current search.')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });

  it('creates a customer and reports the access code', async () => {
    mockPost.mockResolvedValue(makeCustomer({ id: 'cust-3', customerCode: 'CUST-3' }));
    render(<CustomersPage />);

    fireEvent.change(screen.getByPlaceholderText('Customer name'), {
      target: { value: 'Carol Buyer' },
    });
    fireEvent.change(screen.getByPlaceholderText('Customer email'), {
      target: { value: 'carol@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('Temporary password'), {
      target: { value: 'password123' },
    });
    fireEvent.change(screen.getByLabelText('Customer dealer'), { target: { value: 'd1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Customer' }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/customers', {
        name: 'Carol Buyer',
        email: 'carol@example.com',
        password: 'password123',
        dealerId: 'd1',
      }),
    );
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Customer created',
        description: 'Customer code: CUST-3. Share this for customer login.',
        variant: 'success',
      }),
    );
    expect(screen.getByText('Showing 1-3 of 13')).toBeInTheDocument();
  });

  it('reports a create failure', async () => {
    mockPost.mockRejectedValue(new Error('Email already used'));
    render(<CustomersPage />);

    fireEvent.change(screen.getByPlaceholderText('Customer name'), {
      target: { value: 'Carol Buyer' },
    });
    fireEvent.change(screen.getByPlaceholderText('Customer email'), {
      target: { value: 'carol@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('Temporary password'), {
      target: { value: 'password123' },
    });
    fireEvent.change(screen.getByLabelText('Customer dealer'), { target: { value: 'd1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Customer' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Save failed',
        description: 'Email already used',
        variant: 'error',
      }),
    );
  });

  it('edits a customer dealer and cancels the edit', async () => {
    mockDealersState = {
      data: {
        data: [
          { id: 'd1', name: 'Dealer One' },
          { id: 'd2', name: 'Dealer Two' },
        ],
        total: 2,
        limit: 100,
        offset: 0,
      },
      loading: false,
      error: null,
    };
    mockPatch.mockResolvedValue(makeCustomer({ dealer: { id: 'd2', name: 'Dealer Two' } }));
    render(<CustomersPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Edit Alice Buyer' }));

    expect(screen.queryByPlaceholderText('Customer name')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Update Customer' })).toBeInTheDocument();
    expect(screen.getByLabelText('Customer dealer')).toHaveValue('d1');

    fireEvent.change(screen.getByLabelText('Customer dealer'), { target: { value: 'd2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update Customer' }));

    await waitFor(() =>
      expect(mockPatch).toHaveBeenCalledWith('/customers/cust-1', { dealerId: 'd2' }),
    );
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Customer updated',
        description: 'Customer profile updated successfully.',
        variant: 'success',
      }),
    );
    expect(screen.getByRole('button', { name: 'Create Customer' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Edit Alice Buyer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel Edit' }));

    expect(screen.getByPlaceholderText('Customer name')).toBeInTheDocument();
  });

  it('deletes a customer', async () => {
    mockDelete.mockResolvedValue({ message: 'deleted' });
    render(<CustomersPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete Bob Buyer' }));

    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith('/customers/cust-2'));
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Customer deleted',
        description: 'Customer profile removed successfully.',
        variant: 'success',
      }),
    );
    expect(screen.queryByText('Bob Buyer')).not.toBeInTheDocument();
    expect(screen.getByText('Showing 1-1 of 11')).toBeInTheDocument();
  });

  it('reports a delete failure', async () => {
    mockDelete.mockRejectedValue(new Error('Customer has purchases'));
    render(<CustomersPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete Bob Buyer' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Delete failed',
        description: 'Customer has purchases',
        variant: 'error',
      }),
    );
    expect(screen.getByText('Bob Buyer')).toBeInTheDocument();
  });

  it('copies an access code and reports a copy failure', async () => {
    mockClipboardWrite.mockResolvedValue(undefined);
    render(<CustomersPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Copy access code for Alice Buyer' }));

    await waitFor(() => expect(mockClipboardWrite).toHaveBeenCalledWith('CUST-1'));
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Code copied',
        description: 'Customer code CUST-1 copied to clipboard.',
        variant: 'success',
      }),
    );

    mockClipboardWrite.mockRejectedValue(new Error('denied'));
    fireEvent.click(screen.getByRole('button', { name: 'Copy access code for Alice Buyer' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Copy failed',
        description: 'Unable to copy customer code. Please copy manually.',
        variant: 'error',
      }),
    );
  });

  it('searches with a debounce', async () => {
    jest.useFakeTimers();

    try {
      render(<CustomersPage />);

      fireEvent.change(screen.getByPlaceholderText('Search by code, customer name, or email'), {
        target: { value: ' alice ' },
      });

      expect(lastCustomersUrl()).toBe('/customers?limit=8&offset=0');

      await act(async () => {
        jest.advanceTimersByTime(300);
      });

      expect(lastCustomersUrl()).toBe('/customers?limit=8&offset=0&search=alice');
    } finally {
      jest.useRealTimers();
    }
  });

  it('changes page size and walks the pager', () => {
    render(<CustomersPage />);

    const pager = screen.getByText('Page 1 of 2').parentElement as HTMLElement;
    const [previous, next] = within(pager).getAllByRole('button');

    expect(previous).toBeDisabled();
    fireEvent.click(next);

    expect(lastCustomersUrl()).toBe('/customers?limit=8&offset=8');
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(screen.getByText('Showing 9-10 of 12')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '20' } });

    expect(lastCustomersUrl()).toBe('/customers?limit=20&offset=0');
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });

  it('applies a global search from the URL', () => {
    mockSearchParams.set('search', 'bob');
    render(<CustomersPage />);

    expect(screen.getByDisplayValue('bob')).toBeInTheDocument();

    mockSearchParams.delete('search');
  });
});
