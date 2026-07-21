import { Injectable, Logger } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { request, type RequestOptions } from 'node:https';

type KubernetesListResponse<T> = {
  items?: T[];
};

type KubernetesNode = {
  metadata?: {
    name?: string;
    labels?: Record<string, string>;
  };
  status?: {
    nodeInfo?: {
      kubeletVersion?: string;
      operatingSystem?: string;
      osImage?: string;
    };
    addresses?: Array<{
      type?: string;
      address?: string;
    }>;
    conditions?: Array<{
      type?: string;
      status?: string;
      lastTransitionTime?: string;
    }>;
  };
};

type KubernetesDeployment = {
  metadata?: {
    name?: string;
    namespace?: string;
    creationTimestamp?: string;
  };
  spec?: {
    replicas?: number;
    strategy?: {
      type?: string;
    };
  };
  status?: {
    readyReplicas?: number;
    availableReplicas?: number;
    updatedReplicas?: number;
    unavailableReplicas?: number;
  };
};

type KubernetesPod = {
  metadata?: {
    name?: string;
    namespace?: string;
    creationTimestamp?: string;
    labels?: Record<string, string>;
  };
  spec?: {
    nodeName?: string;
    containers?: Array<{
      name?: string;
    }>;
  };
  status?: {
    phase?: string;
    podIP?: string;
    startTime?: string;
    conditions?: Array<{
      type?: string;
      status?: string;
    }>;
    containerStatuses?: Array<{
      ready?: boolean;
      restartCount?: number;
      name?: string;
    }>;
  };
};

