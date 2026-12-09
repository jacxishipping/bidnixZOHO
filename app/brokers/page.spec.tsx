import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import BrokersPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

type Broker = {
  id: string;
  brokerCode: string;
  userId: string;
  dealerId: string;
  user: { name: string; email: string };
  dealer: { name: string };
  performance: { totalBids: number; winRate: number };
};

const mockUseGet = jest.fn();
const mockPost = jest.fn();
const mockPatch = jest.fn();
const mockDelete = jest.fn();
const mockShowToast = jest.fn();

let mockRole = 'admin';
let mockBrokersState: QueryState<{ data: Broker[]; total: number; limit: number; offset: number }>;
let mockDealersState: QueryState<{
  data: Array<{ id: string; name: string }>;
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

const brokers: Broker[] = [
  {
    id: 'broker-1',
    brokerCode: '12345678',
    userId: 'user-1',
    dealerId: 'dealer-1',
    user: { name: 'Broker One', email: 'broker1@example.com' },
    dealer: { name: 'Dealer One' },
    performance: { totalBids: 20, winRate: 40 },
  },
  {
    id: 'broker-2',
    brokerCode: '87654321',
    userId: 'user-2',
    dealerId: 'dealer-2',
    user: { name: 'Broker Two', email: 'broker2@example.com' },
    dealer: { name: 'Dealer Two' },
    performance: { totalBids: 50, winRate: 75 },
  },
  {
    id: 'broker-3',
    brokerCode: '11112222',
    userId: 'user-3',
    dealerId: 'dealer-1',
    user: { name: 'Broker Three', email: 'broker3@example.com' },
    dealer: { name: 'Dealer One' },
    performance: { totalBids: 10, winRate: 60 },
  },
];

const lastBrokersUrl = () =>
  mockUseGet.mock.calls
    .map(([url]) => url as string | null)
    .filter((url): url is string => typeof url === 'string' && url.startsWith('/brokers?'))
    .at(-1);

beforeEach(() => {
  mockRole = 'admin';
  mockUseGet.mockReset();
  mockPost.mockReset();
  mockPatch.mockReset();
  mockDelete.mockReset();
  mockShowToast.mockReset();

  mockBrokersState = {
    data: { data: brokers, total: 12, limit: 8, offset: 0 },
    loading: false,
    error: null,
  };
  mockDealersState = {
    data: {
      data: [
        { id: 'dealer-1', name: 'Dealer One' },
        { id: 'dealer-2', name: 'Dealer Two' },
      ],
      total: 2,
      limit: 100,
      offset: 0,
    },
    loading: false,
    error: null,
  };

  mockUseGet.mockImplementation((url: string | null) =>
    url && url.startsWith('/brokers?') ? mockBrokersState : mockDealersState,
  );

  Object.assign(navigator, {
    clipboard: { writeText: jest.fn().mockResolvedValue(undefined) },
  });
});

describe('BrokersPage', () => {
  it('renders the overview with the top three brokers by win rate', () => {
    render(<BrokersPage />);

    expect(screen.getByRole('heading', { name: 'Brokers Management' })).toBeInTheDocument();
    expect(lastBrokersUrl()).toBe('/brokers?limit=8&offset=0');
    expect(mockUseGet).toHaveBeenCalledWith('/dealers?limit=100&offset=0');

    expect(screen.getByText('Top Broker #1')).toBeInTheDocument();
    expect(screen.getByText('Broker Two')).toBeInTheDocument();
    expect(screen.getByText('Top Broker #2')).toBeInTheDocument();
    expect(screen.getByText('Broker Three')).toBeInTheDocument();
    expect(screen.getByText('Top Broker #3')).toBeInTheDocument();
    expect(screen.getByText('Broker One')).toBeInTheDocument();
    expect(screen.queryByText('Top Broker #4')).not.toBeInTheDocument();
    expect(screen.getByText('50 bids ·')).toBeInTheDocument();
    expect(screen.getByText('75% win rate')).toBeInTheDocument();
  });

  it('shows the loading skeleton', () => {
    mockBrokersState = { data: null, loading: true, error: null };
    const { container } = render(<BrokersPage />);

    expect(container.querySelector('.animate-pulse')).not.toBeNull();
    expect(screen.queryByText('Unable to load brokers')).not.toBeInTheDocument();
  });

  it('shows the error card with a retry button', () => {
    mockBrokersState = { data: null, loading: false, error: 'Brokers down' };
    render(<BrokersPage />);

    expect(screen.getByText('Unable to load brokers')).toBeInTheDocument();
    expect(screen.getByText('Brokers down')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('shows the empty overview message', () => {
    mockBrokersState = {
      data: { data: [], total: 0, limit: 8, offset: 0 },
      loading: false,
      error: null,
    };
    render(<BrokersPage />);

    expect(screen.getByText('No broker performance data is available yet.')).toBeInTheDocument();
  });

  it('lists brokers in the directory with pagination details', () => {
    render(<BrokersPage />);

    fireEvent.click(screen.getByRole('tab', { name: /Directory/ }));

    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Name',
      'Email',
      'Login code',
      'Dealer',
      'Total bids',
      'Win rate (%)',
      'Actions',
    ]);
    expect(screen.getByText('broker1@example.com')).toBeInTheDocument();
    expect(screen.getByText('12345678')).toBeInTheDocument();
    expect(screen.getByText('Showing 1-3 of 12')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
  });

  it('shows a read-only directory for brokers', () => {
    mockRole = 'broker';
    render(<BrokersPage />);

    expect(screen.getByRole('heading', { name: 'Broker Directory' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Add Broker/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Directory/ }));

    expect(screen.getAllByText('Read only')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Edit Broker One' })).not.toBeInTheDocument();
  });

  it('searches with a debounce and resets the page', async () => {
    jest.useFakeTimers();

    try {
      render(<BrokersPage />);

      fireEvent.click(screen.getByRole('tab', { name: /Directory/ }));
      fireEvent.change(screen.getByPlaceholderText('Search by broker, email, code, or dealer'), {
        target: { value: ' acme ' },
      });

      expect(lastBrokersUrl()).toBe('/brokers?limit=8&offset=0');

      await act(async () => {
        jest.advanceTimersByTime(300);
      });

      expect(lastBrokersUrl()).toBe('/brokers?limit=8&offset=0&search=acme');
    } finally {
      jest.useRealTimers();
    }
  });

  it('filters by dealer id', async () => {
    render(<BrokersPage />);

    fireEvent.click(screen.getByRole('tab', { name: /Directory/ }));
    fireEvent.change(screen.getByPlaceholderText('Filter by dealer ID'), {
      target: { value: 'dealer-2' },
    });

    await waitFor(() =>
      expect(lastBrokersUrl()).toBe('/brokers?limit=8&offset=0&dealerId=dealer-2'),
    );
  });

  it('paginates and changes the page size', () => {
    render(<BrokersPage />);

    fireEvent.click(screen.getByRole('tab', { name: /Directory/ }));

    const pager = screen.getByText('Page 1 of 2').parentElement as HTMLElement;
    const [previous, next] = within(pager).getAllByRole('button');

    expect(previous).toBeDisabled();
    fireEvent.click(next);

    expect(lastBrokersUrl()).toBe('/brokers?limit=8&offset=8');
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '20' } });

    expect(lastBrokersUrl()).toBe('/brokers?limit=20&offset=0');
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });

  it('creates a broker and shows its login code', async () => {
    mockPost.mockResolvedValue({ ...brokers[0], id: 'broker-4', brokerCode: '99990000' });
    render(<BrokersPage />);

    fireEvent.click(screen.getByRole('tab', { name: /Add Broker/ }));

    const createButton = screen.getByRole('button', { name: 'Create Broker' });
    expect(createButton).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText('Broker name'), {
      target: { value: 'New Broker' },
    });
    fireEvent.change(screen.getByPlaceholderText('Broker email'), {
      target: { value: 'new@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('Temporary password'), {
      target: { value: 'password123' },
    });
    fireEvent.change(screen.getByLabelText('Broker dealer'), { target: { value: 'dealer-1' } });

    expect(createButton).toBeEnabled();
    fireEvent.click(createButton);

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/brokers', {
        name: 'New Broker',
        email: 'new@example.com',
        password: 'password123',
        dealerId: 'dealer-1',
      }),
    );
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Broker created',
        description: 'Broker code: 99990000. Share this for broker login.',
        variant: 'success',
      }),
    );
    expect(screen.getByPlaceholderText('Broker name')).toHaveValue('');
  });

  it('reports a create failure', async () => {
    mockPost.mockRejectedValue(new Error('Email already used'));
    render(<BrokersPage />);

    fireEvent.click(screen.getByRole('tab', { name: /Add Broker/ }));
    fireEvent.change(screen.getByPlaceholderText('Broker name'), {
      target: { value: 'New Broker' },
    });
    fireEvent.change(screen.getByPlaceholderText('Broker email'), {
      target: { value: 'new@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('Temporary password'), {
      target: { value: 'password123' },
    });
    fireEvent.change(screen.getByLabelText('Broker dealer'), { target: { value: 'dealer-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Broker' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Save failed',
        description: 'Email already used',
        variant: 'error',
      }),
    );
  });

  it('edits a broker from the directory', async () => {
    mockPatch.mockResolvedValue({ ...brokers[0], dealerId: 'dealer-2' });
    render(<BrokersPage />);

    fireEvent.click(screen.getByRole('tab', { name: /Directory/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit Broker One' }));

    expect(screen.getByRole('tab', { name: /Edit Broker/ })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Broker name')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Broker dealer'), { target: { value: 'dealer-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update Broker' }));

    await waitFor(() =>
      expect(mockPatch).toHaveBeenCalledWith('/brokers/broker-1', { dealerId: 'dealer-2' }),
    );
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Broker updated',
        description: 'Broker profile updated successfully.',
        variant: 'success',
      }),
    );
    expect(screen.getByRole('tab', { name: /Add Broker/ })).toBeInTheDocument();
  });

  it('cancels an edit', () => {
    render(<BrokersPage />);

    fireEvent.click(screen.getByRole('tab', { name: /Directory/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit Broker Two' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel Edit' }));

    expect(screen.getByPlaceholderText('Broker name')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel Edit' })).not.toBeInTheDocument();
  });

  it('deletes a broker', async () => {
    mockDelete.mockResolvedValue({ message: 'deleted' });
    render(<BrokersPage />);

    fireEvent.click(screen.getByRole('tab', { name: /Directory/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Broker Two' }));

    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith('/brokers/broker-2'));
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Broker deleted',
        description: 'Broker profile removed successfully.',
        variant: 'success',
      }),
    );
    expect(screen.queryByText('broker2@example.com')).not.toBeInTheDocument();
    expect(screen.getByText('Showing 1-2 of 11')).toBeInTheDocument();
  });

  it('reports a delete failure', async () => {
    mockDelete.mockRejectedValue(new Error('Broker has bids'));
    render(<BrokersPage />);

    fireEvent.click(screen.getByRole('tab', { name: /Directory/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Broker One' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Delete failed',
        description: 'Broker has bids',
        variant: 'error',
      }),
    );
    expect(screen.getByText('broker1@example.com')).toBeInTheDocument();
  });

  it('copies a broker login code', async () => {
    render(<BrokersPage />);

    fireEvent.click(screen.getByRole('tab', { name: /Directory/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy login code for Broker One' }));

    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith('12345678'));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Copy login code for Broker One' }),
      ).toHaveAttribute('title', 'Copied'),
    );
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Code copied',
      description: 'Broker code 12345678 copied to clipboard.',
      variant: 'success',
    });
  });

  it('reports a clipboard failure', async () => {
    (navigator.clipboard.writeText as jest.Mock).mockRejectedValueOnce(new Error('denied'));
    render(<BrokersPage />);

    fireEvent.click(screen.getByRole('tab', { name: /Directory/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy login code for Broker One' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Copy failed',
        description: 'Unable to copy broker code. Please copy manually.',
        variant: 'error',
      }),
    );
  });
});
