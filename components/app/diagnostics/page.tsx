'use client';

import { useEffect, useMemo, useState } from 'react';
import { Activity, Check, Copy, RefreshCcw, Server, ShieldAlert } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';

type HealthDependency = {
  status: 'ok' | 'error' | 'not_configured';
  latencyMs?: number;
};

type HealthRelease = {
  version: string;
  gitSha: string | null;
  buildTimestamp: string | null;
};

type HealthRuntime = {
  pid: number;
  uptimeSeconds: number;
  memoryMb: {
    rss: number;
    heapUsed: number;
    heapTotal: number;
  };
};

type LiveHealthResponse = {
  status: 'ok';
  service: string;
  environment: string;
  release: HealthRelease;
  runtime: HealthRuntime;
  timestamp: string;
};

type ReadyHealthResponse = LiveHealthResponse & {
  status: 'ok' | 'degraded';
  dependencies: {
    redis: HealthDependency;
    browserless: HealthDependency;
  };
};

type InfrastructureSummary = {
  nodeCount: number;
  readyNodes: number;
  workloadCount: number;
  healthyWorkloads: number;
  podCount: number;
  runningPods: number;
  totalRestarts: number;
};

type InfrastructureNode = {
  name: string;
  ready: boolean;
  status: 'Ready' | 'NotReady';
  roles: string[];
  kubeletVersion: string | null;
  operatingSystem: string | null;
  osImage: string | null;
  internalIp: string | null;
  lastTransitionTime: string | null;
};

type InfrastructureWorkload = {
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
};

type InfrastructurePod = {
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
};

type InfrastructureLog = {
  workload: string;
  podName: string;
  containerName: string;
  tailLines: number;
  capturedAt: string;
  lines: string;
};

type InfrastructureResponse = {
  available: boolean;
  source: 'kubernetes-api' | 'unavailable';
  namespace: string | null;
  generatedAt: string;
  message: string | null;
  summary: InfrastructureSummary;
  nodes: InfrastructureNode[];
  workloads: InfrastructureWorkload[];
  pods: InfrastructurePod[];
  logs: InfrastructureLog[];
};

type LoginFailureBurst = {
  identifier: string;
  method: 'email' | 'access_code' | 'unknown';
  attemptCount: number;
  lastAttemptAt: string;
  recentIpAddresses: string[];
};

type LoginFailureBurstSummary = {
  windowHours: number;
  totalFailedAttempts: number;
  bursts: LoginFailureBurst[];
};

const formatDateTime = (value: string | null) => {
  if (!value) {
    return 'Unavailable';
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return parsed.toLocaleString();
};

const formatDuration = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m ${remainingSeconds}s`;
  }

  if (minutes > 0) {
    return `${minutes}m ${remainingSeconds}s`;
  }

  return `${remainingSeconds}s`;
};

const toneMap: Record<string, string> = {
  ok: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  healthy: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  ready: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  running: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  degraded: 'border-amber-200 bg-amber-50 text-amber-700',
  error: 'border-red-200 bg-red-50 text-red-700',
  not_ready: 'border-red-200 bg-red-50 text-red-700',
  pending: 'border-amber-200 bg-amber-50 text-amber-700',
  failed: 'border-red-200 bg-red-50 text-red-700',
  succeeded: 'border-slate-200 bg-slate-100 text-slate-700',
  not_configured: 'border-slate-200 bg-slate-100 text-slate-700',
};

const AUTO_REFRESH_OPTIONS = [15, 30] as const;

function StatusPill({ status }: { status: string }) {
  const normalizedStatus = status.toLowerCase().replace(/\s+/g, '_');

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold uppercase tracking-wide ${toneMap[normalizedStatus] ?? toneMap.not_configured}`}
    >
      {status.replace('_', ' ')}
    </span>
  );
}

function MetricRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/70 py-2 last:border-b-0">
      <span className="text-sm text-textSecondary">{label}</span>
      <span className="text-sm font-medium text-textPrimary">{value}</span>
    </div>
  );
}

