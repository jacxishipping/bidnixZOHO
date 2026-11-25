import { notFound, redirect } from 'next/navigation';

type LegacyParams = {
  legacy?: string[];
};

const LEGACY_STATIC_REDIRECTS: Record<string, string> = {
  'open-bids': '/bids',
  '(tabs)/bids': '/bids',
  '(tabs)/invoices': '/invoices',
};

export default async function LegacyRouteRedirectPage({
  params,
}: {
  params: Promise<LegacyParams>;
}) {
  const resolvedParams = await params;
  const segments = resolvedParams.legacy ?? [];

  if (segments.length === 0) {
    notFound();
  }

  const joinedPath = segments.join('/');
  const redirectPath = LEGACY_STATIC_REDIRECTS[joinedPath];

  if (redirectPath) {
    redirect(redirectPath);
  }

  if (segments.length === 2 && segments[0] === 'lot' && segments[1]) {
    redirect(`/vehicles/${encodeURIComponent(segments[1])}`);
  }

  notFound();
}
