import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import OperationsPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

const SESSION_KEY = 'bidnix:session-id';

const mockReplace = jest.fn();
const mockDelete = jest.fn();
const mockPatch = jest.fn();
const mockPost = jest.fn();
const mockSetUser = jest.fn();
const mockShowToast = jest.fn();
const mockUseGet = jest.fn();

let healthState: QueryState<{
  status: 'ok' | 'degraded';
  timestamp: string;
  dependencies: Record<string, { status: string; latencyMs?: number }>;
}>;
let activityState: QueryState<{ data: Array<Record<string, string | null>> }>;
let postureState: QueryState<Record<string, Record<string, number>>>;
let pressureState: QueryState<{
  configuredPerDealerLimit: number;
  activeLeases: Array<{ dealerId: string; activeSessions: number }>;
  unavailableDealers: Array<{ dealerId: string; retryAfterSeconds: number }>;
}>;
let usersState: QueryState<{ data: Array<Record<string, unknown>> }>;
let sessionsState: QueryState<Array<Record<string, string | null>>>;
let jobsState: QueryState<{ data: Array<Record<string, unknown>> }>;
let accountHealthState: QueryState<{ data: Array<Record<string, unknown>> }>;

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

jest.mock('date-fns', () => ({
  formatDistanceToNow: () => '2 hours ago',
}));

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('@/components/shared/page-skeleton', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    PageSkeleton: () => React.createElement('div', { 'data-testid': 'page-skeleton' }),
  };
});

jest.mock('@/hooks/useDebounce', () => ({
  useDebounce: (value: string) => value,
}));

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string | null) => mockUseGet(url),
}));

jest.mock('@/lib/api', () => ({
  delete: (...args: unknown[]) => mockDelete(...args),
  patch: (...args: unknown[]) => mockPatch(...args),
  post: (...args: unknown[]) => mockPost(...args),
  SESSION_ID_STORAGE_KEY: 'bidnix:session-id',
}));

