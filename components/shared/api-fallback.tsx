'use client';

import Link from 'next/link';
import { AlertCircle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

type NextAction = {
  label: string;
  href?: string;
  onClick?: () => void;
};

type ApiFallbackProps = {
  title: string;
  message: string;
  dataSafe?: boolean;
  nextAction?: NextAction;
};

export function ApiFallback({ title, message, dataSafe = true, nextAction }: ApiFallbackProps) {
  return (
    <Card className="space-y-4 p-6">
      <div className="flex items-start gap-3">
        <AlertCircle size={20} className="mt-0.5 shrink-0 text-red-500" aria-hidden="true" />
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="text-sm text-textSecondary">{message}</p>
        </div>
      </div>

      {dataSafe ? (
        <p className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          Your data is safe — no changes were made.
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => window.location.reload()} className="w-fit">
          Retry
        </Button>
        {nextAction ? (
          nextAction.href ? (
            <Link href={nextAction.href}>
              <Button variant="outline" className="w-fit">
                {nextAction.label}
              </Button>
            </Link>
          ) : (
            <Button variant="outline" className="w-fit" onClick={nextAction.onClick}>
              {nextAction.label}
            </Button>
          )
        ) : null}
      </div>
    </Card>
  );
}
