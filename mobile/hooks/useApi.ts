import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, del, get, patch, post } from '../lib/api';

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  limit: number;
  offset: number;
}

type FetchState = {
  loading: boolean;
  refreshing: boolean;
  initialLoading: boolean;
  error: string | null;
  lastUpdatedAt: number | null;
};

type QueryParams = Record<string, string | number | boolean | undefined>;

type UseGetOptions = {
  pageSize?: number;
  params?: QueryParams;
};

type UseGetOneOptions = {
  params?: QueryParams;
};

const toSearchParams = (params: QueryParams = {}): URLSearchParams => {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }

  return search;
};

const withQuery = (path: string, params: URLSearchParams): string => {
  const query = params.toString();
  return query ? `${path}?${query}` : path;
};

const toErrorMessage = (error: unknown): string => {
  if (error instanceof ApiError) return error.message;
  return 'Something went wrong.';
};

export function useGet<T>(path: string, options: UseGetOptions = {}) {
  const { pageSize = 20, params = {} } = options;
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PaginatedResponse<T> | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const dataRef = useRef<PaginatedResponse<T> | null>(null);

  const staticKey = JSON.stringify({ path, pageSize, params });

  useEffect(() => {
    setPage(1);
  }, [staticKey]);

  const fetchPage = useCallback(async (mode: 'load' | 'refresh' = 'load') => {
    const hasExistingData = dataRef.current !== null;

    if (mode === 'refresh' || hasExistingData) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError(null);

    try {
      const offset = (page - 1) * pageSize;
      const query = toSearchParams({ ...params, limit: pageSize, offset });
      const response = await get<PaginatedResponse<T>>(withQuery(path, query));
      dataRef.current = response;
      setData(response);
      setLastUpdatedAt(Date.now());
    } catch (fetchError) {
      setError(toErrorMessage(fetchError));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [page, pageSize, params, path]);

  useEffect(() => {
    void fetchPage();
  }, [fetchPage]);

  const refresh = useCallback(async () => {
    await fetchPage('refresh');
  }, [fetchPage]);

  const totalPages = useMemo(() => {
    if (!data) return 1;
    return Math.max(1, Math.ceil(data.total / Math.max(1, pageSize)));
  }, [data, pageSize]);

  const nextPage = useCallback(() => {
    setPage((current) => Math.min(totalPages, current + 1));
  }, [totalPages]);

  const prevPage = useCallback(() => {
    setPage((current) => Math.max(1, current - 1));
  }, []);

  return {
    data,
    loading,
    refreshing,
    initialLoading: loading && data === null,
    error,
    refresh,
    page,
    totalPages,
    nextPage,
    prevPage,
    lastUpdatedAt,
  };
}

export function useGetOne<T>(path: string, options: UseGetOneOptions = {}) {
  const { params = {} } = options;
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const dataRef = useRef<T | null>(null);

  const staticKey = JSON.stringify({ path, params });

  const fetchResource = useCallback(async (mode: 'load' | 'refresh' = 'load') => {
    const hasExistingData = dataRef.current !== null;

    if (mode === 'refresh' || hasExistingData) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError(null);

    try {
      const query = toSearchParams(params);
      const response = await get<T>(withQuery(path, query));
      dataRef.current = response;
      setData(response);
      setLastUpdatedAt(Date.now());
    } catch (fetchError) {
      setError(toErrorMessage(fetchError));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [path, staticKey]);

  useEffect(() => {
    void fetchResource();
  }, [fetchResource]);

  const refresh = useCallback(async () => {
    await fetchResource('refresh');
  }, [fetchResource]);

  return {
    data,
    loading,
    refreshing,
    initialLoading: loading && data === null,
    error,
    refresh,
    lastUpdatedAt,
  };
}

type HttpMethod = 'post' | 'patch' | 'delete';

export function useMutation<TResponse, TPayload>(method: HttpMethod, basePath: string) {
  const [loading, setLoading] = useState(false);

  const mutate = useCallback(
    async (payload?: TPayload, pathSuffix?: string): Promise<TResponse> => {
      setLoading(true);

      try {
        const path = pathSuffix ? `${basePath}/${pathSuffix}` : basePath;

        if (method === 'post') {
          return await post<TResponse, TPayload>(path, payload as TPayload);
        }

        if (method === 'patch') {
          return await patch<TResponse, TPayload>(path, payload as TPayload);
        }

        return await del<TResponse>(path);
      } finally {
        setLoading(false);
      }
    },
    [basePath, method],
  );

  return {
    mutate,
    loading,
  };
}
