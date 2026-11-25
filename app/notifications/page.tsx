'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Bell, CheckCheck, ExternalLink } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { AlertBanner } from '@/components/shared/alert-banner';
import { ApiFallback } from '@/components/shared/api-fallback';
import { EmptyState } from '@/components/shared/empty-state';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useGet } from '@/hooks/useApi';
import { patch } from '@/lib/api';
import type { NotificationEvent, PaginatedResponse } from '@/shared/types';
import { ACTIONABLE_NOTIFICATION_TYPES } from '@/lib/notification-constants';

const PAGE_SIZE = 25;

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString('en-US', {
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
    return '/notifications';
  }

  if (entityId && route === '/lot/[id]') {
    return `/vehicles/${entityId}`;
  }

  if (entityId && route.includes('[id]')) {
    return route.replace('[id]', entityId);
  }

  return route.startsWith('/') ? route : '/notifications';
};

export default function NotificationsPage() {
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);
  const [showActionableOnly, setShowActionableOnly] = useState(false);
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
      const updated = await patch<NotificationEvent, Record<string, never>>(
        `/notifications/${notificationId}/read`,
        {},
      );
      setNotifications((current) =>
        current.map((notification) =>
          notification.id === notificationId ? updated : notification,
        ),
      );
    } catch (notificationError) {
      setActionError(
        notificationError instanceof Error
          ? notificationError.message
          : 'Unable to mark notification as read.',
      );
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
      setNotifications((current) =>
        current.map((notification) => ({ ...notification, readAt: notification.readAt ?? readAt })),
      );
    } catch (notificationError) {
      setActionError(
        notificationError instanceof Error
          ? notificationError.message
          : 'Unable to mark all notifications as read.',
      );
    } finally {
      setMarkingAll(false);
    }
  };

  const filteredNotifications = showActionableOnly
    ? notifications.filter((n) => ACTIONABLE_NOTIFICATION_TYPES.has(n.type))
    : notifications;

  const needsActionGroup = filteredNotifications.filter((n) =>
    ACTIONABLE_NOTIFICATION_TYPES.has(n.type),
  );
  const updatesGroup = filteredNotifications.filter(
    (n) => !ACTIONABLE_NOTIFICATION_TYPES.has(n.type),
  );

  const renderNotificationCard = (notification: NotificationEvent) => {
    const routeHref = getRouteHref(notification);
    const isActionable = ACTIONABLE_NOTIFICATION_TYPES.has(notification.type);

    return (
      <Card
        key={notification.id}
        className={`space-y-4 p-4 sm:p-6 ${isActionable && !notification.readAt ? 'border-amber-200' : ''}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {isActionable ? (
                <AlertTriangle size={16} className="shrink-0 text-amber-600" />
              ) : null}
              <h2 className="text-base font-semibold text-textPrimary">{notification.title}</h2>
              <Badge tone={notification.readAt ? 'muted' : isActionable ? 'critical' : 'warning'}>
                {notification.readAt ? 'Read' : 'Unread'}
              </Badge>
            </div>
            <p className="text-sm text-textSecondary">{notification.body}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!notification.readAt ? (
              <Button
                variant="outline"
                onClick={() => void markRead(notification.id)}
                disabled={markingId === notification.id}
              >
                <CheckCheck size={16} className="mr-2" />
                {markingId === notification.id ? 'Saving...' : 'Mark Read'}
              </Button>
            ) : null}
            {routeHref ? (
              <Link
                href={routeHref}
                className="inline-flex items-center justify-center rounded-lg bg-textPrimary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              >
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
  };

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title="Notifications"
          description="Bid updates, system alerts, and account notices across your workspace."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant={showActionableOnly ? 'outline' : 'ghost'}
                onClick={() => setShowActionableOnly((current) => !current)}
              >
                {showActionableOnly ? 'Show All' : 'Actionable Only'}
              </Button>
              <Button
                variant={showUnreadOnly ? 'outline' : 'ghost'}
                onClick={() => setShowUnreadOnly((current) => !current)}
              >
                {showUnreadOnly ? 'Show All' : 'Unread Only'}
              </Button>
              <Button onClick={() => void markAllRead()} disabled={markingAll || unreadCount === 0}>
                {markingAll ? 'Updating...' : 'Mark All Read'}
              </Button>
            </div>
          }
        />

        <div className="grid gap-4 md:grid-cols-3">
          <Card className="space-y-2 p-4 sm:p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">
              Loaded
            </p>
            <p className="text-2xl font-semibold text-textPrimary">
              {data?.total ?? notifications.length}
            </p>
            <p className="text-sm text-textSecondary">Recent notifications in the current feed.</p>
          </Card>
          <Card className="space-y-2 p-4 sm:p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">
              Unread
            </p>
            <p className="text-2xl font-semibold text-textPrimary">{unreadCount}</p>
            <p className="text-sm text-textSecondary">Items that still need attention.</p>
          </Card>
          <Card className="space-y-2 p-4 sm:p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">
              Mode
            </p>
            <p className="text-2xl font-semibold text-textPrimary">
              {showUnreadOnly ? 'Unread' : 'All'}
            </p>
            <p className="text-sm text-textSecondary">
              Use the filter to focus only on open alerts.
            </p>
          </Card>
        </div>

        {loading ? <PageSkeleton cards={3} rows={6} /> : null}
        {error && !loading ? (
          <ApiFallback title="Unable to load notifications" message={error} />
        ) : null}
        {actionError ? <Card className="p-4 text-sm text-red-600">{actionError}</Card> : null}

        {!loading && !error ? (
          <div className="space-y-6">
            {filteredNotifications.length === 0 ? (
              <Card className="p-8">
                <EmptyState
                  icon={<Bell size={22} />}
                  title="No notifications right now"
                  description="New bid alerts and system messages will show up here."
                />
              </Card>
            ) : (
              <>
                {needsActionGroup.length > 0 ? (
                  <div className="space-y-3">
                    <AlertBanner
                      severity="warning"
                      title={`Needs Action (${needsActionGroup.length})`}
                      description="These notifications require your immediate attention."
                    />
                    {needsActionGroup.map(renderNotificationCard)}
                  </div>
                ) : null}

                {updatesGroup.length > 0 ? (
                  <div className="space-y-3">
                    {needsActionGroup.length > 0 ? (
                      <h3 className="text-sm font-semibold uppercase tracking-wider text-textSecondary">
                        Updates
                      </h3>
                    ) : null}
                    {updatesGroup.map(renderNotificationCard)}
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </section>
    </AppShell>
  );
}
