import { SelectHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

type FilterSelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
};

export function FilterSelect({ label, className, children, ...props }: FilterSelectProps) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <select
        aria-label={label}
        className={cn(
          'h-10 w-full rounded-lg border border-border bg-white px-3 text-sm text-textPrimary focus:outline-none focus:ring-2 focus:ring-gold',
          className,
        )}
        {...props}
      >
        {children}
      </select>
    </label>
  );
}
