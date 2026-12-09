import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import DealersPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

type Dealer = {
  id: string;
  name: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  owner: { id: string; name: string; email: string; role: string; createdAt: string };
  auctionAccounts: Array<{
    id: string;
    platform: string;
    status: string;
    email: string;
    createdAt: string;
  }>;
};

const mockUseGet = jest.fn();
const mockPost = jest.fn();
const mockPatch = jest.fn();
const mockDelete = jest.fn();
const mockShowToast = jest.fn();
const mockUndoToast = jest.fn();
const mockSetLastPageSize = jest.fn();
const mockSetLastSearchQuery = jest.fn();
const mockSearchParams = new URLSearchParams();

let mockRole = 'admin';
let mockDealersState: QueryState<{
  data: Dealer[];
  total: number;
  limit: number;
  offset: number;
}>;
let mockOwnersState: QueryState<{
  data: Array<{ id: string; name: string; email: string; role: string; createdAt: string }>;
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
  useGet: (url: string | null) => mockUseGet(url),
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

jest.mock('@/store/preferences-store', () => ({
  usePreferencesStore: () => ({
    lastPageSize: 10,
    lastSearchQuery: '',
    setLastPageSize: mockSetLastPageSize,
    setLastSearchQuery: mockSetLastSearchQuery,
  }),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast, undoToast: mockUndoToast }),
}));

jest.mock('@/components/dealers/create-dealer-modal', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    CreateDealerModal: (props: {
      open: boolean;
      mode?: 'create' | 'edit';
      initialValues?: { name: string } | null;
      onSubmit: (payload: Record<string, string>) => Promise<void>;
    }) => {
      if (!props.open) {
        return null;
      }

      return React.createElement(
        'div',
        { 'data-testid': 'dealer-modal' },
        `mode:${props.mode ?? 'create'}`,
        props.initialValues ? ` name:${props.initialValues.name}` : '',
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () =>
              void props
                .onSubmit(
                  props.mode === 'edit'
                    ? { name: 'Renamed Dealer', ownerId: 'owner-2' }
                    : {
                        name: 'New Dealer',
                        ownerName: 'New Owner',
                        ownerEmail: 'owner@example.com',
                        ownerPassword: 'password123',
                      },
                )
                .catch(() => {}),
          },
          'Submit dealer form',
        ),
        React.createElement(
          'button',
          {
            type: 'button',
            onClick: () =>
              void props
                .onSubmit({ name: 'Bad', ownerId: 'owner-2', ownerName: 'x' })
                .catch(() => {}),
          },
          'Submit create-only payload',
        ),
      );
    },
  };
});

