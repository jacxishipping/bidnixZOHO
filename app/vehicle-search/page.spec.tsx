import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import VehicleSearchPage from './page';

type SearchResult = {
  lotNumber: string;
  title: string | null;
  sourceUrl: string | null;
  imageUrl: string | null;
  location: string | null;
  saleInfo: string | null;
  titleType: string | null;
  damage: string | null;
  odometer: string | null;
  estimatedRetailValue: number | null;
  currentBid: number | null;
  aiReview?: {
    confidence: number;
    signals: Array<{ severity: 'info' | 'warning' | 'high'; title: string }>;
  };
};

type SearchResponse = {
  query: string;
  searchResultsLabel: string | null;
  results: SearchResult[];
};

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

const HISTORY_KEY = 'jxbidding:vehicle-search-history';

const mockPush = jest.fn();
const mockPost = jest.fn();
const mockShowToast = jest.fn();

let mockUser: { role: string } | null = null;
let mockToken: string | null = null;
let searchState: QueryState<SearchResponse> = { data: null, loading: false, error: null };
let watchlistState: QueryState<Array<{ platform: string; lotNumber: string }>> = {
  data: null,
  loading: false,
  error: null,
};

const mockUseGet = jest.fn((url: string | null) => {
  if (!url) return { data: null, loading: false, error: null };
  if (url === '/vehicles/watchlist') return watchlistState;
  return searchState;
});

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
        title,
        message ? `: ${message}` : '',
      ),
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

const resultA: SearchResult = {
  lotNumber: '11111111',
  title: '2020 TOYOTA CAMRY',
  sourceUrl: 'https://copart.example.com/11111111',
  imageUrl: 'https://images.example.com/a.jpg',
  location: 'CA - Los Angeles',
  saleInfo: 'Sale: Tomorrow 10:00 AM',
  titleType: 'Clean',
  damage: 'Front End',
  odometer: '45,000 mi',
  estimatedRetailValue: 20000,
  currentBid: 5000,
};

const resultB: SearchResult = {
  lotNumber: '22222222',
  title: '2018 HONDA ACCORD',
  sourceUrl: null,
  imageUrl: null,
  location: 'TX - Dallas',
  saleInfo: null,
  titleType: 'Salvage',
  damage: 'Rear End',
  odometer: '80,000 mi',
  estimatedRetailValue: 12000,
  currentBid: 3000,
};

const resultC: SearchResult = {
  lotNumber: '33333333',
  title: '2021 FORD F-150',
  sourceUrl: 'https://copart.example.com/33333333',
  imageUrl: 'https://images.example.com/c.jpg',
  location: 'CA - Los Angeles',
  saleInfo: null,
  titleType: 'Clean',
  damage: 'Front End',
  odometer: '20,000 mi',
  estimatedRetailValue: 30000,
  currentBid: 9000,
  aiReview: {
    confidence: 87,
    signals: [{ severity: 'high', title: 'Frame damage suspected' }],
  },
};

const minimalResult: SearchResult = {
  lotNumber: '44444444',
  title: null,
  sourceUrl: null,
  imageUrl: null,
  location: null,
  saleInfo: null,
  titleType: null,
  damage: null,
  odometer: null,
  estimatedRetailValue: null,
  currentBid: null,
};

const searchResponse = (overrides: Partial<SearchResponse> = {}): SearchResponse => ({
  query: 'toyota',
  searchResultsLabel: 'Showing 1-3 of 3',
  results: [resultA, resultB, resultC],
  ...overrides,
});

const signIn = (role = 'dealer') => {
  mockUser = { role };
  mockToken = 'test-token';
};

const runSearch = (query = 'toyota') => {
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: query } });
  fireEvent.submit(screen.getByRole('search'));
};

const openFilters = () => {
  fireEvent.click(screen.getByRole('button', { name: /^Filters/ }));
};

const searchUrlCalls = () =>
  mockUseGet.mock.calls
    .map(([url]) => url)
    .filter((url): url is string => typeof url === 'string' && url.includes('copart-search'));

const lastSearchUrl = () => {
  const urls = searchUrlCalls();
  return urls[urls.length - 1];
};

const renderWithResults = () => {
  searchState = { data: searchResponse(), loading: false, error: null };
  render(<VehicleSearchPage />);
  runSearch();
};

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  mockUser = null;
  mockToken = null;
  searchState = { data: null, loading: false, error: null };
  watchlistState = { data: null, loading: false, error: null };
  mockPost.mockResolvedValue({});
});

