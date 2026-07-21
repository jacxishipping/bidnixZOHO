'use client';

import { useSearchParams } from 'next/navigation';

import { BrowserlessAuctionFrame } from '@/components/bids/browserless-auction-frame';

const requiredParam = (params: URLSearchParams, name: string) => params.get(name) || '';

export default function LiveBiddingViewerPage() {
  const params = useSearchParams();
  const viewerSessionId = requiredParam(params, 'session');
  const viewerDebuggerVersion = requiredParam(params, 'debugger');
  const viewerDevtoolsPath = requiredParam(params, 'devtools');
  const viewerWebSocketPath = requiredParam(params, 'websocket');
  const viewerFramePath = requiredParam(params, 'frame');
  const viewerInteractionPath = requiredParam(params, 'interaction');
  const viewerStatusPath = requiredParam(params, 'status');

  if (
    !viewerSessionId ||
    !viewerDevtoolsPath ||
    !viewerWebSocketPath ||
    !viewerFramePath ||
    !viewerInteractionPath ||
    !viewerStatusPath
  ) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-neutral-950 p-8 text-white">
        Viewer session is missing or invalid.
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-neutral-950 p-4">
      <BrowserlessAuctionFrame
        viewerDevtoolsPath={viewerDevtoolsPath}
        viewerDebuggerVersion={viewerDebuggerVersion}
        viewerWebSocketPath={viewerWebSocketPath}
        viewerFramePath={viewerFramePath}
        viewerInteractionPath={viewerInteractionPath}
        viewerStatusPath={viewerStatusPath}
        connectionPhase="connected"
      />
    </main>
  );
}
