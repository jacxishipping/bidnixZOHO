'use client';

import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/shared/page-header';
import { Card } from '@/components/ui/card';

export default function PaymentsPage() {
  return (
    <AppShell>
      <div className="space-y-6">
        <PageHeader
          title="Payments"
          description="Log and reconcile customer payments against invoices."
        />
        
        <Card className="p-6 text-center text-textSecondary">
          <p>Payment recording and balance views will be built here in Phase 5.</p>
        </Card>
      </div>
    </AppShell>
  );
}