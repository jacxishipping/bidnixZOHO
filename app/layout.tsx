import type { Metadata } from 'next';
import './globals.css';
import { AuthGuard } from '@/components/auth/auth-guard';
import { ToastProvider } from '@/components/ui/toast-provider';

export const metadata: Metadata = {
  title: 'SaaS Admin Panel',
  description: 'Scalable admin panel starter using Next.js App Router',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <ToastProvider>
          <AuthGuard>{children}</AuthGuard>
        </ToastProvider>
      </body>
    </html>
  );
}
