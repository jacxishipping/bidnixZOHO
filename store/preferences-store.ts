'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

type PreferencesState = {
  lastDealerFilter: string;
  lastDateRange: string;
  lastPageSize: number;
  lastSearchQuery: string;
  setLastDealerFilter: (filter: string) => void;
  setLastDateRange: (range: string) => void;
  setLastPageSize: (size: number) => void;
  setLastSearchQuery: (query: string) => void;
};

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      lastDealerFilter: '',
      lastDateRange: '',
      lastPageSize: 10,
      lastSearchQuery: '',
      setLastDealerFilter: (filter) => set({ lastDealerFilter: filter }),
      setLastDateRange: (range) => set({ lastDateRange: range }),
      setLastPageSize: (size) => set({ lastPageSize: size }),
      setLastSearchQuery: (query) => set({ lastSearchQuery: query }),
    }),
    { name: 'jx-preferences' },
  ),
);
