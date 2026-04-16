'use client';

import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/shared/page-header';
import { Card } from '@/components/ui/card';

export default function InvoicesPage() {
  return (
    <AppShell>
      <div className="space-y-6">
        <PageHeader
          title="Invoices"
          description="Track drafts, due invoices, and overall billing accounts for vehicle purchases."
        />
        
        <Card className="p-6 text-center text-textSecondary">
          <p>Invoice management and customer billing statements will be built here in Phase 5.</p>
        </Card>
      </div>
    </AppShell>
  );
}