import { create } from 'zustand';

type UiState = {
  liveSyncNotice: {
    accountId: string;
    at: number;
  } | null;
  setLiveSyncNotice: (notice: { accountId: string; at: number } | null) => void;
  clearLiveSyncNotice: () => void;
};

export const useUiStore = create<UiState>((set) => ({
  liveSyncNotice: null,
  setLiveSyncNotice: (notice) => set({ liveSyncNotice: notice }),
  clearLiveSyncNotice: () => set({ liveSyncNotice: null }),
}));
