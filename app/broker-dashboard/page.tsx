'use client';

import { redirect } from 'next/navigation';

/** @deprecated The broker dashboard has moved to the main overview page. */
export default function BrokerDashboardPage() {
  redirect('/');
}
