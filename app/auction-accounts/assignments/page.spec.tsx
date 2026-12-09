import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import AssignmentsPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };
type Grant = {
  id: string;
  status: 'active' | 'suspended' | 'revoked';
  startsAt: string | null;
  endsAt: string | null;
  canViewLiveBids: boolean;
  canPlacePreBids: boolean;
  canPlaceLiveBids: boolean;
  canViewInvoices: boolean;
  canViewPayments: boolean;
  hideAuctionCredentials: boolean;
  hideMaxBidFromCustomer: boolean;
  requireLogoutCode: boolean;
  createdAt: string;
  auctionAccount: { id: string; platform: string; email: string } | null;
  broker: { id: string; brokerCode: string; user: { name: string } } | null;
  customer: { id: string; customerCode: string | null; user: { name: string } } | null;
};

const mockShowToast = jest.fn();
const mockPost = jest.fn();
const mockUseGet = jest.fn();
let mockRole: string | undefined = 'admin';
let mockGrantsState: QueryState<{ data: Grant[]; total: number }>;
let mockMatrixState: QueryState<
  Array<{
    dealer: { id: string; name: string };
    accounts: Array<{ id: string; platform: string; status: string }>;
    members: Array<{
      id: string;
      name: string;
      role: 'broker' | 'customer';
      grants: Array<{
        accountId: string;
        canPlacePreBids: boolean;
        canPlaceLiveBids: boolean;
        canViewInvoices: boolean;
        canViewPayments: boolean;
      }>;
    }>;
  }>
>;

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

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string | null, deps?: unknown[]) => mockUseGet(url, deps),
}));

jest.mock('@/lib/api', () => ({
  post: (...args: unknown[]) => mockPost(...args),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (selector: (state: { user: { role: string } | null }) => unknown) =>
    selector(mockRole ? { user: { role: mockRole } } : { user: null }),
}));

const baseGrant: Grant = {
  id: 'g1',
  status: 'active',
  startsAt: null,
  endsAt: null,
  canViewLiveBids: true,
  canPlacePreBids: true,
  canPlaceLiveBids: true,
  canViewInvoices: true,
  canViewPayments: false,
  hideAuctionCredentials: false,
  hideMaxBidFromCustomer: false,
  requireLogoutCode: false,
  createdAt: '2024-01-01T00:00:00.000Z',
  auctionAccount: { id: 'a1', platform: 'copart', email: 'auction@example.com' },
  broker: null,
  customer: { id: 'c1', customerCode: 'CUST1', user: { name: 'Customer One' } },
};

beforeEach(() => {
  mockShowToast.mockReset();
  mockPost.mockReset();
  mockUseGet.mockReset();
  mockRole = 'admin';
  mockPost.mockResolvedValue({});
  mockGrantsState = { data: { data: [baseGrant], total: 1 }, loading: false, error: null };
  mockMatrixState = { data: null, loading: false, error: null };
  mockUseGet.mockImplementation((url: string | null) => {
    if (url === null) return { data: null, loading: false, error: null };
    if (url.startsWith('/auction-account-access-grants?')) return mockGrantsState;
    if (url === '/auction-account-access-grants/matrix') return mockMatrixState;
    return { data: null, loading: false, error: null };
  });
});

