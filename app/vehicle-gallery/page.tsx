'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { ChevronLeft, ChevronRight, Image as ImageIcon } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { ApiFallback } from '@/components/shared/api-fallback';
import { FilterSelect } from '@/components/shared/filter-select';
import { StatusBadge } from '@/components/shared/status-badge';
import { useGet } from '@/hooks/useApi';
import { getTotalPages } from '@/lib/pagination';
import type { PaginatedResponse, Vehicle, VehicleStatus } from '@/shared/types';

const PAGE_SIZE = 12;

const statusOptions = [
  { label: 'All statuses', value: 'all' },
  { label: 'Won', value: 'won' },
  { label: 'Watching', value: 'watching' },
  { label: 'Bidding', value: 'bidding' },
  { label: 'Lost', value: 'lost' },
];

const statusToneMap: Record<VehicleStatus, 'success' | 'danger' | 'warning' | 'muted'> = {
  watching: 'muted',
  bidding: 'warning',
  won: 'success',
  lost: 'danger',
};

function VehicleGalleryCard({ vehicle }: { vehicle: Vehicle }) {
  const image = vehicle.imageUrl ?? vehicle.imageUrls?.[0] ?? null;
  const title = [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') || `Lot ${vehicle.lotNumber}`;

  return (
    <Link href={`/vehicles/${vehicle.id}`} className="group block">
      <Card className="overflow-hidden p-0 transition-shadow hover:shadow-md">
        <div className="relative aspect-video w-full bg-muted">
          {image ? (
            <Image
              src={image}
              alt={title}
              fill
              className="object-cover transition-transform duration-200 group-hover:scale-105"
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-textSecondary">
              <ImageIcon size={32} />
            </div>
          )}
          <div className="absolute right-2 top-2">
            <StatusBadge tone={statusToneMap[vehicle.status]} label={vehicle.status} />
          </div>
        </div>
        <div className="p-3">
          <p className="truncate text-sm font-semibold text-text">{title}</p>
          <p className="mt-0.5 text-xs text-textSecondary">Lot {vehicle.lotNumber}</p>
          {vehicle.estimatedValue ? (
            <p className="mt-1 text-xs text-textSecondary">
              Est. ${Number(vehicle.estimatedValue).toLocaleString('en-US')}
            </p>
          ) : null}
          {vehicle.damage ? (
            <p className="mt-0.5 truncate text-xs text-textSecondary">{vehicle.damage}</p>
          ) : null}
        </div>
      </Card>
    </Link>
  );
}

export default function VehicleGalleryPage() {
  const [currentPage, setCurrentPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<'all' | VehicleStatus>('won');

  const params = new URLSearchParams();
  params.set('limit', String(PAGE_SIZE));
  params.set('offset', String((currentPage - 1) * PAGE_SIZE));

  if (statusFilter !== 'all') {
    params.set('status', statusFilter);
  }

  const { data, loading, error } = useGet<PaginatedResponse<Vehicle>>(`/vehicles?${params.toString()}`);

  const vehicles = data?.data ?? [];
  const totalPages = getTotalPages(data?.total ?? 0, PAGE_SIZE);

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title="Vehicle Gallery"
          description="Browse vehicles with photos."
        />

        <div className="flex flex-wrap items-center gap-3">
          <FilterSelect
            label="Status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | VehicleStatus);
              setCurrentPage(1);
            }}
          >
            {statusOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </FilterSelect>
        </div>

        {loading ? <PageSkeleton cards={1} rows={4} /> : null}
        {error && !loading ? <ApiFallback title="Unable to load vehicles" message={error} /> : null}

        {!loading && !error ? (
          <>
            {vehicles.length === 0 ? (
              <Card className="p-8 text-center text-sm text-textSecondary">
                No vehicles match the current filter.
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {vehicles.map((vehicle) => (
                  <VehicleGalleryCard key={vehicle.id} vehicle={vehicle} />
                ))}
              </div>
            )}

            {totalPages > 1 ? (
              <div className="flex items-center justify-between border-t border-border pt-4">
                <p className="text-sm text-textSecondary">
                  Page {currentPage} of {totalPages}
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage <= 1}
                  >
                    <ChevronLeft size={16} />
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage >= totalPages}
                  >
                    Next
                    <ChevronRight size={16} />
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </section>
    </AppShell>
  );
}
