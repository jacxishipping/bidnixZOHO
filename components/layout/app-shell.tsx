 'use client';

import { ReactNode, useCallback, useRef, useState } from 'react';
import { Sidebar } from '@/components/layout/sidebar';
import { TopHeader } from '@/components/layout/top-header';

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);

  const closeMobileSidebar = useCallback(() => {
    setMobileSidebarOpen(false);
    requestAnimationFrame(() => {
      menuButtonRef.current = document.getElementById('mobile-nav-trigger') as HTMLButtonElement | null;
      menuButtonRef.current?.focus();
    });
  }, []);

  return (
    <div className="min-h-screen bg-background text-textPrimary md:flex">
      <Sidebar mobileOpen={mobileSidebarOpen} onMobileClose={closeMobileSidebar} />
      <div className="flex min-h-screen flex-1 flex-col">
        <TopHeader
          onMenuClick={() => setMobileSidebarOpen((current) => !current)}
        />
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
