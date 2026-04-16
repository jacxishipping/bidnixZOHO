'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Trash2, Eye } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { BulkActionsBar } from '@/components/shared/bulk-actions-bar';
import { exportToCsv } from '@/lib/export-csv';
import { useDebounce } from '@/hooks/useDebounce';
import { PageHeader } from '@/components/shared/page-header';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { FilterSelect } from '@/components/shared/filter-select';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { delete as deleteRequest, post, patch } from '@/lib/api';
import { useGet } from '@/hooks/useApi';
import { useToast } from '@/components/ui/toast-provider';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { ApiFallback } from '@/components/shared/api-fallback';
import { getTotalPages } from '@/lib/pagination';
import type { AuctionPlatform, CreateVehiclePayload, PaginatedResponse, Vehicle, VehicleStatus } from '@/shared/types';

const DEFAULT_PAGE_SIZE = 10;

const statusOptions: VehicleStatus[] = ['watching', 'bidding', 'won', 'lost'];
const platformOptions: AuctionPlatform[] = ['copart', 'iaai'];

const statusToneMap: Record<VehicleStatus, 'success' | 'danger' | 'warning' | 'muted'> = {
  watching: 'muted',
  bidding: 'warning',
  won: 'success',
  lost: 'danger',
};

const defaultFormState: CreateVehiclePayload = {
  lotNumber: '',
  platform: 'copart',
  status: 'watching',
  dealerId: '',
  brokerId: '',
  customerId: '',
};

