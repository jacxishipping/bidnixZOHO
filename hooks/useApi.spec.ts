import { act, renderHook, waitFor } from '@testing-library/react';

import { ApiError, get, patch, post } from '@/lib/api';

import { useGet, usePatch, usePost } from './useApi';

jest.mock('@/lib/api', () => {
  class ApiError extends Error {
    status: number;
    fieldErrors: Record<string, string[]>;

    constructor(message: string, status = 500, fieldErrors: Record<string, string[]> = {}) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
      this.fieldErrors = fieldErrors;
    }
  }

  return { ApiError, get: jest.fn(), post: jest.fn(), patch: jest.fn() };
});

const mockedGet = get as jest.Mock;
const mockedPost = post as jest.Mock;
const mockedPatch = patch as jest.Mock;

describe('useApi', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('useGet', () => {
    it('stays idle when the url is null', () => {
      const { result } = renderHook(() => useGet(null));

      expect(mockedGet).not.toHaveBeenCalled();
      expect(result.current).toEqual({
        data: null,
        loading: false,
        error: null,
        errorInfo: null,
      });
    });

    it('exposes the fetched data and clears loading', async () => {
      mockedGet.mockResolvedValueOnce({ id: 'vehicle-1' });

      const { result } = renderHook(() => useGet<{ id: string }>('/vehicles/1'));

      expect(result.current.loading).toBe(true);
      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(mockedGet).toHaveBeenCalledWith('/vehicles/1');
      expect(result.current.data).toEqual({ id: 'vehicle-1' });
      expect(result.current.error).toBeNull();
    });

    it('reports ApiError details with field errors', async () => {
      mockedGet.mockRejectedValueOnce(
        new ApiError('Validation failed', 422, { vin: ['VIN is invalid'] }),
      );

      const { result } = renderHook(() => useGet('/vehicles'));

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.error).toBe('Validation failed');
      expect(result.current.errorInfo).toEqual({
        message: 'Validation failed',
        status: 422,
        fieldErrors: { vin: ['VIN is invalid'] },
      });
    });

    it('falls back to a generic message for non-Error rejections', async () => {
      mockedGet.mockRejectedValueOnce('boom');

      const { result } = renderHook(() => useGet('/vehicles'));

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.error).toBe('Something went wrong. Please try again.');
      expect(result.current.errorInfo?.fieldErrors).toEqual({});
    });
  });

  describe('usePost', () => {
    it('posts the payload and stores the response', async () => {
      mockedPost.mockResolvedValueOnce({ id: 'bid-1' });

      const { result } = renderHook(() => usePost<{ id: string }, { amount: number }>('/bids'));

      let response: { id: string } | undefined;
      await act(async () => {
        response = await result.current.execute({ amount: 500 });
      });

      expect(mockedPost).toHaveBeenCalledWith('/bids', { amount: 500 });
      expect(response).toEqual({ id: 'bid-1' });
      expect(result.current.data).toEqual({ id: 'bid-1' });
      expect(result.current.loading).toBe(false);
    });

    it('rethrows failures and exposes the error state', async () => {
      mockedPost.mockRejectedValueOnce(new ApiError('Bid rejected', 400));

      const { result } = renderHook(() => usePost<{ id: string }, { amount: number }>('/bids'));

      await act(async () => {
        await expect(result.current.execute({ amount: 500 })).rejects.toThrow('Bid rejected');
      });

      expect(result.current.error).toBe('Bid rejected');
      expect(result.current.errorInfo?.status).toBe(400);
      expect(result.current.loading).toBe(false);
    });

    it('resets back to the initial state', async () => {
      mockedPost.mockResolvedValueOnce({ id: 'bid-1' });

      const { result } = renderHook(() => usePost<{ id: string }, { amount: number }>('/bids'));

      await act(async () => {
        await result.current.execute({ amount: 500 });
      });
      act(() => {
        result.current.reset();
      });

      expect(result.current.data).toBeNull();
      expect(result.current.error).toBeNull();
    });
  });

  describe('usePatch', () => {
    it('patches the payload through the shared mutation state', async () => {
      mockedPatch.mockResolvedValueOnce({ id: 'vehicle-1', status: 'won' });

      const { result } = renderHook(() =>
        usePatch<{ id: string; status: string }, { status: string }>('/vehicles/1'),
      );

      await act(async () => {
        await result.current.execute({ status: 'won' });
      });

      expect(mockedPatch).toHaveBeenCalledWith('/vehicles/1', {
        status: 'won',
      });
      expect(result.current.data).toEqual({ id: 'vehicle-1', status: 'won' });
    });
  });
});
