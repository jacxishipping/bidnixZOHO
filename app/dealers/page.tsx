'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2, UserPen } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { useDebounce } from '@/hooks/useDebounce';
import { CreateDealerModal } from '@/components/dealers/create-dealer-modal';
import { ApiFallback } from '@/components/shared/api-fallback';
import { FilterSelect } from '@/components/shared/filter-select';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { PageHeader } from '@/components/shared/page-header';
import { useToast } from '@/components/ui/toast-provider';
import { delete as removeRequest, patch, post } from '@/lib/api';
import { useGet } from '@/hooks/useApi';
import { getTotalPages } from '@/lib/pagination';
import { useAuthStore } from '@/store/auth-store';
import type { CreateDealerPayload, Dealer, DealerOwner, PaginatedResponse, UpdateDealerPayload } from '@/shared/types';

const DEFAULT_PAGE_SIZE = 10;

export default function DealersPage() {
  const { showToast } = useToast();
  const userRole = useAuthStore((state) => state.user?.role);
  const isAdmin = userRole === 'admin';
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const dealersOffset = (currentPage - 1) * pageSize;
  const dealersParams = new URLSearchParams({
    limit: String(pageSize),
    offset: String(dealersOffset),
  });

  const debouncedSearch = useDebounce(searchQuery);

  if (debouncedSearch.trim()) {
    dealersParams.set('search', debouncedSearch.trim());
  }

  const { data, loading, error } = useGet<PaginatedResponse<Dealer>>(`/dealers?${dealersParams.toString()}`);  
  const { data: ownersResponse, loading: ownersLoading, error: ownersError } = useGet<PaginatedResponse<DealerOwner>>(isAdmin ? '/users?role=dealer&limit=100&offset=0' : null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingDealer, setEditingDealer] = useState<Dealer | null>(null);
  const [dealers, setDealers] = useState<Dealer[]>([]);
  const [creating, setCreating] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [serverTotal, setServerTotal] = useState(0);

  useEffect(() => {
    if (data) {
      setDealers(data.data);
      setServerTotal(data.total);
    }
  }, [data]);

  const owners = ownersResponse?.data ?? [];

  const totalPages = getTotalPages(serverTotal, pageSize);
  const paginatedDealers = dealers;

  const formatDate = (value: string) =>
    new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(value));

  const handleDelete = async (id: string) => {
    try {
      setDeletingId(id);
      await removeRequest<{ message: string }>(`/dealers/${id}`);
      setDealers((current) => current.filter((dealer) => dealer.id !== id));
      setServerTotal((prev) => prev - 1);
      showToast({
        title: 'Dealer deleted',
        description: 'The dealer was removed from the backend successfully.',
        variant: 'success',
      });
    } catch (deleteError) {
      const message = deleteError instanceof Error ? deleteError.message : 'Unable to delete dealer.';
      showToast({
        title: 'Delete failed',
        description: message,
        variant: 'error',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleCreateDealer = async (payload: CreateDealerPayload | UpdateDealerPayload) => {
    try {
      setCreating(true);
      if ('ownerId' in payload) {
        throw new Error('Create dealer payload is invalid. Expected owner signup fields.');
      }

      const dealer = await post<Dealer, CreateDealerPayload>('/dealers', payload);
      setDealers((current) => [dealer, ...current]);
      setServerTotal((prev) => prev + 1);
      setCurrentPage(1);
      showToast({
        title: 'Dealer created',
        description: 'The dealer was saved through the backend API.',
        variant: 'success',
      });
    } catch (createError) {
      const message = createError instanceof Error ? createError.message : 'Unable to create dealer.';
      showToast({
        title: 'Create failed',
        description: message,
        variant: 'error',
      });
      throw createError;
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateDealer = async (payload: CreateDealerPayload | UpdateDealerPayload) => {
    if (!editingDealer) {
      return;
    }

    try {
      setUpdating(true);
      if (!('ownerId' in payload)) {
        throw new Error('Update dealer payload is invalid. Expected dealer owner selection.');
      }

      const dealer = await patch<Dealer, UpdateDealerPayload>(`/dealers/${editingDealer.id}`, payload);
      setDealers((current) => current.map((item) => (item.id === dealer.id ? dealer : item)));
      showToast({
        title: 'Dealer updated',
        description: 'The dealer was updated through the backend API.',
        variant: 'success',
      });
      setEditingDealer(null);
    } catch (updateError) {
      const message = updateError instanceof Error ? updateError.message : 'Unable to update dealer.';
      showToast({
        title: 'Update failed',
        description: message,
        variant: 'error',
      });
      throw updateError;
    } finally {
      setUpdating(false);
    }
  };

  if (loading && !data) {
    return (
      <AppShell>
        <PageSkeleton cards={1} rows={6} />
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell>
        <ApiFallback title="Unable to load dealers" message={error} />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title={isAdmin ? 'Dealers Management' : 'My Dealerships'}
          description={isAdmin ? 'Manage dealer businesses and their owner login accounts from the backend API.' : 'View the dealership records that belong to your dealer account.'}
          actions={isAdmin ? (
            <Button className="w-fit gap-2" onClick={() => setIsCreateOpen(true)}>
              <Plus size={16} />
              Create Dealer
            </Button>
          ) : null}
        />

        {isAdmin && ownersError ? (
          <Card className="p-4 text-sm text-red-700">
            Unable to load dealer owners for create/edit actions: {ownersError}
          </Card>
        ) : null}

        <Card className="space-y-4 p-4 sm:p-6">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <Input
              placeholder="Search by dealer name, owner name, or email"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setCurrentPage(1);
              }}
              className="w-full md:max-w-md"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] border-separate border-spacing-0 text-left text-sm">
              <caption className="sr-only">Dealers management table</caption>
              <thead>
                <tr>
                  {['Name', 'Owner', 'Owner Email', 'Created', 'Updated', ...(isAdmin ? ['Actions'] : [])].map((column) => (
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
                {paginatedDealers.length === 0 ? (
                  <tr>
                    <td className="px-3 py-6 text-center text-textSecondary" colSpan={isAdmin ? 6 : 5}>
                      No dealers found for the current filters.
                    </td>
                  </tr>
                ) : (
                  paginatedDealers.map((dealer) => (
                    <tr key={dealer.id} className="transition-colors hover:bg-background/70">
                      <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">{dealer.name}</td>
                      <td className="border-b border-border px-3 py-3 text-textPrimary">{dealer.owner.name}</td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">{dealer.owner.email}</td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">{formatDate(dealer.createdAt)}</td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">{formatDate(dealer.updatedAt)}</td>
                      {isAdmin ? (
                        <td className="border-b border-border px-3 py-3">
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              className="h-8 w-8 p-0"
                              aria-label={`Edit ${dealer.name}`}
                              onClick={() => setEditingDealer(dealer)}
                              disabled={ownersLoading || Boolean(ownersError)}
                            >
                              <UserPen size={15} />
                            </Button>
                            <Button
                              variant="ghost"
                              className="h-8 w-8 p-0 text-red-600 hover:text-red-700"
                              aria-label={`Delete ${dealer.name}`}
                              onClick={() => void handleDelete(dealer.id)}
                              disabled={deletingId === dealer.id}
                            >
                              <Trash2 size={15} />
                            </Button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-textSecondary">
              Showing {dealersOffset + (paginatedDealers.length ? 1 : 0)}-
              {dealersOffset + paginatedDealers.length} of {serverTotal}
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

      {isAdmin ? (
        <CreateDealerModal
          open={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          owners={owners}
          ownersLoading={ownersLoading}
          onSubmit={handleCreateDealer}
          submitting={creating}
        />
      ) : null}
      {isAdmin ? (
        <CreateDealerModal
          open={Boolean(editingDealer)}
          onClose={() => setEditingDealer(null)}
          owners={owners}
          ownersLoading={ownersLoading}
          mode="edit"
          initialValues={editingDealer ? { name: editingDealer.name, ownerId: editingDealer.ownerId, ownerName: '', ownerEmail: '', ownerPassword: '' } : null}
          onSubmit={handleUpdateDealer}
          submitting={updating}
        />
      ) : null}
    </AppShell>
  );
}
