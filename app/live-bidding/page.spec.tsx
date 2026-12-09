import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import LiveBiddingPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

type LiveLaneRow = {
  lotNumber: string;
  vehicleId: string | null;
  label: string;
  location: string | null;
  auctionDate: string | null;
  imageUrl: string | null;
  sourceUrl: string | null;
  viewListUrl: string | null;
  currentBid: number | null;
  myMaxBid: number | null;
  invoiceAmount: number | null;
  bidStatus: string | null;
  paymentStatus: string | null;
  status: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  damage: string | null;
  titleCode: string | null;
  saleTitle: string | null;
  sellerName: string | null;
  sellerHighlights: string[];
  estimatedValue: number | null;
  localStatus: string | null;
  latestTrackedBid: number | null;
  yardNumber: string | null;
  laneName: string | null;
};

type CopartLiveFeed = {
  accountId: string;
  dealerId: string;
  lastRunStatus: string | null;
  checkedAt: string | null;
  loginMode: 'cached' | 'fresh' | null;
  extractedData: string | null;
  dashboardCounters: Array<{ label: string; value: string; url: string | null }>;
  liveNowRows: LiveLaneRow[];
  lanes: Array<{
    key: string;
    label: string;
    rowCount: number;
    emptyMessage: string | null;
    rows: LiveLaneRow[];
  }>;
};

const mockUseGet = jest.fn();
const mockPost = jest.fn();
const mockBidSuccess = jest.fn();
const mockShowToast = jest.fn();
const mockShowPendingToast = jest.fn();
const mockDismissPending = jest.fn();

let mockFeedState: QueryState<CopartLiveFeed>;
let mockDesktopBridge: Record<string, unknown> | undefined;

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string, deps?: unknown[]) => mockUseGet(url, deps),
}));

jest.mock('@/lib/api', () => ({
  post: (...args: unknown[]) => mockPost(...args),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast, showPendingToast: mockShowPendingToast }),
}));

jest.mock('./auction-calendar', () => ({
  AuctionCalendar: ({ accountId, onSelectSaleList }: Record<string, unknown>) => {
    const React = jest.requireActual<typeof import('react')>('react');

    return React.createElement(
      'div',
      { 'data-testid': 'auction-calendar' },
      `calendar for ${String(accountId)}`,
      React.createElement(
        'button',
        {
          type: 'button',
          onClick: () =>
            (onSelectSaleList as (entry: Record<string, unknown>) => void)({
              viewListUrl: 'https://www.copart.com/cal',
              laneName: 'Lane C',
              yardNumber: '77',
              saleName: 'Big Sale',
            }),
        },
        'Select calendar sale',
      ),
    );
  },
}));

jest.mock('./sale-list-browser', () => ({
  SaleListBrowser: (props: Record<string, unknown>) => {
    const React = jest.requireActual<typeof import('react')>('react');

    return React.createElement(
      'div',
      { 'data-testid': 'sale-list-browser' },
      `${String(props.viewListUrl)}|${String(props.laneName)}|${String(props.yardNumber)}`,
      React.createElement(
        'button',
        { type: 'button', onClick: props.onBack as () => void },
        'Back to lanes',
      ),
    );
  },
}));

const makeRow = (overrides: Partial<LiveLaneRow> = {}): LiveLaneRow => ({
  lotNumber: '111',
  vehicleId: null,
  label: '',
  location: null,
  auctionDate: null,
  imageUrl: null,
  sourceUrl: null,
  viewListUrl: 'https://www.copart.com/saleList?auctionId=1',
  currentBid: null,
  myMaxBid: null,
  invoiceAmount: null,
  bidStatus: null,
  paymentStatus: null,
  status: null,
  year: null,
  make: null,
  model: null,
  damage: null,
  titleCode: null,
  saleTitle: null,
  sellerName: null,
  sellerHighlights: [],
  estimatedValue: null,
  localStatus: null,
  latestTrackedBid: null,
  yardNumber: null,
  laneName: null,
  ...overrides,
});

