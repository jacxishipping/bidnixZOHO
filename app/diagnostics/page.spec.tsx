import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import DiagnosticsPage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

type HealthRelease = {
  version: string;
  gitSha: string | null;
  buildTimestamp: string | null;
};

type HealthRuntime = {
  pid: number;
  uptimeSeconds: number;
  memoryMb: { rss: number; heapUsed: number; heapTotal: number };
};

type Dependency = { status: 'ok' | 'error' | 'not_configured'; latencyMs?: number };

type LiveHealth = {
  status: 'ok';
  service: string;
  environment: string;
  release: HealthRelease;
  runtime: HealthRuntime;
  timestamp: string;
};

type ReadyHealth = Omit<LiveHealth, 'status'> & {
  status: 'ok' | 'degraded';
  dependencies: { redis: Dependency; browserless?: Dependency };
};

type Infrastructure = {
  available: boolean;
  source: 'kubernetes-api' | 'unavailable';
  namespace: string | null;
  generatedAt: string;
  message: string | null;
  summary: {
    nodeCount: number;
    readyNodes: number;
    workloadCount: number;
    healthyWorkloads: number;
    podCount: number;
    runningPods: number;
    totalRestarts: number;
  };
  nodes: Array<{
    name: string;
    ready: boolean;
    status: 'Ready' | 'NotReady';
    roles: string[];
    kubeletVersion: string | null;
    operatingSystem: string | null;
    osImage: string | null;
    internalIp: string | null;
    lastTransitionTime: string | null;
  }>;
  workloads: Array<{
    name: string;
    namespace: string;
    desiredReplicas: number;
    readyReplicas: number;
    availableReplicas: number;
    updatedReplicas: number;
    unavailableReplicas: number;
    strategy: string | null;
    createdAt: string | null;
    status: 'healthy' | 'degraded';
  }>;
  pods: Array<{
    name: string;
    namespace: string;
    phase: string;
    ready: boolean;
    readyContainers: number;
    totalContainers: number;
    restartCount: number;
    nodeName: string | null;
    podIp: string | null;
    startedAt: string | null;
    createdAt: string | null;
    workload: string | null;
  }>;
  logs: Array<{
    workload: string;
    podName: string;
    containerName: string;
    tailLines: number;
    capturedAt: string;
    lines: string;
  }>;
};

type LoginFailureSummary = {
  windowHours: number;
  totalFailedAttempts: number;
  bursts: Array<{
    identifier: string;
    method: 'email' | 'access_code' | 'unknown';
    attemptCount: number;
    lastAttemptAt: string;
    recentIpAddresses: string[];
  }>;
};

const mockUseGet = jest.fn();
const mockShowToast = jest.fn();
const mockWriteText = jest.fn();

let liveState: QueryState<LiveHealth>;
let readyState: QueryState<ReadyHealth>;
let loginState: QueryState<LoginFailureSummary>;
let infrastructureState: QueryState<Infrastructure>;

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

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string) => mockUseGet(url),
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

const liveHealth: LiveHealth = {
  status: 'ok',
  service: 'bidnix-backend',
  environment: 'production',
  release: {
    version: '1.4.2',
    gitSha: 'abc1234',
    buildTimestamp: '2026-01-02T03:04:05.000Z',
  },
  runtime: {
    pid: 4321,
    uptimeSeconds: 3725,
    memoryMb: { rss: 256, heapUsed: 128, heapTotal: 192 },
  },
  timestamp: '2026-01-02T03:05:00.000Z',
};

const readyHealth: ReadyHealth = {
  ...liveHealth,
  status: 'ok',
  dependencies: {
    redis: { status: 'ok', latencyMs: 12 },
    browserless: { status: 'not_configured' },
  },
};

const liveOnlyHealth: LiveHealth = {
  ...liveHealth,
  environment: 'staging',
  release: { version: '1.4.2-live', gitSha: null, buildTimestamp: null },
  runtime: {
    pid: 999,
    uptimeSeconds: 65,
    memoryMb: { rss: 100, heapUsed: 50, heapTotal: 80 },
  },
};

const loginFailureSummary: LoginFailureSummary = {
  windowHours: 24,
  totalFailedAttempts: 17,
  bursts: [
    {
      identifier: 'alice@example.com',
      method: 'email',
      attemptCount: 6,
      lastAttemptAt: '2026-01-02T03:00:00.000Z',
      recentIpAddresses: ['10.0.0.1', '10.0.0.2'],
    },
    {
      identifier: 'code-123',
      method: 'access_code',
      attemptCount: 3,
      lastAttemptAt: '2026-01-02T02:00:00.000Z',
      recentIpAddresses: [],
    },
    {
      identifier: 'unknown-user',
      method: 'unknown',
      attemptCount: 1,
      lastAttemptAt: '2026-01-02T01:00:00.000Z',
      recentIpAddresses: ['10.0.0.9'],
    },
  ],
};

