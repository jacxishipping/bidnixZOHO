'use client';

import Link from 'next/link';
import { FormEvent, Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ApiError, getApiBaseUrl, post } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';

const getPasswordResetErrorMessage = (
  error: unknown,
  apiBaseUrl: string | null,
  mode: 'request' | 'reset',
) => {
  if (error instanceof ApiError) {
    if (error.status === 400 && mode === 'reset') {
      return 'This password reset link is invalid or has expired. Request a new link.';
    }

    if (error.status === 429) {
      return 'Too many password reset attempts. Wait a minute and try again.';
    }

    if (error.status >= 500) {
      return 'The password reset service is temporarily unavailable. Try again shortly.';
    }

    return error.message;
  }

  if (error instanceof Error) {
    if (error.message.includes('Missing NEXT_PUBLIC_API_URL')) {
      return 'The frontend API URL is not configured. Set NEXT_PUBLIC_API_URL and reload the app.';
    }

    if (error.message.includes('Failed to fetch')) {
      return `Unable to reach the backend at ${apiBaseUrl ?? 'the configured API URL'}. Confirm the backend is running and the API URL is correct.`;
    }

    return error.message;
  }

  return mode === 'reset'
    ? 'Unable to reset your password right now.'
    : 'Unable to send reset instructions right now.';
};

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const [apiBaseUrl, setApiBaseUrl] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const token = searchParams.get('token')?.trim() ?? '';
  const mode = token ? 'reset' : 'request';

  useEffect(() => {
    setApiBaseUrl(getApiBaseUrl());
  }, []);

  useEffect(() => {
    if (mode === 'request') {
      setEmail(searchParams.get('email')?.trim() ?? '');
    }
  }, [mode, searchParams]);

  const submitRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      setError('Enter the email address on the account you want to recover.');
      return;
    }

    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      const response = await post<{ message: string }, { email: string }>('/auth/forgot-password', {
        email: normalizedEmail,
      });
      setEmail(normalizedEmail);
      setMessage(response.message);
    } catch (requestError) {
      setError(getPasswordResetErrorMessage(requestError, apiBaseUrl, 'request'));
    } finally {
      setLoading(false);
    }
  };

  const submitReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!token) {
      setError('This password reset link is invalid or has expired. Request a new link.');
      return;
    }

    if (newPassword.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      const response = await post<{ message: string }, { token: string; newPassword: string }>(
        '/auth/reset-password',
        {
          token,
          newPassword,
        },
      );
      setMessage(response.message);
      setNewPassword('');
      setConfirmPassword('');
    } catch (resetError) {
      setError(getPasswordResetErrorMessage(resetError, apiBaseUrl, 'reset'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-textPrimary">
            {mode === 'reset' ? 'Choose a new password' : 'Reset your password'}
          </h1>
          <p className="text-sm text-textSecondary">
            {mode === 'reset'
              ? 'Set a new password for your account. This will sign out existing sessions.'
              : 'Enter your email address and we will send password reset instructions if the account exists.'}
          </p>
          <p className="text-sm text-textSecondary">
            Back to{' '}
            <Link href="/login" className="font-medium text-gold hover:underline">
              sign in
            </Link>
          </p>
        </div>

        {error ? (
          <p
            aria-live="polite"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {error}
          </p>
        ) : null}

        {message ? (
          <p
            aria-live="polite"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
          >
            {message}
          </p>
        ) : null}

        {mode === 'reset' ? (
          <form className="space-y-4" onSubmit={submitReset}>
            <div className="space-y-2">
              <label className="text-sm font-medium text-textPrimary" htmlFor="newPassword">
                New password
              </label>
              <PasswordInput
                id="newPassword"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-textPrimary" htmlFor="confirmPassword">
                Confirm new password
              </label>
              <PasswordInput
                id="confirmPassword"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
              />
            </div>

            <div className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-textSecondary">
              Backend target: {apiBaseUrl ?? 'Not configured'}
            </div>

            <Button className="w-full" type="submit" disabled={loading || !apiBaseUrl}>
              {loading ? 'Updating password...' : 'Update password'}
            </Button>
          </form>
        ) : (
          <form className="space-y-4" onSubmit={submitRequest}>
            <div className="space-y-2">
              <label className="text-sm font-medium text-textPrimary" htmlFor="email">
                Email
              </label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </div>

            <div className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-textSecondary">
              Backend target: {apiBaseUrl ?? 'Not configured'}
            </div>

            <Button className="w-full" type="submit" disabled={loading || !apiBaseUrl}>
              {loading ? 'Sending instructions...' : 'Send reset instructions'}
            </Button>
          </form>
        )}
      </Card>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <ResetPasswordContent />
    </Suspense>
  );
}
