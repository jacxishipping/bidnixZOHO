'use client';

import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export function ApiFallback({ title, message }: { title: string; message: string }) {
  return (
    <Card className="space-y-4 p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="text-sm text-textSecondary">{message}</p>
      <Button onClick={() => window.location.reload()} className="w-fit">
        Retry
      </Button>
    </Card>
  );
}