jest.mock('@/lib/role-access', () => ({
  getDefaultRouteForRole: () => '/dealer-dashboard',
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (selector: (state: { setUser: typeof mockSetUser }) => unknown) =>
    selector({ setUser: mockSetUser }),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

const healthPayload = {
  status: 'ok' as const,
  timestamp: '2026-01-01T00:00:00.000Z',
  dependencies: {
    redis: { status: 'ok', latencyMs: 12 },
    browserless: { status: 'degraded' },
  },
};

const userOne = {
  id: 'u1',
  name: 'Alice Dealer',
  email: 'alice@example.com',
  role: 'dealer',
  emailVerifiedAt: '2025-01-01T00:00:00.000Z',
  status: 'active',
  forcePasswordChangeAt: null,
  createdAt: '2025-01-01T00:00:00.000Z',
  activeSessionCount: 1,
  lastSessionAt: '2025-06-01T00:00:00.000Z',
};

const userTwo = {
  id: 'u2',
  name: 'Bob Broker',
  email: 'bob@example.com',
  role: 'broker',
  emailVerifiedAt: null,
  status: 'suspended',
  forcePasswordChangeAt: null,
  createdAt: '2025-02-01T00:00:00.000Z',
  activeSessionCount: 0,
  lastSessionAt: null,
};

const sessionOne = {
  id: 's1',
  createdAt: '2025-06-01T00:00:00.000Z',
  expiresAt: '2025-07-01T00:00:00.000Z',
  revokedAt: null,
  lastUsedAt: '2025-06-02T00:00:00.000Z',
  ipAddress: '10.0.0.1',
  userAgent: 'jest',
  impersonatedByUserId: 'admin-1',
  supportReason: 'Password reset',
};

const jobOne = {
  queue: 'sync',
  jobId: 'job-1',
  name: 'sync-auction-accounts',
  status: 'failed',
  attemptsMade: 2,
  attemptsConfigured: 5,
  failedReason: 'Browserless timeout',
  processedOn: null,
  finishedOn: Date.parse('2026-01-01T00:00:00.000Z'),
  data: {},
};

const accountOne = {
  id: 'a1',
  dealerId: 'd1',
  dealerName: 'Acme Motors',
  platform: 'copart',
  status: 'active',
  accountEmail: 'acme@copart.example',
  accessGrantCount: 2,
  lastRunStatus: 'failed',
  checkedAt: '2026-01-01T00:00:00.000Z',
  cookieExpiresAt: null,
  loginMode: 'cached',
  accountName: 'acme-account',
  extractedData: '2 vehicles pending',
  healthState: 'failed',
};

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  healthState = { data: healthPayload, loading: false, error: null };
  activityState = {
    data: {
      data: [
        {
          id: 'e1',
          type: 'auth',
          title: 'User signed in',
          body: 'alice@example.com',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    },
    loading: false,
    error: null,
  };
  postureState = {
    data: {
      email: { pending: 3, retrying: 1, exhausted: 2 },
      users: { suspended: 2, archived: 4 },
      mfa: { eligible: 9, enabled: 5 },
    },
    loading: false,
    error: null,
  };
  pressureState = {
    data: {
      configuredPerDealerLimit: 3,
      activeLeases: [
        { dealerId: 'd1', activeSessions: 1 },
        { dealerId: 'd2', activeSessions: 1 },
      ],
      unavailableDealers: [{ dealerId: 'd3', retryAfterSeconds: 30 }],
    },
    loading: false,
    error: null,
  };
  usersState = { data: { data: [userOne, userTwo] }, loading: false, error: null };
  sessionsState = { data: [sessionOne], loading: false, error: null };
  jobsState = { data: { data: [jobOne] }, loading: false, error: null };
  accountHealthState = { data: { data: [accountOne] }, loading: false, error: null };

  mockUseGet.mockImplementation((url: string | null) => {
    if (!url) return { data: null, loading: false, error: null };
    if (url === '/health') return healthState;
    if (url.startsWith('/activity')) return activityState;
    if (url === '/admin-operations/security-posture') return postureState;
    if (url === '/admin-operations/browserless-pressure') return pressureState;
    if (url.startsWith('/users?')) return usersState;
    if (url.startsWith('/auth/admin/users/') && url.endsWith('/sessions')) return sessionsState;
    if (url.startsWith('/admin-operations/jobs/failed')) return jobsState;
    if (url.startsWith('/admin-operations/auction-account-health')) return accountHealthState;
    return { data: null, loading: false, error: null };
  });

  mockPost.mockResolvedValue({});
  mockPatch.mockResolvedValue({});
  mockDelete.mockResolvedValue(undefined);
});

const getCallUrls = () => mockUseGet.mock.calls.map(([url]) => url as string | null);

const lastUrlMatching = (fragment: string) => {
  const urls = getCallUrls().filter((url): url is string => Boolean(url?.includes(fragment)));
  return urls[urls.length - 1];
};

describe('OperationsPage', () => {
  it('renders platform health and dependency status', () => {
    render(<OperationsPage />);

    expect(screen.getByRole('heading', { name: 'Platform Health' })).toBeInTheDocument();
    expect(screen.getByText('Healthy')).toBeInTheDocument();
    expect(screen.getByText('redis')).toBeInTheDocument();
    expect(screen.getByText('12 ms latency')).toBeInTheDocument();
    expect(screen.getByText('browserless')).toBeInTheDocument();
    expect(screen.getByText('degraded')).toBeInTheDocument();
    expect(screen.getByText('Latency unavailable')).toBeInTheDocument();
    expect(screen.getByText('Needs operator attention')).toBeInTheDocument();
    expect(screen.getByText(/Last health sample:/)).toBeInTheDocument();
  });

  it('shows security, delivery, and Browserless posture metrics', () => {
    render(<OperationsPage />);

    expect(screen.getByText('3 pending')).toBeInTheDocument();
    expect(screen.getByText('1 retrying, 2 exhausted')).toBeInTheDocument();
    expect(screen.getByText('2 suspended')).toBeInTheDocument();
    expect(screen.getByText('4 archived')).toBeInTheDocument();
    expect(screen.getByText('5/9')).toBeInTheDocument();
    expect(screen.getByText('2 active dealer leases')).toBeInTheDocument();
    expect(screen.getByText('Limit 3/dealer, 1 cooling down')).toBeInTheDocument();
  });

  it('renders recent activity entries', () => {
    render(<OperationsPage />);

    expect(screen.getByText('User signed in')).toBeInTheDocument();
    expect(screen.getAllByText('alice@example.com').length).toBeGreaterThan(0);
    expect(screen.getAllByText('2 hours ago').length).toBeGreaterThan(0);
  });

  it('shows an empty activity message', () => {
    activityState = { data: { data: [] }, loading: false, error: null };

    render(<OperationsPage />);

    expect(screen.getByText('No activity captured yet.')).toBeInTheDocument();
  });

  it('shows the page skeleton while health is loading', () => {
    healthState = { data: null, loading: true, error: null };

    render(<OperationsPage />);

    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
  });

  it('shows a fallback when service health fails', () => {
    healthState = { data: null, loading: false, error: 'Health check failed' };

    render(<OperationsPage />);

    expect(screen.getByText('Unable to load service health')).toBeInTheDocument();
    expect(screen.getByText('Health check failed')).toBeInTheDocument();
  });

  it('shows a fallback when recent activity fails but health still renders', () => {
    activityState = { data: null, loading: false, error: 'Activity unavailable' };

    render(<OperationsPage />);

    expect(screen.getByText('Unable to load recent activity')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Platform Health' })).toBeInTheDocument();
  });

  it('switches tabs and reveals the matching card', () => {
    render(<OperationsPage />);

    expect(
      screen.getByRole('heading', { name: 'Support Console' }).closest('.hidden'),
    ).not.toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'User Support' }));

    expect(screen.getByRole('tab', { name: 'User Support' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('heading', { name: 'Support Console' }).closest('.hidden')).toBeNull();
    expect(
      screen.getByRole('heading', { name: 'Platform Health' }).closest('.hidden'),
    ).not.toBeNull();
  });

  it('searches users by name or email', () => {
    render(<OperationsPage />);

    expect(lastUrlMatching('/users?')).toBe('/users?limit=12&offset=0');

    fireEvent.change(screen.getByPlaceholderText('Search by user name or email'), {
      target: { value: 'alice' },
    });

    expect(lastUrlMatching('/users?')).toBe('/users?limit=12&offset=0&search=alice');
  });

  it('filters users by role', () => {
    render(<OperationsPage />);

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'broker' } });

    expect(lastUrlMatching('/users?')).toBe('/users?limit=12&offset=0&role=broker');
  });

  it('selects a user and loads their sessions', () => {
    render(<OperationsPage />);

    expect(screen.getAllByText('Alice Dealer')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: /Bob Broker/ }));

    expect(lastUrlMatching('/auth/admin/users/')).toBe('/auth/admin/users/u2/sessions');
    expect(screen.getAllByText('Bob Broker')).toHaveLength(2);
    expect(screen.getByText('Needs verification')).toBeInTheDocument();
  });

  it('starts a support impersonation session', async () => {
    mockPost.mockResolvedValueOnce({
      user: { id: 'u1', role: 'dealer' },
      session: { id: 'session-1' },
    });

    render(<OperationsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Impersonate for support' }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/auth/impersonate/u1', {
        reason: 'Investigating an account issue',
      }),
    );
    expect(localStorage.getItem(SESSION_KEY)).toBe('session-1');
    expect(mockSetUser).toHaveBeenCalledWith({ id: 'u1', role: 'dealer' });
    expect(mockReplace).toHaveBeenCalledWith('/dealer-dashboard');
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Support session started',
        description: 'Now acting as alice@example.com.',
        variant: 'success',
      }),
    );
  });

  it('cannot impersonate an admin', () => {
    usersState = {
      data: { data: [{ ...userOne, role: 'admin' }] },
      loading: false,
      error: null,
    };

    render(<OperationsPage />);

    expect(screen.getByRole('button', { name: 'Admins cannot be impersonated' })).toBeDisabled();
  });

  it('reports an impersonation failure', async () => {
    mockPost.mockRejectedValueOnce(new Error('Impersonation blocked'));

    render(<OperationsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Impersonate for support' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Unable to impersonate user',
        description: 'Impersonation blocked',
        variant: 'error',
      }),
    );
  });

  it('revokes an active session', async () => {
    render(<OperationsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));

    await waitFor(() =>
      expect(mockDelete).toHaveBeenCalledWith('/auth/admin/users/u1/sessions/s1'),
    );
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Session revoked',
      description: 'The selected session was revoked successfully.',
      variant: 'success',
    });
  });

  it('reports a session revoke failure', async () => {
    mockDelete.mockRejectedValueOnce(new Error('Session is locked'));

    render(<OperationsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Unable to revoke session',
        description: 'Session is locked',
        variant: 'error',
      }),
    );
  });

  it('suspends the selected user', async () => {
    render(<OperationsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Suspend' }));

    await waitFor(() => expect(mockPatch).toHaveBeenCalledWith('/users/u1/suspend', {}));
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'User security updated',
      description: 'The user action suspend completed.',
      variant: 'success',
    });
  });

  it('queues a forced password reset', async () => {
    render(<OperationsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Require password reset' }));

    await waitFor(() =>
      expect(mockPatch).toHaveBeenCalledWith('/users/u1/force-password-change', {}),
    );
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'User security updated',
      description: 'Sessions were revoked and reset instructions were queued.',
      variant: 'success',
    });
  });

  it('reports a lifecycle action failure', async () => {
    mockPatch.mockRejectedValueOnce(new Error('Denied'));

    render(<OperationsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Suspend' }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Unable to update user security',
        description: 'Denied',
        variant: 'error',
      }),
    );
  });

  it('filters failed jobs and retries a sync job', async () => {
    render(<OperationsPage />);

    expect(screen.getByText('sync-auction-accounts')).toBeInTheDocument();
    expect(screen.getByText('Job job-1')).toBeInTheDocument();
    expect(screen.getByText('Browserless timeout')).toBeInTheDocument();
    expect(screen.getByText('Attempts 2/5 • Failed 2 hours ago')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sync' }));

    expect(lastUrlMatching('/admin-operations/jobs/failed')).toBe(
      '/admin-operations/jobs/failed?limit=8&offset=0&type=sync',
    );

    fireEvent.click(screen.getByRole('button', { name: /Retry sync/ }));

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/admin-operations/jobs/sync/job-1/retry', {}),
    );
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Sync retry queued',
      description: 'The failed sync job has been re-queued.',
      variant: 'success',
    });
  });

  it('shows an empty failed jobs message', () => {
    jobsState = { data: { data: [] }, loading: false, error: null };

    render(<OperationsPage />);

    expect(screen.getByText('No failed jobs in the current queue window.')).toBeInTheDocument();
  });

  it('renders auction account health details', () => {
    render(<OperationsPage />);

    expect(screen.getByText('Acme Motors')).toBeInTheDocument();
    expect(screen.getByText('acme@copart.example')).toBeInTheDocument();
    expect(screen.getByText('COPART • 2 access grants')).toBeInTheDocument();
    expect(screen.getByText('Login mode: cached')).toBeInTheDocument();
    expect(screen.getByText('Status: active / failed')).toBeInTheDocument();
    expect(screen.getByText('Detected account: acme-account')).toBeInTheDocument();
    expect(screen.getByText('2 vehicles pending')).toBeInTheDocument();
  });

  it('shows an empty auction account health message', () => {
    accountHealthState = { data: { data: [] }, loading: false, error: null };

    render(<OperationsPage />);

    expect(screen.getByText('No auction accounts currently need attention.')).toBeInTheDocument();
  });

  it('links to the common admin surfaces', () => {
    render(<OperationsPage />);

    expect(screen.getByRole('link', { name: 'Open analytics' })).toHaveAttribute(
      'href',
      '/analytics',
    );
    expect(screen.getByRole('link', { name: 'Inspect cluster diagnostics' })).toHaveAttribute(
      'href',
      '/diagnostics',
    );
  });

  it('refetches every surface when refresh is clicked', () => {
    render(<OperationsPage />);
    const healthCallsBefore = getCallUrls().filter((url) => url === '/health').length;

    fireEvent.click(screen.getByRole('button', { name: 'Refresh surfaces' }));

    expect(getCallUrls().filter((url) => url === '/health')).toHaveLength(healthCallsBefore + 1);
  });
});
