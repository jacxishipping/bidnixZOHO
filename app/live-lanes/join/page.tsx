'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowLeft, Loader2 } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/shared/page-header';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { WebProxyAuctionFrame } from '@/components/bids/web-proxy-auction-frame';
import { ApiError, post } from '@/lib/api';

type CopartWebviewSession = {
  accountId: string;
  dealerId: string;
  platform: 'copart';
  targetUrl: string;
  lotNumber: string | null;
  vehicleId: string | null;
  loginMode: 'cached' | 'fresh';
  cookieExpiresAt: string | null;
  cookieHeader: string;
};

function getAuctionDetailsValue(targetUrl: string) {
  try {
    const parsed = new URL(targetUrl);
    const directAuctionDetails = parsed.searchParams.get('auctionDetails');

    if (directAuctionDetails) {
      return directAuctionDetails;
    }
  } catch {
    return null;
  }

  return null;
}

function getAuctionUrls(targetUrl: string) {
  const auctionDetails = getAuctionDetailsValue(targetUrl);

  if (targetUrl.includes('/auctionWidget/')) {
    return {
      frameUrl: targetUrl,
      upstreamReferer: auctionDetails
        ? `https://www.copart.com/auctionDashboard?auctionDetails=${encodeURIComponent(auctionDetails)}`
        : 'https://www.copart.com/',
    };
  }

  return {
    frameUrl: targetUrl,
    upstreamReferer: targetUrl,
  };
}

export default function JoinAuctionPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [session, setSession] = useState<CopartWebviewSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const accountId = searchParams.get('accountId');
  const targetUrl = searchParams.get('targetUrl');
  const lotNumber = searchParams.get('lotNumber');
  const auctionUrls = useMemo(() => (targetUrl ? getAuctionUrls(targetUrl) : null), [targetUrl]);

  const title = useMemo(() => (lotNumber ? `Join Lot #${lotNumber}` : 'Join Auction'), [lotNumber]);

  useEffect(() => {
    const establishSession = async () => {
      if (!accountId || !auctionUrls) {
        setError('Missing auction account or Copart target URL.');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const nextSession = await post<CopartWebviewSession, { accountId: string; targetUrl: string; lotNumber?: string }>(
          '/auction-accounts/copart-live/webview-session',
          lotNumber ? { accountId, targetUrl: auctionUrls.frameUrl, lotNumber } : { accountId, targetUrl: auctionUrls.frameUrl },
        );

        setSession(nextSession);
      } catch (requestError) {
        setError(requestError instanceof ApiError ? requestError.message : 'Unable to open the Copart join session.');
      } finally {
        setLoading(false);
      }
    };

    void establishSession();
  }, [accountId, auctionUrls, lotNumber]);

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title={title}
          description="Open a dedicated Copart auction session using the cookies saved from the Browserless account link flow."
          actions={
            <Button variant="outline" className="gap-2" onClick={() => router.back()}>
              <ArrowLeft className="h-4 w-4" /> Back to live lanes
            </Button>
          }
        />

        {error ? (
          <Card className="p-5 border-danger/30 bg-danger/5">
            <p className="text-sm text-danger flex items-center gap-2">
              <AlertCircle className="h-4 w-4" />
              {error}
            </p>
          </Card>
        ) : null}

        {loading ? (
          <Card className="p-10 flex items-center justify-center gap-3 text-textSecondary">
            <Loader2 className="h-5 w-5 animate-spin" />
            Establishing Copart session with saved cookies...
          </Card>
        ) : null}

        {!loading && session ? (
          <WebProxyAuctionFrame
            brokerSessionCookies={session.cookieHeader}
            targetUrl={session.targetUrl}
            upstreamReferer={auctionUrls?.upstreamReferer ?? targetUrl}
            loginMode={session.loginMode}
            cookieExpiresAt={session.cookieExpiresAt}
          />
        ) : null}
      </section>
    </AppShell>
  );
}