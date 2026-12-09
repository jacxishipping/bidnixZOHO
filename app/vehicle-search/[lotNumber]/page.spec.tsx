import { act, fireEvent, render, screen } from '@testing-library/react';

import VehicleSearchLotPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

type LotDetail = {
  lotNumber: string;
  platform: 'copart';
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
  specifications?: Record<string, string>;
  source?: 'authenticated-copart-session';
  aiReview?: {
    confidence: number;
    disclaimer: string;
    signals: Array<{ severity: 'info' | 'warning' | 'high'; title: string; detail: string }>;
  };
  scrapeAudit?: {
    status: 'ready' | 'review-needed' | 'not-ready';
    issues: Array<{ severity: 'info' | 'warning' | 'high'; detail: string }>;
  };
};

const mockPush = jest.fn();
const mockPost = jest.fn();
const mockShowToast = jest.fn();
const mockUseGet = jest.fn();

let mockUser: { role: string } | null = null;
let mockToken: string | null = null;
let mockDetailState: QueryState<LotDetail>;
let mockWatchlistState: QueryState<Array<{ platform: string; lotNumber: string }>>;
let mockBrokersState: QueryState<{
  data: Array<{ id: string; user: { name: string } }>;
  total: number;
}>;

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

jest.mock('@/components/shared/page-header', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    PageHeader: ({ title, description }: { title: string; description?: string }) =>
      React.createElement(
        'div',
        null,
        React.createElement('h1', null, title),
        description ? React.createElement('p', null, description) : null,
      ),
  };
});

jest.mock('@/components/shared/page-skeleton', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    PageSkeleton: () => React.createElement('div', { 'data-testid': 'page-skeleton' }),
  };
});

jest.mock('@/components/shared/api-fallback', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    ApiFallback: ({ title, message }: { title: string; message?: string }) =>
      React.createElement(
        'div',
        { 'data-testid': 'api-fallback' },
        message ? `${title}: ${message}` : title,
      ),
  };
});

jest.mock('@/components/shared/fullscreen-image-gallery', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    FullscreenImageGallery: ({
      images,
      title,
    }: {
      images: string[];
      title: string;
      vehicleName: string;
    }) => React.createElement('div', { 'data-testid': 'gallery' }, `${title} (${images.length})`),
  };
});

jest.mock('@/components/shared/landed-cost-calculator', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    LandedCostCalculator: ({ initialBid }: { initialBid: number }) =>
      React.createElement('div', { 'data-testid': 'landed-cost' }, `bid:${initialBid}`),
  };
});

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string | null) => mockUseGet(url),
}));

