'use client';

import { CheckSquare, Download, Square, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

type BulkActionsBarProps = {
  selectedCount: number;
  totalCount: number;
  allSelected: boolean;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  onBulkDelete?: () => void;
  onExport?: () => void;
  deleting?: boolean;
  children?: React.ReactNode;
};

export function BulkActionsBar({
  selectedCount,
  totalCount,
  allSelected,
  onSelectAll,
  onDeselectAll,
  onBulkDelete,
  onExport,
  deleting,
  children,
}: BulkActionsBarProps) {
  if (selectedCount === 0 && !onExport) return null;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3">
      <Button
        variant="ghost"
        className="h-8 gap-2 px-2"
        onClick={allSelected ? onDeselectAll : onSelectAll}
      >
        {allSelected ? <CheckSquare size={16} /> : <Square size={16} />}
        {allSelected ? 'Deselect all' : `Select all (${totalCount})`}
      </Button>

      {selectedCount > 0 ? (
        <>
          <span className="text-sm text-textSecondary">{selectedCount} selected</span>
          <div className="h-4 w-px bg-border" />

          {onBulkDelete ? (
            <Button
              variant="ghost"
              className="h-8 gap-2 px-2 text-red-600 hover:text-red-700"
              onClick={onBulkDelete}
              disabled={deleting}
            >
              <Trash2 size={14} />
              Delete selected
            </Button>
          ) : null}

          {children}

          <Button variant="ghost" className="ml-auto h-8 gap-2 px-2" onClick={onDeselectAll}>
            <X size={14} />
            Clear
          </Button>
        </>
      ) : null}

      {onExport ? (
        <Button
          variant="ghost"
          className={`h-8 gap-2 px-2 ${selectedCount === 0 ? 'ml-auto' : ''}`}
          onClick={onExport}
        >
          <Download size={14} />
          Export CSV
        </Button>
      ) : null}
    </div>
  );
}
