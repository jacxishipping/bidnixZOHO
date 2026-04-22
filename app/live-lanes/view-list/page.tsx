'use client';

import { useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/shared/page-header';
import { Card } from '@/components/ui/card';
import { AlertCircle } from 'lucide-react';
import { useGet } from '@/hooks/useApi';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';

type ViewListRow = {
  lotNumber: string;
  lotInfo: string | null;
  vehicleInfo: string | null;
  condition: string | null;
  saleInfo: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  damage: string | null;
  estimatedRetailValue: number | null;
  currentBid: number | null;
  primaryUrl: string | null;
  imageUrl: string | null;
};

export default function ViewListPage() {
  const params = useSearchParams();
  const viewListUrl = params.get('url');
  const accountId = params.get('accountId');

  const { data, loading, error } = useGet<{ rows: ViewListRow[] }>(
    accountId && viewListUrl ? `/auction-accounts/${accountId}/copart-sale-list?url=${encodeURIComponent(viewListUrl)}` : null
  );

  return (
    <AppShell>
      <section className="space-y-6">
        <Link href="/live-lanes" className="inline-flex items-center text-sm font-medium text-textSecondary hover:text-textPrimary transition-colors mb-2">
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to Live Lanes
        </Link>
        <PageHeader
          title="Auction View List"
          description="Custom view for the selected Copart sale list."
        />

        {!viewListUrl || !accountId ? (
          <Card className="p-5 border-danger/30 bg-danger/5">
            <p className="text-sm text-danger flex items-center gap-2">
              <AlertCircle className="h-4 w-4" />
              Missing view list URL or account ID in the navigation.
            </p>
          </Card>
        ) : error ? (
          <Card className="p-5 border-danger/30 bg-danger/5">
            <p className="text-sm text-danger flex items-center gap-2">
              <AlertCircle className="h-4 w-4" />
              {error}
            </p>
          </Card>
        ) : loading ? (
          <Card className="p-8 text-center text-textSecondary animate-pulse">
            Fetching and scraping view list... this may take up to 20 seconds.
          </Card>
        ) : data?.rows ? (
          <Card className="p-4 sm:p-6 overflow-x-auto">
            <table className="w-full min-w-[800px] border-separate border-spacing-0 text-left text-sm">
              <thead>
                <tr>
                  <th className="border-b border-border px-3 py-3 text-xs font-semibold uppercase text-textSecondary">Lot Info</th>
                  <th className="border-b border-border px-3 py-3 text-xs font-semibold uppercase text-textSecondary">Vehicle Info</th>
                  <th className="border-b border-border px-3 py-3 text-xs font-semibold uppercase text-textSecondary">Condition</th>
                  <th className="border-b border-border px-3 py-3 text-xs font-semibold uppercase text-textSecondary">Sale Info</th>
                  <th className="border-b border-border px-3 py-3 text-xs font-semibold uppercase text-textSecondary">Expected Retail</th>
                  <th className="border-b border-border px-3 py-3 text-xs font-semibold uppercase text-textSecondary">Current Bid</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row, i) => (
                  <tr key={`${row.lotNumber}-${i}`} className="hover:bg-background/70">
                    <td className="border-b border-border px-3 py-3 text-sm">
                      <div className="font-mono text-xs">{row.lotNumber}</div>
                      {row.lotInfo && row.lotInfo !== row.lotNumber && <div className="text-textSecondary mt-1 text-xs whitespace-pre-wrap">{row.lotInfo}</div>}
                    </td>
                    <td className="border-b border-border px-3 py-3 font-medium whitespace-pre-wrap text-xs">
                      {row.vehicleInfo || `${row.year || ''} ${row.make || ''} ${row.model || ''}`}
                    </td>
                    <td className="border-b border-border px-3 py-3 whitespace-pre-wrap text-xs text-textSecondary">
                      {row.condition || row.damage || '—'}
                    </td>
                    <td className="border-b border-border px-3 py-3 whitespace-pre-wrap text-xs text-textSecondary">
                      {row.saleInfo || '—'}
                    </td>
                    <td className="border-b border-border px-3 py-3">
                      {row.estimatedRetailValue ? `$${row.estimatedRetailValue.toLocaleString()}` : '—'}
                    </td>
                    <td className="border-b border-border px-3 py-3">
                      {row.currentBid ? `$${row.currentBid.toLocaleString()}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        ) : null}
      </section>
    </AppShell>
  );
}