const infrastructureAvailable: Infrastructure = {
  available: true,
  source: 'kubernetes-api',
  namespace: 'bidnix',
  generatedAt: '2026-01-02T03:05:00.000Z',
  message: null,
  summary: {
    nodeCount: 2,
    readyNodes: 2,
    workloadCount: 3,
    healthyWorkloads: 2,
    podCount: 4,
    runningPods: 3,
    totalRestarts: 7,
  },
  nodes: [
    {
      name: 'node-a',
      ready: true,
      status: 'Ready',
      roles: ['control-plane', 'master'],
      kubeletVersion: 'v1.30.0',
      operatingSystem: 'linux',
      osImage: 'Ubuntu 24.04',
      internalIp: '10.0.0.10',
      lastTransitionTime: 'not-a-date',
    },
  ],
  workloads: [
    {
      name: 'bidnix-backend',
      namespace: 'bidnix',
      desiredReplicas: 2,
      readyReplicas: 2,
      availableReplicas: 2,
      updatedReplicas: 2,
      unavailableReplicas: 0,
      strategy: 'RollingUpdate',
      createdAt: null,
      status: 'healthy',
    },
  ],
  pods: [
    {
      name: 'backend-abc',
      namespace: 'bidnix',
      phase: 'Running',
      ready: true,
      readyContainers: 1,
      totalContainers: 1,
      restartCount: 2,
      nodeName: 'node-a',
      podIp: '10.0.1.5',
      startedAt: null,
      createdAt: '2026-01-02T01:00:00.000Z',
      workload: 'bidnix-backend',
    },
  ],
  logs: [
    {
      workload: 'bidnix-backend',
      podName: 'backend-abc',
      containerName: 'backend',
      tailLines: 50,
      capturedAt: '2026-01-02T03:04:00.000Z',
      lines: 'listening on 4000',
    },
  ],
};

const emptyState = <T,>(): QueryState<T> => ({ data: null, loading: false, error: null });

beforeEach(() => {
  liveState = { data: liveHealth, loading: false, error: null };
  readyState = { data: readyHealth, loading: false, error: null };
  loginState = { data: loginFailureSummary, loading: false, error: null };
  infrastructureState = { data: infrastructureAvailable, loading: false, error: null };

  mockUseGet.mockImplementation((url: string) => {
    if (url.startsWith('/health/live')) {
      return liveState;
    }
    if (url.startsWith('/health?')) {
      return readyState;
    }
    if (url.startsWith('/auth/login-failure-bursts')) {
      return loginState;
    }
    if (url.startsWith('/admin-operations/infrastructure')) {
      return infrastructureState;
    }
    return emptyState();
  });

  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: mockWriteText },
    configurable: true,
  });
});

