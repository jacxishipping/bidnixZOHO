import { Card } from '@/components/ui/card';

export function PageSkeleton({ cards = 2, rows = 5 }: { cards?: number; rows?: number }) {
  return (
    <section className="space-y-6 animate-pulse">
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
        <div className="space-y-3">
          {Array.from({ length: rows }).map((_, index) => (
            <div key={index} className="h-8 rounded-md bg-border" />
          ))}
        </div>
      </Card>
    </section>
  );
}
