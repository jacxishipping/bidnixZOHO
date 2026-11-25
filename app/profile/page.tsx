'use client';

import { FormEvent, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useGet, usePatch } from '@/hooks/useApi';
import { delete as deleteRequest, post, SESSION_ID_STORAGE_KEY } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import type { AuthSession, CurrentUserProfile, UpdateProfilePayload } from '@/shared/types';

type DealerFormState = {
  id: string;
  name: string;
};

type ProfileFormState = {
  name: string;
  email: string;
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  ownedDealers: DealerFormState[];
};

type MfaSetup = {
  manualKey: string;
  otpauthUrl: string;
};

const createEmptyForm = (): ProfileFormState => ({
  name: '',
  email: '',
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
  ownedDealers: [],
});

const mapProfileToForm = (profile: CurrentUserProfile): ProfileFormState => ({
  name: profile.user.name,
  email: profile.user.email,
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
  ownedDealers:
    profile.dealerProfile?.ownedDealers.map((dealer) => ({ id: dealer.id, name: dealer.name })) ??
    [],
});

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

const getSessionBrowserLabel = (userAgent?: string | null) => {
  const normalized = userAgent?.toLowerCase() ?? '';

  if (!normalized) {
    return 'Unknown browser';
  }

  if (normalized.includes('edg/')) {
    return 'Edge';
  }

  if (normalized.includes('opr/') || normalized.includes('opera')) {
    return 'Opera';
  }

  if (normalized.includes('chrome/') && !normalized.includes('edg/')) {
    return 'Chrome';
  }

  if (normalized.includes('firefox/')) {
    return 'Firefox';
  }

  if (normalized.includes('safari/') && !normalized.includes('chrome/')) {
    return 'Safari';
  }

  return 'Browser';
};

const getSessionOperatingSystemLabel = (userAgent?: string | null) => {
  const normalized = userAgent?.toLowerCase() ?? '';

  if (!normalized) {
    return 'Unknown OS';
  }

  if (normalized.includes('iphone') || normalized.includes('ipad') || normalized.includes('ios')) {
    return 'iOS';
  }

  if (normalized.includes('android')) {
    return 'Android';
  }

  if (normalized.includes('mac os x') || normalized.includes('macintosh')) {
    return 'macOS';
  }

  if (normalized.includes('windows')) {
    return 'Windows';
  }

  if (normalized.includes('linux')) {
    return 'Linux';
  }

  return 'Unknown OS';
};

const getSessionDeviceTypeLabel = (userAgent?: string | null) => {
  const normalized = userAgent?.toLowerCase() ?? '';

  if (!normalized) {
    return 'Unknown device';
  }

  if (normalized.includes('ipad') || normalized.includes('tablet')) {
    return 'Tablet';
  }

  if (
    normalized.includes('mobile') ||
    normalized.includes('iphone') ||
    normalized.includes('android')
  ) {
    return 'Mobile device';
  }

  return 'Desktop device';
};

const getSessionDeviceLabel = (userAgent?: string | null) => {
  const browser = getSessionBrowserLabel(userAgent);
  const operatingSystem = getSessionOperatingSystemLabel(userAgent);

  if (browser === 'Unknown browser' && operatingSystem === 'Unknown OS') {
    return 'Unknown device';
  }

  if (operatingSystem === 'Unknown OS') {
    return browser;
  }

  return `${browser} on ${operatingSystem}`;
};

const getRoleDescription = (profile: CurrentUserProfile) => {
  if (profile.user.role === 'dealer') {
    const dealerCount = profile.dealerProfile?.ownedDealers.length ?? 0;
    return dealerCount === 1
      ? 'Manage your account and dealership details.'
      : 'Manage your account and the dealerships you own.';
  }

  if (profile.user.role === 'broker') {
    return 'Manage your account details and review your assigned broker information.';
  }

  if (profile.user.role === 'customer') {
    return 'Manage your account details and review your customer access information.';
  }

  return 'Manage your account details and security settings.';
};

