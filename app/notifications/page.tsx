'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Bell, CheckCheck, ExternalLink } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useGet } from '@/hooks/useApi';
import { patch } from '@/lib/api';
import type { NotificationEvent, PaginatedResponse } from '@/shared/types';

const PAGE_SIZE = 25;

const formatDateTime = (value: string) => new Date(value).toLocaleString('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

const getRouteHref = (notification: NotificationEvent) => {
  const route = typeof notification.data?.route === 'string' ? notification.data.route : null;
  const entityId = typeof notification.data?.id === 'string' ? notification.data.id : null;

  if (!route) {
    return null;
  }

  if (entityId && route.includes('[id]')) {
    return route.replace('[id]', entityId);
  }

  return route;
};

export default function NotificationsPage() {
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);
  const [notifications, setNotifications] = useState<NotificationEvent[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const query = useMemo(() => {
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: '0' });
    if (showUnreadOnly) {
      params.set('unreadOnly', 'true');
    }
    return `/notifications?${params.toString()}`;
  }, [showUnreadOnly]);

  const { data, loading, error } = useGet<PaginatedResponse<NotificationEvent>>(query);

  useEffect(() => {
    setNotifications(data?.data ?? []);
  }, [data]);

  const unreadCount = notifications.filter((notification) => !notification.readAt).length;

  const markRead = async (notificationId: string) => {
    setActionError(null);
    setMarkingId(notificationId);

    try {
      const updated = await patch<NotificationEvent, Record<string, never>>(`/notifications/${notificationId}/read`, {});
      setNotifications((current) => current.map((notification) => notification.id === notificationId ? updated : notification));
    } catch (notificationError) {
      setActionError(notificationError instanceof Error ? notificationError.message : 'Unable to mark notification as read.');
    } finally {
      setMarkingId(null);
    }
  };

  const markAllRead = async () => {
    setActionError(null);
    setMarkingAll(true);

    try {
      await patch<{ updated: number }, Record<string, never>>('/notifications/read-all', {});
      const readAt = new Date().toISOString();
      setNotifications((current) => current.map((notification) => ({ ...notification, readAt: notification.readAt ?? readAt })));
    } catch (notificationError) {
      setActionError(notificationError instanceof Error ? notificationError.message : 'Unable to mark all notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title="Notifications"
          description="Bid updates, system alerts, and account notices across your workspace."
          actions={(
            <div className="flex flex-wrap items-center gap-2">
              <Button variant={showUnreadOnly ? 'outline' : 'ghost'} onClick={() => setShowUnreadOnly((current) => !current)}>
                {showUnreadOnly ? 'Show All' : 'Unread Only'}
              </Button>
              <Button onClick={() => void markAllRead()} disabled={markingAll || unreadCount === 0}>
                {markingAll ? 'Updating...' : 'Mark All Read'}
              </Button>
            </div>
          )}
        />

        <div className="grid gap-4 md:grid-cols-3">
          <Card className="space-y-2 p-4 sm:p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">Loaded</p>
            <p className="text-2xl font-semibold text-textPrimary">{data?.total ?? notifications.length}</p>
            <p className="text-sm text-textSecondary">Recent notifications in the current feed.</p>
          </Card>
          <Card className="space-y-2 p-4 sm:p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">Unread</p>
            <p className="text-2xl font-semibold text-textPrimary">{unreadCount}</p>
            <p className="text-sm text-textSecondary">Items that still need attention.</p>
          </Card>
          <Card className="space-y-2 p-4 sm:p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">Mode</p>
            <p className="text-2xl font-semibold text-textPrimary">{showUnreadOnly ? 'Unread' : 'All'}</p>
            <p className="text-sm text-textSecondary">Use the filter to focus only on open alerts.</p>
          </Card>
        </div>

        {loading ? <PageSkeleton cards={3} rows={6} /> : null}
        {error && !loading ? <ApiFallback title="Unable to load notifications" message={error} /> : null}
        {actionError ? <Card className="p-4 text-sm text-red-600">{actionError}</Card> : null}

        {!loading && !error ? (
          <div className="space-y-3">
            {notifications.length === 0 ? (
              <Card className="space-y-3 p-8 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-background text-textSecondary">
                  <Bell size={20} />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-textPrimary">No notifications right now</h2>
                  <p className="text-sm text-textSecondary">New bid alerts and system messages will show up here.</p>
                </div>
              </Card>
            ) : (
              notifications.map((notification) => {
                const routeHref = getRouteHref(notification);

                return (
                  <Card key={notification.id} className="space-y-4 p-4 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold text-textPrimary">{notification.title}</h2>
                          <Badge tone={notification.readAt ? 'muted' : 'warning'}>
                            {notification.readAt ? 'Read' : 'Unread'}
                          </Badge>
                        </div>
                        <p className="text-sm text-textSecondary">{notification.body}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {!notification.readAt ? (
                          <Button variant="outline" onClick={() => void markRead(notification.id)} disabled={markingId === notification.id}>
                            <CheckCheck size={16} className="mr-2" />
                            {markingId === notification.id ? 'Saving...' : 'Mark Read'}
                          </Button>
                        ) : null}
                        {routeHref ? (
                          <Link href={routeHref} className="inline-flex items-center justify-center rounded-lg bg-textPrimary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                            Open
                            <ExternalLink size={16} className="ml-2" />
                          </Link>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs text-textSecondary">
                      <span className="uppercase tracking-wider">{notification.type.replace(/_/g, ' ')}</span>
                      <span>{formatDateTime(notification.createdAt)}</span>
                    </div>
                  </Card>
                );
              })
            )}
          </div>
        ) : null}
      </section>
    </AppShell>
  );
}