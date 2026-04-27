'use client';

import { FormEvent, useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useGet, usePatch } from '@/hooks/useApi';
import { useAuthStore } from '@/store/auth-store';
import type { CurrentUserProfile, UpdateProfilePayload } from '@/shared/types';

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
  ownedDealers: profile.dealerProfile?.ownedDealers.map((dealer) => ({ id: dealer.id, name: dealer.name })) ?? [],
});

const formatDate = (value: string) => new Date(value).toLocaleDateString('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

const getRoleDescription = (profile: CurrentUserProfile) => {
  if (profile.user.role === 'dealer') {
    const dealerCount = profile.dealerProfile?.ownedDealers.length ?? 0;
    return dealerCount === 1 ? 'Manage your account and dealership details.' : 'Manage your account and the dealerships you own.';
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
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const { data, loading, error } = useGet<CurrentUserProfile>('/profile');
  const { execute, loading: saving, error: saveError, errorInfo } = usePatch<CurrentUserProfile, UpdateProfilePayload>('/profile');
  const setUser = useAuthStore((state) => state.setUser);

  useEffect(() => {
    if (!data) {
      return;
    }

    setProfile(data);
    setForm(mapProfileToForm(data));
    setLocalError(null);
  }, [data]);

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
      const existingDealer = profile.dealerProfile?.ownedDealers.find((currentDealer) => currentDealer.id === dealer.id);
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
      createdAt: updatedProfile.user.createdAt,
    });
    setSuccessMessage('Profile updated successfully.');
  };

  const profileError = localError ?? saveError;

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader title="Profile" description={profile ? getRoleDescription(profile) : 'Manage your account details.'} />

        {loading ? <PageSkeleton cards={2} rows={6} /> : null}
        {error && !loading ? <ApiFallback title="Unable to load your profile" message={error} /> : null}

        {!loading && !error && profile ? (
          <form className="space-y-6" onSubmit={handleSubmit}>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
              <Card className="space-y-6 p-4 sm:p-6">
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold text-textPrimary">Account Details</h2>
                  <p className="text-sm text-textSecondary">Update the information used across your account.</p>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <label className="space-y-2 text-sm font-medium text-textPrimary">
                    <span>Full Name</span>
                    <Input
                      value={form.name}
                      onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                      placeholder="Enter your full name"
                    />
                    {errorInfo?.fieldErrors.name ? <p className="text-xs text-red-600">{errorInfo.fieldErrors.name.join(', ')}</p> : null}
                  </label>

                  <label className="space-y-2 text-sm font-medium text-textPrimary">
                    <span>Email Address</span>
                    <Input
                      type="email"
                      value={form.email}
                      onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                      placeholder="Enter your email address"
                    />
                    {errorInfo?.fieldErrors.email ? <p className="text-xs text-red-600">{errorInfo.fieldErrors.email.join(', ')}</p> : null}
                  </label>
                </div>

                <div className="space-y-4 rounded-xl border border-border bg-background/60 p-4">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-textPrimary">Security</h3>
                    <p className="text-sm text-textSecondary">Leave these blank if you do not want to change your password.</p>
                  </div>

                  <div className="grid gap-4 md:grid-cols-3">
                    <label className="space-y-2 text-sm font-medium text-textPrimary">
                      <span>Current Password</span>
                      <Input
                        type="password"
                        value={form.currentPassword}
                        onChange={(event) => setForm((current) => ({ ...current, currentPassword: event.target.value }))}
                        placeholder="Current password"
                      />
                      {errorInfo?.fieldErrors.currentPassword ? <p className="text-xs text-red-600">{errorInfo.fieldErrors.currentPassword.join(', ')}</p> : null}
                    </label>

                    <label className="space-y-2 text-sm font-medium text-textPrimary">
                      <span>New Password</span>
                      <Input
                        type="password"
                        value={form.newPassword}
                        onChange={(event) => setForm((current) => ({ ...current, newPassword: event.target.value }))}
                        placeholder="New password"
                      />
                      {errorInfo?.fieldErrors.newPassword ? <p className="text-xs text-red-600">{errorInfo.fieldErrors.newPassword.join(', ')}</p> : null}
                    </label>

                    <label className="space-y-2 text-sm font-medium text-textPrimary">
                      <span>Confirm Password</span>
                      <Input
                        type="password"
                        value={form.confirmPassword}
                        onChange={(event) => setForm((current) => ({ ...current, confirmPassword: event.target.value }))}
                        placeholder="Confirm new password"
                      />
                    </label>
                  </div>
                </div>

                {profile.dealerProfile ? (
                  <div className="space-y-4 rounded-xl border border-border bg-background/60 p-4">
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-textPrimary">Dealerships</h3>
                      <p className="text-sm text-textSecondary">Keep the dealership names you own up to date.</p>
                    </div>

                    <div className="space-y-4">
                      {form.ownedDealers.map((dealer, index) => (
                        <label key={dealer.id} className="space-y-2 text-sm font-medium text-textPrimary">
                          <span>Dealership {index + 1}</span>
                          <Input
                            value={dealer.name}
                            onChange={(event) => {
                              const nextValue = event.target.value;
                              setForm((current) => ({
                                ...current,
                                ownedDealers: current.ownedDealers.map((currentDealer) => currentDealer.id === dealer.id
                                  ? { ...currentDealer, name: nextValue }
                                  : currentDealer),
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
                <Card className="space-y-4 p-4 sm:p-6">
                  <div className="space-y-1">
                    <h2 className="text-lg font-semibold text-textPrimary">Account Summary</h2>
                    <p className="text-sm text-textSecondary">Your current role and membership details.</p>
                  </div>

                  <div className="space-y-3 text-sm text-textSecondary">
                    <div className="flex items-center justify-between gap-4">
                      <span>Role</span>
                      <span className="font-medium capitalize text-textPrimary">{profile.user.role}</span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span>Member Since</span>
                      <span className="font-medium text-textPrimary">{formatDate(profile.user.createdAt)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span>Last Updated</span>
                      <span className="font-medium text-textPrimary">{formatDate(profile.user.updatedAt)}</span>
                    </div>
                  </div>
                </Card>

                {profile.brokerProfile ? (
                  <Card className="space-y-4 p-4 sm:p-6">
                    <div className="space-y-1">
                      <h2 className="text-lg font-semibold text-textPrimary">Broker Details</h2>
                      <p className="text-sm text-textSecondary">These details are assigned to your broker account.</p>
                    </div>

                    <div className="space-y-3 text-sm text-textSecondary">
                      <div className="flex items-center justify-between gap-4">
                        <span>Broker Code</span>
                        <span className="font-medium text-textPrimary">{profile.brokerProfile.brokerCode}</span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span>Dealer</span>
                        <span className="font-medium text-textPrimary">{profile.brokerProfile.dealer.name}</span>
                      </div>
                    </div>
                  </Card>
                ) : null}

                {profile.customerProfile ? (
                  <Card className="space-y-4 p-4 sm:p-6">
                    <div className="space-y-1">
                      <h2 className="text-lg font-semibold text-textPrimary">Customer Details</h2>
                      <p className="text-sm text-textSecondary">These details are assigned to your customer account.</p>
                    </div>

                    <div className="space-y-3 text-sm text-textSecondary">
                      <div className="flex items-center justify-between gap-4">
                        <span>Customer Code</span>
                        <span className="font-medium text-textPrimary">{profile.customerProfile.customerCode ?? 'Not assigned'}</span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span>Dealer</span>
                        <span className="font-medium text-textPrimary">{profile.customerProfile.dealer.name}</span>
                      </div>
                    </div>
                  </Card>
                ) : null}

                {profile.dealerProfile ? (
                  <Card className="space-y-4 p-4 sm:p-6">
                    <div className="space-y-1">
                      <h2 className="text-lg font-semibold text-textPrimary">Ownership</h2>
                      <p className="text-sm text-textSecondary">You currently own {profile.dealerProfile.ownedDealers.length} dealership{profile.dealerProfile.ownedDealers.length === 1 ? '' : 's'}.</p>
                    </div>
                  </Card>
                ) : null}
              </div>
            </div>
          </form>
        ) : null}
      </section>
    </AppShell>
  );
}