"use client";

import { ReactNode, useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LifeBuoy, ShieldAlert } from "lucide-react";
import { Sidebar } from "@/components/layout/sidebar";
import { TopHeader } from "@/components/layout/top-header";
import { KeyboardShortcutHelp } from "@/components/shared/keyboard-shortcut-help";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast-provider";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { post, SESSION_ID_STORAGE_KEY } from "@/lib/api";
import { getDefaultRouteForRole, hasRouteAccess } from "@/lib/role-access";
import { useAuthStore } from "@/store/auth-store";
import type { AuthResponse } from "@/shared/types";

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [stoppingImpersonation, setStoppingImpersonation] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);

  const closeMobileSidebar = useCallback(() => {
    setMobileSidebarOpen(false);
    requestAnimationFrame(() => {
      menuButtonRef.current = document.getElementById(
        "mobile-nav-trigger",
      ) as HTMLButtonElement | null;
      menuButtonRef.current?.focus();
    });
  }, []);

  const stopImpersonation = useCallback(async () => {
    setStoppingImpersonation(true);

    try {
      const response = await post<AuthResponse, Record<string, never>>(
        "/auth/stop-impersonation",
        {},
      );
      localStorage.setItem(SESSION_ID_STORAGE_KEY, response.session.id);
      setUser(response.user);
      showToast({
        title: "Returned to admin session",
        description: `Support impersonation ended for ${user?.email ?? "the current user"}.`,
        variant: "success",
      });
      router.replace(getDefaultRouteForRole(response.user.role));
    } catch (error) {
      showToast({
        title: "Unable to stop impersonation",
        description:
          error instanceof Error
            ? error.message
            : "Support session could not be ended.",
        variant: "error",
      });
    } finally {
      setStoppingImpersonation(false);
    }
  }, [router, setUser, showToast, user?.email]);

  const roleShortcuts = [
    ...(hasRouteAccess(user?.role, "/dealers")
      ? [
          {
            key: "g d",
            description: "Go to Dealers",
            handler: () => router.push("/dealers"),
          },
        ]
      : []),
    ...(hasRouteAccess(user?.role, "/bids")
      ? [
          {
            key: "g b",
            description: "Go to Bids",
            handler: () => router.push("/bids"),
          },
        ]
      : []),
    ...(hasRouteAccess(user?.role, "/notifications")
      ? [
          {
            key: "g n",
            description: "Go to Notifications",
            handler: () => router.push("/notifications"),
          },
        ]
      : []),
    {
      key: "/",
      description: "Focus search",
      handler: () => {
        const input =
          document.querySelector<HTMLInputElement>("#global-search");
        input?.focus();
      },
    },
    {
      key: "?",
      description: "Show keyboard shortcuts",
      handler: () => setShortcutsOpen((prev) => !prev),
    },
  ];

  useKeyboardShortcuts(roleShortcuts);

  return (
    <div className="bg-background text-textPrimary min-h-screen md:flex">
      <Sidebar
        mobileOpen={mobileSidebarOpen}
        onMobileClose={closeMobileSidebar}
      />
      <div className="flex min-h-screen flex-1 flex-col">
        <TopHeader
          onMenuClick={() => setMobileSidebarOpen((current) => !current)}
        />
        {user?.impersonatedBy ? (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 md:px-6 print:hidden">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-3">
                <div className="rounded-full bg-amber-100 p-2 text-amber-700">
                  <ShieldAlert className="h-4 w-4" />
                </div>
                <div className="space-y-1 text-sm">
                  <p className="font-semibold">Support impersonation active</p>
                  <p>
                    Acting as <span className="font-medium">{user.email}</span>{" "}
                    on behalf of{" "}
                    <span className="font-medium">
                      {user.impersonatedBy.email}
                    </span>
                    .
                  </p>
                  {user.supportReason ? (
                    <p className="text-xs text-amber-800">
                      Reason: {user.supportReason}
                    </p>
                  ) : null}
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                className="gap-2 self-start"
                onClick={() => void stopImpersonation()}
                disabled={stoppingImpersonation}
              >
                <LifeBuoy className="h-4 w-4" />
                {stoppingImpersonation ? "Restoring admin…" : "Return to admin"}
              </Button>
            </div>
          </div>
        ) : null}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-6 lg:p-8 print:max-w-none print:p-0">
          {children}
        </main>
      </div>

      <KeyboardShortcutHelp
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        shortcuts={roleShortcuts.map(({ key, description }) => ({
          key,
          description,
        }))}
      />
    </div>
  );
}
