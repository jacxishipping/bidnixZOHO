import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export type BreadcrumbItem = {
  label: string;
  href?: string;
};

type BreadcrumbsProps = {
  items: BreadcrumbItem[];
  className?: string;
};

export function Breadcrumbs({ items, className }: BreadcrumbsProps) {
  return (
    <nav
      aria-label="Breadcrumb"
      className={cn('flex items-center gap-1 text-sm text-textSecondary', className)}
    >
      {items.map((item, index) => {
        const isLast = index === items.length - 1;
        const itemKey = `${item.label}-${item.href ?? index}`;

        return (
          <span key={itemKey} className="flex items-center gap-1">
            {index > 0 ? (
              <ChevronRight size={14} className="shrink-0 opacity-50" aria-hidden="true" />
            ) : null}
            {isLast || !item.href ? (
              <span className={cn(isLast && 'font-medium text-textPrimary')}>{item.label}</span>
            ) : (
              <Link
                href={item.href}
                className="transition-colors hover:text-textPrimary hover:underline"
              >
                {item.label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