export type AdminInfrastructureNode = {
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

export type AdminInfrastructureWorkload = {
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

export type AdminInfrastructurePod = {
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

export type AdminInfrastructureLog = {
  workload: string;
  podName: string;
  containerName: string;
  tailLines: number;
  capturedAt: string;
  lines: string;
};

export type AdminInfrastructureOverview = {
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
  nodes: AdminInfrastructureNode[];
  workloads: AdminInfrastructureWorkload[];
  pods: AdminInfrastructurePod[];
  logs: AdminInfrastructureLog[];
};

const SERVICE_ACCOUNT_ROOT = '/var/run/secrets/kubernetes.io/serviceaccount';
const SERVICE_ACCOUNT_CA_PATH = `${SERVICE_ACCOUNT_ROOT}/ca.crt`;
const SERVICE_ACCOUNT_TOKEN_PATH = `${SERVICE_ACCOUNT_ROOT}/token`;
const SERVICE_ACCOUNT_NAMESPACE_PATH = `${SERVICE_ACCOUNT_ROOT}/namespace`;
const LOG_WORKLOADS = ['backend', 'frontend', 'browserless'] as const;
const LOG_TAIL_LINES = 20;

type LogWorkload = (typeof LOG_WORKLOADS)[number];

type LogCandidate = {
  workload: LogWorkload;
  podName: string;
  containerName: string;
  logPath: string;
};

@Injectable()
export class AdminInfrastructureService {
  private readonly logger = new Logger(AdminInfrastructureService.name);

  async getOverview(): Promise<AdminInfrastructureOverview> {
    const generatedAt = new Date().toISOString();
    const connection = await this.getConnection();

    if (!connection) {
      return {
        available: false,
        source: 'unavailable',
        namespace: null,
        generatedAt,
        message: 'Kubernetes API access is only available from the in-cluster backend deployment.',
        summary: {
          nodeCount: 0,
          readyNodes: 0,
          workloadCount: 0,
          healthyWorkloads: 0,
          podCount: 0,
          runningPods: 0,
          totalRestarts: 0,
        },
        nodes: [],
        workloads: [],
        pods: [],
        logs: [],
      };
    }

    try {
      const [nodesResponse, workloadsResponse, podsResponse] = await Promise.all([
        this.getJson<KubernetesListResponse<KubernetesNode>>(connection, '/api/v1/nodes'),
        this.getJson<KubernetesListResponse<KubernetesDeployment>>(
          connection,
          `/apis/apps/v1/namespaces/${connection.namespace}/deployments`,
        ),
        this.getJson<KubernetesListResponse<KubernetesPod>>(
          connection,
          `/api/v1/namespaces/${connection.namespace}/pods`,
        ),
      ]);

      const nodes = (nodesResponse.items ?? []).map((node) => this.mapNode(node));
      const workloads = (workloadsResponse.items ?? []).map((deployment) =>
        this.mapWorkload(deployment),
      );
      const pods = (podsResponse.items ?? [])
        .map((pod) => this.mapPod(pod))
        .sort((left, right) => left.name.localeCompare(right.name));
      const logs = await this.collectLogs(connection, podsResponse.items ?? []);

      return {
        available: true,
        source: 'kubernetes-api',
        namespace: connection.namespace,
        generatedAt,
        message: null,
        summary: {
          nodeCount: nodes.length,
          readyNodes: nodes.filter((node) => node.ready).length,
          workloadCount: workloads.length,
          healthyWorkloads: workloads.filter((workload) => workload.status === 'healthy').length,
          podCount: pods.length,
          runningPods: pods.filter((pod) => pod.phase === 'Running').length,
          totalRestarts: pods.reduce((total, pod) => total + pod.restartCount, 0),
        },
        nodes: nodes.sort((left, right) => left.name.localeCompare(right.name)),
        workloads: workloads.sort((left, right) => left.name.localeCompare(right.name)),
        pods,
        logs,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown Kubernetes API error';
      this.logger.warn(`Unable to load infrastructure overview: ${message}`);

      return {
        available: false,
        source: 'unavailable',
        namespace: connection.namespace,
        generatedAt,
        message: `Unable to query the Kubernetes API: ${message}`,
        summary: {
          nodeCount: 0,
          readyNodes: 0,
          workloadCount: 0,
          healthyWorkloads: 0,
          podCount: 0,
          runningPods: 0,
          totalRestarts: 0,
        },
        nodes: [],
        workloads: [],
        pods: [],
        logs: [],
      };
    }
  }

  private async getConnection() {
    const host = process.env.KUBERNETES_SERVICE_HOST;
    const port = process.env.KUBERNETES_SERVICE_PORT_HTTPS ?? '443';

    if (!host) {
      return null;
    }

    try {
      const [token, ca, namespace] = await Promise.all([
        readFile(SERVICE_ACCOUNT_TOKEN_PATH, 'utf8'),
        readFile(SERVICE_ACCOUNT_CA_PATH, 'utf8'),
        readFile(SERVICE_ACCOUNT_NAMESPACE_PATH, 'utf8'),
      ]);

      return {
        host,
        port: Number(port),
        token: token.trim(),
        ca,
        namespace: namespace.trim(),
      };
    } catch {
      return null;
    }
  }

  private async getJson<T>(
    connection: { host: string; port: number; token: string; ca: string; namespace: string },
    path: string,
  ): Promise<T> {
    const payload = await this.getText(connection, path, 'application/json');
    return JSON.parse(payload) as T;
  }

  private getText(
    connection: { host: string; port: number; token: string; ca: string; namespace: string },
    path: string,
    accept: string,
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      const options: RequestOptions = {
        host: connection.host,
        port: connection.port,
        path,
        method: 'GET',
        ca: connection.ca,
        headers: {
          Accept: accept,
          Authorization: `Bearer ${connection.token}`,
        },
      };

      const req = request(options, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          const statusCode = res.statusCode ?? 500;
          if (statusCode >= 200 && statusCode < 300) {
            resolve(body);
            return;
          }

          reject(new Error(`status ${statusCode}${body ? `: ${body.slice(0, 240)}` : ''}`));
        });
      });

      req.on('error', reject);
      req.end();
    });
  }

  private mapNode(node: KubernetesNode): AdminInfrastructureNode {
    const labels = node.metadata?.labels ?? {};
    const readyCondition = node.status?.conditions?.find((condition) => condition.type === 'Ready');
    const roles = Object.keys(labels)
      .filter((label) => label.startsWith('node-role.kubernetes.io/'))
      .map((label) => label.replace('node-role.kubernetes.io/', ''))
      .filter(Boolean);
    const internalIp =
      node.status?.addresses?.find((address) => address.type === 'InternalIP')?.address ?? null;

    return {
      name: node.metadata?.name ?? 'unknown-node',
      ready: readyCondition?.status === 'True',
      status: readyCondition?.status === 'True' ? 'Ready' : 'NotReady',
      roles: roles.length > 0 ? roles : ['worker'],
      kubeletVersion: node.status?.nodeInfo?.kubeletVersion ?? null,
      operatingSystem: node.status?.nodeInfo?.operatingSystem ?? null,
      osImage: node.status?.nodeInfo?.osImage ?? null,
      internalIp,
      lastTransitionTime: readyCondition?.lastTransitionTime ?? null,
    };
  }

  private mapWorkload(deployment: KubernetesDeployment): AdminInfrastructureWorkload {
    const desiredReplicas = deployment.spec?.replicas ?? 0;
    const readyReplicas = deployment.status?.readyReplicas ?? 0;
    const availableReplicas = deployment.status?.availableReplicas ?? 0;
    const updatedReplicas = deployment.status?.updatedReplicas ?? 0;
    const unavailableReplicas = deployment.status?.unavailableReplicas ?? 0;

    return {
      name: deployment.metadata?.name ?? 'unknown-deployment',
      namespace: deployment.metadata?.namespace ?? 'default',
      desiredReplicas,
      readyReplicas,
      availableReplicas,
      updatedReplicas,
      unavailableReplicas,
      strategy: deployment.spec?.strategy?.type ?? null,
      createdAt: deployment.metadata?.creationTimestamp ?? null,
      status: desiredReplicas > 0 && availableReplicas >= desiredReplicas ? 'healthy' : 'degraded',
    };
  }

  private mapPod(pod: KubernetesPod): AdminInfrastructurePod {
    const containerStatuses = pod.status?.containerStatuses ?? [];
    const readyContainers = containerStatuses.filter((container) => container.ready).length;
    const totalContainers = containerStatuses.length || pod.spec?.containers?.length || 0;
    const readyCondition = pod.status?.conditions?.find((condition) => condition.type === 'Ready');
    const workload =
      pod.metadata?.labels?.app ?? pod.metadata?.labels?.['app.kubernetes.io/name'] ?? null;

    return {
      name: pod.metadata?.name ?? 'unknown-pod',
      namespace: pod.metadata?.namespace ?? 'default',
      phase: pod.status?.phase ?? 'Unknown',
      ready: readyCondition?.status === 'True',
      readyContainers,
      totalContainers,
      restartCount: containerStatuses.reduce(
        (total, container) => total + (container.restartCount ?? 0),
        0,
      ),
      nodeName: pod.spec?.nodeName ?? null,
      podIp: pod.status?.podIP ?? null,
      startedAt: pod.status?.startTime ?? null,
      createdAt: pod.metadata?.creationTimestamp ?? null,
      workload,
    };
  }

  private async collectLogs(
    connection: { host: string; port: number; token: string; ca: string; namespace: string },
    pods: KubernetesPod[],
  ): Promise<AdminInfrastructureLog[]> {
    const candidates: LogCandidate[] = [];

    for (const workload of LOG_WORKLOADS) {
      const pod = [...pods]
        .filter(
          (entry) => entry.metadata?.labels?.app === workload && entry.status?.phase === 'Running',
        )
        .sort((left, right) =>
          (right.metadata?.creationTimestamp ?? '').localeCompare(
            left.metadata?.creationTimestamp ?? '',
          ),
        )[0];

      if (!pod?.metadata?.name) {
        continue;
      }

      const containerName = pod.spec?.containers?.[0]?.name ?? workload;
      const logPath = `/api/v1/namespaces/${connection.namespace}/pods/${pod.metadata.name}/log?container=${encodeURIComponent(containerName)}&tailLines=${LOG_TAIL_LINES}&timestamps=true`;

      candidates.push({ workload, podName: pod.metadata.name, containerName, logPath });
    }

    const settled = await Promise.allSettled(
      candidates.map(async (candidate) => ({
        workload: candidate.workload,
        podName: candidate.podName,
        containerName: candidate.containerName,
        tailLines: LOG_TAIL_LINES,
        capturedAt: new Date().toISOString(),
        lines: await this.getText(connection, candidate.logPath, 'text/plain'),
      })),
    );

    const logs: AdminInfrastructureLog[] = [];

    for (const result of settled) {
      if (result.status === 'fulfilled') {
        logs.push(result.value);
      }
    }

    return logs.sort((left, right) => left.workload.localeCompare(right.workload));
  }
}