const makeFeed = (overrides: Partial<CopartLiveFeed> = {}): CopartLiveFeed => ({
  accountId: 'acct-1',
  dealerId: 'dealer-1',
  lastRunStatus: 'success',
  checkedAt: '2024-05-01T10:30:00.000Z',
  loginMode: 'cached',
  extractedData: null,
  dashboardCounters: [],
  liveNowRows: [],
  lanes: [
    {
      key: 'my-bids',
      label: 'My Bids',
      rowCount: 1,
      emptyMessage: null,
      rows: [makeRow({ lotNumber: '222' })],
    },
    {
      key: 'todays-auctions',
      label: "Today's Auctions",
      rowCount: 2,
      emptyMessage: null,
      rows: [
        makeRow({
          lotNumber: '111',
          vehicleId: 'veh-1',
          year: 2020,
          make: 'Toyota',
          model: 'Camry',
          saleTitle: 'Wednesday Sale',
          location: 'CA - Los Angeles',
          laneName: 'Lane A',
          auctionDate: '2024-05-01T15:04:05.000Z',
          currentBid: 4200,
          localStatus: 'won_pending_payment',
        }),
        makeRow({
          lotNumber: '333',
          estimatedValue: 9000,
          status: 'live',
          location: 'TX - Dallas',
          viewListUrl: null,
        }),
      ],
    },
    {
      key: 'lots-won',
      label: 'Lots Won',
      rowCount: 0,
      emptyMessage: 'Nothing won yet.',
      rows: [],
    },
  ],
  ...overrides,
});

const renderPage = () => render(<LiveBiddingPage />);

beforeEach(() => {
  mockUseGet.mockReset();
  mockPost.mockReset();
  mockBidSuccess.mockReset();
  mockShowToast.mockReset();
  mockShowPendingToast.mockReset();
  mockDismissPending.mockReset();
  mockDesktopBridge = undefined;
  mockFeedState = { data: null, loading: false, error: null };
  mockUseGet.mockImplementation(() => mockFeedState);
  mockPost.mockResolvedValue({});
  mockShowPendingToast.mockReturnValue(mockDismissPending);
});

afterEach(() => {
  delete (window as Window & { jxbiddingDesktop?: unknown }).jxbiddingDesktop;
});