export default function ProfilePage() {
  const [profile, setProfile] = useState<CurrentUserProfile | null>(null);
  const [form, setForm] = useState<ProfileFormState>(createEmptyForm());
  const [sessions, setSessions] = useState<AuthSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);
  const [revokingAllSessions, setRevokingAllSessions] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [mfaSetup, setMfaSetup] = useState<MfaSetup | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaDisablePassword, setMfaDisablePassword] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [mfaLoading, setMfaLoading] = useState(false);
  const { data, loading, error } = useGet<CurrentUserProfile>('/profile');
  const {
    data: sessionsData,
    loading: sessionsLoading,
    error: sessionsError,
  } = useGet<AuthSession[]>('/auth/sessions');
  const {
    execute,
    loading: saving,
    error: saveError,
    errorInfo,
  } = usePatch<CurrentUserProfile, UpdateProfilePayload>('/profile');
  const setUser = useAuthStore((state) => state.setUser);
  const logout = useAuthStore((state) => state.logout);

  useEffect(() => {
    if (!data) {
      return;
    }

    setProfile(data);
    setForm(mapProfileToForm(data));
    setLocalError(null);
  }, [data]);

  useEffect(() => {
    setSessions(sessionsData ?? []);
  }, [sessionsData]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    setCurrentSessionId(localStorage.getItem(SESSION_ID_STORAGE_KEY));
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!profile) {
      return;
    }

    setSuccessMessage(null);
    setLocalError(null);

    if (form.newPassword && form.newPassword !== form.confirmPassword) {
      setLocalError('New password and confirmation do not match.');
      return;
    }

    const payload: UpdateProfilePayload = {};
    const trimmedName = form.name.trim();
    const normalizedEmail = form.email.trim().toLowerCase();

    if (trimmedName !== profile.user.name) {
      payload.name = trimmedName;
    }

    if (normalizedEmail !== profile.user.email) {
      payload.email = normalizedEmail;
    }

    if (form.newPassword) {
      payload.currentPassword = form.currentPassword;
      payload.newPassword = form.newPassword;
    }

    const changedDealers = form.ownedDealers.filter((dealer) => {
      const existingDealer = profile.dealerProfile?.ownedDealers.find(
        (currentDealer) => currentDealer.id === dealer.id,
      );
      return existingDealer && existingDealer.name !== dealer.name.trim();
    });

    if (changedDealers.length > 0) {
      payload.ownedDealers = changedDealers.map((dealer) => ({
        id: dealer.id,
        name: dealer.name.trim(),
      }));
    }

    if (Object.keys(payload).length === 0) {
      setSuccessMessage('No changes to save.');
      return;
    }

    const updatedProfile = await execute(payload);
    setProfile(updatedProfile);
    setForm(mapProfileToForm(updatedProfile));
    setUser({
      id: updatedProfile.user.id,
      name: updatedProfile.user.name,
      email: updatedProfile.user.email,
      role: updatedProfile.user.role,
      emailVerifiedAt: updatedProfile.user.emailVerifiedAt,
      createdAt: updatedProfile.user.createdAt,
      impersonatedBy: null,
      supportReason: null,
    });

    if (payload.newPassword) {
      setSuccessMessage('Password updated. Redirecting you to sign in again...');
      window.setTimeout(() => logout(), 800);
      return;
    }

    if (payload.email) {
      setSuccessMessage('Profile updated. Check your inbox to verify the new email address.');
      return;
    }

    setSuccessMessage('Profile updated successfully.');
  };

  const handleRevokeSession = async (sessionId: string) => {
    setLocalError(null);
    setSuccessMessage(null);
    setRevokingSessionId(sessionId);

    try {
      await deleteRequest<void>(`/auth/sessions/${sessionId}`);
      setSessions((current) => current.filter((session) => session.id !== sessionId));

      if (sessionId === currentSessionId) {
        setSuccessMessage('Current session revoked. Redirecting to sign in again...');
        window.setTimeout(() => logout(), 400);
        return;
      }

      setSuccessMessage('Session revoked successfully.');
    } catch (sessionError) {
      setLocalError(
        sessionError instanceof Error ? sessionError.message : 'Unable to revoke the session.',
      );
    } finally {
      setRevokingSessionId(null);
    }
  };

  const handleSignOutEverywhere = async () => {
    setLocalError(null);
    setSuccessMessage(null);
    setRevokingAllSessions(true);

    try {
      await post<void, Record<string, never>>('/auth/logout-all', {});
      setSessions([]);
      setSuccessMessage('All sessions revoked. Redirecting to sign in again...');
      window.setTimeout(() => logout(), 400);
    } catch (sessionError) {
      setLocalError(
        sessionError instanceof Error ? sessionError.message : 'Unable to revoke active sessions.',
      );
    } finally {
      setRevokingAllSessions(false);
    }
  };

  const profileError = localError ?? saveError;
  const mfaEligible = profile?.user.role === 'admin' || profile?.user.role === 'dealer';

  const startMfaSetup = async () => {
    setLocalError(null);
    setMfaLoading(true);
    try {
      const setup = await post<MfaSetup, Record<string, never>>('/auth/mfa/setup', {});
      setMfaSetup(setup);
      setMfaCode('');
      setRecoveryCodes(null);
    } catch (mfaError) {
      setLocalError(mfaError instanceof Error ? mfaError.message : 'Unable to start MFA setup.');
    } finally {
      setMfaLoading(false);
    }
  };

  const confirmMfaSetup = async () => {
    setLocalError(null);
    setMfaLoading(true);
    try {
      const result = await post<{ recoveryCodes: string[] }, { code: string }>(
        '/auth/mfa/confirm',
        { code: mfaCode },
      );
      setRecoveryCodes(result.recoveryCodes);
      setMfaSetup(null);
      setMfaCode('');
      setProfile((current) =>
        current
          ? { ...current, user: { ...current.user, mfaEnabledAt: new Date().toISOString() } }
          : current,
      );
    } catch (mfaError) {
      setLocalError(mfaError instanceof Error ? mfaError.message : 'Unable to confirm MFA setup.');
    } finally {
      setMfaLoading(false);
    }
  };

  const disableMfa = async () => {
    setLocalError(null);
    setMfaLoading(true);
    try {
      await post<void, { code: string; password: string }>('/auth/mfa/disable', {
        code: mfaCode,
        password: mfaDisablePassword,
      });
      setMfaCode('');
      setMfaDisablePassword('');
      setProfile((current) =>
        current ? { ...current, user: { ...current.user, mfaEnabledAt: null } } : current,
      );
      setSuccessMessage('Multi-factor authentication disabled.');
    } catch (mfaError) {
      setLocalError(mfaError instanceof Error ? mfaError.message : 'Unable to disable MFA.');
    } finally {
      setMfaLoading(false);
    }
  };

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title="Profile"
          description={profile ? getRoleDescription(profile) : 'Manage your account details.'}
        />

        {loading ? <PageSkeleton cards={2} rows={6} /> : null}
        {error && !loading ? (
          <ApiFallback title="Unable to load your profile" message={error} />
        ) : null}

        {!loading && !error && profile ? (
          <form className="space-y-6" onSubmit={handleSubmit}>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
              <Card className="space-y-6 p-4 sm:p-6">
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold text-textPrimary">Account Details</h2>
                  <p className="text-sm text-textSecondary">
                    Update the information used across your account.
                  </p>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <label className="space-y-2 text-sm font-medium text-textPrimary">
                    <span>Full Name</span>
                    <Input
                      value={form.name}
                      onChange={(event) =>
                        setForm((current) => ({ ...current, name: event.target.value }))
                      }
                      placeholder="Enter your full name"
                    />
                    {errorInfo?.fieldErrors.name ? (
                      <p className="text-xs text-red-600">
                        {errorInfo.fieldErrors.name.join(', ')}
                      </p>
                    ) : null}
                  </label>

                  <label className="space-y-2 text-sm font-medium text-textPrimary">
                    <span>Email Address</span>
                    <Input
                      type="email"
                      value={form.email}
                      onChange={(event) =>
                        setForm((current) => ({ ...current, email: event.target.value }))
                      }
                      placeholder="Enter your email address"
                    />
                    {errorInfo?.fieldErrors.email ? (
                      <p className="text-xs text-red-600">
                        {errorInfo.fieldErrors.email.join(', ')}
                      </p>
                    ) : null}
                  </label>
                </div>

                <div className="space-y-4 rounded-xl border border-border bg-background/60 p-4">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-textPrimary">Security</h3>
                    <p className="text-sm text-textSecondary">
                      Leave these blank if you do not want to change your password. Changing your
                      password signs out every active session.
                    </p>
                  </div>

                  <div className="grid gap-4 md:grid-cols-3">
                    <label className="space-y-2 text-sm font-medium text-textPrimary">
                      <span>Current Password</span>
                      <Input
                        type="password"
                        value={form.currentPassword}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            currentPassword: event.target.value,
                          }))
                        }
                        placeholder="Current password"
                      />
                      {errorInfo?.fieldErrors.currentPassword ? (
                        <p className="text-xs text-red-600">
                          {errorInfo.fieldErrors.currentPassword.join(', ')}
                        </p>
                      ) : null}
                    </label>

                    <label className="space-y-2 text-sm font-medium text-textPrimary">
                      <span>New Password</span>
                      <Input
                        type="password"
                        value={form.newPassword}
                        onChange={(event) =>
                          setForm((current) => ({ ...current, newPassword: event.target.value }))
                        }
                        placeholder="New password"
                      />
                      {errorInfo?.fieldErrors.newPassword ? (
                        <p className="text-xs text-red-600">
                          {errorInfo.fieldErrors.newPassword.join(', ')}
                        </p>
                      ) : null}
                    </label>

                    <label className="space-y-2 text-sm font-medium text-textPrimary">
                      <span>Confirm Password</span>
                      <Input
                        type="password"
                        value={form.confirmPassword}
                        onChange={(event) =>
                          setForm((current) => ({
                            ...current,
                            confirmPassword: event.target.value,
                          }))
                        }
                        placeholder="Confirm new password"
                      />
                    </label>
                  </div>
                </div>

                {profile.dealerProfile ? (
                  <div className="space-y-4 rounded-xl border border-border bg-background/60 p-4">
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-textPrimary">Dealerships</h3>
                      <p className="text-sm text-textSecondary">
                        Keep the dealership names you own up to date.
                      </p>
                    </div>

                    <div className="space-y-4">
                      {form.ownedDealers.map((dealer, index) => (
                        <label
                          key={dealer.id}
                          className="space-y-2 text-sm font-medium text-textPrimary"
                        >
                          <span>Dealership {index + 1}</span>
                          <Input
                            value={dealer.name}
                            onChange={(event) => {
                              const nextValue = event.target.value;
                              setForm((current) => ({
                                ...current,
                                ownedDealers: current.ownedDealers.map((currentDealer) =>
                                  currentDealer.id === dealer.id
                                    ? { ...currentDealer, name: nextValue }
                                    : currentDealer,
                                ),
                              }));
                            }}
                            placeholder="Dealership name"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ) : null}

                {profileError ? <p className="text-sm text-red-600">{profileError}</p> : null}
                {successMessage ? <p className="text-sm text-green-700">{successMessage}</p> : null}

                <div className="flex justify-end">
                  <Button type="submit" disabled={saving}>
                    {saving ? 'Saving...' : 'Save Changes'}
                  </Button>
                </div>
              </Card>

              <div className="space-y-4">
                {mfaEligible ? (
                  <Card className="space-y-4 p-4 sm:p-6">
                    <div className="space-y-1">
                      <h2 className="text-lg font-semibold text-textPrimary">
                        Multi-Factor Authentication
                      </h2>
                      <p className="text-sm text-textSecondary">
                        Protect this privileged account with an authenticator app.
                      </p>
                    </div>
                    {profile.user.mfaEnabledAt ? (
                      <>
                        <p className="text-sm font-medium text-green-700">
                          Enabled {formatDate(profile.user.mfaEnabledAt)}
                        </p>
                        <Input
                          type="password"
                          value={mfaDisablePassword}
                          onChange={(event) => setMfaDisablePassword(event.target.value)}
                          placeholder="Current password"
                          autoComplete="current-password"
                        />
                        <Input
                          value={mfaCode}
                          onChange={(event) =>
                            setMfaCode(event.target.value.replace(/\s/g, '').toUpperCase())
                          }
                          placeholder="Authenticator or recovery code"
                          maxLength={10}
                          autoComplete="one-time-code"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          className="text-red-600 hover:text-red-700"
                          onClick={() => void disableMfa()}
                          disabled={mfaLoading || !mfaCode || !mfaDisablePassword}
                        >
                          {mfaLoading ? 'Disabling...' : 'Disable MFA'}
                        </Button>
                      </>
                    ) : mfaSetup ? (
                      <div className="space-y-4">
                        <div className="flex justify-center rounded-lg border border-border bg-white p-4">
                          <QRCodeSVG value={mfaSetup.otpauthUrl} size={180} />
                        </div>
                        <p className="break-all rounded-lg bg-background p-3 font-mono text-xs text-textPrimary">
                          {mfaSetup.manualKey}
                        </p>
                        <Input
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          value={mfaCode}
                          onChange={(event) =>
                            setMfaCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder="6-digit authenticator code"
                          maxLength={6}
                        />
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            onClick={() => void confirmMfaSetup()}
                            disabled={mfaLoading || mfaCode.length !== 6}
                          >
                            {mfaLoading ? 'Confirming...' : 'Confirm MFA'}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setMfaSetup(null)}
                            disabled={mfaLoading}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        onClick={() => void startMfaSetup()}
                        disabled={mfaLoading}
                      >
                        {mfaLoading ? 'Preparing...' : 'Set Up MFA'}
                      </Button>
                    )}
                    {recoveryCodes ? (
                      <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
                        <p className="text-sm font-semibold text-amber-900">
                          Save your recovery codes now.
                        </p>
                        <div className="grid grid-cols-2 gap-2 font-mono text-sm text-amber-950">
                          {recoveryCodes.map((code) => (
                            <span key={code}>{code}</span>
                          ))}
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setRecoveryCodes(null)}
                        >
                          I Have Saved These Codes
                        </Button>
                      </div>
                    ) : null}
                  </Card>
                ) : null}
                <Card className="space-y-4 p-4 sm:p-6">
                  <div className="space-y-1">
                    <h2 className="text-lg font-semibold text-textPrimary">Account Summary</h2>
                    <p className="text-sm text-textSecondary">
                      Your current role and membership details.
                    </p>
                  </div>

                  <div className="space-y-3 text-sm text-textSecondary">
                    <div className="flex items-center justify-between gap-4">
                      <span>Role</span>
                      <span className="font-medium capitalize text-textPrimary">
                        {profile.user.role}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span>Member Since</span>
                      <span className="font-medium text-textPrimary">
                        {formatDate(profile.user.createdAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span>Email Verification</span>
                      <span className="font-medium text-textPrimary">
                        {profile.user.emailVerifiedAt ? 'Verified' : 'Pending verification'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span>Last Updated</span>
                      <span className="font-medium text-textPrimary">
                        {formatDate(profile.user.updatedAt)}
                      </span>
                    </div>
                  </div>
                </Card>

                {profile.brokerProfile ? (
                  <Card className="space-y-4 p-4 sm:p-6">
                    <div className="space-y-1">
                      <h2 className="text-lg font-semibold text-textPrimary">Broker Details</h2>
                      <p className="text-sm text-textSecondary">
                        These details are assigned to your broker account.
                      </p>
                    </div>

                    <div className="space-y-3 text-sm text-textSecondary">
                      <div className="flex items-center justify-between gap-4">
                        <span>Broker Code</span>
                        <span className="font-medium text-textPrimary">
                          {profile.brokerProfile.brokerCode}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span>Dealer</span>
                        <span className="font-medium text-textPrimary">
                          {profile.brokerProfile.dealer.name}
                        </span>
                      </div>
                    </div>
                  </Card>
                ) : null}

                {profile.customerProfile ? (
                  <Card className="space-y-4 p-4 sm:p-6">
                    <div className="space-y-1">
                      <h2 className="text-lg font-semibold text-textPrimary">Customer Details</h2>
                      <p className="text-sm text-textSecondary">
                        These details are assigned to your customer account.
                      </p>
                    </div>

                    <div className="space-y-3 text-sm text-textSecondary">
                      <div className="flex items-center justify-between gap-4">
                        <span>Customer Code</span>
                        <span className="font-medium text-textPrimary">
                          {profile.customerProfile.customerCode ?? 'Not assigned'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span>Dealer</span>
                        <span className="font-medium text-textPrimary">
                          {profile.customerProfile.dealer.name}
                        </span>
                      </div>
                    </div>
                  </Card>
                ) : null}

                {profile.dealerProfile ? (
                  <Card className="space-y-4 p-4 sm:p-6">
                    <div className="space-y-1">
                      <h2 className="text-lg font-semibold text-textPrimary">Ownership</h2>
                      <p className="text-sm text-textSecondary">
                        You currently own {profile.dealerProfile.ownedDealers.length} dealership
                        {profile.dealerProfile.ownedDealers.length === 1 ? '' : 's'}.
                      </p>
                    </div>
                  </Card>
                ) : null}

                <Card className="space-y-4 p-4 sm:p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <h2 className="text-lg font-semibold text-textPrimary">Active Sessions</h2>
                      <p className="text-sm text-textSecondary">
                        Review signed-in sessions and revoke any you no longer trust.
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      onClick={() => void handleSignOutEverywhere()}
                      disabled={revokingAllSessions || sessionsLoading || sessions.length === 0}
                    >
                      {revokingAllSessions ? 'Signing out...' : 'Sign Out Everywhere'}
                    </Button>
                  </div>

                  {sessionsError ? <p className="text-sm text-red-600">{sessionsError}</p> : null}
                  {sessionsLoading ? (
                    <p className="text-sm text-textSecondary">Loading sessions...</p>
                  ) : null}
                  {!sessionsLoading && !sessionsError && sessions.length === 0 ? (
                    <p className="text-sm text-textSecondary">No active sessions found.</p>
                  ) : null}

                  {!sessionsLoading && !sessionsError && sessions.length > 0 ? (
                    <div className="space-y-3">
                      {sessions.map((session) => {
                        const isCurrentSession = session.id === currentSessionId;
                        const deviceLabel = getSessionDeviceLabel(session.userAgent);
                        const deviceTypeLabel = getSessionDeviceTypeLabel(session.userAgent);

                        return (
                          <div
                            key={session.id}
                            className="space-y-3 rounded-xl border border-border bg-background/60 p-4"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="space-y-1 text-sm text-textSecondary">
                                <p className="font-medium text-textPrimary">
                                  {isCurrentSession ? 'Current session' : deviceLabel}
                                </p>
                                <p>
                                  {deviceTypeLabel}
                                  {session.ipAddress ? ` • IP ${session.ipAddress}` : ''}
                                </p>
                                <p>Started {formatDateTime(session.createdAt)}</p>
                                <p>Last used {formatDateTime(session.lastUsedAt)}</p>
                                <p>Expires {formatDateTime(session.expiresAt)}</p>
                                {session.userAgent ? (
                                  <p className="max-w-xl truncate text-xs">
                                    User agent: {session.userAgent}
                                  </p>
                                ) : null}
                              </div>
                              <Button
                                variant="ghost"
                                className="text-red-600 hover:text-red-700"
                                onClick={() => void handleRevokeSession(session.id)}
                                disabled={revokingAllSessions || revokingSessionId === session.id}
                              >
                                {revokingSessionId === session.id
                                  ? 'Revoking...'
                                  : isCurrentSession
                                    ? 'Sign Out'
                                    : 'Revoke'}
                              </Button>
                            </div>
                            <p className="text-xs text-textSecondary">
                              Session ID: {session.id}
                              {isCurrentSession
                                ? ' • This browser can sign out all other sessions from here.'
                                : ''}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </Card>
              </div>
            </div>
          </form>
        ) : null}
      </section>
    </AppShell>
  );
}
