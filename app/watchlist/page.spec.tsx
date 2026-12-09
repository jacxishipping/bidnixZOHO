import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import WatchlistPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

type WatchlistItem = {
  id: string;
  userId: string;
  platform: string;
  lotNumber: string;
  sourceUrl: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  vin: string | null;
  location: string | null;
  titleCode: string | null;
  damage: string | null;
  odometer: string | null;
  estimatedValue: number | null;
  auctionDate: string | null;
  description: string | null;
  imageUrl: string | null;
  imageUrls: string[];
  sellerName: string | null;
  saleTitle: string | null;
  sellerHighlights: string[];
  createdAt: string;
  updatedAt: string;
  user: { id: string; name: string; email: string; role: string };
  isOwnItem: boolean;
};

type TrackedItem = {
  id: string;
  vehicleId: string;
  notes: string | null;
  vehicle: {
    id: string;
    lotNumber: string;
    year: number | null;
    make: string | null;
    model: string | null;
    location: string | null;
    damage: string | null;
    estimatedValue: number | null;
    imageUrl: string | null;
    broker: { user: { name: string } } | null;
    customer: { user: { name: string } } | null;
  };
};

const mockUseGet = jest.fn();
const mockPost = jest.fn();
const mockDelete = jest.fn();
const mockShowToast = jest.fn();
const mockUndoToast = jest.fn();
const mockPush = jest.fn();

let mockRole = 'admin';
let mockWatchlistState: QueryState<WatchlistItem[]>;
let mockTrackedState: QueryState<TrackedItem[]>;

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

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
  delete: (...args: unknown[]) => mockDelete(...args),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (selector: (state: { user: { role: string } }) => unknown) =>
    selector({ user: { role: mockRole } }),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast, undoToast: mockUndoToast }),
}));

jest.mock('@/components/shared/fullscreen-image-gallery', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    FullscreenImageGallery: ({ images, vehicleName }: { images: string[]; vehicleName: string }) =>
      React.createElement(
        'div',
        { 'data-testid': 'gallery' },
        `${vehicleName} (${images.length} images)`,
      ),
  };
});

const makeItem = (overrides: Partial<WatchlistItem> = {}): WatchlistItem => ({
  id: 'watch-1',
  userId: 'user-1',
  platform: 'copart',
  lotNumber: '55512345',
  sourceUrl: null,
  year: 2021,
  make: 'Toyota',
  model: 'Camry',
  vin: null,
  location: 'TX - Dallas',
  titleCode: 'CLEAN',
  damage: 'Front end',
  odometer: null,
  estimatedValue: 14500,
  auctionDate: null,
  description: null,
  imageUrl: 'https://images.example.com/1.jpg',
  imageUrls: ['https://images.example.com/2.jpg'],
  sellerName: null,
  saleTitle: null,
  sellerHighlights: [],
  createdAt: '2026-03-04T00:00:00.000Z',
  updatedAt: '2026-03-04T00:00:00.000Z',
  user: { id: 'user-1', name: 'Broker One', email: 'broker1@example.com', role: 'broker' },
  isOwnItem: true,
  ...overrides,
});

const makeTracked = (overrides: Partial<TrackedItem['vehicle']> = {}): TrackedItem => ({
  id: 'tracked-1',
  vehicleId: 'vehicle-1',
  notes: 'Customer wants white exterior only',
  vehicle: {
    id: 'vehicle-1',
    lotNumber: '77778888',
    year: 2019,
    make: 'Ford',
    model: 'F-150',
    location: 'CA - Los Angeles',
    damage: 'Rear end',
    estimatedValue: 21000,
    imageUrl: 'https://images.example.com/t.jpg',
    broker: { user: { name: 'Broker One' } },
    customer: { user: { name: 'Customer One' } },
    ...overrides,
  },
});

const lastWatchlistUrl = () =>
  mockUseGet.mock.calls
    .map(([url]) => url as string | null)
    .filter((url): url is string => typeof url === 'string' && url.includes('/vehicles/watchlist'))
    .at(-1);