describe('LiveBiddingPage', () => {
  it('requests the live feed and shows the loading card', () => {
    mockFeedState = { data: null, loading: true, error: null };

    renderPage();

    expect(mockUseGet).toHaveBeenCalledWith('/auction-accounts/copart-live', [0]);
    expect(screen.getByText('Loading Copart live lanes...')).toBeInTheDocument();
    expect(screen.getByText('Sync status unavailable')).toBeInTheDocument();
  });

  it('shows the API fallback when the feed fails', () => {
    mockFeedState = { data: null, loading: false, error: 'Copart session expired' };

    renderPage();

    expect(screen.getByText('Unable to load Copart live lane')).toBeInTheDocument();
    expect(screen.getByText('Copart session expired')).toBeInTheDocument();
  });

  it('shows the empty state when no lanes are returned', () => {
    mockFeedState = { data: makeFeed({ lanes: [] }), loading: false, error: null };

    renderPage();

    expect(screen.getByText('No live lane snapshot yet')).toBeInTheDocument();
  });

  it('sorts lanes, renders rows, and opens the sale list', () => {
    mockFeedState = { data: makeFeed(), loading: false, error: null };

    renderPage();

    const laneHeadings = screen.getAllByRole('heading', { level: 2 });
    expect(laneHeadings.map((heading) => heading.textContent)).toEqual([
      "Today's Auctions",
      'My Bids',
      'Lots Won',
    ]);

    expect(screen.getByText('2 auctions')).toBeInTheDocument();
    expect(screen.getByText('1 auction')).toBeInTheDocument();
    expect(screen.getByText('0 auctions')).toBeInTheDocument();
    expect(screen.getByText('Nothing won yet.')).toBeInTheDocument();

    expect(screen.getByText('2020 Toyota Camry')).toBeInTheDocument();
    expect(screen.getByText('Wednesday Sale | CA - Los Angeles | Lane A')).toBeInTheDocument();
    expect(screen.getByText('$4,200')).toBeInTheDocument();
    expect(screen.getByText('Won Pending Payment')).toBeInTheDocument();
    expect(screen.getByText('Lot 333')).toBeInTheDocument();
    expect(screen.getByText('TX - Dallas')).toBeInTheDocument();
    expect(screen.getByText('$9,000')).toBeInTheDocument();
    expect(screen.getByText('Live')).toBeInTheDocument();
    expect(screen.getAllByText('TBD')).toHaveLength(2);
    expect(screen.getByText('Pending')).toBeInTheDocument();
    expect(screen.getByText('View lots')).toBeInTheDocument();

    fireEvent.click(screen.getByText('2020 Toyota Camry'));

    expect(screen.getByTestId('sale-list-browser')).toHaveTextContent(
      'https://www.copart.com/saleList?auctionId=1|Lane A|null',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Back to lanes' }));

    expect(screen.queryByTestId('sale-list-browser')).not.toBeInTheDocument();
  });

  it('warns when a row has no published sale list', () => {
    mockFeedState = { data: makeFeed(), loading: false, error: null };

    renderPage();

    fireEvent.click(screen.getByText('TX - Dallas'));

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Auction list unavailable',
      description: 'This auction has not published a vehicle list yet. Refresh and try again.',
      variant: 'info',
    });
  });

  it('switches to the auction calendar and opens a calendar sale list', () => {
    mockFeedState = { data: makeFeed(), loading: false, error: null };

    renderPage();

    fireEvent.click(screen.getByRole('tab', { name: /Auction Calendar/ }));

    expect(screen.getByTestId('auction-calendar')).toHaveTextContent('calendar for acct-1');

    fireEvent.click(screen.getByText('Select calendar sale'));

    expect(screen.getByTestId('sale-list-browser')).toHaveTextContent(
      'https://www.copart.com/cal|Lane C|77',
    );
  });

  it('refreshes the feed through the Copart session endpoint', async () => {
    mockFeedState = { data: makeFeed(), loading: false, error: null };

    renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/auction-accounts/acct-1/copart-session', {}),
    );
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Live auctions refreshed',
        description: 'Latest Copart lane snapshot loaded successfully.',
        variant: 'success',
      }),
    );
    expect(mockShowPendingToast).toHaveBeenCalledWith(
      'Refreshing Live Auctions',
      'Running Copart sync and loading the latest lanes...',
    );
    expect(mockDismissPending).toHaveBeenCalled();
    expect(mockUseGet).toHaveBeenLastCalledWith('/auction-accounts/copart-live', [1]);
  });

  it('reports a refresh failure with the API message', async () => {
    mockFeedState = { data: makeFeed(), loading: false, error: null };
    mockPost.mockRejectedValue({
      response: { data: { message: 'Copart login failed' } },
      message: 'Request failed',
    });

    renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Refresh failed',
        description: 'Copart login failed',
        variant: 'error',
      }),
    );
    expect(mockDismissPending).toHaveBeenCalled();
  });

  it('reports a refresh failure with a plain error message', async () => {
    mockFeedState = { data: makeFeed(), loading: false, error: null };
    mockPost.mockRejectedValue(new Error('Network down'));

    renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Refresh failed',
        description: 'Network down',
        variant: 'error',
      }),
    );
  });

  it('blocks refresh when the account is not loaded', () => {
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(mockPost).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Copart account not ready',
      description: 'Unable to run refresh because the account is not loaded yet.',
      variant: 'error',
    });
  });

  it('requires the desktop app to join live auctions', () => {
    mockFeedState = { data: makeFeed(), loading: false, error: null };

    renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Join Live Auctions' }));

    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Desktop app required',
      description: 'Open Copart is available in the JX Bidding desktop app.',
      variant: 'info',
    });
  });

  it('opens an authenticated Copart window through the desktop bridge', async () => {
    const openAuctionWindow = jest.fn().mockResolvedValue({ opened: true });
    mockDesktopBridge = { openAuctionWindow };
    (window as Window & { jxbiddingDesktop?: unknown }).jxbiddingDesktop = mockDesktopBridge;
    mockFeedState = { data: makeFeed(), loading: false, error: null };
    mockPost.mockResolvedValue({
      accountId: 'acct-1',
      cookieHeader: 'a=b',
      cookies: [{ name: 'a', value: 'b' }],
    });

    renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Join Live Auctions' }));

    await waitFor(() =>
      expect(openAuctionWindow).toHaveBeenCalledWith(
        'https://www.copart.com/auctionDashboard',
        'a=b',
        { focusAuctionLayout: true, cookies: [{ name: 'a', value: 'b' }] },
      ),
    );
    expect(mockPost).toHaveBeenCalledWith('/auction-accounts/copart-live/webview-session', {
      accountId: 'acct-1',
      targetUrl: 'https://www.copart.com/auctionDashboard',
    });
  });

  it('reports when the desktop bridge cannot open the window', async () => {
    mockDesktopBridge = { openAuctionWindow: jest.fn().mockResolvedValue({ opened: false }) };
    (window as Window & { jxbiddingDesktop?: unknown }).jxbiddingDesktop = mockDesktopBridge;
    mockFeedState = { data: makeFeed(), loading: false, error: null };

    renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Join Live Auctions' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Unable to open Copart',
        description: 'Unable to open the authenticated Copart window.',
        variant: 'error',
      }),
    );
  });

  it('records a bid confirmed in the desktop window', async () => {
    let bidListener:
      | ((bid: { lotNumber: string; amount: number; currentUrl?: string }) => void)
      | undefined;
    const unsubscribe = jest.fn();
    mockDesktopBridge = {
      onAuctionBidConfirmed: (
        callback: (bid: { lotNumber: string; amount: number; currentUrl?: string }) => void,
      ) => {
        bidListener = callback;
        return unsubscribe;
      },
    };
    (window as Window & { jxbiddingDesktop?: unknown }).jxbiddingDesktop = mockDesktopBridge;
    mockFeedState = { data: makeFeed(), loading: false, error: null };
    mockPost.mockResolvedValue({ message: 'Bid saved' });

    const { unmount } = renderPage();

    act(() => {
      bidListener?.({ lotNumber: '111', amount: 5000, currentUrl: 'https://copart/lot/111' });
    });

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/auction-accounts/copart-live/bid-success', {
        accountId: 'acct-1',
        vehicleId: 'veh-1',
        lotNumber: '111',
        amount: 5000,
        targetUrl: 'https://copart/lot/111',
      }),
    );
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Bid recorded',
        description: 'Bid saved',
        variant: 'success',
      }),
    );

    unmount();
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('ignores duplicate desktop bid confirmations', async () => {
    let bidListener:
      | ((bid: { lotNumber: string; amount: number; currentUrl?: string }) => void)
      | undefined;
    mockDesktopBridge = {
      onAuctionBidConfirmed: (callback: typeof bidListener) => {
        bidListener = callback;
        return jest.fn();
      },
    };
    (window as Window & { jxbiddingDesktop?: unknown }).jxbiddingDesktop = mockDesktopBridge;
    mockFeedState = { data: makeFeed(), loading: false, error: null };
    mockPost.mockImplementation((url: string) =>
      url.includes('prewarm') ? Promise.resolve({}) : new Promise(() => {}),
    );

    renderPage();

    act(() => {
      bidListener?.({ lotNumber: '111', amount: 5000 });
      bidListener?.({ lotNumber: '111', amount: 5000 });
    });

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(2));
    expect(mockPost).toHaveBeenLastCalledWith('/auction-accounts/copart-live/bid-success', {
      accountId: 'acct-1',
      vehicleId: 'veh-1',
      lotNumber: '111',
      amount: 5000,
    });
  });

  it('allows a retry when bid reconciliation fails', async () => {
    let bidListener:
      | ((bid: { lotNumber: string; amount: number; currentUrl?: string }) => void)
      | undefined;
    mockDesktopBridge = {
      onAuctionBidConfirmed: (callback: typeof bidListener) => {
        bidListener = callback;
        return jest.fn();
      },
    };
    (window as Window & { jxbiddingDesktop?: unknown }).jxbiddingDesktop = mockDesktopBridge;
    mockFeedState = { data: makeFeed(), loading: false, error: null };
    mockPost.mockImplementation((url: string) => {
      if (url.includes('prewarm')) {
        return Promise.resolve({});
      }

      return url.includes('bid-success') ? mockBidSuccess() : Promise.resolve({});
    });
    mockBidSuccess.mockRejectedValueOnce(new Error('Backend offline')).mockResolvedValue({});

    renderPage();

    act(() => {
      bidListener?.({ lotNumber: '222', amount: 700 });
    });

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Bid reconciliation failed',
        description: 'Backend offline',
        variant: 'error',
      }),
    );

    act(() => {
      bidListener?.({ lotNumber: '222', amount: 700 });
    });

    await waitFor(() => expect(mockBidSuccess).toHaveBeenCalledTimes(2));
  });

  it('prewarms the Copart webview session while the account is loaded', async () => {
    jest.useFakeTimers();

    try {
      mockFeedState = { data: makeFeed(), loading: false, error: null };

      const { unmount } = renderPage();

      await act(async () => {
        await Promise.resolve();
      });

      expect(mockPost).toHaveBeenCalledWith(
        '/auction-accounts/copart-live/webview-session/prewarm',
        { accountId: 'acct-1' },
      );

      await act(async () => {
        jest.advanceTimersByTime(4 * 60 * 1000);
        await Promise.resolve();
      });

      expect(mockPost).toHaveBeenCalledTimes(2);

      unmount();

      await act(async () => {
        jest.advanceTimersByTime(4 * 60 * 1000);
        await Promise.resolve();
      });

      expect(mockPost).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
