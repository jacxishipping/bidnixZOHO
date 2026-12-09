import { EventEmitter } from 'node:events';

import { Logger } from '@nestjs/common';

import { AdminInfrastructureService } from './admin-infrastructure.service';

const mockReadFile = jest.fn();
const mockRequest = jest.fn();

jest.mock('node:fs/promises', () => ({
  readFile: (...args: unknown[]) => mockReadFile(...args),
}));

jest.mock('node:https', () => ({
  request: (...args: unknown[]) => mockRequest(...args),
}));

type Route = { status?: number; body?: string; error?: Error };

const NAMESPACE = 'bidnix';

const json = (items: unknown[]) => JSON.stringify({ items });

describe('AdminInfrastructureService', () => {
  let service: AdminInfrastructureService;
  let routes: (path: string) => Route | undefined;
  let requestedPaths: string[];
  const originalHost = process.env.KUBERNETES_SERVICE_HOST;
  const originalPort = process.env.KUBERNETES_SERVICE_PORT_HTTPS;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    requestedPaths = [];
    service = new AdminInfrastructureService();
    process.env.KUBERNETES_SERVICE_HOST = '10.0.0.1';
    process.env.KUBERNETES_SERVICE_PORT_HTTPS = '6443';

    mockReadFile.mockImplementation(async (path: string) => {
      if (path.endsWith('/token')) return 'service-account-token\n';
      if (path.endsWith('/ca.crt')) return 'CA-CERT';
      if (path.endsWith('/namespace')) return `${NAMESPACE}\n`;
      throw new Error(`unexpected read: ${path}`);
    });

    mockRequest.mockImplementation(
      (options: { path: string }, callback: (response: unknown) => void) => {
        requestedPaths.push(options.path);
        const req = new EventEmitter() as EventEmitter & { end: () => void };
        req.end = () => {
          const route = routes(options.path);
          if (!route) {
            req.emit('error', new Error(`unexpected path: ${options.path}`));
            return;
          }
          if (route.error) {
            req.emit('error', route.error);
            return;
          }

          const response = new EventEmitter() as EventEmitter & {
            statusCode: number;
            setEncoding: jest.Mock;
          };
          response.statusCode = route.status ?? 200;
          response.setEncoding = jest.fn();
          callback(response);
          if (route.body) response.emit('data', route.body);
          response.emit('end');
        };
        return req;
      },
    );
  });

  afterEach(() => {
    if (originalHost === undefined) delete process.env.KUBERNETES_SERVICE_HOST;
    else process.env.KUBERNETES_SERVICE_HOST = originalHost;
    if (originalPort === undefined) delete process.env.KUBERNETES_SERVICE_PORT_HTTPS;
    else process.env.KUBERNETES_SERVICE_PORT_HTTPS = originalPort;
    jest.restoreAllMocks();
  });

  it('reports unavailability outside the cluster', async () => {
    delete process.env.KUBERNETES_SERVICE_HOST;

    const overview = await service.getOverview();

    expect(overview).toMatchObject({
      available: false,
      source: 'unavailable',
      namespace: null,
      message: expect.stringContaining('only available from the in-cluster backend'),
    });
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('reports unavailability when the service account files are missing', async () => {
    mockReadFile.mockRejectedValue(new Error('ENOENT'));

    const overview = await service.getOverview();

    expect(overview.available).toBe(false);
    expect(overview.namespace).toBeNull();
  });

  it('maps nodes, workloads, pods and logs from the Kubernetes API', async () => {
    routes = (path) => {
      if (path === '/api/v1/nodes') {
        return {
          body: json([
            {
              metadata: {
                name: 'worker-b',
                labels: { 'node-role.kubernetes.io/worker': '', 'kubernetes.io/hostname': 'b' },
              },
              status: {
                nodeInfo: {
                  kubeletVersion: 'v1.30.0',
                  operatingSystem: 'linux',
                  osImage: 'Ubuntu',
                },
                addresses: [
                  { type: 'Hostname', address: 'worker-b' },
                  { type: 'InternalIP', address: '10.0.0.2' },
                ],
                conditions: [{ type: 'Ready', status: 'True', lastTransitionTime: '2024-01-01' }],
              },
            },
            {
              metadata: { name: 'control-a' },
              status: { conditions: [{ type: 'Ready', status: 'False' }] },
            },
          ]),
        };
      }
      if (path === `/apis/apps/v1/namespaces/${NAMESPACE}/deployments`) {
        return {
          body: json([
            {
              metadata: { name: 'backend', namespace: NAMESPACE, creationTimestamp: '2024-01-01' },
              spec: { replicas: 2, strategy: { type: 'RollingUpdate' } },
              status: { readyReplicas: 2, availableReplicas: 2, updatedReplicas: 2 },
            },
            {
              metadata: { name: 'frontend', namespace: NAMESPACE },
              spec: { replicas: 3 },
              status: { readyReplicas: 1, availableReplicas: 1, unavailableReplicas: 2 },
            },
          ]),
        };
      }
      if (path === `/api/v1/namespaces/${NAMESPACE}/pods`) {
        return {
          body: json([
            {
              metadata: {
                name: 'backend-2',
                namespace: NAMESPACE,
                labels: { app: 'backend' },
                creationTimestamp: '2024-01-02',
              },
              spec: { nodeName: 'worker-b', containers: [{ name: 'backend' }] },
              status: {
                phase: 'Running',
                podIP: '10.1.0.2',
                startTime: '2024-01-02',
                conditions: [{ type: 'Ready', status: 'True' }],
                containerStatuses: [
                  { name: 'backend', ready: true, restartCount: 2 },
                  { name: 'sidecar', ready: false, restartCount: 1 },
                ],
              },
            },
            {
              metadata: {
                name: 'backend-1',
                namespace: NAMESPACE,
                labels: { app: 'backend' },
                creationTimestamp: '2024-01-01',
              },
              spec: { containers: [{ name: 'backend' }] },
              status: { phase: 'Succeeded', containerStatuses: [] },
            },
            {
              metadata: {
                name: 'frontend-1',
                namespace: NAMESPACE,
                labels: { 'app.kubernetes.io/name': 'frontend' },
                creationTimestamp: '2024-01-03',
              },
              spec: {},
              status: { phase: 'Running', conditions: [{ type: 'Ready', status: 'True' }] },
            },
          ]),
        };
      }
      if (path.includes('/pods/backend-2/log')) {
        return { body: 'backend log line\n' };
      }
      if (path.includes('/pods/frontend-1/log')) {
        return { status: 500, body: 'container not found' };
      }
      return undefined;
    };

    const overview = await service.getOverview();

    expect(overview.available).toBe(true);
    expect(overview.source).toBe('kubernetes-api');
    expect(overview.namespace).toBe(NAMESPACE);
    expect(overview.summary).toEqual({
      nodeCount: 2,
      readyNodes: 1,
      workloadCount: 2,
      healthyWorkloads: 1,
      podCount: 3,
      runningPods: 2,
      totalRestarts: 3,
    });
    expect(overview.nodes.map((node) => node.name)).toEqual(['control-a', 'worker-b']);
    expect(overview.nodes[1]).toMatchObject({
      ready: true,
      status: 'Ready',
      roles: ['worker'],
      internalIp: '10.0.0.2',
      kubeletVersion: 'v1.30.0',
      osImage: 'Ubuntu',
      lastTransitionTime: '2024-01-01',
    });
    expect(overview.nodes[0]).toMatchObject({
      ready: false,
      status: 'NotReady',
      roles: ['worker'],
      kubeletVersion: null,
    });
    expect(overview.workloads.map((workload) => [workload.name, workload.status])).toEqual([
      ['backend', 'healthy'],
      ['frontend', 'degraded'],
    ]);
    expect(overview.pods.map((pod) => pod.name)).toEqual(['backend-1', 'backend-2', 'frontend-1']);
    expect(overview.pods[1]).toMatchObject({
      phase: 'Running',
      ready: true,
      readyContainers: 1,
      totalContainers: 2,
      restartCount: 3,
      nodeName: 'worker-b',
      podIp: '10.1.0.2',
      workload: 'backend',
    });
    expect(overview.logs).toHaveLength(1);
    expect(overview.logs[0]).toMatchObject({
      workload: 'backend',
      podName: 'backend-2',
      containerName: 'backend',
      tailLines: 20,
      lines: 'backend log line\n',
    });
    expect(requestedPaths.some((path) => path.includes('tailLines=20'))).toBe(true);
  });

  it('returns no logs when no matching pods are running', async () => {
    routes = (path) => {
      if (path === '/api/v1/nodes') return { body: json([]) };
      if (path.endsWith('/deployments')) return { body: json([]) };
      if (path.endsWith('/pods')) return { body: json([]) };
      return undefined;
    };

    const overview = await service.getOverview();

    expect(overview.available).toBe(true);
    expect(overview.logs).toEqual([]);
    expect(requestedPaths).toHaveLength(3);
  });

  it('reports unavailability when the API returns an error status', async () => {
    routes = (path) => {
      if (path === '/api/v1/nodes') return { status: 403, body: 'forbidden' };
      return { body: json([]) };
    };

    const overview = await service.getOverview();

    expect(overview).toMatchObject({
      available: false,
      namespace: NAMESPACE,
      message: expect.stringContaining('status 403: forbidden'),
    });
    expect(Logger.prototype.warn).toHaveBeenCalled();
  });

  it('reports unavailability when the API request fails', async () => {
    routes = (path) => {
      if (path === '/api/v1/nodes') return { error: new Error('connect ECONNREFUSED') };
      return { body: json([]) };
    };

    const overview = await service.getOverview();

    expect(overview.message).toContain('connect ECONNREFUSED');
  });

  it('reports unavailability when the API returns invalid JSON', async () => {
    routes = () => ({ body: 'not-json' });

    const overview = await service.getOverview();

    expect(overview.available).toBe(false);
    expect(overview.message).toContain('Unable to query the Kubernetes API');
  });
});