const makeDealer = (overrides: Partial<Dealer> = {}): Dealer => ({
  id: 'dealer-1',
  name: 'Dealer One',
  ownerId: 'owner-1',
  createdAt: '2026-01-15T00:00:00.000Z',
  updatedAt: '2026-02-20T00:00:00.000Z',
  owner: {
    id: 'owner-1',
    name: 'Owner One',
    email: 'owner1@example.com',
    role: 'dealer',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  auctionAccounts: [
    {
      id: 'aa-1',
      platform: 'copart',
      status: 'active',
      email: 'copart@example.com',
      createdAt: '2026-01-02T00:00:00.000Z',
    },
    {
      id: 'aa-2',
      platform: 'iaai',
      status: 'active',
      email: 'iaai@example.com',
      createdAt: '2026-01-03T00:00:00.000Z',
    },
    {
      id: 'aa-3',
      platform: 'manheim',
      status: 'active',
      email: 'manheim@example.com',
      createdAt: '2026-01-04T00:00:00.000Z',
    },
  ],
  ...overrides,
});

const dealers: Dealer[] = [
  makeDealer(),
  makeDealer({
    id: 'dealer-2',
    name: 'Dealer Two',
    ownerId: 'owner-2',
    owner: {
      id: 'owner-2',
      name: 'Owner Two',
      email: 'owner2@example.com',
      role: 'dealer',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    auctionAccounts: [],
  }),
];

const lastDealersUrl = () =>
  mockUseGet.mock.calls
    .map(([url]) => url as string | null)
    .filter((url): url is string => typeof url === 'string' && url.startsWith('/dealers?'))
    .at(-1);

beforeEach(() => {
  mockRole = 'admin';
  mockUseGet.mockReset();
  mockPost.mockReset();
  mockPatch.mockReset();
  mockDelete.mockReset();
  mockShowToast.mockReset();
  mockUndoToast.mockReset();
  mockSetLastPageSize.mockReset();
  mockSetLastSearchQuery.mockReset();

  mockDealersState = {
    data: { data: dealers, total: 12, limit: 10, offset: 0 },
    loading: false,
    error: null,
  };
  mockOwnersState = {
    data: {
      data: [
        {
          id: 'owner-1',
          name: 'Owner One',
          email: 'owner1@example.com',
          role: 'dealer',
          createdAt: '',
        },
      ],
      total: 1,
      limit: 100,
      offset: 0,
    },
    loading: false,
    error: null,
  };

  mockUseGet.mockImplementation((url: string | null) =>
    url && url.startsWith('/dealers?') ? mockDealersState : mockOwnersState,
  );
});

describe('DealersPage', () => {
  it('renders the dealer table for an admin', () => {
    render(<DealersPage />);

    expect(screen.getByRole('heading', { name: 'Dealers Management' })).toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith('/users?role=dealer&limit=100&offset=0');
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      '',
      'Name',
      'Owner',
      'Owner Email',
      'Auction accounts',
      'Created',
      'Updated',
      'Actions',
    ]);

    expect(screen.getByRole('link', { name: 'Dealer One' })).toHaveAttribute(
      'href',
      '/dealers/dealer-1',
    );
    expect(screen.getByText('Owner One')).toBeInTheDocument();
    expect(screen.getByText('owner1@example.com')).toBeInTheDocument();
    expect(screen.getByText('3 accounts')).toBeInTheDocument();
    expect(
      screen.getByText('COPART copart@example.com, IAAI iaai@example.com'),
    ).toBeInTheDocument();
    expect(screen.getByText('No linked accounts')).toBeInTheDocument();
    expect(screen.getAllByText('Jan 15, 2026')).toHaveLength(2);
    expect(screen.getAllByText('Feb 20, 2026')).toHaveLength(2);

    expect(screen.getByRole('button', { name: 'Create Dealer' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Dealer One' })).toBeEnabled();
    expect(screen.getByText('Showing 1-2 of 12')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
  });

  it('shows the loading skeleton while dealers load', () => {
    mockDealersState = { data: null, loading: true, error: null };
    render(<DealersPage />);

    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
  });

  it('shows the error fallback', () => {
    mockDealersState = { data: null, loading: false, error: 'Dealers down' };
    render(<DealersPage />);

    expect(screen.getByText('Unable to load dealers')).toBeInTheDocument();
    expect(screen.getByText('Dealers down')).toBeInTheDocument();
  });

  it('warns when dealer owners fail to load', () => {
    mockOwnersState = { data: null, loading: false, error: 'Owners down' };
    render(<DealersPage />);

    expect(
      screen.getByText('Unable to load dealer owners for create/edit actions: Owners down'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Dealer One' })).toBeDisabled();
  });

  it('renders the read-only view for dealers', () => {
    mockRole = 'dealer';
    render(<DealersPage />);

    expect(screen.getByRole('heading', { name: 'My Dealerships' })).toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith(null);
    expect(screen.queryByRole('button', { name: 'Create Dealer' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Select all dealers' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit Dealer One' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('columnheader')).toHaveLength(6);
  });

  it('shows the empty state', () => {
    mockDealersState = {
      data: { data: [], total: 0, limit: 10, offset: 0 },
      loading: false,
      error: null,
    };
    render(<DealersPage />);

    expect(screen.getByText('No dealers found')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });

  it('searches with a debounce and stores the query', async () => {
    jest.useFakeTimers();

    try {
      render(<DealersPage />);

      fireEvent.change(screen.getByPlaceholderText('Search by dealer name, owner name, or email'), {
        target: { value: ' acme ' },
      });

      expect(mockSetLastSearchQuery).toHaveBeenCalledWith(' acme ');
      expect(lastDealersUrl()).toBe('/dealers?limit=10&offset=0');

      await act(async () => {
        jest.advanceTimersByTime(300);
      });

      expect(lastDealersUrl()).toBe('/dealers?limit=10&offset=0&search=acme');
    } finally {
      jest.useRealTimers();
    }
  });

  it('paginates and stores the page size', () => {
    render(<DealersPage />);

    const pager = screen.getByText('Page 1 of 2').parentElement as HTMLElement;
    const [previous, next] = within(pager).getAllByRole('button');

    expect(previous).toBeDisabled();
    fireEvent.click(next);

    expect(lastDealersUrl()).toBe('/dealers?limit=10&offset=10');
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '20' } });

    expect(mockSetLastPageSize).toHaveBeenCalledWith(20);
    expect(lastDealersUrl()).toBe('/dealers?limit=20&offset=0');
  });

  it('creates a dealer through the modal', async () => {
    mockPost.mockResolvedValue(makeDealer({ id: 'dealer-3', name: 'New Dealer' }));
    render(<DealersPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Create Dealer' }));

    expect(screen.getByTestId('dealer-modal')).toHaveTextContent('mode:create');

    fireEvent.click(screen.getByRole('button', { name: 'Submit dealer form' }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/dealers', {
        name: 'New Dealer',
        ownerName: 'New Owner',
        ownerEmail: 'owner@example.com',
        ownerPassword: 'password123',
      }),
    );
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Dealer created',
        description: 'The dealer was saved through the backend API.',
        variant: 'success',
      }),
    );
    expect(screen.getByText('Showing 1-3 of 13')).toBeInTheDocument();
  });

  it('reports a create failure', async () => {
    mockPost.mockRejectedValue(new Error('Owner email already used'));
    render(<DealersPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Create Dealer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit dealer form' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Create failed',
        description: 'Owner email already used',
        variant: 'error',
      }),
    );
  });

  it('edits a dealer through the modal', async () => {
    mockPatch.mockResolvedValue(
      makeDealer({
        name: 'Renamed Dealer',
        ownerId: 'owner-2',
        owner: { ...dealers[0].owner, id: 'owner-2', name: 'Owner Two' },
      }),
    );
    render(<DealersPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Edit Dealer One' }));

    expect(screen.getByTestId('dealer-modal')).toHaveTextContent('mode:edit name:Dealer One');

    fireEvent.click(screen.getByRole('button', { name: 'Submit dealer form' }));

    await waitFor(() =>
      expect(mockPatch).toHaveBeenCalledWith('/dealers/dealer-1', {
        name: 'Renamed Dealer',
        ownerId: 'owner-2',
      }),
    );
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Dealer updated',
        description: 'The dealer was updated through the backend API.',
        variant: 'success',
      }),
    );
    expect(screen.getByRole('link', { name: 'Renamed Dealer' })).toBeInTheDocument();
  });

  it('reports an update failure', async () => {
    mockPatch.mockRejectedValue(new Error('Owner not found'));
    render(<DealersPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Edit Dealer One' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit dealer form' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Update failed',
        description: 'Owner not found',
        variant: 'error',
      }),
    );
  });

  it('deletes a dealer after the undo window and can undo', async () => {
    jest.useFakeTimers();

    try {
      mockDelete.mockResolvedValue({ message: 'deleted' });
      render(<DealersPage />);

      fireEvent.click(screen.getByRole('button', { name: 'Delete Dealer One' }));

      expect(screen.queryByRole('link', { name: 'Dealer One' })).not.toBeInTheDocument();
      expect(mockUndoToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Dealer deleted',
          description: '"Dealer One" was removed.',
          duration: 5000,
        }),
      );

      const { onUndo } = mockUndoToast.mock.calls[0][0] as { onUndo: () => void };
      act(() => onUndo());

      expect(screen.getByRole('link', { name: 'Dealer One' })).toBeInTheDocument();

      await act(async () => {
        jest.advanceTimersByTime(5000);
      });

      expect(mockDelete).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('deletes a dealer once the undo window expires', async () => {
    jest.useFakeTimers();

    try {
      mockDelete.mockResolvedValue({ message: 'deleted' });
      render(<DealersPage />);

      fireEvent.click(screen.getByRole('button', { name: 'Delete Dealer Two' }));

      await act(async () => {
        jest.advanceTimersByTime(5000);
        await Promise.resolve();
      });

      expect(mockDelete).toHaveBeenCalledWith('/dealers/dealer-2');
      expect(screen.queryByRole('link', { name: 'Dealer Two' })).not.toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it('reports a delete failure', async () => {
    jest.useFakeTimers();

    try {
      mockDelete.mockRejectedValue(new Error('Dealer has customers'));
      render(<DealersPage />);

      fireEvent.click(screen.getByRole('button', { name: 'Delete Dealer Two' }));

      await act(async () => {
        jest.advanceTimersByTime(5000);
        await Promise.resolve();
      });

      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Delete failed',
        description: 'Dealer has customers',
        variant: 'error',
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('bulk deletes selected dealers after the undo window', async () => {
    jest.useFakeTimers();

    try {
      mockDelete.mockResolvedValue({ message: 'deleted' });
      render(<DealersPage />);

      fireEvent.click(screen.getByRole('checkbox', { name: 'Select Dealer One' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Select Dealer Two' }));

      expect(screen.getByText('2 selected')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Delete selected' }));

      expect(mockUndoToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: '2 dealers deleted',
          description: 'You can undo this action.',
        }),
      );
      expect(screen.queryByText('2 selected')).not.toBeInTheDocument();

      await act(async () => {
        jest.advanceTimersByTime(5000);
        await Promise.resolve();
      });

      expect(mockDelete).toHaveBeenCalledWith('/dealers/dealer-1');
      expect(mockDelete).toHaveBeenCalledWith('/dealers/dealer-2');
    } finally {
      jest.useRealTimers();
    }
  });

  it('restores dealers when the bulk delete is undone', () => {
    jest.useFakeTimers();

    try {
      render(<DealersPage />);

      fireEvent.click(screen.getByRole('checkbox', { name: 'Select Dealer One' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete selected' }));

      const { onUndo } = mockUndoToast.mock.calls[0][0] as { onUndo: () => void };
      act(() => onUndo());

      expect(screen.getByRole('link', { name: 'Dealer One' })).toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it('selects and deselects every dealer on the page', () => {
    render(<DealersPage />);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Dealer One' }));

    expect(screen.getByText('1 selected')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Select all (2)' }));

    expect(screen.getByRole('checkbox', { name: 'Select Dealer One' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Select Dealer Two' })).toBeChecked();
    expect(screen.getByText('2 selected')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Deselect all' }));

    expect(screen.getByRole('checkbox', { name: 'Select Dealer One' })).not.toBeChecked();
    expect(screen.queryByText('2 selected')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all dealers' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    expect(screen.getByRole('checkbox', { name: 'Select Dealer One' })).not.toBeChecked();
    expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument();
  });

  it('applies a global search from the URL', () => {
    mockSearchParams.set('search', 'acme');
    render(<DealersPage />);

    expect(screen.getByPlaceholderText('Search by dealer name, owner name, or email')).toHaveValue(
      'acme',
    );

    mockSearchParams.delete('search');
  });
});