export default function DiagnosticsPage() {
  const { showToast } = useToast();
  const [refreshToken, setRefreshToken] = useState(() => Date.now());
  const [autoRefreshSeconds, setAutoRefreshSeconds] = useState<number>(30);
  const [copiedSnapshot, setCopiedSnapshot] = useState(false);
  const liveUrl = `/health/live?refresh=${refreshToken}`;
  const readyUrl = `/health/ready?refresh=${refreshToken}`;
  const loginFailureUrl = `/auth/login-failure-bursts?refresh=${refreshToken}`;
  const infrastructureUrl = `/admin-operations/infrastructure?refresh=${refreshToken}`;
  const {
    data: liveHealth,
    loading: liveLoading,
    error: liveError,
  } = useGet<LiveHealthResponse>(liveUrl);
  const {
    data: readyHealth,
    loading: readyLoading,
    error: readyError,
  } = useGet<ReadyHealthResponse>(readyUrl);
  const {
    data: loginFailureSummary,
    loading: loginFailureLoading,
    error: loginFailureError,
  } = useGet<LoginFailureBurstSummary>(loginFailureUrl);
  const {
    data: infrastructure,
    loading: infrastructureLoading,
    error: infrastructureError,
  } = useGet<InfrastructureResponse>(infrastructureUrl);

  const healthError = liveError ?? readyError;
  const partialErrors = [healthError, loginFailureError, infrastructureError].filter(
    (value): value is string => Boolean(value),
  );
  const lastUpdated = useMemo(
    () => readyHealth?.timestamp ?? liveHealth?.timestamp ?? null,
    [liveHealth?.timestamp, readyHealth?.timestamp],
  );
  const isLoading = !liveHealth && !readyHealth && (liveLoading || readyLoading);

  useEffect(() => {
    if (!autoRefreshSeconds) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setRefreshToken(Date.now());
    }, autoRefreshSeconds * 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [autoRefreshSeconds]);

  if (isLoading) {
    return (
      <AppShell>
        <PageSkeleton cards={3} rows={6} />
      </AppShell>
    );
  }

  if (!liveHealth && !readyHealth && healthError) {
    return (
      <AppShell>
        <ApiFallback title="Unable to load diagnostics" message={healthError} />
      </AppShell>
    );
  }

  const release = readyHealth?.release ?? liveHealth?.release;
  const runtime = readyHealth?.runtime ?? liveHealth?.runtime;
  const dependencies = readyHealth?.dependencies;
  const overallStatus = readyHealth?.status ?? liveHealth?.status ?? 'not_configured';
  const diagnosticsSnapshot = [
    `Status: ${overallStatus}`,
    `Environment: ${readyHealth?.environment ?? liveHealth?.environment ?? 'Unknown'}`,
    `Service: ${readyHealth?.service ?? liveHealth?.service ?? 'backend'}`,
    `Version: ${release?.version ?? 'unknown'}`,
    `Git SHA: ${release?.gitSha ?? 'Unavailable'}`,
    `Build timestamp: ${formatDateTime(release?.buildTimestamp ?? null)}`,
    `Last updated: ${formatDateTime(lastUpdated)}`,
    `Redis: ${dependencies?.redis.status ?? 'not_configured'}${dependencies?.redis.latencyMs !== undefined ? ` (${dependencies.redis.latencyMs} ms)` : ''}`,
    `Browserless: ${dependencies?.browserless.status ?? 'not_configured'}${dependencies?.browserless.latencyMs !== undefined ? ` (${dependencies.browserless.latencyMs} ms)` : ''}`,
    `Kubernetes: ${infrastructure?.available ? `${infrastructure.summary.readyNodes}/${infrastructure.summary.nodeCount} nodes ready, ${infrastructure.summary.healthyWorkloads}/${infrastructure.summary.workloadCount} workloads healthy, ${infrastructure.summary.runningPods}/${infrastructure.summary.podCount} pods running` : (infrastructure?.message ?? (infrastructureLoading ? 'Loading infrastructure...' : 'Unavailable'))}`,
    `Failed login attempts (${loginFailureSummary?.windowHours ?? 24}h): ${loginFailureSummary?.totalFailedAttempts ?? 'Unavailable'}`,
  ].join('\n');

  const handleManualRefresh = () => {
    setRefreshToken(Date.now());
  };

  const handleCopySnapshot = async () => {
    try {
      await navigator.clipboard.writeText(diagnosticsSnapshot);
      setCopiedSnapshot(true);
      window.setTimeout(() => setCopiedSnapshot(false), 2000);
      showToast({
        title: 'Diagnostics copied',
        description: 'Release and dependency diagnostics copied to clipboard.',
        variant: 'success',
      });
    } catch {
      showToast({
        title: 'Copy failed',
        description: 'Unable to copy diagnostics snapshot.',
        variant: 'error',
      });
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <PageHeader
          title="Diagnostics"
          description="Lightweight production signals for release identity, runtime health, and dependency status."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-md border border-border bg-background p-1">
                <Button
                  type="button"
                  variant={autoRefreshSeconds === 0 ? 'primary' : 'ghost'}
                  className="h-8 px-3 text-xs"
                  onClick={() => setAutoRefreshSeconds(0)}
                >
                  Off
                </Button>
                {AUTO_REFRESH_OPTIONS.map((seconds) => (
                  <Button
                    key={seconds}
                    type="button"
                    variant={autoRefreshSeconds === seconds ? 'primary' : 'ghost'}
                    className="h-8 px-3 text-xs"
                    onClick={() => setAutoRefreshSeconds(seconds)}
                  >
                    {seconds}s
                  </Button>
                ))}
              </div>
              <Button
                type="button"
                variant="outline"
                className="inline-flex items-center gap-2"
                onClick={handleManualRefresh}
              >
                <RefreshCcw size={16} />
                Refresh
              </Button>
            </div>
          }
        />

        <Card className="space-y-4 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-textPrimary">Diagnostics snapshot</h2>
              <p className="text-sm text-textSecondary">
                Copy the current release and dependency status for incident notes, deploy checks, or
                support handoff.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-textSecondary">
                Auto-refresh: {autoRefreshSeconds ? `every ${autoRefreshSeconds}s` : 'off'}
              </span>
              <Button
                type="button"
                variant="outline"
                className="inline-flex items-center gap-2"
                onClick={() => void handleCopySnapshot()}
              >
                {copiedSnapshot ? <Check size={16} /> : <Copy size={16} />}
                {copiedSnapshot ? 'Copied' : 'Copy snapshot'}
              </Button>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-background px-4 py-3">
            <pre className="overflow-x-auto whitespace-pre-wrap text-xs leading-6 text-textSecondary">
              {diagnosticsSnapshot}
            </pre>
          </div>
        </Card>

        {partialErrors.length > 0 ? (
          <Card className="space-y-2 border-amber-200 bg-amber-50 p-4 text-amber-800">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <ShieldAlert size={16} />
              Partial diagnostics data
            </div>
            <div className="space-y-1 text-sm">
              {partialErrors.map((message) => (
                <p key={message}>{message}</p>
              ))}
            </div>
          </Card>
        ) : null}

        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="space-y-4 p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-textSecondary">Service health</p>
                <h2 className="mt-1 text-lg font-semibold text-textPrimary">Backend readiness</h2>
              </div>
              <Activity className="text-gold" size={18} />
            </div>
            <StatusPill status={overallStatus} />
            <div className="space-y-1 text-sm text-textSecondary">
              <p>
                Environment:{' '}
                <span className="font-medium text-textPrimary">
                  {readyHealth?.environment ?? liveHealth?.environment ?? 'Unknown'}
                </span>
              </p>
              <p>
                Service:{' '}
                <span className="font-medium text-textPrimary">
                  {readyHealth?.service ?? liveHealth?.service ?? 'backend'}
                </span>
              </p>
              <p>
                Last updated:{' '}
                <span className="font-medium text-textPrimary">{formatDateTime(lastUpdated)}</span>
              </p>
            </div>
          </Card>

          <Card className="space-y-4 p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-textSecondary">Release</p>
                <h2 className="mt-1 text-lg font-semibold text-textPrimary">Running build</h2>
              </div>
              <Server className="text-gold" size={18} />
            </div>
            <MetricRow label="Version" value={release?.version ?? 'unknown'} />
            <MetricRow label="Git SHA" value={release?.gitSha ?? 'Unavailable'} />
            <MetricRow
              label="Build timestamp"
              value={formatDateTime(release?.buildTimestamp ?? null)}
            />
          </Card>

          <Card className="space-y-4 p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-textSecondary">Runtime</p>
                <h2 className="mt-1 text-lg font-semibold text-textPrimary">Process snapshot</h2>
              </div>
              <Activity className="text-gold" size={18} />
            </div>
            <MetricRow label="PID" value={runtime ? String(runtime.pid) : 'Unavailable'} />
            <MetricRow
              label="Uptime"
              value={runtime ? formatDuration(runtime.uptimeSeconds) : 'Unavailable'}
            />
            <MetricRow
              label="RSS memory"
              value={runtime ? `${runtime.memoryMb.rss} MB` : 'Unavailable'}
            />
            <MetricRow
              label="Heap used"
              value={runtime ? `${runtime.memoryMb.heapUsed} MB` : 'Unavailable'}
            />
          </Card>
        </div>

        <Card className="space-y-5 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-textPrimary">Cluster visibility</h2>
              <p className="text-sm text-textSecondary">
                Admin-only Kubernetes node, workload, pod, and log data pulled from the in-cluster
                backend service account.
              </p>
            </div>
            <Server className="text-gold" size={18} />
          </div>

          {infrastructureLoading && !infrastructure ? (
            <p className="text-sm text-textSecondary">Loading cluster topology and pod health...</p>
          ) : null}
          {!infrastructureLoading &&
          !infrastructureError &&
          infrastructure &&
          !infrastructure.available ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {infrastructure.message ?? 'Cluster data is not available from this environment.'}
            </div>
          ) : null}

          {infrastructure?.available ? (
            <>
              <div className="grid gap-4 md:grid-cols-4">
                <Card className="space-y-2 border border-border/80 p-4 shadow-none">
                  <p className="text-sm font-medium text-textSecondary">Nodes ready</p>
                  <p className="text-2xl font-semibold text-textPrimary">
                    {infrastructure.summary.readyNodes}/{infrastructure.summary.nodeCount}
                  </p>
                  <StatusPill
                    status={
                      infrastructure.summary.readyNodes === infrastructure.summary.nodeCount
                        ? 'healthy'
                        : 'degraded'
                    }
                  />
                </Card>
                <Card className="space-y-2 border border-border/80 p-4 shadow-none">
                  <p className="text-sm font-medium text-textSecondary">Healthy workloads</p>
                  <p className="text-2xl font-semibold text-textPrimary">
                    {infrastructure.summary.healthyWorkloads}/{infrastructure.summary.workloadCount}
                  </p>
                  <StatusPill
                    status={
                      infrastructure.summary.healthyWorkloads ===
                      infrastructure.summary.workloadCount
                        ? 'healthy'
                        : 'degraded'
                    }
                  />
                </Card>
                <Card className="space-y-2 border border-border/80 p-4 shadow-none">
                  <p className="text-sm font-medium text-textSecondary">Running pods</p>
                  <p className="text-2xl font-semibold text-textPrimary">
                    {infrastructure.summary.runningPods}/{infrastructure.summary.podCount}
                  </p>
                  <StatusPill
                    status={
                      infrastructure.summary.runningPods === infrastructure.summary.podCount
                        ? 'healthy'
                        : 'degraded'
                    }
                  />
                </Card>
                <Card className="space-y-2 border border-border/80 p-4 shadow-none">
                  <p className="text-sm font-medium text-textSecondary">Pod restarts</p>
                  <p className="text-2xl font-semibold text-textPrimary">
                    {infrastructure.summary.totalRestarts}
                  </p>
                  <p className="text-xs text-textSecondary">
                    Namespace: {infrastructure.namespace ?? 'Unavailable'}
                  </p>
                </Card>
              </div>

              <div className="grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
                <Card className="space-y-4 border border-border/80 p-4 shadow-none">
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-textPrimary">Nodes</h3>
                    <p className="text-sm text-textSecondary">
                      Readiness, version, and placement context for each cluster node.
                    </p>
                  </div>

                  <div className="space-y-3">
                    {infrastructure.nodes.map((node) => (
                      <div
                        key={node.name}
                        className="rounded-lg border border-border bg-background px-4 py-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <p className="text-sm font-medium text-textPrimary">{node.name}</p>
                            <p className="text-xs text-textSecondary">
                              Roles: {node.roles.join(', ')}
                            </p>
                          </div>
                          <StatusPill status={node.status} />
                        </div>
                        <div className="mt-3 grid gap-2 text-sm text-textSecondary sm:grid-cols-2">
                          <p>
                            Internal IP:{' '}
                            <span className="font-medium text-textPrimary">
                              {node.internalIp ?? 'Unavailable'}
                            </span>
                          </p>
                          <p>
                            Kubelet:{' '}
                            <span className="font-medium text-textPrimary">
                              {node.kubeletVersion ?? 'Unavailable'}
                            </span>
                          </p>
                          <p>
                            OS:{' '}
                            <span className="font-medium text-textPrimary">
                              {node.osImage ?? node.operatingSystem ?? 'Unavailable'}
                            </span>
                          </p>
                          <p>
                            Last change:{' '}
                            <span className="font-medium text-textPrimary">
                              {formatDateTime(node.lastTransitionTime)}
                            </span>
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>

                <Card className="space-y-4 border border-border/80 p-4 shadow-none">
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-textPrimary">Workloads</h3>
                    <p className="text-sm text-textSecondary">
                      Replica health for deployments currently running in the application namespace.
                    </p>
                  </div>

                  <div className="space-y-3">
                    {infrastructure.workloads.map((workload) => (
                      <div
                        key={workload.name}
                        className="rounded-lg border border-border bg-background px-4 py-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <p className="text-sm font-medium text-textPrimary">{workload.name}</p>
                            <p className="text-xs text-textSecondary">
                              {workload.namespace} • {workload.strategy ?? 'RollingUpdate'}
                            </p>
                          </div>
                          <StatusPill status={workload.status} />
                        </div>
                        <div className="mt-3 grid gap-2 text-sm text-textSecondary sm:grid-cols-2">
                          <p>
                            Ready:{' '}
                            <span className="font-medium text-textPrimary">
                              {workload.readyReplicas}/{workload.desiredReplicas}
                            </span>
                          </p>
                          <p>
                            Available:{' '}
                            <span className="font-medium text-textPrimary">
                              {workload.availableReplicas}
                            </span>
                          </p>
                          <p>
                            Updated:{' '}
                            <span className="font-medium text-textPrimary">
                              {workload.updatedReplicas}
                            </span>
                          </p>
                          <p>
                            Unavailable:{' '}
                            <span className="font-medium text-textPrimary">
                              {workload.unavailableReplicas}
                            </span>
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>

              <Card className="space-y-4 border border-border/80 p-4 shadow-none">
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-textPrimary">Pods</h3>
                  <p className="text-sm text-textSecondary">
                    Per-pod placement, readiness, and restart detail for the active namespace.
                  </p>
                </div>

                <div className="grid gap-3 lg:grid-cols-2">
                  {infrastructure.pods.map((pod) => (
                    <div
                      key={pod.name}
                      className="rounded-lg border border-border bg-background px-4 py-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-sm font-medium text-textPrimary">{pod.name}</p>
                          <p className="text-xs text-textSecondary">
                            {pod.workload ?? 'workload-unlabeled'} •{' '}
                            {pod.nodeName ?? 'node unavailable'}
                          </p>
                        </div>
                        <StatusPill status={pod.ready ? 'ready' : pod.phase} />
                      </div>
                      <div className="mt-3 grid gap-2 text-sm text-textSecondary sm:grid-cols-2">
                        <p>
                          Containers:{' '}
                          <span className="font-medium text-textPrimary">
                            {pod.readyContainers}/{pod.totalContainers}
                          </span>
                        </p>
                        <p>
                          Restarts:{' '}
                          <span className="font-medium text-textPrimary">{pod.restartCount}</span>
                        </p>
                        <p>
                          IP:{' '}
                          <span className="font-medium text-textPrimary">
                            {pod.podIp ?? 'Unavailable'}
                          </span>
                        </p>
                        <p>
                          Started:{' '}
                          <span className="font-medium text-textPrimary">
                            {formatDateTime(pod.startedAt ?? pod.createdAt)}
                          </span>
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="space-y-4 border border-border/80 p-4 shadow-none">
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-textPrimary">Recent logs</h3>
                  <p className="text-sm text-textSecondary">
                    Recent pod log tail from the primary running backend, frontend, and browserless
                    workloads.
                  </p>
                </div>

                {infrastructure.logs.length === 0 ? (
                  <p className="text-sm text-textSecondary">
                    No running workload logs are available yet.
                  </p>
                ) : null}

                <div className="grid gap-4 xl:grid-cols-3">
                  {infrastructure.logs.map((log) => (
                    <div
                      key={`${log.workload}:${log.podName}:${log.containerName}`}
                      className="rounded-lg border border-border bg-background px-4 py-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-sm font-medium text-textPrimary">{log.workload}</p>
                          <StatusPill status="running" />
                        </div>
                        <p className="text-xs text-textSecondary">
                          {log.podName} • {log.containerName}
                        </p>
                        <p className="text-xs text-textSecondary">
                          Captured {formatDateTime(log.capturedAt)} • tail {log.tailLines}
                        </p>
                      </div>
                      <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-md border border-border/80 bg-card px-3 py-3 text-xs leading-5 text-textSecondary">
                        {log.lines || 'No log output returned.'}
                      </pre>
                    </div>
                  ))}
                </div>
              </Card>
            </>
          ) : null}
        </Card>

        <Card className="space-y-5 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-textPrimary">Auth security</h2>
              <p className="text-sm text-textSecondary">
                Top failed sign-in identifiers from the last{' '}
                {loginFailureSummary?.windowHours ?? 24} hours.
              </p>
            </div>
            <ShieldAlert className="text-gold" size={18} />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Card className="space-y-4 border border-border/80 p-4 shadow-none">
              <MetricRow label="Window" value={`${loginFailureSummary?.windowHours ?? 24} hours`} />
              <MetricRow
                label="Failed attempts"
                value={
                  loginFailureSummary
                    ? String(loginFailureSummary.totalFailedAttempts)
                    : loginFailureLoading
                      ? 'Loading...'
                      : 'Unavailable'
                }
              />
              <p className="text-sm text-textSecondary">
                Repeated failures here usually indicate mistyped credentials, expired shared codes,
                or attack noise worth checking before support volume rises.
              </p>
            </Card>

            <Card className="space-y-3 border border-border/80 p-4 shadow-none">
              <h3 className="text-base font-semibold text-textPrimary">Recent bursts</h3>
              {loginFailureLoading && !loginFailureSummary ? (
                <p className="text-sm text-textSecondary">Loading failed sign-in activity...</p>
              ) : null}
              {!loginFailureLoading &&
              !loginFailureError &&
              loginFailureSummary?.bursts.length === 0 ? (
                <p className="text-sm text-textSecondary">
                  No failed sign-in bursts detected in the current window.
                </p>
              ) : null}
              {loginFailureSummary?.bursts.map((burst) => (
                <div
                  key={`${burst.method}:${burst.identifier}`}
                  className="rounded-lg border border-border bg-background px-3 py-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-textPrimary">{burst.identifier}</p>
                      <p className="text-xs text-textSecondary">
                        Method: {burst.method.replace('_', ' ')}
                      </p>
                    </div>
                    <StatusPill
                      status={
                        burst.attemptCount >= 5
                          ? 'error'
                          : burst.attemptCount >= 3
                            ? 'degraded'
                            : 'not_configured'
                      }
                    />
                  </div>
                  <div className="mt-2 space-y-1 text-sm text-textSecondary">
                    <p>
                      Attempts:{' '}
                      <span className="font-medium text-textPrimary">{burst.attemptCount}</span>
                    </p>
                    <p>
                      Last attempt:{' '}
                      <span className="font-medium text-textPrimary">
                        {formatDateTime(burst.lastAttemptAt)}
                      </span>
                    </p>
                    <p>
                      IPs:{' '}
                      <span className="font-medium text-textPrimary">
                        {burst.recentIpAddresses.length > 0
                          ? burst.recentIpAddresses.join(', ')
                          : 'Unavailable'}
                      </span>
                    </p>
                  </div>
                </div>
              ))}
            </Card>
          </div>
        </Card>

        <Card className="space-y-5 p-5">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-textPrimary">Dependencies</h2>
            <p className="text-sm text-textSecondary">
              Operational status for the services the backend depends on during normal runtime.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {[
              { label: 'Redis', dependency: dependencies?.redis },
              { label: 'Browserless', dependency: dependencies?.browserless },
            ].map(({ label, dependency }) => (
              <Card key={label} className="space-y-3 border border-border/80 p-4 shadow-none">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-base font-semibold text-textPrimary">{label}</h3>
                  <StatusPill status={dependency?.status ?? 'not_configured'} />
                </div>
                <div className="space-y-1 text-sm text-textSecondary">
                  <p>
                    Latency:{' '}
                    <span className="font-medium text-textPrimary">
                      {dependency?.latencyMs !== undefined
                        ? `${dependency.latencyMs} ms`
                        : 'Unavailable'}
                    </span>
                  </p>
                </div>
              </Card>
            ))}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