describe('VehicleSearchPage', () => {
  it('renders the public shell for signed-out visitors', () => {
    render(<VehicleSearchPage />);

    expect(screen.getByRole('heading', { name: 'Vehicle Search' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Public navigation' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Sign in/ })).toHaveAttribute('href', '/login');
    expect(
      screen.getByText(/Search global Copart inventory by make, model, lot number, VIN/),
    ).toBeInTheDocument();
  });

  it('renders inside the app shell for signed-in users', () => {
    signIn();

    render(<VehicleSearchPage />);

    expect(
      screen.getByText(/Filter by location, damage, title, make, price range, and odometer/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Public navigation' })).not.toBeInTheDocument();
  });

  it('keeps the search button disabled until the query has two characters', () => {
    render(<VehicleSearchPage />);
    const button = screen.getByRole('button', { name: 'Search' });

    expect(button).toBeDisabled();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 't' } });
    expect(button).toBeDisabled();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'to' } });
    expect(button).toBeEnabled();
  });

  it('offers a direct link when the query is an eight-digit lot number', () => {
    render(<VehicleSearchPage />);

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '74029845' } });

    expect(screen.getByRole('link', { name: /Go directly to Lot 74029845/ })).toHaveAttribute(
      'href',
      '/vehicle-search/74029845',
    );
  });

  it('searches the public endpoint when signed out and renders the results', () => {
    searchState = { data: searchResponse(), loading: false, error: null };

    render(<VehicleSearchPage />);
    runSearch();

    expect(lastSearchUrl()).toBe('/public/vehicles/copart-search?query=toyota&limit=48');
    expect(screen.getByRole('heading', { name: '2020 TOYOTA CAMRY' })).toBeInTheDocument();
    expect(screen.getByText('#11111111')).toBeInTheDocument();
  });

  it('searches the authenticated endpoint when signed in', () => {
    signIn('dealer');

    render(<VehicleSearchPage />);
    runSearch('honda');

    expect(lastSearchUrl()).toBe('/ai/authenticated-copart-search?query=honda&limit=48');
  });

  it('shows result counts, retail value range, and the search label', () => {
    renderWithResults();

    expect(screen.getByText('3 lots')).toBeInTheDocument();
    expect(screen.getByText('Retail value range: $12,000 – $30,000')).toBeInTheDocument();
    expect(screen.getByText('Showing 1-3 of 3')).toBeInTheDocument();
  });

  it('shows the page skeleton while a search is running', () => {
    searchState = { data: null, loading: true, error: null };

    render(<VehicleSearchPage />);
    runSearch();

    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
  });

  it('shows the API fallback when the search fails', () => {
    searchState = { data: null, loading: false, error: 'Copart is unavailable' };

    render(<VehicleSearchPage />);
    runSearch();

    expect(screen.getByTestId('api-fallback')).toHaveTextContent(
      'Unable to search Copart inventory: Copart is unavailable',
    );
  });

  it('shows the empty message when nothing matches the query', () => {
    searchState = { data: searchResponse({ results: [] }), loading: false, error: null };

    render(<VehicleSearchPage />);
    runSearch();

    expect(screen.getByText(/No cars matched your search/)).toBeInTheDocument();
  });

  it('filters results by location and removes the filter chip', () => {
    renderWithResults();
    openFilters();

    fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'CA - Los Angeles' } });

    expect(screen.getByText('2 lots (filtered from 3)')).toBeInTheDocument();
    expect(screen.getByText('Location: CA - Los Angeles')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Remove filter Location: CA - Los Angeles' }),
    );

    expect(screen.getByText('3 lots')).toBeInTheDocument();
    expect(screen.queryByText('Location: CA - Los Angeles')).not.toBeInTheDocument();
  });

  it('filters by maximum odometer in thousands of miles', () => {
    renderWithResults();
    openFilters();

    fireEvent.change(screen.getByLabelText('Max odometer (k miles)'), { target: { value: '50' } });

    expect(screen.getByText('2 lots (filtered from 3)')).toBeInTheDocument();
    expect(screen.getByText('Max odometer: 50k mi')).toBeInTheDocument();
  });

  it('filters by retail value range', () => {
    renderWithResults();
    openFilters();

    fireEvent.change(screen.getByLabelText('Min retail value ($)'), { target: { value: '15000' } });
    fireEvent.change(screen.getByLabelText('Max retail value ($)'), { target: { value: '25000' } });

    expect(screen.getByText('1 lot (filtered from 3)')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '2020 TOYOTA CAMRY' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '2021 FORD F-150' })).not.toBeInTheDocument();
  });

  it('clears every active filter at once', () => {
    renderWithResults();
    openFilters();
    fireEvent.change(screen.getByLabelText('Damage type'), { target: { value: 'Front End' } });

    expect(screen.getByText('Damage: Front End')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Clear all' })[0]);

    expect(screen.queryByText('Damage: Front End')).not.toBeInTheDocument();
    expect(screen.getByText('3 lots')).toBeInTheDocument();
  });

  it('sorts results by retail value', () => {
    renderWithResults();

    fireEvent.change(screen.getByLabelText('Sort vehicle search results'), {
      target: { value: 'erv_desc' },
    });

    expect(
      screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent),
    ).toEqual(['2021 FORD F-150', '2020 TOYOTA CAMRY', '2018 HONDA ACCORD']);
  });

  it('switches between grid and list views', () => {
    renderWithResults();

    expect(screen.getAllByText('View Details')).toHaveLength(3);

    fireEvent.click(screen.getByRole('button', { name: 'List view' }));

    expect(screen.queryByText('View Details')).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'View' })).toHaveLength(3);

    fireEvent.click(screen.getByRole('button', { name: 'Grid view' }));

    expect(screen.getAllByText('View Details')).toHaveLength(3);
  });

  it('asks signed-out visitors to sign in before saving a lot', () => {
    renderWithResults();

    fireEvent.click(screen.getAllByRole('button', { name: 'Save' })[0]);

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Sign in required',
      description: 'Sign in as an admin, dealer, or broker to save lots to your watchlist.',
      variant: 'info',
    });
    expect(mockPush).toHaveBeenCalledWith('/login');
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('explains that watchlists are unavailable for customer accounts', () => {
    signIn('customer');
    renderWithResults();

    fireEvent.click(screen.getAllByRole('button', { name: 'Save' })[0]);

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Watchlist unavailable',
      description: 'Watchlists are available for admin, dealer, and broker accounts.',
      variant: 'error',
    });
    expect(mockPost).not.toHaveBeenCalled();
    expect(mockUseGet).not.toHaveBeenCalledWith('/vehicles/watchlist');
  });

  it('saves a lot to the watchlist and marks it saved', async () => {
    signIn('dealer');
    renderWithResults();

    fireEvent.click(screen.getAllByRole('button', { name: 'Save' })[0]);

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith(
        '/vehicles/watchlist',
        expect.objectContaining({
          lotNumber: '11111111',
          platform: 'copart',
          imageUrls: ['https://images.example.com/a.jpg'],
          saleTitle: '2020 TOYOTA CAMRY',
        }),
      ),
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'Saved' })).toBeDisabled());
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Saved to watchlist',
      description: 'Lot 11111111 added to watchlist.',
      variant: 'success',
    });
  });

  it('reports a failed watchlist save', async () => {
    signIn('dealer');
    mockPost.mockRejectedValueOnce(new Error('Watchlist is full'));
    renderWithResults();

    fireEvent.click(screen.getAllByRole('button', { name: 'Save' })[0]);

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Save failed',
        description: 'Watchlist is full',
        variant: 'error',
      }),
    );
    expect(screen.getAllByRole('button', { name: 'Save' })).toHaveLength(3);
  });

  it('marks lots already in the watchlist as saved', () => {
    signIn('dealer');
    watchlistState = {
      data: [{ platform: 'copart', lotNumber: '11111111' }],
      loading: false,
      error: null,
    };

    renderWithResults();

    expect(screen.getByRole('button', { name: 'Saved' })).toBeDisabled();
    expect(screen.getAllByRole('button', { name: 'Save' })).toHaveLength(2);
  });

  it('restores recent searches and reruns one', () => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(['honda', 'ford']));
    searchState = { data: searchResponse(), loading: false, error: null };

    render(<VehicleSearchPage />);
    fireEvent.click(screen.getByRole('button', { name: 'honda' }));

    expect(lastSearchUrl()).toBe('/public/vehicles/copart-search?query=honda&limit=48');
    expect(screen.getByRole('searchbox')).toHaveValue('honda');
  });

  it('removes a recent search from the history dropdown', () => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(['honda', 'ford']));

    render(<VehicleSearchPage />);
    fireEvent.focus(screen.getByRole('searchbox'));
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Remove honda from recent searches' }));

    expect(
      screen.queryByRole('button', { name: 'Remove honda from recent searches' }),
    ).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]')).toEqual(['ford']);
  });

  it('shows the AI review confidence and its top signal', () => {
    searchState = { data: searchResponse({ results: [resultC] }), loading: false, error: null };

    render(<VehicleSearchPage />);
    runSearch();

    expect(screen.getByText('AI 87%')).toBeInTheDocument();
    expect(screen.getByText('Frame damage suspected')).toBeInTheDocument();
  });

  it('falls back for results missing title, photo, and values', () => {
    searchState = {
      data: searchResponse({ results: [minimalResult] }),
      loading: false,
      error: null,
    };

    render(<VehicleSearchPage />);
    runSearch();

    expect(screen.getByRole('heading', { name: 'Copart Lot 44444444' })).toBeInTheDocument();
    expect(screen.getByText('No photo')).toBeInTheDocument();
    expect(screen.getByText('Location TBD')).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(4);
  });
});
