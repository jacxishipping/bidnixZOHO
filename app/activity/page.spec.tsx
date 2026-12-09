import { fireEvent, render, screen, within } from '@testing-library/react';

import ActivityPage from './page';
import type { PaginatedResponse } from '@/shared/types';

type QueryState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  errorInfo?: { status: number } | null;
};

type ActivityEvent = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  createdAt: string;
  metadata: Record<string, unknown> | null;
  actor: { id: string; name: string; email: string; role: string } | null;
  references: Array<{ id: string; kind: string; label: string }>;
};

const mockUseGet = jest.fn();
let mockSearchParams: URLSearchParams;
let mockActivityState: QueryState<PaginatedResponse<ActivityEvent>>;

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('next/navigation', () => ({
  useSearchParams: () => mockSearchParams,
}));

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string) => mockUseGet(url),
}));

const createdAt = '2026-03-01T10:00:00.000Z';

const events: ActivityEvent[] = [
  {
    id: 'event-1',
    type: 'bid_placed',
    title: 'Bid placed on lot 74029845',
    body: 'A bid of $1,500 was submitted.',
    createdAt,
    metadata: { amount: 1500, tags: ['copart', 'urgent'], nested: { ok: true } },
    actor: { id: 'user-1', name: 'Alice Admin', email: 'alice@example.com', role: 'admin' },
    references: [
      { id: 'ref-1', kind: 'vehicle', label: 'veh-1234' },
      { id: 'ref-2', kind: 'bid', label: 'bid-5678' },
      { id: 'ref-3', kind: 'invoice', label: 'inv-1' },
      { id: 'ref-4', kind: 'payment', label: 'pay-1' },
      { id: 'ref-5', kind: 'customer', label: 'cust-1' },
    ],
  },
  {
    id: 'event-2',
    type: 'watchlist_updated',
    title: 'Watchlist updated',
    body: null,
    createdAt,
    metadata: { lotNumber: '123', platform: 'copart', saleTitle: 'Sale', note: 'kept' },
    actor: null,
    references: [],
  },
  {
    id: 'event-3',
    type: 'login_succeeded',
    title: 'Signed in',
    body: null,
    createdAt,
    metadata: null,
    actor: { id: 'user-2', name: 'Bob Broker', email: '', role: 'broker' },
    references: [],
  },
];

const response = (data: ActivityEvent[], total = data.length): PaginatedResponse<ActivityEvent> =>
  ({ data, total, limit: 15, offset: 0 }) as PaginatedResponse<ActivityEvent>;

const lastUrl = (): string | undefined => {
  const calls = mockUseGet.mock.calls;
  return calls[calls.length - 1]?.[0] as string | undefined;
};

beforeEach(() => {
  mockUseGet.mockReset();
  mockSearchParams = new URLSearchParams();
  mockActivityState = { data: response(events), loading: false, error: null, errorInfo: null };
  mockUseGet.mockImplementation(() => mockActivityState);
});

describe('ActivityPage', () => {
  it('renders the activity timeline', () => {
    render(<ActivityPage />);

    expect(screen.getByRole('heading', { name: 'Activity Timeline' })).toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith('/activity?limit=15&offset=0');

    expect(screen.getByText('Bid placed on lot 74029845')).toBeInTheDocument();
    expect(screen.getByText('A bid of $1,500 was submitted.')).toBeInTheDocument();
    expect(screen.getByText('bid placed')).toBeInTheDocument();
    expect(screen.getByText('Alice Admin (admin)')).toBeInTheDocument();
    expect(screen.getByText('alice@example.com')).toBeInTheDocument();

    // Only the first four references are shown.
    expect(screen.getByText('veh-1234')).toBeInTheDocument();
    expect(screen.getByText('pay-1')).toBeInTheDocument();
    expect(screen.queryByText('cust-1')).not.toBeInTheDocument();

    // Metadata values are formatted and capped at four entries.
    expect(screen.getByText('1500')).toBeInTheDocument();
    expect(screen.getByText('copart, urgent')).toBeInTheDocument();
    expect(screen.getByText('{"ok":true}')).toBeInTheDocument();

    const timestamps = screen.getAllByTitle(new Date(createdAt).toLocaleString());
    expect(timestamps).toHaveLength(events.length);
  });

  it('hides watchlist metadata keys and falls back to System for missing actors', () => {
    render(<ActivityPage />);

    expect(screen.getByText('watchlist updated')).toBeInTheDocument();
    expect(screen.getByText('System')).toBeInTheDocument();
    expect(screen.queryByText('123')).not.toBeInTheDocument();
    expect(screen.queryByText('copart')).not.toBeInTheDocument();
    expect(screen.queryByText('Sale')).not.toBeInTheDocument();
    expect(screen.getByText('kept')).toBeInTheDocument();
  });

  it('renders an event without metadata or email', () => {
    render(<ActivityPage />);

    expect(screen.getByText('Signed in')).toBeInTheDocument();
    expect(screen.getByText('Bob Broker (broker)')).toBeInTheDocument();
    expect(screen.queryByText('bob@example.com')).not.toBeInTheDocument();
  });

  it('filters by auction account from the query string', () => {
    mockSearchParams = new URLSearchParams('auctionAccountId=acct-1');
    render(<ActivityPage />);

    expect(lastUrl()).toBe('/activity?limit=15&offset=0&auctionAccountId=acct-1');
    expect(screen.getByText('Shared account audit filter active')).toBeInTheDocument();
    expect(screen.getByText('Auction account ID: acct-1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Clear filter' })).toHaveAttribute('href', '/activity');
  });

  it('paginates through events', () => {
    mockActivityState = {
      data: response(events, 40),
      loading: false,
      error: null,
      errorInfo: null,
    };
    render(<ActivityPage />);

    expect(screen.getByText('Showing 3 of 40 events')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(lastUrl()).toBe('/activity?limit=15&offset=15');
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));

    expect(lastUrl()).toBe('/activity?limit=15&offset=0');
  });

  it('hides pagination for a single page', () => {
    render(<ActivityPage />);

    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
  });

  it('shows the skeleton while loading', () => {
    mockActivityState = { data: null, loading: true, error: null, errorInfo: null };
    const { container } = render(<ActivityPage />);

    expect(container.querySelector('.animate-pulse')).not.toBeNull();
  });

  it('keeps events visible while refreshing', () => {
    mockActivityState = { data: response(events), loading: true, error: null, errorInfo: null };
    render(<ActivityPage />);

    expect(screen.getByText('Bid placed on lot 74029845')).toBeInTheDocument();
    expect(screen.queryByText('No activity events found.')).not.toBeInTheDocument();
  });

  it('shows the error fallback', () => {
    mockActivityState = {
      data: null,
      loading: false,
      error: 'Server error',
      errorInfo: { status: 500 },
    };
    render(<ActivityPage />);

    expect(screen.getByText('Unable to load activity')).toBeInTheDocument();
    expect(screen.getByText('Server error')).toBeInTheDocument();
  });

  it('shows the empty state', () => {
    mockActivityState = { data: response([], 0), loading: false, error: null, errorInfo: null };
    render(<ActivityPage />);

    expect(screen.getByText('No activity events found.')).toBeInTheDocument();
  });
});
