'use client';

import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Card } from '@/components/ui/card';
import { post } from '@/lib/api';

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Verifying your email...');

  useEffect(() => {
    const token = searchParams.get('token');

    if (!token) {
      setStatus('error');
      setMessage('The verification link is missing a token.');
      return;
    }

    void post<{ message: string }, { token: string }>('/auth/verify-email', { token })
      .then((response) => {
        setStatus('success');
        setMessage(response.message);
      })
      .catch((error: Error) => {
        setStatus('error');
        setMessage(error.message || 'Unable to verify this email link.');
      });
  }, [searchParams]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-textPrimary">Email Verification</h1>
          <p className="text-sm text-textSecondary">
            Finalize your account access before signing in.
          </p>
        </div>

        <div
          className={`rounded-lg border px-4 py-3 text-sm ${status === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : status === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-border bg-background text-textSecondary'}`}
        >
          {message}
        </div>

        <Link
          href="/login"
          className="inline-flex w-full items-center justify-center rounded-lg bg-textPrimary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
        >
          Return to login
        </Link>
      </Card>
    </main>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