afterEach(() => {
  mockUseGet.mockReset();
  mockShowToast.mockReset();
  mockWriteText.mockReset();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('DiagnosticsPage', () => {
  it('shows a skeleton while the first health checks are pending', () => {
    liveState = { data: null, loading: true, error: null };
    readyState = { data: null, loading: true, error: null };

    render(<DiagnosticsPage />);

    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
  });

  it('shows the API fallback when no health data loads', () => {
    liveState = { data: null, loading: false, error: 'Backend unreachable' };
    readyState = emptyState();

    render(<DiagnosticsPage />);

    expect(screen.getByText('Unable to load diagnostics')).toBeInTheDocument();
    expect(screen.getByText('Backend unreachable')).toBeInTheDocument();
  });

  it('renders the snapshot, release, and runtime details from readiness', () => {
    render(<DiagnosticsPage />);

    expect(screen.getByText(/Status: ok/)).toBeInTheDocument();
    expect(screen.getByText(/Environment: production/)).toBeInTheDocument();
    expect(screen.getByText('production')).toBeInTheDocument();
    expect(screen.getByText('1.4.2')).toBeInTheDocument();
    expect(screen.getByText('abc1234')).toBeInTheDocument();
    expect(screen.getByText('4321')).toBeInTheDocument();
    expect(screen.getByText('1h 2m 5s')).toBeInTheDocument();
    expect(screen.getByText('256 MB')).toBeInTheDocument();
    expect(screen.getByText('128 MB')).toBeInTheDocument();
    expect(screen.getByText('12 ms')).toBeInTheDocument();
  });

  it('falls back to the live health payload when readiness is unavailable', () => {
    liveState = { data: liveOnlyHealth, loading: false, error: null };
    readyState = emptyState();

    render(<DiagnosticsPage />);

    expect(screen.getByText('staging')).toBeInTheDocument();
    expect(screen.getByText('1.4.2-live')).toBeInTheDocument();
    expect(screen.getByText('999')).toBeInTheDocument();
    expect(screen.getByText('1m 5s')).toBeInTheDocument();
    expect(screen.getByText('100 MB')).toBeInTheDocument();
  });

  it('renders defaults when nothing has loaded and no request failed', () => {
    liveState = emptyState();
    readyState = emptyState();
    loginState = emptyState();
    infrastructureState = emptyState();

    render(<DiagnosticsPage />);

    expect(screen.getByText('Unknown')).toBeInTheDocument();
    expect(screen.getByText('backend')).toBeInTheDocument();
    expect(screen.getByText('unknown')).toBeInTheDocument();
    expect(screen.getAllByText('not configured').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Unavailable').length).toBeGreaterThan(0);
  });

  it('renders the browserless dependency as not configured when omitted', () => {
    render(<DiagnosticsPage />);

    const browserlessCard = within(
      screen.getByText('Browserless').closest('.rounded-xl') as HTMLElement,
    );
    const redisCard = within(screen.getByText('Redis').closest('.rounded-xl') as HTMLElement);

    expect(browserlessCard.getByText('not configured')).toBeInTheDocument();
    expect(browserlessCard.getByText('Unavailable')).toBeInTheDocument();
    expect(redisCard.getByText('12 ms')).toBeInTheDocument();
  });

  it('lists every partial diagnostics error', () => {
    liveState = { data: null, loading: false, error: 'Live health unavailable' };
    loginState = { data: null, loading: false, error: 'Bursts unavailable' };
    infrastructureState = { data: null, loading: false, error: 'Cluster unavailable' };

    render(<DiagnosticsPage />);

    expect(screen.getByText('Partial diagnostics data')).toBeInTheDocument();
    expect(screen.getByText('Live health unavailable')).toBeInTheDocument();
    expect(screen.getByText('Bursts unavailable')).toBeInTheDocument();
    expect(screen.getByText('Cluster unavailable')).toBeInTheDocument();
  });

  it('shows the cluster loading state', () => {
    infrastructureState = { data: null, loading: true, error: null };

    render(<DiagnosticsPage />);

    expect(screen.getByText('Loading cluster topology and pod health...')).toBeInTheDocument();
  });

  it('shows the cluster unavailable message from the API', () => {
    infrastructureState = {
      data: {
        ...infrastructureAvailable,
        available: false,
        source: 'unavailable',
        message: 'No cluster access in this environment.',
      },
      loading: false,
      error: null,
    };

    render(<DiagnosticsPage />);

    expect(screen.getByText('No cluster access in this environment.')).toBeInTheDocument();
  });

  it('falls back to a default cluster unavailable message', () => {
    infrastructureState = {
      data: {
        ...infrastructureAvailable,
        available: false,
        source: 'unavailable',
        message: null,
      },
      loading: false,
      error: null,
    };

    render(<DiagnosticsPage />);

    expect(
      screen.getByText('Cluster data is not available from this environment.'),
    ).toBeInTheDocument();
  });

  it('renders cluster summary, nodes, workloads, pods, and logs', () => {
    render(<DiagnosticsPage />);

    expect(screen.getAllByText('2/2').length).toBeGreaterThan(0);
    expect(screen.getByText('2/3')).toBeInTheDocument();
    expect(screen.getByText('3/4')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText('Namespace: bidnix')).toBeInTheDocument();
    expect(screen.getByText('node-a')).toBeInTheDocument();
    expect(screen.getByText('Roles: control-plane, master')).toBeInTheDocument();
    expect(screen.getByText('v1.30.0')).toBeInTheDocument();
    expect(screen.getByText('Ubuntu 24.04')).toBeInTheDocument();
    expect(screen.getByText('not-a-date')).toBeInTheDocument();
    expect(screen.getByText('bidnix • RollingUpdate')).toBeInTheDocument();
    expect(screen.getByText('backend-abc')).toBeInTheDocument();
    expect(screen.getByText('bidnix-backend • node-a')).toBeInTheDocument();
    expect(screen.getByText('listening on 4000')).toBeInTheDocument();
    expect(screen.getByText(/tail 50/)).toBeInTheDocument();
    expect(screen.getByText(/Kubernetes: 2\/2 nodes ready/)).toBeInTheDocument();
  });

  it('shows the empty log state and the per-log fallback', () => {
    infrastructureState = {
      data: {
        ...infrastructureAvailable,
        logs: [
          {
            ...infrastructureAvailable.logs[0],
            lines: '',
          },
        ],
      },
      loading: false,
      error: null,
    };

    render(<DiagnosticsPage />);

    expect(screen.getByText('No log output returned.')).toBeInTheDocument();
  });

  it('shows the empty logs message when no logs are returned', () => {
    infrastructureState = {
      data: { ...infrastructureAvailable, logs: [] },
      loading: false,
      error: null,
    };

    render(<DiagnosticsPage />);

    expect(screen.getByText('No running workload logs are available yet.')).toBeInTheDocument();
  });

  it('shows failed sign-in loading state', () => {
    loginState = { data: null, loading: true, error: null };

    render(<DiagnosticsPage />);

    expect(screen.getByText('Loading failed sign-in activity...')).toBeInTheDocument();
    expect(screen.getByText('Loading...')).toBeInTheDocument();
  });

  it('shows the empty failed sign-in message', () => {
    loginState = {
      data: { windowHours: 24, totalFailedAttempts: 0, bursts: [] },
      loading: false,
      error: null,
    };

    render(<DiagnosticsPage />);

    expect(
      screen.getByText('No failed sign-in bursts detected in the current window.'),
    ).toBeInTheDocument();
  });

  it('renders failed sign-in bursts with severity and IP details', () => {
    render(<DiagnosticsPage />);

    const highVolume = within(
      screen.getByText('alice@example.com').closest('.rounded-lg') as HTMLElement,
    );
    const mediumVolume = within(screen.getByText('code-123').closest('.rounded-lg') as HTMLElement);
    const lowVolume = within(
      screen.getByText('unknown-user').closest('.rounded-lg') as HTMLElement,
    );

    expect(screen.getByText('17')).toBeInTheDocument();
    expect(screen.getByText('Method: access code')).toBeInTheDocument();
    expect(highVolume.getByText('error')).toBeInTheDocument();
    expect(highVolume.getByText('10.0.0.1, 10.0.0.2')).toBeInTheDocument();
    expect(mediumVolume.getByText('degraded')).toBeInTheDocument();
    expect(mediumVolume.getByText('Unavailable')).toBeInTheDocument();
    expect(lowVolume.getByText('not configured')).toBeInTheDocument();
  });

  it('copies the snapshot to the clipboard', async () => {
    mockWriteText.mockResolvedValue(undefined);

    render(<DiagnosticsPage />);

    fireEvent.click(screen.getByRole('button', { name: /Copy snapshot/ }));

    await waitFor(() => expect(mockWriteText).toHaveBeenCalledTimes(1));
    const copied = mockWriteText.mock.calls[0][0] as string;
    expect(copied).toContain('Status: ok');
    expect(copied).toContain('Git SHA: abc1234');
    expect(copied).toContain('Redis: ok (12 ms)');
    expect(copied).toContain('Browserless: not_configured');
    expect(copied).toContain(
      'Kubernetes: 2/2 nodes ready, 2/3 workloads healthy, 3/4 pods running',
    );
    expect(copied).toContain('Failed login attempts (24h): 17');

    expect(await screen.findByText('Copied')).toBeInTheDocument();
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Diagnostics copied', variant: 'success' }),
    );
  });

  it('reports a copy failure', async () => {
    mockWriteText.mockRejectedValue(new Error('clipboard denied'));

    render(<DiagnosticsPage />);

    fireEvent.click(screen.getByRole('button', { name: /Copy snapshot/ }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Copy failed', variant: 'error' }),
      ),
    );
    expect(screen.getByRole('button', { name: /Copy snapshot/ })).toBeInTheDocument();
  });

  it('toggles the auto-refresh interval labels', () => {
    render(<DiagnosticsPage />);

    expect(screen.getByText('Auto-refresh: every 30s')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '15s' }));
    expect(screen.getByText('Auto-refresh: every 15s')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Off' }));
    expect(screen.getByText('Auto-refresh: off')).toBeInTheDocument();
  });

  it('refetches on the auto-refresh interval and stops when turned off', () => {
    jest.useFakeTimers();

    render(<DiagnosticsPage />);
    const initialCalls = mockUseGet.mock.calls.length;

    act(() => {
      jest.advanceTimersByTime(30_000);
    });
    expect(mockUseGet.mock.calls.length).toBeGreaterThan(initialCalls);

    fireEvent.click(screen.getByRole('button', { name: 'Off' }));
    const afterOff = mockUseGet.mock.calls.length;

    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(mockUseGet.mock.calls.length).toBe(afterOff);
  });

  it('refetches with a new refresh token on manual refresh', () => {
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1000);

    render(<DiagnosticsPage />);
    expect(mockUseGet).toHaveBeenCalledWith('/health/live?refresh=1000');

    nowSpy.mockReturnValue(2000);
    fireEvent.click(screen.getByRole('button', { name: /Refresh/ }));

    expect(mockUseGet).toHaveBeenCalledWith('/health/live?refresh=2000');
    expect(mockUseGet).toHaveBeenCalledWith('/health?refresh=2000');
    expect(mockUseGet).toHaveBeenCalledWith('/auth/login-failure-bursts?refresh=2000');
    expect(mockUseGet).toHaveBeenCalledWith('/admin-operations/infrastructure?refresh=2000');
  });
});
