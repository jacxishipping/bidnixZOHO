"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Gavel, Search } from "lucide-react";
import { ApiError, getApiBaseUrl, post } from "@/lib/api";
import { getDefaultRouteForRole } from "@/lib/role-access";
import { useAuthStore } from "@/store/auth-store";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";

const getLoginErrorMessage = (error: unknown, mode: "account" | "broker") => {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      if (mode === "broker") {
        return "Invalid access code. Check the 8-digit code and try again.";
      }

      if (error.message.includes("8-digit broker code")) {
        return "This account must sign in with an 8-digit access code.";
      }

      return "Invalid email or password.";
    }

    if (error.status === 403 && error.message.includes("Verify your email")) {
      return "Verify your email before signing in.";
    }

    if (error.status === 429) {
      return "Too many sign-in attempts. Wait a minute and try again.";
    }

    if (error.status >= 500) {
      return "The sign-in service is temporarily unavailable. Try again in a moment.";
    }

    return error.message;
  }

  if (error instanceof Error) {
    if (error.message.includes("Missing NEXT_PUBLIC_API_URL")) {
      return "The sign-in service is not available right now. Please try again shortly.";
    }

    if (error.message.includes("Failed to fetch")) {
      return "Unable to reach the sign-in service. Please check your connection and try again.";
    }

    return error.message;
  }

  return "Unable to sign in right now. Please try again.";
};

