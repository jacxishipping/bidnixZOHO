'use client';

import { useState } from 'react';
import { ApiFallback } from '@/components/shared/api-fallback';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import { patch as patchRequest } from '@/lib/api';
import type { NotificationPreferences } from './settings-shared';

export function NotificationsTab() {
  const { showToast } = useToast();
  const [savingPreferences, setSavingPreferences] = useState(false);
  const { data: notificationPreferences, error: notificationPreferencesError } =
    useGet<NotificationPreferences>('/notifications/preferences');

  return (
    <Card className="space-y-4 p-4 sm:p-6">
      <div>
        <h2 className="text-base font-semibold text-textPrimary">Notification Preferences</h2>
        <p className="mt-1 text-sm text-textSecondary">
          Choose which account events should create in-app and push alerts.
        </p>
      </div>
      {notificationPreferencesError ? (
        <ApiFallback
          title="Unable to load notification preferences"
          message={notificationPreferencesError}
        />
      ) : (
        <div className="divide-y divide-border rounded-md border border-border">
          {[
            ['bidEvents', 'Bid activity', 'Bid submissions and outbid alerts.'],
            ['saleChanges', 'Sale changes', 'Won and lost sale outcomes.'],
            ['approvalRequests', 'Approval requests', 'Customer bids awaiting broker review.'],
            ['paymentDue', 'Payment due', 'Invoices that become overdue.'],
            ['syncFailures', 'Sync failures', 'Auction account syncs that fail after retries.'],
          ].map(([key, label, description]) => {
            const preferenceKey = key as keyof NotificationPreferences;
            const enabled = notificationPreferences?.[preferenceKey] ?? true;
            return (
              <label
                key={key}
                className="flex cursor-pointer items-center justify-between gap-4 p-4"
              >
                <span>
                  <span className="block text-sm font-medium text-textPrimary">{label}</span>
                  <span className="mt-1 block text-sm text-textSecondary">{description}</span>
                </span>
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-gold"
                  checked={enabled}
                  disabled={savingPreferences || !notificationPreferences}
                  onChange={async () => {
                    if (!notificationPreferences) return;
                    setSavingPreferences(true);
                    try {
                      await patchRequest<NotificationPreferences, Partial<NotificationPreferences>>(
                        '/notifications/preferences',
                        { [preferenceKey]: !enabled },
                      );
                      window.location.reload();
                    } catch (error) {
                      showToast({
                        title: 'Preference update failed',
                        description:
                          error instanceof Error
                            ? error.message
                            : 'Unable to update notification preferences.',
                        variant: 'error',
                      });
                    } finally {
                      setSavingPreferences(false);
                    }
                  }}
                />
              </label>
            );
          })}
        </div>
      )}
    </Card>
  );
}
