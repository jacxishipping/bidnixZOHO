'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight, Download, Eye, Search } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { exportToCsv } from '@/lib/export-csv';
import { useDebounce } from '@/hooks/useDebounce';
import { PageHeader } from '@/components/shared/page-header';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { FilterSelect } from '@/components/shared/filter-select';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { useGet, usePost } from '@/hooks/useApi';
import { useToast } from '@/components/ui/toast-provider';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { ApiFallback } from '@/components/shared/api-fallback';
import { getTotalPages } from '@/lib/pagination';
import type { AuctionPlatform, PaginatedResponse, Vehicle, VehicleStatus } from '@/shared/types';

const DEFAULT_PAGE_SIZE = 10;

const platformOptions: AuctionPlatform[] = ['copart', 'iaai'];

type ImportCopartLotResponse = {
  vehicleId: string;
  created: boolean;
  lotNumber: string;
};

const statusToneMap: Record<VehicleStatus, 'success' | 'danger' | 'warning' | 'muted'> = {
  watching: 'muted',
  bidding: 'warning',
  won: 'success',
  lost: 'danger',
};

export default function VehiclesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const globalSearchQuery = searchParams.get('search') ?? '';
  const [searchQuery, setSearchQuery] = useState(globalSearchQuery);
  const [importLotInput, setImportLotInput] = useState('');
  const [platformFilter, setPlatformFilter] = useState<'all' | AuctionPlatform>('all');
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [serverTotal, setServerTotal] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const importCopartLot = usePost<ImportCopartLotResponse, { lotInput: string }>(
    '/vehicles/import/copart-lot',
  );

  const offset = (currentPage - 1) * pageSize;
  const params = new URLSearchParams({
    limit: String(pageSize),
    offset: String(offset),
  });

  if (platformFilter !== 'all') {
    params.set('platform', platformFilter);
  }

  const debouncedSearch = useDebounce(searchQuery);

  if (debouncedSearch.trim()) {
    params.set('search', debouncedSearch.trim());
  }

  const { data, loading, error } = useGet<PaginatedResponse<Vehicle>>(
    `/vehicles?${params.toString()}`,
  );

  useEffect(() => {
    setSearchQuery(globalSearchQuery);
    setCurrentPage(1);
  }, [globalSearchQuery]);

  useEffect(() => {
    if (error) {
      showToast({ title: 'Unable to fetch vehicles', description: error, variant: 'error' });
    }
  }, [error, showToast]);

  useEffect(() => {
    setVehicles(data?.data ?? []);
    if (data) {
      setServerTotal(data.total);
    }
  }, [data]);

  const totalPages = getTotalPages(serverTotal, pageSize);

  const visibleEstimatedValue = useMemo(
    () => vehicles.reduce((sum, vehicle) => sum + (vehicle.estimatedValue ?? 0), 0),
    [vehicles],
  );
  const visibleCopartCount = useMemo(
    () => vehicles.filter((vehicle) => vehicle.platform === 'copart').length,
    [vehicles],
  );
  const visibleIaaiCount = useMemo(
    () => vehicles.filter((vehicle) => vehicle.platform === 'iaai').length,
    [vehicles],
  );

  const onExport = () => {
    exportToCsv('purchased-inventory', vehicles, [
      { key: 'lotNumber', label: 'Lot #' },
      { key: 'year', label: 'Year' },
      { key: 'make', label: 'Make' },
      { key: 'model', label: 'Model' },
      { key: 'platform', label: 'Platform' },
      { key: 'status', label: 'Purchase Status' },
      { key: 'location', label: 'Location' },
      { key: 'estimatedValue', label: 'Est. Value' },
      { key: 'vin', label: 'VIN' },
      { key: 'dealerId', label: 'Dealer ID' },
      { key: 'brokerId', label: 'Broker ID' },
      { key: 'customerId', label: 'Customer ID' },
      { key: 'createdAt', label: 'Created' },
    ]);
    showToast({
      title: 'Export complete',
      description: `${vehicles.length} purchased vehicle(s) exported.`,
      variant: 'success',
    });
  };

  const onImportCopartLot = async () => {
    const lotInput = importLotInput.trim();

    if (!lotInput) {
      showToast({
        title: 'Enter a Copart lot',
        description: 'Paste a Copart lot URL or type the lot number.',
        variant: 'error',
      });
      return;
    }

    try {
      const result = await importCopartLot.execute({ lotInput });
      showToast({
        title: result.created ? 'Copart lot imported' : 'Copart lot opened',
        description: `Lot ${result.lotNumber} is ready to view.`,
        variant: 'success',
      });
      setImportLotInput('');
      router.push(`/vehicles/${result.vehicleId}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to import Copart lot';
      showToast({ title: 'Unable to import Copart lot', description: message, variant: 'error' });
    }
  };

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title="Purchased Inventory"
          description="Recorded auction wins only. Dealers see purchases for their broker network, brokers see only their own purchases, and admins see the full purchased book."
          actions={
            <Button
              variant="outline"
              className="gap-2"
              onClick={onExport}
              disabled={vehicles.length === 0}
            >
              <Download size={16} />
              Export Visible
            </Button>
          }
        />

        <Card className="space-y-4 p-4 sm:p-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-textPrimary">Open a specific Copart lot</p>
              <p className="text-sm text-textSecondary">
                Paste a Copart lot URL or enter a lot number to pull that specific lot into your
                authenticated workspace. For broad public browsing, use{' '}
                <Link href="/vehicle-search" className="font-medium text-gold hover:underline">
                  the public vehicle search
                </Link>
                .
              </p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:flex-row lg:max-w-2xl">
              <Input
                placeholder="https://www.copart.com/lot/74029845 or 74029845"
                value={importLotInput}
                onChange={(event) => setImportLotInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void onImportCopartLot();
                  }
                }}
              />
              <Button
                className="gap-2 sm:min-w-44"
                onClick={() => void onImportCopartLot()}
                disabled={importCopartLot.loading}
              >
                <Search size={16} />
                {importCopartLot.loading ? 'Opening...' : 'Open Lot'}
              </Button>
            </div>
          </div>
        </Card>

        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="space-y-2 p-4 sm:p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-textSecondary">
              Purchased Lots
            </p>
            <p className="text-3xl font-semibold text-textPrimary">{serverTotal}</p>
            <p className="text-sm text-textSecondary">
              Role-scoped inventory after search and platform filters.
            </p>
          </Card>

          <Card className="space-y-2 p-4 sm:p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-textSecondary">
              Visible Value
            </p>
            <p className="text-3xl font-semibold text-textPrimary">
              ${visibleEstimatedValue.toLocaleString()}
            </p>
            <p className="text-sm text-textSecondary">
              Estimated value for the currently visible page of purchased vehicles.
            </p>
          </Card>

          <Card className="space-y-2 p-4 sm:p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-textSecondary">
              Platform Mix
            </p>
            <p className="text-3xl font-semibold text-textPrimary">
              {visibleCopartCount + visibleIaaiCount}
            </p>
            <p className="text-sm text-textSecondary">
              COPART {visibleCopartCount} · IAAI {visibleIaaiCount}
            </p>
          </Card>
        </div>

        <Card className="space-y-4 p-4 sm:p-6">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <Input
              placeholder="Search purchased lots, VINs, makes, models, dealers, brokers, or customers"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setCurrentPage(1);
              }}
              className="w-full md:max-w-xl"
            />
            <div className="grid w-full gap-3 sm:grid-cols-[minmax(0,1fr)_auto] md:w-auto">
              <FilterSelect
                label="Filter by platform"
                value={platformFilter}
                onChange={(event) => {
                  setPlatformFilter(event.target.value as 'all' | AuctionPlatform);
                  setCurrentPage(1);
                }}
              >
                <option value="all">All platforms</option>
                {platformOptions.map((platform) => (
                  <option key={platform} value={platform}>
                    {platform.toUpperCase()}
                  </option>
                ))}
              </FilterSelect>
              <div className="inline-flex h-10 items-center rounded-lg border border-border bg-background px-3 text-sm font-medium text-textSecondary">
                Purchased only
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-3 text-sm text-textSecondary">
            This screen is locked to purchased inventory. Watching, bidding, and lost lots are
            intentionally excluded from this list.
          </div>

          {loading ? <PageSkeleton cards={1} rows={6} /> : null}
          {error && !loading ? (
            <ApiFallback title="Unable to load purchased inventory" message={error} />
          ) : null}

          {!loading && !error ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-separate border-spacing-0 text-left text-sm">
                <caption className="sr-only">Purchased inventory table</caption>
                <thead>
                  <tr>
                    {[
                      'Lot #',
                      'Vehicle',
                      'Platform',
                      'Purchase status',
                      'Location',
                      'Est. value',
                      'Actions',
                    ].map((column) => (
                      <th
                        key={column}
                        className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
                      >
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {vehicles.map((vehicle) => (
                    <tr key={vehicle.id} className="transition-colors hover:bg-background/70">
                      <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                        <Link
                          href={`/vehicles/${vehicle.id}`}
                          className="text-gold hover:underline"
                        >
                          {vehicle.lotNumber}
                        </Link>
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {[vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') ||
                          '—'}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {vehicle.platform.toUpperCase()}
                      </td>
                      <td className="border-b border-border px-3 py-3">
                        <StatusBadge
                          label={vehicle.status === 'won' ? 'purchased' : vehicle.status}
                          tone={
                            vehicle.status === 'won' ? 'success' : statusToneMap[vehicle.status]
                          }
                        />
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {vehicle.location ?? '—'}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {vehicle.estimatedValue != null
                          ? `$${vehicle.estimatedValue.toLocaleString()}`
                          : '—'}
                      </td>
                      <td className="border-b border-border px-3 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Link href={`/vehicles/${vehicle.id}`}>
                            <Button
                              variant="ghost"
                              className="h-8 w-8 p-0"
                              aria-label={`View lot ${vehicle.lotNumber}`}
                            >
                              <Eye size={15} />
                            </Button>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {!loading && !error && vehicles.length === 0 ? (
            <p className="text-sm text-textSecondary">
              No purchased vehicles match your current filters.
            </p>
          ) : null}

          <div className="flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-textSecondary">
              Showing {offset + (vehicles.length ? 1 : 0)}-{offset + vehicles.length} of{' '}
              {serverTotal}
            </p>
            <div className="flex items-center gap-2">
              <FilterSelect
                label="Rows per page"
                value={String(pageSize)}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setCurrentPage(1);
                }}
                className="w-28"
              >
                {[5, 10, 20, 50].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </FilterSelect>
              <Button
                variant="outline"
                className="h-9 px-3"
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                disabled={currentPage === 1}
              >
                <ChevronLeft size={16} />
              </Button>
              <span className="text-sm text-textSecondary">
                Page {currentPage} of {totalPages}
              </span>
              <Button
                variant="outline"
                className="h-9 px-3"
                onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                disabled={currentPage === totalPages}
              >
                <ChevronRight size={16} />
              </Button>
            </div>
          </div>
        </Card>
      </section>
    </AppShell>
  );
}
