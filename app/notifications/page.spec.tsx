import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import NotificationsPage from './page';

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  data?: Record<string, unknown> | null;
};

const mockUseGet = jest.fn();
const mockPatch = jest.fn();

let mockQueryState: {
  data: { data: NotificationItem[]; total: number; limit: number; offset: number } | null;
  loading: boolean;
  error: string | null;
};

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string) => mockUseGet(url),
}));

jest.mock('@/lib/api', () => ({
  patch: (...args: unknown[]) => mockPatch(...args),
}));

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

const notifications: NotificationItem[] = [
  {
    id: 'n-1',
    type: 'bid_outbid',
    title: 'Outbid on lot 555',
    body: 'Another bidder placed a higher bid.',
    createdAt: '2026-03-01T10:00:00.000Z',
    readAt: null,
    data: { route: '/lot/[id]', id: 'veh-1' },
  },
  {
    id: 'n-2',
    type: 'invoice_due',
    title: 'Invoice INV-1 is due',
    body: 'Payment is due in three days.',
    createdAt: '2026-03-02T10:00:00.000Z',
    readAt: '2026-03-02T12:00:00.000Z',
    data: { route: '/invoices/[id]', id: 'inv-1' },
  },
  {
    id: 'n-3',
    type: 'bid_won',
    title: 'You won lot 777',
    body: 'Complete checkout to finish the purchase.',
    createdAt: '2026-03-03T10:00:00.000Z',
    readAt: null,
    data: { route: '/bids' },
  },
  {
    id: 'n-4',
    type: 'system_alert',
    title: 'Scheduled maintenance',
    body: 'The platform will be briefly unavailable.',
    createdAt: '2026-03-04T10:00:00.000Z',
    readAt: '2026-03-04T11:00:00.000Z',
    data: null,
  },
];

const summaryValue = (label: string) => {
  // Restrict to paragraphs: badges reuse the same words ("Unread", "Read").
  const labelElement = screen.getAllByText(label, { selector: 'p' })[0];
  return labelElement.parentElement?.querySelectorAll('p')[1].textContent;
};

// The summary cards also use "Unread" as a label, so scope badge counts to spans.
const badges = (label: 'Read' | 'Unread') =>
  screen.getAllByText(label).filter((element) => element.tagName === 'SPAN');

beforeEach(() => {
  mockUseGet.mockReset();
  mockPatch.mockReset();

  mockQueryState = {
    data: { data: notifications, total: 40, limit: 25, offset: 0 },
    loading: false,
    error: null,
  };

  mockUseGet.mockImplementation(() => mockQueryState);
});

