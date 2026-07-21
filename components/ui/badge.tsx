import { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

type BadgeTone = 'default' | 'success' | 'warning' | 'muted' | 'critical' | 'info' | 'neutral';

type BadgeSize = 'sm' | 'lg';

type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  tone?: BadgeTone;
  size?: BadgeSize;
};

export function Badge({ className, tone = 'default', size = 'sm', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border font-medium',
        size === 'sm' && 'px-2.5 py-1 text-xs',
        size === 'lg' && 'px-3.5 py-1.5 text-sm',
        tone === 'default' && 'border-border bg-background text-textPrimary',
        tone === 'success' && 'border-emerald-200 bg-emerald-50 text-emerald-700',
        tone === 'warning' && 'border-amber-200 bg-amber-50 text-amber-700',
        tone === 'muted' && 'border-transparent bg-gray-100 text-textSecondary',
        tone === 'critical' && 'border-red-300 bg-red-100 font-semibold text-red-800',
        tone === 'info' && 'border-blue-200 bg-blue-50 text-blue-700',
        tone === 'neutral' && 'border-gray-200 bg-gray-50 text-gray-600',
        className,
      )}
      {...props}
    />
  );
}