jest.mock('@/lib/api', () => ({
  post: (...args: unknown[]) => mockPost(...args),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (
    selector: (state: { user: { role: string } | null; token: string | null }) => unknown,
  ) => selector({ user: mockUser, token: mockToken }),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

const lot: LotDetail = {
  lotNumber: '12345678',
  platform: 'copart',
  sourceUrl: 'https://copart.example.com/12345678',
  year: 2020,
  make: 'Toyota',
  model: 'Camry',
  vin: 'VIN1234567890',
  location: 'CA - Los Angeles',
  titleCode: 'Clean',
  damage: 'Front End',
  odometer: '45,000 mi',
  estimatedValue: 12345,
  auctionDate: '2026-05-01T10:00:00.000Z',
  description: 'Runs and drives.',
  imageUrl: 'https://img.example.com/a.jpg',
  imageUrls: ['https://img.example.com/a.jpg', 'https://img.example.com/b.jpg'],
  sellerName: 'Sellers Auto',
  saleTitle: 'Fleet Sale',
  sellerHighlights: ['Fleet maintained'],
  specifications: { Color: 'Silver', Odometer: '45,001 mi' },
};

const resolvedParams = (lotNumber: string) =>
  Object.assign(Promise.resolve({ lotNumber }), {
    status: 'fulfilled',
    value: { lotNumber },
  }) as unknown as Promise<{ lotNumber: string }>;

const renderPage = () => render(<VehicleSearchLotPage params={resolvedParams('12345678')} />);

const saleDate = new Date('2026-05-01T10:00:00.000Z').toLocaleDateString('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

beforeEach(() => {
  mockPush.mockReset();
  mockPost.mockReset();
  mockShowToast.mockReset();
  mockUseGet.mockReset();
  mockUser = null;
  mockToken = null;

  mockDetailState = { data: lot, loading: false, error: null };
  mockWatchlistState = { data: [], loading: false, error: null };
  mockBrokersState = { data: { data: [], total: 0 }, loading: false, error: null };

  mockUseGet.mockImplementation((url: string | null) => {
    if (!url) return { data: null, loading: false, error: null };
    if (url === '/vehicles/watchlist') return mockWatchlistState;
    if (url.startsWith('/brokers')) return mockBrokersState;
    return mockDetailState;
  });
});

describe('VehicleSearchLotPage', () => {
  it('renders the public lot detail for anonymous visitors', () => {
    renderPage();

    expect(screen.getByRole('heading', { name: '2020 Toyota Camry' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Public Copart lot detail for lot #12345678. This page opens the listing inside JX Bidding without sending you to Copart.',
      ),
    ).toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith('/public/vehicles/copart-lot?lotNumber=12345678');
    expect(mockUseGet).toHaveBeenCalledWith(null);

    expect(screen.getByText('COPART')).toBeInTheDocument();
    expect(
      screen.getByText('Public inventory listing opened inside JX Bidding.'),
    ).toBeInTheDocument();
    expect(screen.getByText('$12,345.00')).toBeInTheDocument();
    expect(screen.getByText(saleDate)).toBeInTheDocument();
    expect(screen.getByText('CA - Los Angeles')).toBeInTheDocument();
    expect(screen.getByText('VIN1234567890')).toBeInTheDocument();
    expect(screen.getByText('Fleet Sale')).toBeInTheDocument();
    expect(screen.getByText('Runs and drives.')).toBeInTheDocument();
    expect(screen.getByText('Copart Specifications')).toBeInTheDocument();
    expect(screen.getByText('Silver')).toBeInTheDocument();
    expect(screen.getByText('45,001 mi')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open original Copart listing/ })).toHaveAttribute(
      'href',
      'https://copart.example.com/12345678',
    );

    expect(screen.getByTestId('gallery')).toHaveTextContent('Fleet Sale (2)');
    expect(screen.getByTestId('landed-cost')).toHaveTextContent('bid:12345');

    // Anonymous visitors cannot save lots or pre-bid.
    expect(screen.queryByText('Pre-bid')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Watchlist' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Save/ }));

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Sign in required',
      description: 'Sign in as an admin, dealer, or broker to save this lot to your watchlist.',
      variant: 'info',
    });
    expect(mockPush).toHaveBeenCalledWith('/login');
  });

  it('renders the authenticated detail and saves the lot to the watchlist', async () => {
    mockUser = { role: 'admin' };
    mockToken = 'token-1';
    mockPost.mockResolvedValue({});
    mockDetailState = {
      data: { ...lot, source: 'authenticated-copart-session' },
      loading: false,
      error: null,
    };
    renderPage();

    expect(
      screen.getByText(
        'Authenticated Copart lot detail for lot #12345678, loaded through your authorized auction account.',
      ),
    ).toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith('/ai/authenticated-copart-lot?lotNumber=12345678');
    expect(mockUseGet).toHaveBeenCalledWith('/vehicles/watchlist');
    expect(screen.getByRole('link', { name: 'Watchlist' })).toHaveAttribute('href', '/watchlist');
    expect(screen.getByText('Pre-bid')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Submit Pre-bid/ })).toBeInTheDocument();
    expect(screen.queryByLabelText('Broker reviewing this pre-bid')).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Save/ }));
    });

    expect(mockPost).toHaveBeenCalledWith('/vehicles/watchlist', {
      lotNumber: '12345678',
      platform: 'copart',
      sourceUrl: lot.sourceUrl,
      year: lot.year,
      make: lot.make,
      model: lot.model,
      vin: lot.vin,
      location: lot.location,
      titleCode: lot.titleCode,
      damage: lot.damage,
      odometer: lot.odometer,
      estimatedValue: lot.estimatedValue,
      auctionDate: lot.auctionDate,
      description: lot.description,
      imageUrl: 'https://img.example.com/a.jpg',
      imageUrls: ['https://img.example.com/a.jpg', 'https://img.example.com/b.jpg'],
      sellerName: lot.sellerName,
      saleTitle: lot.saleTitle,
      sellerHighlights: lot.sellerHighlights,
    });
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Saved to watchlist',
      description: 'Lot 12345678 was added to your watchlist.',
      variant: 'success',
    });
    expect(screen.getByRole('button', { name: /Saved/ })).toBeDisabled();
  });

  it('marks lots that are already on the watchlist', () => {
    mockUser = { role: 'dealer' };
    mockToken = 'token-1';
    mockWatchlistState = {
      data: [{ platform: 'copart', lotNumber: '12345678' }],
      loading: false,
      error: null,
    };
    renderPage();

    expect(screen.getByRole('button', { name: /Saved/ })).toBeDisabled();
  });

  it('reports a watchlist save failure', async () => {
    mockUser = { role: 'broker' };
    mockToken = 'token-1';
    mockPost.mockRejectedValue(new Error('Watchlist offline'));
    renderPage();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Save/ }));
    });

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Save failed',
      description: 'Watchlist offline',
      variant: 'error',
    });
    expect(screen.getByRole('button', { name: /Save/ })).toBeEnabled();
  });

  it('submits a pre-bid for a customer through the selected broker', async () => {
    mockUser = { role: 'customer' };
    mockToken = 'token-1';
    mockBrokersState = {
      data: { data: [{ id: 'broker-1', user: { name: 'Broker Bob' } }], total: 1 },
      loading: false,
      error: null,
    };
    mockPost
      .mockResolvedValueOnce({ vehicleId: 'veh-1', created: true, lotNumber: '12345678' })
      .mockResolvedValueOnce({});
    renderPage();

    expect(mockUseGet).toHaveBeenCalledWith('/brokers?limit=100&offset=0');
    expect(screen.getByLabelText('Broker reviewing this pre-bid')).toHaveValue('broker-1');
    expect(screen.getByRole('button', { name: /Request Pre-bid/ })).toBeEnabled();

    fireEvent.change(screen.getByPlaceholderText('Maximum amount'), {
      target: { value: '7,500' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Request Pre-bid/ }));
    });

    expect(mockPost).toHaveBeenNthCalledWith(1, '/vehicles/import/copart-lot', {
      lotInput: '12345678',
      brokerId: 'broker-1',
    });
    expect(mockPost).toHaveBeenNthCalledWith(2, '/bids', {
      vehicleId: 'veh-1',
      amount: 7500,
      source: 'desk',
      brokerId: 'broker-1',
    });
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Pre-bid request submitted',
      description: 'Your $7,500 pre-bid request for lot 12345678 is awaiting broker review.',
      variant: 'success',
    });
    expect(mockPush).toHaveBeenCalledWith('/bids');
  });

  it('requires a broker and a valid amount before pre-bidding', async () => {
    mockUser = { role: 'customer' };
    mockToken = 'token-1';
    mockBrokersState = {
      data: { data: [{ id: 'broker-1', user: { name: 'Broker Bob' } }], total: 1 },
      loading: false,
      error: null,
    };
    renderPage();

    fireEvent.change(screen.getByPlaceholderText('Maximum amount'), {
      target: { value: 'nope' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Request Pre-bid/ }));

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Enter a valid amount',
      description: 'Use a positive bid ceiling before submitting.',
      variant: 'error',
    });
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('blocks pre-bidding until a broker exists', () => {
    mockUser = { role: 'customer' };
    mockToken = 'token-1';
    renderPage();

    const select = screen.getByLabelText('Broker reviewing this pre-bid');
    expect(select).toHaveValue('');
    expect(screen.getByRole('option', { name: 'No brokers available' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Request Pre-bid/ })).toBeDisabled();
  });

  it('reports a failed pre-bid', async () => {
    mockUser = { role: 'admin' };
    mockToken = 'token-1';
    mockPost.mockRejectedValue(new Error('Bid rejected'));
    renderPage();

    fireEvent.change(screen.getByPlaceholderText('Maximum amount'), {
      target: { value: '5000' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Submit Pre-bid/ }));
    });

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Pre-bid failed',
      description: 'Bid rejected',
      variant: 'error',
    });
  });

  it('renders the AI advisory, audit trail and image fallback', () => {
    mockDetailState = {
      data: {
        ...lot,
        imageUrl: null,
        imageUrls: [],
        sourceUrl: null,
        estimatedValue: null,
        auctionDate: null,
        specifications: {},
        aiReview: {
          confidence: 87,
          disclaimer: 'Signals are heuristic, verify before bidding.',
          signals: [
            { severity: 'high', title: 'Frame damage suspected', detail: 'Panel gaps reported.' },
            { severity: 'warning', title: 'Missing keys', detail: 'Keys not photographed.' },
            { severity: 'info', title: 'Clean title', detail: 'Title code looks healthy.' },
          ],
        },
        scrapeAudit: {
          status: 'review-needed',
          issues: [{ severity: 'warning', detail: 'Missing images' }],
        },
      },
      loading: false,
      error: null,
    };
    renderPage();

    expect(screen.getByText('AI Lot Advisory')).toBeInTheDocument();
    expect(screen.getByText('87% data confidence')).toBeInTheDocument();
    expect(screen.getByText('Frame damage suspected')).toBeInTheDocument();
    expect(screen.getByText('Panel gaps reported.')).toBeInTheDocument();
    expect(screen.getByText('Scrape audit: review needed - Missing images')).toBeInTheDocument();
    expect(screen.getByText('No lot photos available')).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Open original Copart listing/ }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByTestId('landed-cost')).toHaveTextContent('bid:5000');
  });

  it('shows the skeleton while loading', () => {
    mockDetailState = { data: null, loading: true, error: null };
    renderPage();

    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
  });

  it('shows the API fallback on error', () => {
    mockDetailState = { data: null, loading: false, error: 'Boom' };
    renderPage();

    expect(screen.getByTestId('api-fallback')).toHaveTextContent(
      'Unable to load lot details: Boom',
    );
  });
});
