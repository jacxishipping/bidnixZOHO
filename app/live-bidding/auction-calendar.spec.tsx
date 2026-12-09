import { act, fireEvent, render, screen, within } from '@testing-library/react';

import { AuctionCalendar } from './auction-calendar';

type QueryState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  errorInfo?: { status?: number } | null;
};

type Entry = {
  yardNumber: string | null;
  laneName: string | null;
  saleName: string | null;
  saleDate: string | null;
  saleTime: string | null;
  itemCount: string | null;
  location: string | null;
  auctionState: 'live-now' | 'later-today' | 'upcoming' | 'unknown';
  viewListUrl: string | null;
  primaryUrl: string | null;
};

const mockUseGet = jest.fn();
const mockOnSelectSaleList = jest.fn();

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string, deps?: unknown[]) => mockUseGet(url, deps),
}));

const baseEntry: Entry = {
  yardNumber: '42',
  laneName: 'A',
  saleName: 'Sale A',
  saleDate: '2030-01-15',
  saleTime: '10:00 AM',
  itemCount: '120',
  location: 'CA - Los Angeles',
  auctionState: 'upcoming',
  viewListUrl: 'https://www.copart.com/saleList?x=1',
  primaryUrl: 'https://www.copart.com/auction/1',
};

let mockState: QueryState<{
  sourceUrl: string;
  days: Array<{ date: string | null; label: string | null; entries: Entry[] }>;
  totalEntries: number;
  syncedAt: string | null;
}>;

const renderCalendar = () =>
  render(<AuctionCalendar accountId="acct-1" onSelectSaleList={mockOnSelectSaleList} />);

beforeEach(() => {
  mockUseGet.mockReset();
  mockOnSelectSaleList.mockReset();
  mockState = { data: null, loading: false, error: null, errorInfo: null };
  mockUseGet.mockImplementation(() => mockState);
});