describe('NotificationsPage', () => {
  it('renders the grouped notification feed', () => {
    render(<NotificationsPage />);

    expect(screen.getByRole('heading', { name: 'Notifications' })).toBeInTheDocument();
    expect(mockUseGet).toHaveBeenCalledWith('/notifications?limit=25&offset=0');

    expect(summaryValue('Loaded')).toBe('40');
    expect(summaryValue('Unread')).toBe('2');
    expect(summaryValue('Mode')).toBe('All');

    expect(screen.getByText('Needs Action (2)')).toBeInTheDocument();
    expect(screen.getByText('Updates')).toBeInTheDocument();

    expect(screen.getByText('Outbid on lot 555')).toBeInTheDocument();
    expect(screen.getByText('Invoice INV-1 is due')).toBeInTheDocument();
    expect(screen.getByText('You won lot 777')).toBeInTheDocument();
    expect(screen.getByText('Scheduled maintenance')).toBeInTheDocument();

    expect(badges('Unread')).toHaveLength(2);
    expect(badges('Read')).toHaveLength(2);
    expect(screen.getAllByText('Mark Read')).toHaveLength(2);
    expect(screen.getByText('bid outbid')).toBeInTheDocument();
    expect(screen.getByText(formatDateTime('2026-03-01T10:00:00.000Z'))).toBeInTheDocument();
  });

  it('resolves the Open link for each notification', () => {
    render(<NotificationsPage />);

    const links = screen.getAllByRole('link', { name: /Open/ });

    expect(links).toHaveLength(4);
    expect(links[0]).toHaveAttribute('href', '/vehicles/veh-1');
    expect(links[1]).toHaveAttribute('href', '/invoices/inv-1');
    expect(links[2]).toHaveAttribute('href', '/bids');
    expect(links[3]).toHaveAttribute('href', '/notifications');
  });

  it('keeps unknown or non-absolute routes on the notifications page', () => {
    mockQueryState = {
      data: {
        data: [
          { ...notifications[0], id: 'n-a', data: { route: 'relative/path' } },
          { ...notifications[0], id: 'n-b', data: { route: '/dealers/[id]' } },
          { ...notifications[0], id: 'n-c', data: { route: '/dealers/[id]', id: 'd-9' } },
        ],
        total: 3,
        limit: 25,
        offset: 0,
      },
      loading: false,
      error: null,
    };
    render(<NotificationsPage />);

    const links = screen.getAllByRole('link', { name: /Open/ });

    expect(links[0]).toHaveAttribute('href', '/notifications');
    expect(links[1]).toHaveAttribute('href', '/dealers/[id]');
    expect(links[2]).toHaveAttribute('href', '/dealers/d-9');
  });

  it('requests unread only notifications and reflects the mode', () => {
    render(<NotificationsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Unread Only' }));

    expect(mockUseGet).toHaveBeenLastCalledWith('/notifications?limit=25&offset=0&unreadOnly=true');
    expect(screen.getByRole('button', { name: 'Show All' })).toBeInTheDocument();
    expect(summaryValue('Mode')).toBe('Unread');
  });

  it('filters down to actionable notifications', () => {
    render(<NotificationsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Actionable Only' }));

    expect(screen.getByText('Needs Action (2)')).toBeInTheDocument();
    expect(screen.getByText('Outbid on lot 555')).toBeInTheDocument();
    expect(screen.queryByText('You won lot 777')).not.toBeInTheDocument();
    expect(screen.queryByText('Updates')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show All' })).toBeInTheDocument();
  });

  it('marks a single notification as read', async () => {
    let resolvePatch: (value: NotificationItem) => void = () => {};
    mockPatch.mockReturnValue(
      new Promise<NotificationItem>((resolve) => {
        resolvePatch = resolve;
      }),
    );

    render(<NotificationsPage />);

    fireEvent.click(screen.getAllByRole('button', { name: /Mark Read/ })[0]);

    expect(mockPatch).toHaveBeenCalledWith('/notifications/n-1/read', {});
    expect(screen.getByRole('button', { name: /Saving/ })).toBeDisabled();

    await act(async () => {
      resolvePatch({ ...notifications[0], readAt: '2026-03-05T10:00:00.000Z' });
    });

    await waitFor(() => expect(badges('Read')).toHaveLength(3));
    expect(badges('Unread')).toHaveLength(1);
    expect(summaryValue('Unread')).toBe('1');
    expect(screen.getAllByRole('button', { name: /Mark Read/ })).toHaveLength(1);
  });

  it('shows the error message when marking one notification fails', async () => {
    mockPatch.mockRejectedValue(new Error('Notification not found'));
    render(<NotificationsPage />);

    fireEvent.click(screen.getAllByRole('button', { name: /Mark Read/ })[0]);

    expect(await screen.findByText('Notification not found')).toBeInTheDocument();
    expect(badges('Unread')).toHaveLength(2);
  });

  it('falls back to a generic message for non-Error failures', async () => {
    mockPatch.mockRejectedValue('boom');
    render(<NotificationsPage />);

    fireEvent.click(screen.getAllByRole('button', { name: /Mark Read/ })[0]);

    expect(await screen.findByText('Unable to mark notification as read.')).toBeInTheDocument();
  });

  it('marks every notification as read', async () => {
    mockPatch.mockResolvedValue({ updated: 2 });
    render(<NotificationsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Mark All Read' }));

    await waitFor(() => expect(badges('Read')).toHaveLength(4));
    expect(mockPatch).toHaveBeenCalledWith('/notifications/read-all', {});
    expect(badges('Unread')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Mark All Read' })).toBeDisabled();
  });

  it('disables Mark All Read when nothing is unread', () => {
    mockQueryState = {
      data: {
        data: notifications.map((item) => ({ ...item, readAt: '2026-03-05T10:00:00.000Z' })),
        total: 4,
        limit: 25,
        offset: 0,
      },
      loading: false,
      error: null,
    };
    render(<NotificationsPage />);

    expect(screen.getByRole('button', { name: 'Mark All Read' })).toBeDisabled();
    expect(summaryValue('Unread')).toBe('0');
  });

  it('reports a failure when marking all as read fails', async () => {
    mockPatch.mockRejectedValue(new Error('Read all failed'));
    render(<NotificationsPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Mark All Read' }));

    expect(await screen.findByText('Read all failed')).toBeInTheDocument();
    expect(badges('Unread')).toHaveLength(2);
  });

  it('renders the empty state', () => {
    mockQueryState = {
      data: { data: [], total: 0, limit: 25, offset: 0 },
      loading: false,
      error: null,
    };
    render(<NotificationsPage />);

    expect(screen.getByText('No notifications right now')).toBeInTheDocument();
    expect(screen.queryByText('Updates')).not.toBeInTheDocument();
  });

  it('renders the loading skeleton', () => {
    mockQueryState = { data: null, loading: true, error: null };
    const { container } = render(<NotificationsPage />);

    expect(container.querySelector('.animate-pulse')).not.toBeNull();
    expect(screen.queryByText('No notifications right now')).not.toBeInTheDocument();
  });

  it('renders the load error fallback', () => {
    mockQueryState = { data: null, loading: false, error: 'Feed unavailable' };
    render(<NotificationsPage />);

    expect(screen.getByText('Unable to load notifications')).toBeInTheDocument();
    expect(screen.getByText('Feed unavailable')).toBeInTheDocument();
    expect(screen.queryByText('No notifications right now')).not.toBeInTheDocument();
  });
});
