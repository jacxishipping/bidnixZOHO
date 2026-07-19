import { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Breadcrumbs, type BreadcrumbItem } from '@/components/shared/breadcrumbs';

const roleContextColors: Record<string, string> = {
  admin: 'border-purple-200 bg-purple-50 text-purple-700',
  dealer: 'border-blue-200 bg-blue-50 text-blue-700',
  broker: 'border-amber-200 bg-amber-50 text-amber-700',
  customer: 'border-emerald-200 bg-emerald-50 text-emerald-700',
};

function getRoleContextClass(roleContext: string): string {
  const roleKey = roleContext.toLowerCase().split(' ')[0];
  return roleContextColors[roleKey] ?? 'border-gray-200 bg-gray-50 text-gray-600';
}

type PageHeaderProps = {
  title: string;
  description?: string;
  actions?: ReactNode;
  badge?: {
    label: string;
    tone?: 'default' | 'success' | 'warning' | 'muted' | 'critical' | 'info' | 'neutral';
  };
  breadcrumbs?: BreadcrumbItem[];
  roleContext?: string;
};

export function PageHeader({
  title,
  description,
  actions,
  badge,
  breadcrumbs,
  roleContext,
}: PageHeaderProps) {
  const roleClass = roleContext ? getRoleContextClass(roleContext) : undefined;

  return (
    <header className="relative flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-2">
        {breadcrumbs ? <Breadcrumbs items={breadcrumbs} /> : null}
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-normal text-textPrimary sm:text-3xl">
            {title}
          </h1>
          {badge ? <Badge tone={badge.tone}>{badge.label}</Badge> : null}
          {roleContext ? (
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${roleClass}`}
            >
              {roleContext}
            </span>
          ) : null}
        </div>
        {description ? (
          <p className="max-w-3xl text-sm leading-6 text-textSecondary">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}