describe('AuctionCalendar', () => {
  it('renders the header, summary, and synced label', () => {
    const syncedAt = '2030-01-14T08:30:00.000Z';
    mockState = {
      data: {
        sourceUrl: 'https://www.copart.com/calendar',
        days: [{ date: '2030-01-15T10:00:00.000Z', label: null, entries: [baseEntry] }],
        totalEntries: 1,
        syncedAt,
      },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderCalendar();

    expect(screen.getByRole('heading', { name: 'Auction Calendar' })).toBeInTheDocument();
    expect(screen.getByText('1 auction across 1 day')).toBeInTheDocument();
    expect(
      screen.getByText(
        `Synced ${new Date(syncedAt).toLocaleString([], {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        })}`,
      ),
    ).toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith(
      '/auction-accounts/acct-1/copart-auction-calendar?attempt=0',
      [0, false],
    );
  });

  it('renders day and entry details with status labels', () => {
    mockState = {
      data: {
        sourceUrl: 'https://www.copart.com/calendar',
        days: [
          {
            date: '2030-01-15T10:00:00.000Z',
            label: null,
            entries: [
              { ...baseEntry, auctionState: 'live-now' },
              {
                ...baseEntry,
                saleName: null,
                location: 'TX - Dallas',
                auctionState: 'later-today',
              },
              {
                ...baseEntry,
                saleName: null,
                location: null,
                auctionState: 'unknown',
                yardNumber: null,
                laneName: null,
                saleTime: null,
                itemCount: null,
              },
            ],
          },
        ],
        totalEntries: 3,
        syncedAt: null,
      },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderCalendar();

    expect(screen.getByText('3 auctions across 1 day')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: new Date('2030-01-15T10:00:00.000Z').toLocaleDateString([], {
          weekday: 'long',
          month: 'short',
          day: 'numeric',
        }),
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('3 auctions')).toBeInTheDocument();
    expect(screen.getByText('Live Now')).toBeInTheDocument();
    expect(screen.getByText('Later Today')).toBeInTheDocument();
    expect(screen.getByText('Scheduled')).toBeInTheDocument();
    expect(screen.getAllByText('TX - Dallas')).toHaveLength(2);
    expect(screen.getByText('Copart Auction')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });

  it('falls back to labels for missing or invalid dates', () => {
    mockState = {
      data: {
        sourceUrl: 'https://www.copart.com/calendar',
        days: [
          { date: null, label: null, entries: [baseEntry] },
          { date: 'not-a-date', label: 'Label Day', entries: [baseEntry] },
        ],
        totalEntries: 2,
        syncedAt: null,
      },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderCalendar();

    expect(screen.getByRole('heading', { level: 3, name: 'Unscheduled' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Label Day' })).toBeInTheDocument();
  });

  it('sorts today first and marks it', () => {
    const today = new Date().toISOString();
    mockState = {
      data: {
        sourceUrl: 'https://www.copart.com/calendar',
        days: [
          { date: '2030-01-20T10:00:00.000Z', label: null, entries: [baseEntry] },
          { date: today, label: null, entries: [baseEntry] },
        ],
        totalEntries: 2,
        syncedAt: null,
      },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderCalendar();

    const headings = screen.getAllByRole('heading', { level: 3 });
    expect(headings[0]).toHaveTextContent(
      new Date(today).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }),
    );
    expect(screen.getByText('Today')).toBeInTheDocument();
  });

  it('opens the sale list from a row and supports the keyboard', () => {
    mockState = {
      data: {
        sourceUrl: 'https://www.copart.com/calendar',
        days: [{ date: '2030-01-15T10:00:00.000Z', label: null, entries: [baseEntry] }],
        totalEntries: 1,
        syncedAt: null,
      },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderCalendar();

    const row = screen.getByText('Sale A').closest('tr') as HTMLElement;
    expect(row).toHaveAttribute('tabindex', '0');
    fireEvent.click(row);
    expect(mockOnSelectSaleList).toHaveBeenCalledWith(baseEntry);

    fireEvent.keyDown(row, { key: 'Enter' });
    fireEvent.keyDown(row, { key: ' ' });
    expect(mockOnSelectSaleList).toHaveBeenCalledTimes(3);

    fireEvent.keyDown(row, { key: 'Escape' });
    expect(mockOnSelectSaleList).toHaveBeenCalledTimes(3);
  });

  it('renders the primary link when no sale list is available', () => {
    mockState = {
      data: {
        sourceUrl: 'https://www.copart.com/calendar',
        days: [
          {
            date: '2030-01-15T10:00:00.000Z',
            label: null,
            entries: [{ ...baseEntry, viewListUrl: null }],
          },
        ],
        totalEntries: 1,
        syncedAt: null,
      },
      loading: false,
      error: null,
      errorInfo: null,
    };

    renderCalendar();

    const row = screen.getByText('Sale A').closest('tr') as HTMLElement;
    expect(row).toHaveAttribute('tabindex', '-1');
    expect(within(row).queryByText('View lots')).not.toBeInTheDocument();
    expect(within(row).getByTitle('Open auction on Copart')).toHaveAttribute(
      'href',
      'https://www.copart.com/auction/1',
    );
  });

  it('shows the loading state', () => {
    mockState = { data: null, loading: true, error: null, errorInfo: null };
    renderCalendar();

    expect(
      screen.getByText('Securely extracting the auction calendar from Copart...'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeDisabled();
  });

  it('shows the empty state', () => {
    mockState = {
      data: {
        sourceUrl: 'https://www.copart.com/calendar',
        days: [],
        totalEntries: 0,
        syncedAt: null,
      },
      loading: false,
      error: null,
      errorInfo: null,
    };
    renderCalendar();

    expect(screen.getByText('No calendar entries found')).toBeInTheDocument();
  });

  it('refreshes the calendar with a forced scrape', () => {
    mockState = {
      data: {
        sourceUrl: 'https://www.copart.com/calendar',
        days: [{ date: '2030-01-15T10:00:00.000Z', label: null, entries: [baseEntry] }],
        totalEntries: 1,
        syncedAt: null,
      },
      loading: false,
      error: null,
      errorInfo: null,
    };
    renderCalendar();

    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(mockUseGet).toHaveBeenLastCalledWith(
      '/auction-accounts/acct-1/copart-auction-calendar?refresh=true&attempt=1',
      [1, true],
    );
    expect(screen.getByRole('button', { name: 'Re-scraping...' })).toBeInTheDocument();
  });

  it('shows an extraction error and retries manually', () => {
    mockState = {
      data: null,
      loading: false,
      error: 'Extraction failed',
      errorInfo: { status: 500 },
    };
    renderCalendar();

    expect(screen.getByText('Unable to load auction calendar')).toBeInTheDocument();
    expect(screen.getByText('Extraction failed')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry extraction' }));
    expect(mockUseGet).toHaveBeenLastCalledWith(
      '/auction-accounts/acct-1/copart-auction-calendar?attempt=1',
      [1, false],
    );
  });

  it('automatically retries a temporary outage up to three times', () => {
    jest.useFakeTimers();
    mockState = { data: null, loading: false, error: 'Busy', errorInfo: { status: 503 } };
    const { unmount } = renderCalendar();

    try {
      expect(
        screen.getByText(
          'Copart calendar extraction is temporarily busy. Retrying automatically (0/3).',
        ),
      ).toBeInTheDocument();

      for (const attempt of [1, 2, 3]) {
        act(() => {
          jest.advanceTimersByTime(5000);
        });
        expect(mockUseGet).toHaveBeenLastCalledWith(expect.stringContaining(`attempt=${attempt}`), [
          attempt,
          false,
        ]);
      }

      const callsAfterCap = mockUseGet.mock.calls.length;
      act(() => {
        jest.advanceTimersByTime(5000);
      });
      expect(mockUseGet.mock.calls.length).toBe(callsAfterCap);
    } finally {
      unmount();
      jest.useRealTimers();
    }
  });
});