export default function VehiclesPage() {
  const { showToast } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | VehicleStatus>('all');
  const [platformFilter, setPlatformFilter] = useState<'all' | AuctionPlatform>('all');
  const [formState, setFormState] = useState<CreateVehiclePayload>(defaultFormState);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [serverTotal, setServerTotal] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const offset = (currentPage - 1) * pageSize;
  const params = new URLSearchParams({
    limit: String(pageSize),
    offset: String(offset),
  });

  if (statusFilter !== 'all') {
    params.set('status', statusFilter);
  }

  if (platformFilter !== 'all') {
    params.set('platform', platformFilter);
  }

  const debouncedSearch = useDebounce(searchQuery);

  if (debouncedSearch.trim()) {
    params.set('search', debouncedSearch.trim());
  }

  const { data, loading, error } = useGet<PaginatedResponse<Vehicle>>(`/vehicles?${params.toString()}`);  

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

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const allSelected = vehicles.length > 0 && vehicles.every((v) => selectedIds.has(v.id));

  const onBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    setBulkDeleting(true);
    let deleted = 0;
    for (const id of selectedIds) {
      try {
        await deleteRequest<{ message: string }>(`/vehicles/${id}`);
        deleted++;
      } catch { /* continue */ }
    }
    setVehicles((prev) => prev.filter((v) => !selectedIds.has(v.id)));
    setServerTotal((prev) => prev - deleted);
    setSelectedIds(new Set());
    setBulkDeleting(false);
    showToast({ title: `${deleted} vehicle(s) deleted`, variant: 'success' });
  };

  const onExport = () => {
    const exportData = selectedIds.size > 0 ? vehicles.filter((v) => selectedIds.has(v.id)) : vehicles;
    exportToCsv('vehicles', exportData, [
      { key: 'lotNumber', label: 'Lot #' },
      { key: 'year', label: 'Year' },
      { key: 'make', label: 'Make' },
      { key: 'model', label: 'Model' },
      { key: 'platform', label: 'Platform' },
      { key: 'status', label: 'Status' },
      { key: 'location', label: 'Location' },
      { key: 'estimatedValue', label: 'Est. Value' },
      { key: 'vin', label: 'VIN' },
      { key: 'dealerId', label: 'Dealer ID' },
      { key: 'brokerId', label: 'Broker ID' },
      { key: 'customerId', label: 'Customer ID' },
      { key: 'createdAt', label: 'Created' },
    ]);
    showToast({ title: 'Export complete', description: `${exportData.length} vehicles exported.`, variant: 'success' });
  };

  const onCreateVehicle = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);

    try {
      const createdVehicle = await post<Vehicle, CreateVehiclePayload>('/vehicles', formState);
      setVehicles((prev) => [createdVehicle, ...prev]);
      setServerTotal((prev) => prev + 1);
      setFormState(defaultFormState);
      showToast({ title: 'Vehicle added', description: 'The vehicle list has been updated.', variant: 'success' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create vehicle.';
      showToast({ title: 'Create vehicle failed', description: message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const onStatusChange = async (vehicleId: string, status: VehicleStatus) => {
    setUpdatingId(vehicleId);

    try {
      const updatedVehicle = await patch<Vehicle, { status: VehicleStatus }>(`/vehicles/${vehicleId}`, { status });
      setVehicles((prev) => prev.map((vehicle) => (vehicle.id === vehicleId ? updatedVehicle : vehicle)));
      showToast({ title: 'Status updated', description: `Lot ${updatedVehicle.lotNumber} is now ${updatedVehicle.status}.`, variant: 'success' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update vehicle status.';
      showToast({ title: 'Status update failed', description: message, variant: 'error' });
    } finally {
      setUpdatingId(null);
    }
  };

  const onDeleteVehicle = async (vehicleId: string) => {
    setDeletingId(vehicleId);

    try {
      await deleteRequest<{ message: string }>(`/vehicles/${vehicleId}`);
      setVehicles((prev) => prev.filter((vehicle) => vehicle.id !== vehicleId));
      setServerTotal((prev) => prev - 1);
      showToast({ title: 'Vehicle deleted', description: 'The vehicle was removed successfully.', variant: 'success' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to delete vehicle.';
      showToast({ title: 'Delete failed', description: message, variant: 'error' });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader title="Vehicles" description="Manage vehicles and auction statuses." />

        <Card className="space-y-4 p-4 sm:p-6">
          <h2 className="text-base font-semibold">Add vehicle</h2>
          <form className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" onSubmit={onCreateVehicle}>
            <Input placeholder="Lot number" value={formState.lotNumber} onChange={(event) => setFormState((prev) => ({ ...prev, lotNumber: event.target.value }))} required />
            <FilterSelect label="Platform" value={formState.platform} onChange={(event) => setFormState((prev) => ({ ...prev, platform: event.target.value as AuctionPlatform }))}>
              {platformOptions.map((platform) => <option key={platform} value={platform}>{platform.toUpperCase()}</option>)}
            </FilterSelect>
            <FilterSelect label="Initial status" value={formState.status} onChange={(event) => setFormState((prev) => ({ ...prev, status: event.target.value as VehicleStatus }))}>
              {statusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
            </FilterSelect>
            <Input placeholder="Dealer ID" value={formState.dealerId} onChange={(event) => setFormState((prev) => ({ ...prev, dealerId: event.target.value }))} required />
            <Input placeholder="Broker ID" value={formState.brokerId} onChange={(event) => setFormState((prev) => ({ ...prev, brokerId: event.target.value }))} required />
            <Input placeholder="Customer ID" value={formState.customerId} onChange={(event) => setFormState((prev) => ({ ...prev, customerId: event.target.value }))} required />
            <div className="md:col-span-2 xl:col-span-3">
              <Button type="submit" disabled={submitting}>{submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}{submitting ? 'Adding vehicle...' : 'Add vehicle'}</Button>
            </div>
          </form>
        </Card>

        <Card className="space-y-4 p-4 sm:p-6">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <Input placeholder="Search lot number, dealer ID, or broker ID" value={searchQuery} onChange={(event) => { setSearchQuery(event.target.value); setCurrentPage(1); }} className="w-full md:max-w-md" />
            <div className="grid w-full gap-3 sm:grid-cols-2 md:w-auto">
              <FilterSelect label="Filter by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value as 'all' | VehicleStatus); setCurrentPage(1); }}>
                <option value="all">All statuses</option>
                {statusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
              </FilterSelect>
              <FilterSelect label="Filter by platform" value={platformFilter} onChange={(event) => { setPlatformFilter(event.target.value as 'all' | AuctionPlatform); setCurrentPage(1); }}>
                <option value="all">All platforms</option>
                {platformOptions.map((platform) => <option key={platform} value={platform}>{platform.toUpperCase()}</option>)}
              </FilterSelect>
            </div>
          </div>

          <BulkActionsBar
            selectedCount={selectedIds.size}
            totalCount={vehicles.length}
            allSelected={allSelected}
            onSelectAll={() => setSelectedIds(new Set(vehicles.map((v) => v.id)))}
            onDeselectAll={() => setSelectedIds(new Set())}
            onBulkDelete={onBulkDelete}
            onExport={onExport}
            deleting={bulkDeleting}
          />

          {loading ? <PageSkeleton cards={1} rows={6} /> : null}
          {error && !loading ? <ApiFallback title="Unable to load vehicles" message={error} /> : null}

          {!loading && !error ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-separate border-spacing-0 text-left text-sm">
                <caption className="sr-only">Vehicles table</caption>
                <thead><tr>{['', 'Lot #', 'Vehicle', 'Platform', 'Status', 'Location', 'Est. value', 'Update status', 'Actions'].map((column) => <th key={column} className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary">{column}</th>)}</tr></thead>
                <tbody>
                  {vehicles.map((vehicle) => (
                    <tr key={vehicle.id} className={`transition-colors hover:bg-background/70 ${selectedIds.has(vehicle.id) ? 'bg-gold/5' : ''}`}>
                      <td className="border-b border-border px-3 py-3">
                        <input type="checkbox" checked={selectedIds.has(vehicle.id)} onChange={() => toggleSelect(vehicle.id)} className="h-4 w-4 rounded border-border" />
                      </td>
                      <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                        <Link href={`/vehicles/${vehicle.id}`} className="text-gold hover:underline">{vehicle.lotNumber}</Link>
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">{[vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') || '—'}</td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">{vehicle.platform.toUpperCase()}</td>
                      <td className="border-b border-border px-3 py-3"><StatusBadge label={vehicle.status} tone={statusToneMap[vehicle.status]} /></td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">{vehicle.location ?? '—'}</td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">{vehicle.estimatedValue != null ? `$${vehicle.estimatedValue.toLocaleString()}` : '—'}</td>
                      <td className="border-b border-border px-3 py-3">
                        <FilterSelect label={`Update status for ${vehicle.lotNumber}`} value={vehicle.status} onChange={(event) => onStatusChange(vehicle.id, event.target.value as VehicleStatus)} disabled={updatingId === vehicle.id}>
                          {statusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
                        </FilterSelect>
                      </td>
                      <td className="border-b border-border px-3 py-3">
                        <div className="flex items-center gap-1">
                          <Link href={`/vehicles/${vehicle.id}`}>
                            <Button variant="ghost" className="h-8 w-8 p-0" aria-label={`View lot ${vehicle.lotNumber}`}>
                              <Eye size={15} />
                            </Button>
                          </Link>
                          <Button
                            variant="ghost"
                            className="h-8 w-8 p-0 text-red-600 hover:text-red-700"
                            aria-label={`Delete lot ${vehicle.lotNumber}`}
                            onClick={() => void onDeleteVehicle(vehicle.id)}
                            disabled={deletingId === vehicle.id}
                          >
                            <Trash2 size={15} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {!loading && !error && vehicles.length === 0 ? <p className="text-sm text-textSecondary">No vehicles match your current filters.</p> : null}

          <div className="flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-textSecondary">
              Showing {offset + (vehicles.length ? 1 : 0)}-{offset + vehicles.length} of {serverTotal}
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
                  <option key={size} value={size}>{size}</option>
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
