'use client';

import { useEffect, useRef } from 'react';
import { get, post } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import type { PaginatedResponse } from '@/shared/types';

const KEEPWARM_RENEW_INTERVAL_MS = 4 * 60 * 1000;

type WarmableAuctionAccount = {
  id: string;
  platform: 'copart' | 'iaai';
  isDefault: boolean;
  status: string;
};

const canKeepWarmBrowserlessViewer = (role: string | undefined) =>
  role === 'admin' || role === 'dealer' || role === 'broker';

const isWarmableAccountStatus = (status: string) =>
  !['deleted', 'disabled', 'disconnected', 'inactive', 'revoked'].includes(
    status.trim().toLowerCase(),
  );

export function BrowserlessViewerKeepWarm() {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const inFlightRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    if (!user || !token || !canKeepWarmBrowserlessViewer(user.role)) {
      return;
    }

    let cancelled = false;

    const activateKeepWarm = async () => {
      if (inFlightRef.current) {
        return inFlightRef.current;
      }

      const nextTask = (async () => {
        try {
          const response = await get<PaginatedResponse<WarmableAuctionAccount>>(
            '/auction-accounts?platform=copart&limit=50&offset=0',
          );
          const accounts = response.data
            .filter(
              (account) => account.platform === 'copart' && isWarmableAccountStatus(account.status),
            )
            .sort((left, right) => Number(right.isDefault) - Number(left.isDefault));

          for (const account of accounts) {
            if (cancelled) {
              return;
            }

            await post<{ status: 'warming' | 'ready' }, { accountId: string }>(
              '/auction-accounts/copart-live/browserless-viewer-session/prewarm',
              { accountId: account.id },
            ).catch(() => undefined);
          }
        } finally {
          // cleanup runs in a separate finally handler below
        }
      })();

      inFlightRef.current = nextTask;
      nextTask.finally(() => {
        if (inFlightRef.current === nextTask) {
          inFlightRef.current = null;
        }
      });
      return nextTask;
    };

    void activateKeepWarm();

    const intervalId = window.setInterval(() => {
      void activateKeepWarm();
    }, KEEPWARM_RENEW_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [token, user?.id, user?.role]);

  return null;
}