beforeEach(() => {
  mockRole = 'admin';
  mockUseGet.mockReset();
  mockPost.mockReset();
  mockDelete.mockReset();
  mockShowToast.mockReset();
  mockUndoToast.mockReset();
  mockPush.mockReset();

  mockWatchlistState = {
    data: [
      makeItem(),
      makeItem({
        id: 'watch-2',
        lotNumber: '55599999',
        year: null,
        make: null,
        model: null,
        location: 'CA - Los Angeles',
        titleCode: 'SALVAGE',
        estimatedValue: null,
        saleTitle: 'Salvage sedan',
        imageUrl: null,
        imageUrls: [],
        isOwnItem: false,
        user: { id: 'user-2', name: 'Broker Two', email: 'broker2@example.com', role: 'broker' },
      }),
    ],
    loading: false,
    error: null,
  };
  mockTrackedState = { data: null, loading: false, error: null };

  mockUseGet.mockImplementation((url: string | null) => {
    if (url && url.includes('/vehicles/watchlist')) {
      return mockWatchlistState;
    }

    if (url === '/broker-workspace/watchlist/dealer') {
      return mockTrackedState;
    }

    return { data: null, loading: false, error: null };
  });
});

describe('WatchlistPage', () => {
  it('renders saved Copart lots for an admin scoped to all watchlists', () => {
    render(<WatchlistPage />);

    expect(screen.getByRole('heading', { name: 'Watchlist' })).toBeInTheDocument();
    expect(lastWatchlistUrl()).toBe('/vehicles/watchlist?scope=all');
    expect(mockUseGet).toHaveBeenCalledWith(null);

    expect(screen.getByText('Lot #55512345')).toBeInTheDocument();
    expect(screen.getByText('2021 Toyota Camry')).toBeInTheDocument();
    expect(screen.getByText('Salvage sedan')).toBeInTheDocument();
    expect(screen.getByText('CLEAN')).toBeInTheDocument();
    expect(screen.getByText('$14,500.00')).toBeInTheDocument();
    expect(screen.getAllByText('Mar 4, 2026')).toHaveLength(2);
    expect(screen.getAllByText('COPART')).toHaveLength(2);
    expect(screen.getByText('No photo available')).toBeInTheDocument();
    expect(screen.getByTestId('gallery')).toHaveTextContent('2021 Toyota Camry (2 images)');

    const ownerCards = screen.getAllByText('Broker One');
    expect(ownerCards.length).toBeGreaterThan(0);
    expect(screen.getByText('broker1@example.com · broker')).toBeInTheDocument();

    expect(screen.getAllByRole('button', { name: /Remove/ })).toHaveLength(1);
    expect(screen.getAllByRole('link', { name: /View/ })[0]).toHaveAttribute(
      'href',
      '/vehicle-search/55512345',
    );
  });

  it('renders the loading skeleton', () => {
    mockWatchlistState = { data: null, loading: true, error: null };
    const { container } = render(<WatchlistPage />);

    expect(container.querySelector('.animate-pulse')).not.toBeNull();
  });

  it('renders the error fallback', () => {
    mockWatchlistState = { data: null, loading: false, error: 'Watchlist down' };
    render(<WatchlistPage />);

    expect(screen.getByText('Unable to load watchlist')).toBeInTheDocument();
    expect(screen.getByText('Watchlist down')).toBeInTheDocument();
  });

  it('renders the empty state with a link to vehicle search', () => {
    mockWatchlistState = { data: [], loading: false, error: null };
    render(<WatchlistPage />);

    expect(screen.getByText('No saved lots yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse Vehicle Search' })).toHaveAttribute(
      'href',
      '/vehicle-search',
    );
  });

  it('switches the admin scope and describes each scope', () => {
    render(<WatchlistPage />);

    expect(
      screen.getByText('Review every saved Copart lot across admin, dealer, and broker accounts.'),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Watchlist scope'), { target: { value: 'mine' } });

    expect(lastWatchlistUrl()).toBe('/vehicles/watchlist');
    expect(
      screen.getByText('Keep track of the public Copart lots you saved from the vehicle search.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('broker1@example.com · broker')).not.toBeInTheDocument();
  });

  it('filters lots by a local search', () => {
    render(<WatchlistPage />);

    const search = screen.getByPlaceholderText('Search lot number, title, owner, location...');

    fireEvent.change(search, { target: { value: 'dallas' } });
    expect(screen.getByText('Lot #55512345')).toBeInTheDocument();
    expect(screen.queryByText('Lot #55599999')).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'broker2@example.com' } });
    expect(screen.getByText('Lot #55599999')).toBeInTheDocument();
    expect(screen.queryByText('Lot #55512345')).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'nothing-matches' } });
    expect(screen.getByText('No saved lots yet')).toBeInTheDocument();
  });

  it('removes a lot only after the undo window and can undo', async () => {
    jest.useFakeTimers();

    try {
      mockDelete.mockResolvedValue({ removed: true });
      render(<WatchlistPage />);

      fireEvent.click(screen.getByRole('button', { name: /Remove/ }));

      expect(screen.queryByText('Lot #55512345')).not.toBeInTheDocument();
      expect(mockUndoToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Removed from watchlist',
          description: 'Lot 55512345 was removed.',
          duration: 5000,
        }),
      );

      const { onUndo } = mockUndoToast.mock.calls[0][0] as { onUndo: () => void };
      act(() => onUndo());
      expect(screen.getByText('Lot #55512345')).toBeInTheDocument();

      await act(async () => {
        jest.advanceTimersByTime(5000);
        await Promise.resolve();
      });

      expect(mockDelete).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('deletes the lot once the undo window expires', async () => {
    jest.useFakeTimers();

    try {
      mockDelete.mockResolvedValue({ removed: true });
      render(<WatchlistPage />);

      fireEvent.click(screen.getByRole('button', { name: /Remove/ }));

      await act(async () => {
        jest.advanceTimersByTime(5000);
        await Promise.resolve();
      });

      expect(mockDelete).toHaveBeenCalledWith('/vehicles/watchlist/55512345?platform=copart');
    } finally {
      jest.useRealTimers();
    }
  });

  it('restores the lot and reports a delete failure', async () => {
    jest.useFakeTimers();

    try {
      mockDelete.mockRejectedValue(new Error('Lot is locked'));
      render(<WatchlistPage />);

      fireEvent.click(screen.getByRole('button', { name: /Remove/ }));

      await act(async () => {
        jest.advanceTimersByTime(5000);
        await Promise.resolve();
      });

      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Remove failed',
        description: 'Lot is locked',
        variant: 'error',
      });
      expect(screen.getByText('Lot #55512345')).toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it('validates the pre-bid amount', () => {
    render(<WatchlistPage />);

    fireEvent.click(screen.getAllByRole('button', { name: /Pre-bid/ })[0]);
    fireEvent.change(screen.getByPlaceholderText('Maximum amount'), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Pre-bid' }));

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Enter a valid amount',
      description: 'Use a positive maximum bid before submitting.',
      variant: 'error',
    });
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('submits a pre-bid and navigates to bids', async () => {
    mockPost.mockImplementation((url: string) =>
      url === '/vehicles/import/copart-lot'
        ? Promise.resolve({ vehicleId: 'vehicle-9' })
        : Promise.resolve({ id: 'bid-1' }),
    );
    render(<WatchlistPage />);

    fireEvent.click(screen.getAllByRole('button', { name: /Pre-bid/ })[1]);
    expect(screen.getByRole('heading', { name: 'Submit Pre-bid' })).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Maximum amount'), {
      target: { value: '$12,000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Pre-bid' }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/vehicles/import/copart-lot', {
        lotInput: '55599999',
      }),
    );
    expect(mockPost).toHaveBeenCalledWith('/bids', {
      vehicleId: 'vehicle-9',
      amount: 12000,
      source: 'desk',
    });
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Pre-bid submitted',
        description: 'Lot 55599999 is now tracked with a $12,000 pre-bid ceiling.',
        variant: 'success',
      }),
    );
    expect(mockPush).toHaveBeenCalledWith('/bids');
    expect(screen.queryByPlaceholderText('Maximum amount')).not.toBeInTheDocument();
  });

  it('reports a pre-bid failure', async () => {
    mockPost.mockRejectedValue(new Error('Lot not available'));
    render(<WatchlistPage />);

    fireEvent.click(screen.getAllByRole('button', { name: /Pre-bid/ })[0]);
    fireEvent.change(screen.getByPlaceholderText('Maximum amount'), { target: { value: '900' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Pre-bid' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Pre-bid failed',
        description: 'Lot not available',
        variant: 'error',
      }),
    );
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText('Maximum amount')).toBeInTheDocument();
  });

  it('closes the pre-bid dialog', () => {
    render(<WatchlistPage />);

    fireEvent.click(screen.getAllByRole('button', { name: /Pre-bid/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByPlaceholderText('Maximum amount')).not.toBeInTheDocument();
  });

  it('shows tracked inventory for a dealer', () => {
    mockRole = 'dealer';
    mockTrackedState = { data: [makeTracked()], loading: false, error: null };
    render(<WatchlistPage />);

    expect(lastWatchlistUrl()).toBe('/vehicles/watchlist');
    expect(mockUseGet).toHaveBeenCalledWith('/broker-workspace/watchlist/dealer');

    fireEvent.click(screen.getByRole('button', { name: 'Tracked Inventory' }));

    expect(
      screen.getByText(
        'Review vehicle watchlists tracked by brokers and customers across your dealership.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Lot #77778888')).toBeInTheDocument();
    expect(screen.getByText('2019 Ford F-150')).toBeInTheDocument();
    expect(screen.getByText('$21,000.00')).toBeInTheDocument();
    expect(screen.getByText('Broker: Broker One')).toBeInTheDocument();
    expect(screen.getByText('Customer: Customer One')).toBeInTheDocument();
    expect(screen.getByText('Customer wants white exterior only')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Saved Copart Lots' }));
    expect(screen.getByText('Lot #55512345')).toBeInTheDocument();
  });

  it('falls back for missing tracked inventory fields', () => {
    mockRole = 'dealer';
    mockTrackedState = {
      data: [
        makeTracked({
          year: null,
          make: null,
          model: null,
          location: null,
          damage: null,
          estimatedValue: null,
          broker: null,
          customer: null,
        }),
      ],
      loading: false,
      error: null,
    };
    render(<WatchlistPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Tracked Inventory' }));

    expect(screen.getByText('Lot 77778888')).toBeInTheDocument();
    expect(screen.getByText('Location unavailable')).toBeInTheDocument();
    expect(screen.getByText('Broker: Unassigned')).toBeInTheDocument();
    expect(screen.getByText('Customer: Unassigned')).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(2);
  });

  it('shows the tracked inventory empty and error states', () => {
    mockRole = 'dealer';
    mockTrackedState = { data: [], loading: false, error: null };
    const { unmount } = render(<WatchlistPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Tracked Inventory' }));
    expect(
      screen.getByText('No broker or customer tracked inventory is available for this dealership.'),
    ).toBeInTheDocument();

    unmount();

    mockTrackedState = { data: null, loading: false, error: 'Tracked down' };
    render(<WatchlistPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Tracked Inventory' }));

    expect(screen.getByText('Unable to load tracked inventory')).toBeInTheDocument();
    expect(screen.getByText('Tracked down')).toBeInTheDocument();
  });

  it('hides the view switcher for non-dealers', () => {
    render(<WatchlistPage />);

    expect(screen.queryByRole('button', { name: 'Tracked Inventory' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Saved Copart Lots' })).not.toBeInTheDocument();
  });
});
