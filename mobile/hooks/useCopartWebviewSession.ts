import { useCallback, useEffect, useRef, useState } from 'react';

import { API_BASE_URL, post } from '@/lib/api';

export type CopartWebviewSessionCookie = {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  expires?: number;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None' | 'Default';
};

export type CopartWebviewSession = {
  accountId: string;
  dealerId: string;
  platform: 'copart';
  targetUrl: string;
  proxyUrl: string;
  upstreamReferer: string | null;
  proxySessionId: string;
  lotNumber: string | null;
  vehicleId: string | null;
  loginMode: 'cached' | 'fresh';
  cookieExpiresAt: string | null;
  cookieHeader: string;
  yardNumber: string | null;
  lane: string | null;
  cookies: CopartWebviewSessionCookie[];
};

type AutoJoinTriggerRef = {
  current: {
    triggerJoin: (target?: { yardNumber?: string; lane?: string }) => void;
  } | null;
};

type CopartWebviewSessionRequest = {
  accountId?: string;
  vehicleId?: string;
  lotNumber?: string;
  targetUrl?: string;
  yardNumber?: string;
  lane?: string;
  enabled?: boolean;
  webViewRef?: AutoJoinTriggerRef;
};

const normalizeValue = (value?: string | null) => {
  const trimmedValue = value?.trim();
  return trimmedValue ? trimmedValue : undefined;
};

const parseCopartAuctionTarget = (targetUrl?: string | null) => {
  if (!targetUrl) {
    return {
      yardNumber: undefined,
      lane: undefined,
    };
  }

  try {
    const parsedUrl = new URL(targetUrl);
    const auctionId = normalizeValue(parsedUrl.searchParams.get('auctionId'));
    const lane = normalizeValue(parsedUrl.searchParams.get('lane'));
    const auctionDetails = normalizeValue(parsedUrl.searchParams.get('auctionDetails'));

    if (auctionDetails && (!auctionId || !lane)) {
      const separatorIndex = auctionDetails.indexOf('-');

      if (separatorIndex >= 0) {
        return {
          yardNumber: auctionId || normalizeValue(auctionDetails.slice(0, separatorIndex)),
          lane: lane || normalizeValue(auctionDetails.slice(separatorIndex + 1)),
        };
      }
    }

    return {
      yardNumber: auctionId,
      lane,
    };
  } catch {
    return {
      yardNumber: undefined,
      lane: undefined,
    };
  }
};

const getApiOrigin = () => API_BASE_URL.replace(/\/api\/?$/, '');

const buildProxySessionUrl = (
  proxySessionId: string,
  targetUrl: string,
  upstreamReferer?: string | null,
) => {
  const proxyUrl = new URL(
    `${getApiOrigin()}/api/auction-accounts/copart-live/proxy/${proxySessionId}`,
  );

  proxyUrl.searchParams.set('url', targetUrl);

  if (upstreamReferer) {
    proxyUrl.searchParams.set('upstreamReferer', upstreamReferer);
  }

  return proxyUrl.toString();
};

const buildSessionRequestPayload = ({
  accountId,
  vehicleId,
  lotNumber,
  targetUrl,
  yardNumber,
  lane,
  includeAutoJoinFields,
}: {
  accountId: string;
  vehicleId?: string;
  lotNumber?: string;
  targetUrl?: string;
  yardNumber?: string;
  lane?: string;
  includeAutoJoinFields: boolean;
}) => ({
  accountId,
  ...(vehicleId ? { vehicleId } : {}),
  ...(lotNumber ? { lotNumber } : {}),
  ...(targetUrl ? { targetUrl } : {}),
  ...(includeAutoJoinFields && yardNumber ? { yardNumber } : {}),
  ...(includeAutoJoinFields && lane ? { lane } : {}),
});

const shouldRetryWithoutAutoJoinFields = (error: unknown) => {
  const message =
    typeof error === 'object' && error && 'message' in error
      ? String((error as { message?: unknown }).message ?? '')
      : '';
  const details =
    typeof error === 'object' && error && 'details' in error
      ? JSON.stringify((error as { details?: unknown }).details ?? '')
      : '';

  return /property\s+(lane|yardNumber)\s+should\s+not\s+exist/i.test(`${message} ${details}`);
};

