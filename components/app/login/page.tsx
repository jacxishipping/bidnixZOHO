'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import { ApiError, getApiBaseUrl, post } from '@/lib/api';
import { getDefaultRouteForRole } from '@/lib/role-access';
import { useAuthStore } from '@/store/auth-store';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

const getLoginErrorMessage = (
  error: unknown,
  apiBaseUrl: string | null,
  mode: 'account' | 'broker',
) => {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      if (mode === 'broker') {
        return 'Invalid access code. Check the 8-digit code and try again.';
      }

      if (error.message.includes('8-digit broker code')) {
        return 'This account must sign in with an 8-digit access code.';
      }

      return 'Invalid email or password.';
    }

    if (error.status === 403 && error.message.includes('Verify your email')) {
      return 'Verify your email before signing in.';
    }

    if (error.status === 429) {
      return 'Too many sign-in attempts. Wait a minute and try again.';
    }

    if (error.status >= 500) {
      return 'The sign-in service is temporarily unavailable. Try again in a moment.';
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

  return 'Unable to sign in right now. Please try again.';
};

export default function LoginPage() {
  const router = useRouter();
  const login = useAuthStore((state) => state.login);
  const [apiBaseUrl, setApiBaseUrl] = useState<string | null>(null);
  const [mode, setMode] = useState<'account' | 'broker'>('account');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [brokerCode, setBrokerCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);

  useEffect(() => {
    setApiBaseUrl(getApiBaseUrl());
  }, []);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setVerificationMessage(null);

    const normalizedEmail = email.trim();
    const normalizedBrokerCode = brokerCode.trim();

    if (mode === 'broker') {
      if (!/^\d{8}$/.test(normalizedBrokerCode)) {
        setError('Enter a valid 8-digit broker code.');
        setLoading(false);
        return;
      }
    } else if (!normalizedEmail) {
      setError('Enter a valid email address.');
      setLoading(false);
      return;
    }

    if (!apiBaseUrl) {
      setError(
        'The frontend API URL is not configured. Set NEXT_PUBLIC_API_URL and reload the app.',
      );
      setLoading(false);
      return;
    }

    try {
      if (mode === 'broker') {
        await login({ brokerCode: normalizedBrokerCode });
      } else {
        await login({ email: normalizedEmail, password });
        if (normalizedEmail !== email) {
          setEmail(normalizedEmail);
        }
      }
      router.replace(getDefaultRouteForRole(useAuthStore.getState().user?.role));
    } catch (err) {
      setError(getLoginErrorMessage(err, apiBaseUrl, mode));
    } finally {
      setLoading(false);
    }
  };

  const passwordHasEdgeWhitespace = password.length > 0 && password !== password.trim();
  const canResendVerification =
    mode === 'account' && Boolean(email.trim()) && error?.includes('Verify your email') === true;

  const resendVerification = async () => {
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      setError('Enter your email address to resend verification.');
      return;
    }

    setResending(true);
    setVerificationMessage(null);

    try {
      const response = await post<{ message: string }, { email: string }>(
        '/auth/resend-verification',
        { email: normalizedEmail },
      );
      setVerificationMessage(response.message);
    } catch (resendError) {
      setError(getLoginErrorMessage(resendError, apiBaseUrl, mode));
    } finally {
      setResending(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-textPrimary">Sign in</h1>
          <p className="text-sm text-textSecondary">Use your account to access the dashboard.</p>
          <p className="text-sm text-textSecondary">
            Need to browse public Copart inventory first?{' '}
            <Link href="/vehicle-search" className="font-medium text-gold hover:underline">
              Open the public vehicle search
            </Link>
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-lg bg-card p-1">
          <Button
            type="button"
            variant={mode === 'account' ? 'primary' : 'outline'}
            onClick={() => {
              setMode('account');
              setError(null);
              setVerificationMessage(null);
            }}
          >
            Email Login
          </Button>
          <Button
            type="button"
            variant={mode === 'broker' ? 'primary' : 'outline'}
            onClick={() => {
              setMode('broker');
              setError(null);
              setVerificationMessage(null);
            }}
          >
            Broker Code
          </Button>
        </div>

        <form className="space-y-4" onSubmit={onSubmit}>
          {mode === 'broker' ? (
            <div className="space-y-2">
              <label className="text-sm font-medium text-textPrimary" htmlFor="brokerCode">
                Broker 8-digit code
              </label>
              <Input
                id="brokerCode"
                type="text"
                inputMode="numeric"
                maxLength={8}
                value={brokerCode}
                onChange={(event) =>
                  setBrokerCode(event.target.value.replace(/\D/g, '').slice(0, 8))
                }
                required
              />
              <p className="text-xs text-textSecondary">
                Enter the 8-digit broker code assigned to the broker account.
              </p>
            </div>
          ) : (
            <>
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
                <p className="text-xs text-textSecondary">
                  Email is trimmed automatically before sign-in.
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-textPrimary" htmlFor="password">
                  Password
                </label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-textSecondary hover:text-textPrimary focus:outline-none focus:ring-2 focus:ring-gold"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {passwordHasEdgeWhitespace ? (
                  <p className="text-xs text-amber-700">
                    Your password includes leading or trailing spaces.
                  </p>
                ) : null}
                <div className="flex justify-end">
                  <Link
                    href={
                      email.trim()
                        ? `/reset-password?email=${encodeURIComponent(email.trim())}`
                        : '/reset-password'
                    }
                    className="text-xs font-medium text-gold hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
              </div>
            </>
          )}

          {error ? (
            <p
              aria-live="polite"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {error}
            </p>
          ) : null}

          {verificationMessage ? (
            <p
              aria-live="polite"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
            >
              {verificationMessage}
            </p>
          ) : null}

          {canResendVerification ? (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => void resendVerification()}
              disabled={resending}
            >
              {resending ? 'Sending verification...' : 'Resend verification email'}
            </Button>
          ) : null}

          <div className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-textSecondary">
            Backend target: {apiBaseUrl ?? 'Not configured'}
          </div>

          <Button className="w-full" disabled={loading || !apiBaseUrl} type="submit">
            {loading ? 'Signing in...' : mode === 'broker' ? 'Sign in with code' : 'Sign in'}
          </Button>
        </form>
      </Card>
    </main>
  );
}
