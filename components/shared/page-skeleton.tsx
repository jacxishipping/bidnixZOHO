import { Card } from '@/components/ui/card';
import { SkeletonCard, SkeletonTable, SkeletonText } from '@/components/shared/skeleton';

type PageSkeletonProps = {
  cards?: number;
  rows?: number;
  variant?: 'default' | 'table' | 'settings' | 'cards';
};

export function PageSkeleton({ cards = 2, rows = 5, variant = 'default' }: PageSkeletonProps) {
  if (variant === 'table') {
    return (
      <section className="animate-pulse space-y-6">
        <div className="space-y-2">
          <div className="h-8 w-56 rounded-md bg-border" />
          <div className="h-4 w-80 max-w-full rounded-md bg-border" />
        </div>
        <SkeletonTable rows={rows} cols={cards || 5} />
      </section>
    );
  }

  if (variant === 'settings') {
    return (
      <section className="animate-pulse space-y-6">
        <div className="space-y-2">
          <div className="h-8 w-56 rounded-md bg-border" />
          <div className="h-4 w-80 max-w-full rounded-md bg-border" />
        </div>
        <Card className="space-y-6 p-4 sm:p-6">
          {Array.from({ length: rows }).map((_, index) => (
            <div key={index} className="space-y-2">
              <div className="h-3.5 w-28 rounded-md bg-border" />
              <div className="h-9 w-full rounded-lg bg-border" />
            </div>
          ))}
        </Card>
      </section>
    );
  }

  if (variant === 'cards') {
    return (
      <section className="animate-pulse space-y-6">
        <div className="space-y-2">
          <div className="h-8 w-56 rounded-md bg-border" />
          <div className="h-4 w-80 max-w-full rounded-md bg-border" />
        </div>
        <div className={`grid gap-4 ${cards > 1 ? 'sm:grid-cols-2 xl:grid-cols-3' : ''}`}>
          {Array.from({ length: cards }).map((_, index) => (
            <div key={index}>
              <SkeletonCard height="h-40" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  // default
  return (
    <section className="animate-pulse space-y-6">
      <div className="space-y-2">
        <div className="h-8 w-56 rounded-md bg-border" />
        <div className="h-4 w-80 max-w-full rounded-md bg-border" />
      </div>

      <div className={`grid gap-4 ${cards > 1 ? 'md:grid-cols-2' : ''}`}>
        {Array.from({ length: cards }).map((_, index) => (
          <Card key={index} className="h-28" />
        ))}
      </div>

      <Card className="p-4 sm:p-6">
        <SkeletonText lines={rows} />
      </Card>
    </section>
  );
}
