'use client';

import { useEffect, useMemo, useState } from 'react';
import { Bell, KeyRound, Users } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/shared/page-header';
import { AuctionAccountsTab } from '@/components/settings/auction-accounts-tab';
import { NotificationsTab } from '@/components/settings/notifications-tab';
import type { SettingsTab } from '@/components/settings/settings-shared';
import { UsersTab } from '@/components/settings/users-tab';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useAuthStore } from '@/store/auth-store';

export default function SettingsPage() {
  const currentUser = useAuthStore((state) => state.user);
  const [activeTab, setActiveTab] = useState<SettingsTab>('auction-accounts');

  const tabs = useMemo<{ key: SettingsTab; label: string; icon: typeof Users }[]>(() => {
    const notificationTab = { key: 'notifications' as const, label: 'Notifications', icon: Bell };
    if (currentUser?.role === 'admin') {
      return [{ key: 'users', label: 'User Management', icon: Users }, notificationTab];
    }
    if (currentUser?.role === 'dealer') {
      return [
        { key: 'auction-accounts', label: 'Auction Accounts', icon: KeyRound },
        notificationTab,
      ];
    }
    return [notificationTab];
  }, [currentUser?.role]);

  useEffect(() => {
    if (!tabs.some((tab) => tab.key === activeTab)) {
      setActiveTab(tabs[0]?.key ?? 'auction-accounts');
    }
  }, [activeTab, tabs]);

  const pageTitle = currentUser?.role === 'dealer' ? 'Dealership Settings' : 'Settings';
  const pageDescription =
    currentUser?.role === 'dealer'
      ? 'Manage your dealership auction platform integrations and review connected account health.'
      : 'Manage users and roles.';

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader title={pageTitle} description={pageDescription} />

        <SegmentedTabs
          tabs={tabs.map((tab) => ({
            id: tab.key,
            label: tab.label,
            icon: <tab.icon size={16} />,
          }))}
          value={activeTab}
          onChange={(tab) => setActiveTab(tab as SettingsTab)}
          ariaLabel="Settings workspace views"
        />

        {activeTab === 'notifications' ? <NotificationsTab /> : null}
        {activeTab === 'users' ? <UsersTab /> : null}
        {activeTab === 'auction-accounts' ? <AuctionAccountsTab /> : null}
      </section>
    </AppShell>
  );
}
