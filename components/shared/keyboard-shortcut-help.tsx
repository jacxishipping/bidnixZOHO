'use client';

import { Keyboard, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

type ShortcutEntry = {
  key: string;
  description: string;
};

type KeyboardShortcutHelpProps = {
  open: boolean;
  onClose: () => void;
  shortcuts: ShortcutEntry[];
};

function formatKey(key: string) {
  return key.split(' ').map((k, i) => (
    <kbd
      key={`${k}-${i}`}
      className="inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded border border-border bg-background px-1 font-mono text-[11px] text-textPrimary"
    >
      {k}
    </kbd>
  ));
}

export function KeyboardShortcutHelp({ open, onClose, shortcuts }: KeyboardShortcutHelpProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-border bg-card shadow-card">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2 text-textPrimary">
            <Keyboard size={18} />
            <h2 className="text-base font-semibold">Keyboard Shortcuts</h2>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </Button>
        </div>
        <div className="divide-y divide-border">
          {shortcuts.map((shortcut) => (
            <div key={shortcut.key} className="flex items-center justify-between px-5 py-3">
              <span className="text-sm text-textSecondary">{shortcut.description}</span>
              <div className="flex items-center gap-1">{formatKey(shortcut.key)}</div>
            </div>
          ))}
        </div>
        <div className="border-t border-border px-5 py-3 text-xs text-textSecondary">
          Press{' '}
          <kbd className="inline-flex h-4 min-w-[1rem] items-center justify-center rounded border border-border bg-background px-0.5 font-mono text-[10px]">
            ?
          </kbd>{' '}
          to toggle this panel
        </div>
      </div>
    </div>
  );
}