export default function LoginPage() {
  const router = useRouter();
  const login = useAuthStore((state) => state.login);
  const [apiBaseUrl, setApiBaseUrl] = useState<string | null>(null);
  const [mode, setMode] = useState<"account" | "broker">("account");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [brokerCode, setBrokerCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(
    null,
  );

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

    if (mode === "broker") {
      if (!/^\d{8}$/.test(normalizedBrokerCode)) {
        setError("Enter a valid 8-digit broker code.");
        setLoading(false);
        return;
      }
    } else if (!normalizedEmail) {
      setError("Enter a valid email address.");
      setLoading(false);
      return;
    }

    if (!apiBaseUrl) {
      setError(
        "The sign-in service is not available right now. Please try again shortly.",
      );
      setLoading(false);
      return;
    }

    try {
      if (mode === "broker") {
        await login({ brokerCode: normalizedBrokerCode });
      } else {
        await login({
          email: normalizedEmail,
          password,
          ...(mfaCode.trim() ? { mfaCode: mfaCode.trim() } : {}),
        });
        if (normalizedEmail !== email) {
          setEmail(normalizedEmail);
        }
      }
      router.replace(
        getDefaultRouteForRole(useAuthStore.getState().user?.role),
      );
    } catch (err) {
      setError(getLoginErrorMessage(err, mode));
    } finally {
      setLoading(false);
    }
  };

  const passwordHasEdgeWhitespace =
    password.length > 0 && password !== password.trim();
  const canResendVerification =
    mode === "account" &&
    Boolean(email.trim()) &&
    error?.includes("Verify your email") === true;

  const resendVerification = async () => {
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      setError("Enter your email address to resend verification.");
      return;
    }

    setResending(true);
    setVerificationMessage(null);

    try {
      const response = await post<{ message: string }, { email: string }>(
        "/auth/resend-verification",
        { email: normalizedEmail },
      );
      setVerificationMessage(response.message);
    } catch (resendError) {
      setError(getLoginErrorMessage(resendError, mode));
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-border bg-card/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            prefetch={false}
            className="flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/30"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-textPrimary text-white">
              <Gavel aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
            </span>
            <span
              translate="no"
              className="font-grotesk text-[17px] font-medium leading-none tracking-[-0.01em] text-textPrimary"
            >
              Bidnix
            </span>
          </Link>

          <nav
            aria-label="Sign in navigation"
            className="flex items-center gap-2 text-sm"
          >
            <Link
              href="/vehicle-search"
              prefetch={false}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 font-normal text-textSecondary transition-colors hover:bg-surfaceRaised hover:text-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/30"
            >
              <Search
                aria-hidden="true"
                className="h-4 w-4 text-textMuted"
                strokeWidth={1.5}
              />
              <span>Inventory</span>
            </Link>
            <Link
              href="/"
              prefetch={false}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 font-normal text-textSecondary transition-colors hover:bg-surfaceRaised hover:text-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/30"
            >
              <ArrowLeft
                aria-hidden="true"
                className="h-4 w-4 text-textMuted"
                strokeWidth={1.5}
              />
              <span>Home</span>
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <Card className="w-full max-w-md space-y-6">
          <div className="space-y-1.5">
            <h1 className="font-grotesk text-2xl font-bold tracking-tight text-textPrimary">
              Sign in to <span translate="no">Bidnix</span>
            </h1>
            <p className="text-sm text-textSecondary">
              Use your account to access the dashboard.
            </p>
            <p className="text-sm text-textSecondary">
              Need to browse public Copart inventory first?{" "}
              <Link
                href="/vehicle-search"
                prefetch={false}
                className="font-semibold text-goldText underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary"
              >
                Open the public vehicle search
              </Link>
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Sign-in method"
            className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-background p-1"
          >
            <Button
              id="tab-account-login"
              type="button"
              role="tab"
              aria-selected={mode === "account"}
              aria-controls="login-form-panel"
              variant={mode === "account" ? "primary" : "outline"}
              onClick={() => {
                setMode("account");
                setError(null);
                setVerificationMessage(null);
              }}
            >
              Email Login
            </Button>
            <Button
              id="tab-broker-login"
              type="button"
              role="tab"
              aria-selected={mode === "broker"}
              aria-controls="login-form-panel"
              variant={mode === "broker" ? "primary" : "outline"}
              onClick={() => {
                setMode("broker");
                setError(null);
                setVerificationMessage(null);
              }}
            >
              Broker Code
            </Button>
          </div>

          <form
            id="login-form-panel"
            role="tabpanel"
            aria-labelledby={
              mode === "broker" ? "tab-broker-login" : "tab-account-login"
            }
            className="space-y-4"
            onSubmit={onSubmit}
          >
            {mode === "broker" ? (
              <div className="space-y-2">
                <label
                  className="text-sm font-medium text-textPrimary"
                  htmlFor="brokerCode"
                >
                  Broker 8-digit code
                </label>
                <Input
                  id="brokerCode"
                  name="brokerCode"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  spellCheck={false}
                  maxLength={8}
                  placeholder="e.g. 12345678…"
                  value={brokerCode}
                  onChange={(event) =>
                    setBrokerCode(
                      event.target.value.replace(/\D/g, "").slice(0, 8),
                    )
                  }
                  required
                />
                <p className="text-xs text-textSecondary">
                  Enter the 8-digit broker code assigned to your broker account.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <label
                    className="text-sm font-medium text-textPrimary"
                    htmlFor="email"
                  >
                    Email
                  </label>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="name@company.com…"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                  <p className="text-xs text-textSecondary">
                    Email is trimmed automatically before sign-in.
                  </p>
                </div>

                <div className="space-y-2">
                  <label
                    className="text-sm font-medium text-textPrimary"
                    htmlFor="password"
                  >
                    Password
                  </label>
                  <PasswordInput
                    id="password"
                    name="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                  {passwordHasEdgeWhitespace ? (
                    <p className="text-xs text-amber-800">
                      Your password includes leading or trailing spaces.
                    </p>
                  ) : null}
                  <div className="flex justify-end">
                    <Link
                      href={
                        email.trim()
                          ? `/reset-password?email=${encodeURIComponent(email.trim())}`
                          : "/reset-password"
                      }
                      prefetch={false}
                      className="text-xs font-semibold text-goldText underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary"
                    >
                      Forgot password?
                    </Link>
                  </div>
                </div>

                <div className="space-y-2">
                  <label
                    className="text-sm font-medium text-textPrimary"
                    htmlFor="mfaCode"
                  >
                    Authenticator or recovery code
                  </label>
                  <Input
                    id="mfaCode"
                    name="mfaCode"
                    autoComplete="one-time-code"
                    spellCheck={false}
                    value={mfaCode}
                    onChange={(event) =>
                      setMfaCode(
                        event.target.value.replace(/\s/g, "").toUpperCase(),
                      )
                    }
                    placeholder="Only required when MFA is enabled…"
                    maxLength={10}
                  />
                </div>
              </>
            )}

            {error ? (
              <p
                role="alert"
                aria-live="polite"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                {error}
              </p>
            ) : null}

            {verificationMessage ? (
              <p
                aria-live="polite"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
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
                {resending
                  ? "Sending verification…"
                  : "Resend verification email"}
              </Button>
            ) : null}

            <Button
              className="w-full"
              disabled={loading || !apiBaseUrl}
              type="submit"
            >
              {loading
                ? "Signing in…"
                : mode === "broker"
                  ? "Sign in with code"
                  : "Sign in"}
            </Button>
          </form>
        </Card>
      </main>
    </div>
  );
}
