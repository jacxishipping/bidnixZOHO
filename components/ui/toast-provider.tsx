'use client';

import { createContext, ReactNode, useCallback, useContext, useMemo, useState } from 'react';
import { CheckCircle2, Info, Loader2, TriangleAlert, Undo2, X } from 'lucide-react';
import { cn } from '@/lib/utils';

type ToastVariant = 'success' | 'error' | 'info' | 'pending';

type ToastItem = {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
  undoLabel?: string;
  onUndo?: () => void;
};

type ShowToastInput = Omit<ToastItem, 'id'>;

type ToastContextValue = {
  showToast: (toast: ShowToastInput) => string;
  dismissToast: (id: string) => void;
  showPendingToast: (title: string, description?: string) => () => void;
  undoToast: (opts: {
    title: string;
    description?: string;
    onUndo: () => void;
    duration?: number;
  }) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const iconByVariant = {
  success: CheckCircle2,
  error: TriangleAlert,
  info: Info,
  pending: Loader2,
} satisfies Record<ToastVariant, typeof CheckCircle2>;

const toneByVariant = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  error: 'border-red-200 bg-red-50 text-red-800',
  info: 'border-blue-200 bg-blue-50 text-blue-800',
  pending: 'border-indigo-200 bg-indigo-50 text-indigo-800',
} satisfies Record<ToastVariant, string>;

const DEFAULT_TOAST_DURATION = 4000;

const createToastId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = createToastId();

      setToasts((prev) => [...prev, { ...toast, id }]);

      if (toast.variant !== 'pending') {
        window.setTimeout(() => removeToast(id), DEFAULT_TOAST_DURATION);
      }

      return id;
    },
    [removeToast],
  );

  const dismissToast = useCallback(
    (id: string) => {
      removeToast(id);
    },
    [removeToast],
  );

  const showPendingToast = useCallback(
    (title: string, description?: string): (() => void) => {
      const id = showToast({ title, description, variant: 'pending' });
      return () => removeToast(id);
    },
    [showToast, removeToast],
  );

  const undoToast = useCallback(
    ({
      title,
      description,
      onUndo,
      duration = 5000,
    }: {
      title: string;
      description?: string;
      onUndo: () => void;
      duration?: number;
    }) => {
      const id = crypto.randomUUID();
      setToasts((prev) => [
        ...prev,
        { id, title, description, variant: 'info', undoLabel: 'Undo', onUndo },
      ]);

      window.setTimeout(() => removeToast(id), duration);
    },
    [removeToast],
  );

  const value = useMemo(
    () => ({ showToast, dismissToast, showPendingToast, undoToast }),
    [showToast, dismissToast, showPendingToast, undoToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}

      <div className="pointer-events-none fixed right-4 top-4 z-[100] flex w-full max-w-sm flex-col gap-3">
        {toasts.map((toast: ToastItem) => {
          const Icon = iconByVariant[toast.variant];

          return (
            <div
              key={toast.id}
              className={cn(
                'pointer-events-auto rounded-lg border p-3 shadow-card',
                toneByVariant[toast.variant],
              )}
            >
              <div className="flex items-start gap-3">
                <Icon
                  size={18}
                  className={cn('mt-0.5 shrink-0', toast.variant === 'pending' && 'animate-spin')}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{toast.title}</p>
                  {toast.description ? (
                    <p className="mt-1 text-xs opacity-90">{toast.description}</p>
                  ) : null}
                </div>
                {toast.onUndo ? (
                  <button
                    type="button"
                    className="flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold underline opacity-90 hover:opacity-100"
                    onClick={() => {
                      toast.onUndo?.();
                      removeToast(toast.id);
                    }}
                    aria-label="Undo action"
                  >
                    <Undo2 size={12} />
                    Undo
                  </button>
                ) : null}
                <button
                  type="button"
                  className="rounded p-1 opacity-70 hover:opacity-100"
                  onClick={() => removeToast(toast.id)}
                  aria-label="Dismiss notification"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);

  if (!context) {
    throw new Error('useToast must be used within ToastProvider');
  }

  return context;
}