describe('AssignmentsPage', () => {
  it('renders the grant list with assignee, account, permissions, and flags', () => {
    render(<AssignmentsPage />);

    expect(screen.getByRole('heading', { name: 'Account Assignments' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Customer One' })).toHaveAttribute(
      'href',
      '/customers/c1',
    );
    expect(screen.getByText('#CUST1')).toBeInTheDocument();
    expect(screen.getByText('customer')).toBeInTheDocument();
    expect(screen.getByText('Copart — auction@example.com')).toBeInTheDocument();
    expect(screen.getByText('active')).toBeInTheDocument();
    expect(screen.getByText('Pre-bids')).toBeInTheDocument();
    expect(screen.getByText('Live bids')).toBeInTheDocument();
    expect(screen.getByText('Invoices')).toBeInTheDocument();
    expect(screen.queryByText('Payments')).not.toBeInTheDocument();
    expect(screen.getByText(/^Created /)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Auction Accounts' })[0]).toHaveAttribute(
      'href',
      '/auction-accounts',
    );
    expect(mockUseGet).toHaveBeenCalledWith(
      '/auction-account-access-grants?limit=12&offset=0&status=active',
      [0],
    );
  });

  it('renders extra grant flags and date bounds', () => {
    const startsAt = '2024-02-01T00:00:00.000Z';
    const endsAt = '2024-03-01T00:00:00.000Z';
    mockGrantsState = {
      data: {
        data: [
          {
            ...baseGrant,
            startsAt,
            endsAt,
            hideAuctionCredentials: true,
            hideMaxBidFromCustomer: true,
            requireLogoutCode: true,
          },
        ],
        total: 1,
      },
      loading: false,
      error: null,
    };

    render(<AssignmentsPage />);

    expect(screen.getByText('Credentials hidden')).toBeInTheDocument();
    expect(screen.getByText('Logout code required')).toBeInTheDocument();
    expect(screen.getByText('Max-bid hidden')).toBeInTheDocument();
    expect(
      screen.getByText(`Starts ${new Date(startsAt).toLocaleDateString()}`),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`Expires ${new Date(endsAt).toLocaleDateString()}`),
    ).toBeInTheDocument();
  });

  it('renders broker and global assignees', () => {
    mockGrantsState = {
      data: {
        data: [
          {
            ...baseGrant,
            id: 'g2',
            customer: null,
            broker: { id: 'b1', brokerCode: 'BRK1', user: { name: 'Broker One' } },
          },
          { ...baseGrant, id: 'g3', customer: null, broker: null, auctionAccount: null },
        ],
        total: 2,
      },
      loading: false,
      error: null,
    };

    render(<AssignmentsPage />);

    expect(screen.getByRole('link', { name: 'Broker One' })).toHaveAttribute('href', '/brokers/b1');
    expect(screen.getByText('#BRK1')).toBeInTheDocument();
    expect(screen.getByText('broker')).toBeInTheDocument();
    expect(screen.getByText('Global')).toBeInTheDocument();
    expect(screen.getByText('global')).toBeInTheDocument();
    expect(screen.getByText('Unknown account')).toBeInTheDocument();
  });

  it('renders the access matrix for admins', () => {
    mockMatrixState = {
      data: [
        {
          dealer: { id: 'd1', name: 'Dealer One' },
          accounts: [
            { id: 'a1', platform: 'copart', status: 'active' },
            { id: 'a2', platform: 'iaai', status: 'active' },
          ],
          members: [
            {
              id: 'm1',
              name: 'Member One',
              role: 'broker',
              grants: [
                {
                  accountId: 'a1',
                  canPlacePreBids: true,
                  canPlaceLiveBids: false,
                  canViewInvoices: true,
                  canViewPayments: false,
                },
              ],
            },
            {
              id: 'm2',
              name: 'Member Two',
              role: 'customer',
              grants: [],
            },
          ],
        },
      ],
      loading: false,
      error: null,
    };

    render(<AssignmentsPage />);

    expect(screen.getByRole('heading', { name: 'Access Matrix' })).toBeInTheDocument();
    expect(screen.getByText('Dealer One')).toBeInTheDocument();
    expect(screen.getByText('2 team members')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Copart' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'IAAI' })).toBeInTheDocument();
    expect(screen.getByText('Member One')).toBeInTheDocument();
    expect(screen.getByText('broker')).toBeInTheDocument();
    expect(screen.getByText('Pre')).toBeInTheDocument();
    expect(screen.getAllByText('Invoices').length).toBeGreaterThan(0);
    expect(screen.getAllByText('No access')).toHaveLength(3);
  });

  it('hides the matrix from brokers', () => {
    mockRole = 'broker';
    render(<AssignmentsPage />);

    expect(mockUseGet).toHaveBeenCalledWith(null, [0]);
    expect(screen.queryByText('Access Matrix')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suspend' })).toBeInTheDocument();
  });

  it('hides management actions from customers', () => {
    mockRole = 'customer';
    render(<AssignmentsPage />);

    expect(screen.queryByRole('button', { name: 'Suspend' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Revoke' })).not.toBeInTheDocument();
    expect(screen.queryByText(/To create a new assignment/)).not.toBeInTheDocument();
  });

  it('shows a skeleton while loading and a fallback on error', () => {
    mockGrantsState = { data: null, loading: true, error: null };
    const { unmount } = render(<AssignmentsPage />);

    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
    unmount();

    mockGrantsState = { data: null, loading: false, error: 'Network down' };
    render(<AssignmentsPage />);

    expect(screen.getByText('Unable to load assignments')).toBeInTheDocument();
    expect(screen.getByText('Network down')).toBeInTheDocument();
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Failed to load assignments',
      description: 'Network down',
      variant: 'error',
    });
  });

  it('shows the empty state and summary counts', () => {
    mockGrantsState = { data: { data: [], total: 25 }, loading: false, error: null };
    render(<AssignmentsPage />);

    expect(screen.getByText('No access grants found for the selected filter.')).toBeInTheDocument();
    expect(screen.getByText('25')).toBeInTheDocument();
    expect(screen.getByText('25 grants')).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(2);
  });

  it('filters by status and paginates through results', () => {
    mockGrantsState = { data: { data: [baseGrant], total: 25 }, loading: false, error: null };
    render(<AssignmentsPage />);

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'suspended' } });

    expect(mockUseGet).toHaveBeenCalledWith(
      '/auction-account-access-grants?limit=12&offset=0&status=suspended',
      [0],
    );

    const pager = screen.getByText('Page 1 of 3').parentElement as HTMLElement;
    const [previous, next] = within(pager).getAllByRole('button');
    expect(previous).toBeDisabled();

    fireEvent.click(next);
    expect(mockUseGet).toHaveBeenCalledWith(
      '/auction-account-access-grants?limit=12&offset=12&status=suspended',
      [0],
    );
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
  });

  it('suspends a grant and refreshes the list', async () => {
    render(<AssignmentsPage />);
    const callsBefore = mockUseGet.mock.calls.length;

    fireEvent.click(screen.getByRole('button', { name: 'Suspend' }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/auction-account-access-grants/g1/suspend', {}),
    );
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Grant suspended',
      variant: 'success',
    });
    expect(mockUseGet.mock.calls.length).toBeGreaterThan(callsBefore);
  });

  it('requires confirmation before revoking a grant', async () => {
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValueOnce(false);
    render(<AssignmentsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    expect(confirmSpy).toHaveBeenCalledWith(
      'Revoke this access grant? This action cannot be undone.',
    );
    expect(mockPost).not.toHaveBeenCalled();

    confirmSpy.mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/auction-account-access-grants/g1/revoke', {}),
    );
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Grant revoked',
      variant: 'success',
    });
    confirmSpy.mockRestore();
  });

  it('reinstates a suspended grant', async () => {
    mockGrantsState = {
      data: { data: [{ ...baseGrant, status: 'suspended' }], total: 1 },
      loading: false,
      error: null,
    };
    render(<AssignmentsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Reinstate' }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/auction-account-access-grants/g1/reinstate', {}),
    );
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Grant reinstated',
      variant: 'success',
    });
  });

  it('reports a failed action', async () => {
    mockPost.mockRejectedValue(new Error('Grant already revoked'));
    render(<AssignmentsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Suspend' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Failed to suspend grant',
        description: 'Grant already revoked',
        variant: 'error',
      }),
    );
    expect(screen.getByRole('button', { name: 'Suspend' })).toBeEnabled();
  });

  it('shows a revoked grant without actions', () => {
    mockGrantsState = {
      data: { data: [{ ...baseGrant, status: 'revoked' }], total: 1 },
      loading: false,
      error: null,
    };
    render(<AssignmentsPage />);

    expect(screen.getAllByText('Revoked').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Revoke' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Suspend' })).not.toBeInTheDocument();
  });
});
