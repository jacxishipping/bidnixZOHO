/**
 * @jest-environment jsdom
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { useGet, useGetOne, useMutation } from './useApi';

jest.mock(
  '../lib/api',
  () => ({
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    del: jest.fn(),
    ApiError: class ApiError extends Error {
      constructor(message: string) {
        super(message);
        this.name = 'ApiError';
      }
    },
  }),
  { virtual: true },
);

const mockApi = jest.requireMock('../lib/api') as {
  get: jest.Mock;
  post: jest.Mock;
  patch: jest.Mock;
  del: jest.Mock;
  ApiError: new (message: string) => Error;
};

const page = (total: number, ids: number[] = [1, 2]) => ({
  data: ids.map((id) => ({ id })),
  total,
  limit: 2,
  offset: 0,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.get.mockResolvedValue(page(5));
});

describe('useGet', () => {
  it('requests the first page with limit and offset', async () => {
    const { result } = renderHook(() => useGet('/vehicles', { pageSize: 2 }));

    await waitFor(() => expect(result.current.data).not.toBeNull());

    expect(mockApi.get).toHaveBeenCalledWith('/vehicles?limit=2&offset=0');
    expect(result.current.totalPages).toBe(3);
  });

  it('serializes params and skips empty values', async () => {
    renderHook(() =>
      useGet('/vehicles', {
        pageSize: 10,
        params: { search: 'civic', empty: '', missing: undefined, flag: false },
      }),
    );

    await waitFor(() => expect(mockApi.get).toHaveBeenCalled());

    expect(mockApi.get).toHaveBeenCalledWith('/vehicles?search=civic&flag=false&limit=10&offset=0');
  });

  it('clamps paging to the available pages', async () => {
    mockApi.get.mockResolvedValue(page(3));
    const { result } = renderHook(() => useGet('/vehicles', { pageSize: 2 }));

    await waitFor(() => expect(result.current.data).not.toBeNull());

    act(() => result.current.nextPage());
    expect(result.current.page).toBe(2);

    act(() => result.current.nextPage());
    expect(result.current.page).toBe(2);

    act(() => result.current.prevPage());
    expect(result.current.page).toBe(1);

    act(() => result.current.prevPage());
    expect(result.current.page).toBe(1);
  });

  it('exposes the API error message', async () => {
    mockApi.get.mockRejectedValue(new mockApi.ApiError('Not found'));
    const { result } = renderHook(() => useGet('/vehicles'));

    await waitFor(() => expect(result.current.error).toBe('Not found'));

    expect(result.current.data).toBeNull();
  });

  it('falls back to a generic error for unknown failures', async () => {
    mockApi.get.mockRejectedValue(new Error('socket hang up'));
    const { result } = renderHook(() => useGet('/vehicles'));

    await waitFor(() => expect(result.current.error).toBe('Something went wrong.'));
  });

  it('marks refreshes separately from the initial load', async () => {
    const { result } = renderHook(() => useGet('/vehicles'));

    await waitFor(() => expect(result.current.data).not.toBeNull());

    let pending!: Promise<void>;
    await act(async () => {
      pending = result.current.refresh();
    });
    await act(async () => {
      await pending;
    });

    expect(result.current.refreshing).toBe(false);
    expect(result.current.lastUpdatedAt).toEqual(expect.any(Number));
    expect(mockApi.get).toHaveBeenCalledTimes(2);
  });
});

describe('useGetOne', () => {
  it('does not fetch a null path', async () => {
    const { result } = renderHook(() => useGetOne(null));

    expect(mockApi.get).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ data: null, loading: false, error: null });
  });

  it('fetches the resource with params', async () => {
    mockApi.get.mockResolvedValue({ id: 'v1' });
    const { result } = renderHook(() => useGetOne('/vehicles/v1', { params: { expand: 'bids' } }));

    await waitFor(() => expect(result.current.data).toEqual({ id: 'v1' }));

    expect(mockApi.get).toHaveBeenCalledWith('/vehicles/v1?expand=bids');
  });

  it('clears the data when the path becomes null', async () => {
    mockApi.get.mockResolvedValue({ id: 'v1' });
    const { result, rerender } = renderHook(({ path }) => useGetOne(path), {
      initialProps: { path: '/vehicles/v1' as string | null },
    });

    await waitFor(() => expect(result.current.data).toEqual({ id: 'v1' }));

    rerender({ path: null });

    await waitFor(() => expect(result.current.data).toBeNull());
    expect(result.current.error).toBeNull();
  });

  it('exposes the error message', async () => {
    mockApi.get.mockRejectedValue(new mockApi.ApiError('Server error'));
    const { result } = renderHook(() => useGetOne('/vehicles/v1'));

    await waitFor(() => expect(result.current.error).toBe('Server error'));
  });
});

describe('useMutation', () => {
  it('posts to the base path', async () => {
    mockApi.post.mockResolvedValue({ ok: true });
    const { result } = renderHook(() =>
      useMutation<{ ok: boolean }, { name: string }>('post', '/vehicles'),
    );

    let response!: { ok: boolean };
    await act(async () => {
      response = await result.current.mutate({ name: 'civic' });
    });

    expect(mockApi.post).toHaveBeenCalledWith('/vehicles', { name: 'civic' });
    expect(response).toEqual({ ok: true });
    expect(result.current.loading).toBe(false);
  });

  it('appends the path suffix', async () => {
    mockApi.post.mockResolvedValue({});
    const { result } = renderHook(() => useMutation('post', '/bids'));

    await act(async () => {
      await result.current.mutate(undefined, '42/accept');
    });

    expect(mockApi.post).toHaveBeenCalledWith('/bids/42/accept', undefined);
  });

  it('sends patch payloads', async () => {
    mockApi.patch.mockResolvedValue({});
    const { result } = renderHook(() => useMutation('patch', '/vehicles/v1'));

    await act(async () => {
      await result.current.mutate({ color: 'red' });
    });

    expect(mockApi.patch).toHaveBeenCalledWith('/vehicles/v1', { color: 'red' });
  });

  it('uses the delete helper without a payload', async () => {
    mockApi.del.mockResolvedValue({});
    const { result } = renderHook(() => useMutation('delete', '/watchlist'));

    await act(async () => {
      await result.current.mutate(undefined, 'v1');
    });

    expect(mockApi.del).toHaveBeenCalledWith('/watchlist/v1');
  });

  it('resets loading when the mutation fails', async () => {
    mockApi.post.mockRejectedValue(new Error('nope'));
    const { result } = renderHook(() => useMutation('post', '/vehicles'));

    await act(async () => {
      await expect(result.current.mutate({})).rejects.toThrow('nope');
    });

    expect(result.current.loading).toBe(false);
  });
});
