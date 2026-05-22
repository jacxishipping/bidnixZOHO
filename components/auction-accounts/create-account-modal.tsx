'use client';

import { FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Loader2, X } from 'lucide-react';
import { usePost, useGet } from '@/hooks/useApi';
import {
  AccountSetupProgress,
  AccountSetupStatus,
} from '@/components/auction-accounts/account-setup-progress';

type CreateAccountModalProps = {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
};

export function CreateAccountModal({ open, onClose, onSuccess }: CreateAccountModalProps) {
  const [platform, setPlatform] = useState('copart');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [dealerId, setDealerId] = useState('');
  const [setupProgress, setSetupProgress] = useState<{
    status: AccountSetupStatus;
    platform: string;
    email: string;
    dealerName: string | null;
    message: string;
  } | null>(null);

  // Fetch dealers to assign this account to
  const { data: dealersRes } = useGet<any>(open ? '/dealers?limit=100' : null);
  const dealers = dealersRes?.data || [];
  const selectedDealer = dealers.find((dealer: any) => dealer.id === dealerId);

  const { execute, loading, error, reset } = usePost<any>('/auction-accounts');

  if (!open) return null;

  const resetForm = () => {
    setEmail('');
    setPassword('');
    setDealerId('');
    setPlatform('copart');
  };

  const handleClose = () => {
    reset();
    setSetupProgress(null);
    if (setupProgress?.status === 'saved') {
      resetForm();
    }

    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dealerId) {
      alert('Please select an owner dealership for this account.');
      return;
    }

    const submittedPlatform = platform;
    const submittedEmail = email;
    const submittedDealerName = selectedDealer?.name ?? null;

    setSetupProgress({
      status: 'saving',
      platform: submittedPlatform,
      email: submittedEmail,
      dealerName: submittedDealerName,
      message: 'Saving encrypted credentials and creating the auction account.',
    });

    try {
      await execute({
        dealerId,
        platform,
        email,
        password,
        status: 'active',
      });
      onSuccess();
      setPassword('');
      setSetupProgress({
        status: 'saved',
        platform: submittedPlatform,
        email: submittedEmail,
        dealerName: submittedDealerName,
        message:
          submittedPlatform === 'copart'
            ? 'Account saved. Copart verification is running in the background and the stored account row will update with login health, session expiry, and auction counts.'
            : 'Account saved. It is ready to manage from the stored account list.',
      });
    } catch (err) {
      // Error handled by hook
      const message = err instanceof Error ? err.message : 'Unable to create auction account.';
      setSetupProgress({
        status: 'failed',
        platform: submittedPlatform,
        email: submittedEmail,
        dealerName: submittedDealerName,
        message,
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
      onClick={handleClose}
    >
      <div
        className="relative w-full max-w-md rounded-xl border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-background/95 p-5 backdrop-blur">
          <h2 className="text-xl font-bold tracking-tight">Add Auction Account</h2>
          <Button
            variant="ghost"
            size="icon"
            onClick={handleClose}
            className="opacity-70 hover:opacity-100"
          >
            <X size={20} />
          </Button>
        </div>

        <div className="p-6">
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="bg-danger/10 border-danger/30 text-danger rounded border p-3 text-sm">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium">Owner Dealership</label>
              <select
                required
                value={dealerId}
                onChange={(e) => setDealerId(e.target.value)}
                disabled={loading || setupProgress?.status === 'saved'}
                className="w-full rounded border border-border bg-background p-2.5 text-sm outline-none focus:border-gold focus:ring-1 focus:ring-gold"
              >
                <option value="" disabled>
                  -- Select Dealership --
                </option>
                {dealers.map((d: any) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <p className="text-xs text-textSecondary">
                Accounts must be bound to a dealership before they can be shared.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Platform</label>
              <div className="flex rounded border border-border bg-background p-1">
                <button
                  type="button"
                  className={`flex-1 rounded py-1.5 text-sm transition-colors ${platform === 'copart' ? 'border border-border bg-card font-semibold text-gold shadow-sm' : 'text-textSecondary hover:text-textPrimary'}`}
                  disabled={loading || setupProgress?.status === 'saved'}
                  onClick={() => setPlatform('copart')}
                >
                  Copart
                </button>
                <button
                  type="button"
                  className={`flex-1 rounded py-1.5 text-sm transition-colors ${platform === 'iaai' ? 'border border-border bg-card font-semibold text-gold shadow-sm' : 'text-textSecondary hover:text-textPrimary'}`}
                  disabled={loading || setupProgress?.status === 'saved'}
                  onClick={() => setPlatform('iaai')}
                >
                  IAAI
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Login Email</label>
              <input
                required
                type="email"
                placeholder="buyer@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading || setupProgress?.status === 'saved'}
                className="w-full rounded border border-border bg-background p-2.5 text-sm outline-none focus:border-gold focus:ring-1 focus:ring-gold"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Login Password</label>
              <input
                required
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={loading || setupProgress?.status === 'saved'}
                className="w-full rounded border border-border bg-background p-2.5 text-sm outline-none focus:border-gold focus:ring-1 focus:ring-gold"
              />
            </div>

            {setupProgress ? <AccountSetupProgress {...setupProgress} /> : null}

            <div className="pt-4">
              <Button
                type={setupProgress?.status === 'saved' ? 'button' : 'submit'}
                className="w-full"
                disabled={loading}
                onClick={setupProgress?.status === 'saved' ? handleClose : undefined}
              >
                {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {loading
                  ? 'Adding Account...'
                  : setupProgress?.status === 'saved'
                    ? 'Done'
                    : 'Add Account'}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
