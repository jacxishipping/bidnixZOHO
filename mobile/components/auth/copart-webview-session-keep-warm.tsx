import { useEffect, useRef } from 'react';
import { get, post } from '@/lib/api';
import { canAccessRealtimeCopartAuctions } from '@/lib/role-access';
import { useAuthStore } from '@/store/auth-store';

const KEEPWARM_RENEW_INTERVAL_MS = 4 * 60 * 1000;

type WarmableAuctionAccount = {
  id: string;
  platform: 'copart' | 'iaai';
  isDefault: boolean;
  status: string;
};

type PaginatedResponse<T> = {
  data: T[];
  total: number;
  limit: number;
  offset: number;
};

const isWarmableAccountStatus = (status: string) =>
  !['deleted', 'disabled', 'disconnected', 'inactive', 'revoked'].includes(
    status.trim().toLowerCase(),
  );

export function CopartWebviewSessionKeepWarm() {
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const inFlightRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    if (!token || !canAccessRealtimeCopartAuctions(user?.role)) {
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
              '/auction-accounts/copart-live/webview-session/prewarm',
              { accountId: account.id },
            ).catch(() => undefined);
          }
        } catch {
          // Keep-warm is a background optimization and should never interrupt app startup.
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

    const intervalId = setInterval(() => {
      void activateKeepWarm();
    }, KEEPWARM_RENEW_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [token, user?.id, user?.role]);

  return null;
}