const AUTO_RECOVER_RELOAD_COOLDOWN_MS = 10_000;

const logCopartSessionDebug = (label: string, details: Record<string, unknown>) => {
  if (!__DEV__) {
    return;
  }

  console.log(`[CopartSession] ${label}`, details);
};

export function useCopartWebviewSession({
  accountId,
  vehicleId,
  lotNumber,
  targetUrl,
  yardNumber,
  lane,
  enabled = true,
  webViewRef,
}: CopartWebviewSessionRequest) {
  const normalizedAccountId = normalizeValue(accountId);
  const normalizedVehicleId = normalizeValue(vehicleId);
  const normalizedLotNumber = normalizeValue(lotNumber);
  const normalizedTargetUrl = normalizeValue(targetUrl);
  const parsedTarget = parseCopartAuctionTarget(normalizedTargetUrl);
  const normalizedYardNumber = normalizeValue(yardNumber) ?? parsedTarget.yardNumber;
  const normalizedLane = normalizeValue(lane) ?? parsedTarget.lane;
  const canLoad =
    enabled &&
    Boolean(
      normalizedAccountId &&
      (normalizedLotNumber || normalizedTargetUrl || (normalizedYardNumber && normalizedLane)),
    );
  const autoJoinCompletedRef = useRef(false);
  const lastAutoRecoverAtRef = useRef(0);

  const [sessionData, setSessionData] = useState<CopartWebviewSession | null>(null);
  const [loading, setLoading] = useState<boolean>(canLoad);
  const [error, setError] = useState<string>('');
  const [reloadNonce, setReloadNonce] = useState(0);

  const reload = useCallback(() => {
    setReloadNonce((currentValue) => currentValue + 1);
  }, []);

  const recoverExpiredProxySession = useCallback(() => {
    if (!canLoad || loading) {
      logCopartSessionDebug('recover:skipped', {
        canLoad,
        loading,
      });
      return false;
    }

    const now = Date.now();

    if (now - lastAutoRecoverAtRef.current < AUTO_RECOVER_RELOAD_COOLDOWN_MS) {
      logCopartSessionDebug('recover:cooldown', {
        remainingMs: AUTO_RECOVER_RELOAD_COOLDOWN_MS - (now - lastAutoRecoverAtRef.current),
      });
      return false;
    }

    lastAutoRecoverAtRef.current = now;
    setError('');
    setLoading(true);
    setReloadNonce((currentValue) => currentValue + 1);
    logCopartSessionDebug('recover:triggered', {
      accountId: normalizedAccountId,
      lotNumber: normalizedLotNumber,
      vehicleId: normalizedVehicleId,
      yardNumber: normalizedYardNumber,
      lane: normalizedLane,
      targetUrl: normalizedTargetUrl,
    });
    return true;
  }, [
    canLoad,
    loading,
    normalizedAccountId,
    normalizedLane,
    normalizedLotNumber,
    normalizedTargetUrl,
    normalizedVehicleId,
    normalizedYardNumber,
  ]);

  useEffect(() => {
    if (!canLoad || !normalizedAccountId) {
      setSessionData(null);
      setLoading(false);
      setError(
        enabled
          ? 'The secure Copart session is missing the account or destination details required to launch the WebView.'
          : '',
      );
      return;
    }

    let isCancelled = false;

    const loadSession = async () => {
      try {
        setLoading(true);
        setError('');

        const requestArgs = {
          accountId: normalizedAccountId,
          vehicleId: normalizedVehicleId,
          lotNumber: normalizedLotNumber,
          targetUrl: normalizedTargetUrl,
          yardNumber: normalizedYardNumber,
          lane: normalizedLane,
        };

        logCopartSessionDebug('request:start', requestArgs);

        let response: CopartWebviewSession;

        try {
          response = await post<
            CopartWebviewSession,
            {
              accountId: string;
              vehicleId?: string;
              lotNumber?: string;
              targetUrl?: string;
              yardNumber?: string;
              lane?: string;
            }
          >(
            '/auction-accounts/copart-live/webview-session',
            buildSessionRequestPayload({
              ...requestArgs,
              includeAutoJoinFields: true,
            }),
          );
        } catch (sessionError) {
          if (
            (!normalizedYardNumber && !normalizedLane) ||
            !shouldRetryWithoutAutoJoinFields(sessionError)
          ) {
            throw sessionError;
          }

          response = await post<
            CopartWebviewSession,
            {
              accountId: string;
              vehicleId?: string;
              lotNumber?: string;
              targetUrl?: string;
              yardNumber?: string;
              lane?: string;
            }
          >(
            '/auction-accounts/copart-live/webview-session',
            buildSessionRequestPayload({
              ...requestArgs,
              includeAutoJoinFields: false,
            }),
          );
        }

        const hydratedResponse: CopartWebviewSession = {
          ...response,
          yardNumber:
            response.yardNumber ??
            parseCopartAuctionTarget(response.targetUrl).yardNumber ??
            normalizedYardNumber ??
            null,
          lane:
            response.lane ??
            parseCopartAuctionTarget(response.targetUrl).lane ??
            normalizedLane ??
            null,
          proxyUrl: buildProxySessionUrl(
            response.proxySessionId,
            response.targetUrl,
            response.upstreamReferer,
          ),
        };

        logCopartSessionDebug('request:success', {
          accountId: hydratedResponse.accountId,
          lotNumber: hydratedResponse.lotNumber,
          vehicleId: hydratedResponse.vehicleId,
          yardNumber: hydratedResponse.yardNumber,
          lane: hydratedResponse.lane,
          loginMode: hydratedResponse.loginMode,
          cookieExpiresAt: hydratedResponse.cookieExpiresAt,
          targetUrl: hydratedResponse.targetUrl,
          upstreamReferer: hydratedResponse.upstreamReferer,
          proxySessionId: hydratedResponse.proxySessionId,
          proxyUrl: hydratedResponse.proxyUrl,
        });

        if (!isCancelled) {
          setSessionData(hydratedResponse);
        }
      } catch (sessionError: any) {
        logCopartSessionDebug('request:error', {
          accountId: normalizedAccountId,
          lotNumber: normalizedLotNumber,
          vehicleId: normalizedVehicleId,
          yardNumber: normalizedYardNumber,
          lane: normalizedLane,
          targetUrl: normalizedTargetUrl,
          error: sessionError?.message || String(sessionError),
        });

        if (!isCancelled) {
          setSessionData(null);
          setError(sessionError?.message || 'Failed to prepare a secure Copart session.');
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    };

    void loadSession();

    return () => {
      isCancelled = true;
    };
  }, [
    canLoad,
    enabled,
    normalizedAccountId,
    normalizedLane,
    normalizedLotNumber,
    normalizedTargetUrl,
    normalizedVehicleId,
    normalizedYardNumber,
    reloadNonce,
  ]);

  useEffect(() => {
    autoJoinCompletedRef.current = false;
  }, [sessionData?.proxySessionId, sessionData?.yardNumber, sessionData?.lane]);

  const handleAutoJoinDone = useCallback(() => {
    autoJoinCompletedRef.current = true;
  }, []);

  const handleCopartAdapterReady = useCallback(() => {
    const nextYardNumber = sessionData?.yardNumber?.trim();
    const nextLane = sessionData?.lane?.trim();

    if (autoJoinCompletedRef.current || !webViewRef?.current || (!nextYardNumber && !nextLane)) {
      return;
    }

    webViewRef.current.triggerJoin({
      yardNumber: nextYardNumber,
      lane: nextLane,
    });
  }, [sessionData?.lane, sessionData?.yardNumber, webViewRef]);

  return {
    sessionData,
    loading,
    error,
    reload,
    recoverExpiredProxySession,
    handleCopartAdapterReady,
    handleAutoJoinDone,
  };
}
