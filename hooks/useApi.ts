'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, get, patch, post } from '@/lib/api';

export interface ApiErrorInfo {
  message: string;
  status?: number;
  fieldErrors: Record<string, string[]>;
}

type HookState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  errorInfo: ApiErrorInfo | null;
};

type MutationHook<TData, TVariables> = HookState<TData> & {
  execute: (payload: TVariables) => Promise<TData>;
  reset: () => void;
};

const initialState = <T>(): HookState<T> => ({
  data: null,
  loading: false,
  error: null,
  errorInfo: null,
});

const toErrorMessage = (error: unknown) => {
  if (error instanceof ApiError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Something went wrong. Please try again.';
};

const toErrorInfo = (error: unknown): ApiErrorInfo => {
  if (error instanceof ApiError) {
    return {
      message: error.message,
      status: error.status,
      fieldErrors: error.fieldErrors,
    };
  }

  return {
    message: error instanceof Error ? error.message : 'Something went wrong. Please try again.',
    fieldErrors: {},
  };
};

export const useGet = <T>(url: string | null, deps: ReadonlyArray<unknown> = []): HookState<T> => {
  const [state, setState] = useState<HookState<T>>(initialState<T>());

  useEffect(() => {
    if (!url) {
      setState(initialState<T>());
      return;
    }

    let isMounted = true;

    const fetchData = async () => {
      setState((prev) => ({ ...prev, loading: true, error: null }));

      try {
        const data = await get<T>(url);

        if (isMounted) {
          setState({ data, loading: false, error: null, errorInfo: null });
        }
      } catch (error) {
        if (isMounted) {
          setState((prev) => ({
            ...prev,
            loading: false,
            error: toErrorMessage(error),
            errorInfo: toErrorInfo(error),
          }));
        }
      }
    };

    void fetchData();

    return () => {
      isMounted = false;
    };
  }, [url, ...deps]);

  return state;
};

const useMutation = <TData, TVariables>(
  method: (url: string, payload: TVariables) => Promise<TData>,
  url: string,
): MutationHook<TData, TVariables> => {
  const [state, setState] = useState<HookState<TData>>(initialState<TData>());

  const execute = useCallback(
    async (payload: TVariables) => {
      setState((prev) => ({ ...prev, loading: true, error: null }));

      try {
        const data = await method(url, payload);
        setState({ data, loading: false, error: null, errorInfo: null });
        return data;
      } catch (error) {
        const message = toErrorMessage(error);
        setState((prev) => ({
          ...prev,
          loading: false,
          error: message,
          errorInfo: toErrorInfo(error),
        }));
        throw error;
      }
    },
    [method, url],
  );

  const reset = useCallback(() => {
    setState(initialState<TData>());
  }, []);

  return { ...state, execute, reset };
};

export const usePost = <TData, TVariables = unknown>(
  url: string,
): MutationHook<TData, TVariables> => useMutation<TData, TVariables>(post, url);

export const usePatch = <TData, TVariables = unknown>(
  url: string,
): MutationHook<TData, TVariables> => useMutation<TData, TVariables>(patch, url);
