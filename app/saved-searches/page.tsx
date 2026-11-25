'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ExternalLink, Pencil, Plus, Trash2, X } from 'lucide-react';

import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import { delete as del, patch, post } from '@/lib/api';

type SavedSearch = {
  id: string;
  name: string;
  filters: Record<string, string | boolean | number | null>;
  updatedAt: string;
};

const parseFilters = (value: string) => {
  const parsed: unknown = value.trim() ? JSON.parse(value) : {};

  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
    throw new Error('Filters must be a JSON object.');
  }

  return parsed as SavedSearch['filters'];
};

const getVehicleSearchHref = (filters: SavedSearch['filters']) => {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(filters)) {
    if (
      value !== null &&
      ['query', 'search', 'make', 'model', 'location', 'damage'].includes(key)
    ) {
      search.set(key === 'query' ? 'search' : key, String(value));
    }
  }

  const query = search.toString();
  return query ? `/vehicle-search?${query}` : '/vehicle-search';
};

export default function SavedSearchesPage() {
  const { showToast } = useToast();
  const [reloadVersion, setReloadVersion] = useState(0);
  const { data, loading, error } = useGet<SavedSearch[]>('/broker-workspace/saved-searches', [
    reloadVersion,
  ]);
  const [editing, setEditing] = useState<SavedSearch | null>(null);
  const [name, setName] = useState('');
  const [filtersText, setFiltersText] = useState('{}');
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  useEffect(() => {
    if (editing) {
      setName(editing.name);
      setFiltersText(JSON.stringify(editing.filters, null, 2));
    } else {
      setName('');
      setFiltersText('{}');
    }
  }, [editing]);

  const save = async () => {
    if (!name.trim()) {
      showToast({
        title: 'Name required',
        description: 'Enter a name for this search.',
        variant: 'error',
      });
      return;
    }

    let filters: SavedSearch['filters'];
    try {
      filters = parseFilters(filtersText);
    } catch (parseError) {
      showToast({
        title: 'Invalid filters',
        description: parseError instanceof Error ? parseError.message : 'Use a valid JSON object.',
        variant: 'error',
      });
      return;
    }

    setSaving(true);
    try {
      const payload = { name: name.trim(), filters };
      if (editing) {
        await patch(`/broker-workspace/saved-searches/${editing.id}`, payload);
      } else {
        await post('/broker-workspace/saved-searches', payload);
      }
      setEditing(null);
      setReloadVersion((current) => current + 1);
      showToast({ title: editing ? 'Saved search updated' : 'Search saved', variant: 'success' });
    } catch (saveError) {
      showToast({
        title: 'Unable to save search',
        description: saveError instanceof Error ? saveError.message : 'Try again.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (savedSearch: SavedSearch) => {
    setRemovingId(savedSearch.id);
    try {
      await del(`/broker-workspace/saved-searches/${savedSearch.id}`);
      setReloadVersion((current) => current + 1);
      showToast({ title: 'Saved search removed', variant: 'success' });
    } catch (removeError) {
      showToast({
        title: 'Unable to remove search',
        description: removeError instanceof Error ? removeError.message : 'Try again.',
        variant: 'error',
      });
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader title="Saved Searches" description="Reusable vehicle-search criteria." />

        <Card className="space-y-4 p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-textPrimary">
              {editing ? 'Edit saved search' : 'New saved search'}
            </h2>
            {editing ? (
              <Button variant="ghost" className="gap-2" onClick={() => setEditing(null)}>
                <X size={16} />
                Cancel
              </Button>
            ) : null}
          </div>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Search name"
            maxLength={120}
          />
          <textarea
            aria-label="Search filters as JSON"
            value={filtersText}
            onChange={(event) => setFiltersText(event.target.value)}
            className="min-h-28 w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-sm text-textPrimary outline-none focus:border-gold focus:ring-1 focus:ring-gold"
            spellCheck={false}
          />
          <div className="flex justify-end">
            <Button className="gap-2" onClick={() => void save()} disabled={saving}>
              <Plus size={16} />
              {saving ? 'Saving...' : editing ? 'Update search' : 'Save search'}
            </Button>
          </div>
        </Card>

        {loading ? (
          <Card className="p-5 text-sm text-textSecondary">Loading saved searches...</Card>
        ) : null}
        {error ? <ApiFallback title="Unable to load saved searches" message={error} /> : null}
        {!loading && !error && data?.length === 0 ? (
          <Card className="p-5 text-sm text-textSecondary">No saved searches yet.</Card>
        ) : null}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data?.map((savedSearch) => (
            <Card key={savedSearch.id} className="space-y-4 p-4">
              <div>
                <h2 className="font-semibold text-textPrimary">{savedSearch.name}</h2>
                <p className="mt-1 text-xs text-textSecondary">
                  Updated {new Date(savedSearch.updatedAt).toLocaleDateString('en-US')}
                </p>
              </div>
              <pre className="max-h-32 overflow-auto rounded-md bg-background p-3 text-xs text-textSecondary">
                {JSON.stringify(savedSearch.filters, null, 2)}
              </pre>
              <div className="flex flex-wrap gap-2">
                <Link href={getVehicleSearchHref(savedSearch.filters)}>
                  <Button size="sm" className="gap-2">
                    <ExternalLink size={15} />
                    Open
                  </Button>
                </Link>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  onClick={() => setEditing(savedSearch)}
                >
                  <Pencil size={15} />
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-danger hover:text-danger gap-2"
                  onClick={() => void remove(savedSearch)}
                  disabled={removingId === savedSearch.id}
                >
                  <Trash2 size={15} />
                  {removingId === savedSearch.id ? 'Removing...' : 'Remove'}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </section>
    </AppShell>
  );
}
