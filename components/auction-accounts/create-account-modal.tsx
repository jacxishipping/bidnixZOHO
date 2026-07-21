'use client';

import { FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Loader2, X } from 'lucide-react';
import { usePost, useGet } from '@/hooks/useApi';
import { get } from '@/lib/api';
import {
  AccountSetupProgress,
  AccountSetupStatus,
} from '@/components/auction-accounts/account-setup-progress';

type CreatedAuctionAccount = {
  id: string;
  platform: 'copart' | 'iaai' | string;
};

type AuctionAccountStatusRow = {
  id: string;
  lastRunStatus: string | null;
  lastSessionExpiresAt: string | null;
  lastRunDetails?: {
    authenticated?: boolean;
    cookieExpiresAt?: string | null;
    extractedData?: string | null;
  } | null;
  lastExtractedValue?: string | null;
};

type AuctionAccountStatusResponse = {
  data: AuctionAccountStatusRow[];
};

const wait = (delayMs: number) => new Promise((resolve) => setTimeout(resolve, delayMs));

const WIZARD_STEPS = [
  {
    id: 1,
    title: 'Account Details',
    description: 'Choose the owner dealership and auction platform.',
  },
  {
    id: 2,
    title: 'Credentials',
    description: 'Enter the login email and password for the auction account.',
  },
  {
    id: 3,
    title: 'Review & Link',
    description: 'Confirm details and connect the account.',
  },
] as const;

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
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);
  const [stepError, setStepError] = useState<string | null>(null);
  const [isPollingSetup, setIsPollingSetup] = useState(false);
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

  const { execute, loading, error, reset } = usePost<CreatedAuctionAccount>('/auction-accounts');

  const isLocked = loading || isPollingSetup || setupProgress?.status === 'saving';
  const isSubmittingFlow = setupProgress?.status === 'saving' || setupProgress?.status === 'saved';

  if (!open) return null;

  const resetForm = () => {
    setEmail('');
    setPassword('');
    setDealerId('');
    setPlatform('copart');
    setCurrentStep(1);
    setStepError(null);
  };

  const handleClose = () => {
    if (isLocked) {
      return;
    }

    reset();
    setSetupProgress(null);
    setStepError(null);
    setCurrentStep(1);
    if (setupProgress?.status === 'saved') {
      resetForm();
    }

    onClose();
  };

  const goToNextStep = () => {
    if (currentStep === 1 && !dealerId) {
      setStepError('Select an owner dealership before moving to the next step.');
      return;
    }

    if (currentStep === 2) {
      if (!email.trim()) {
        setStepError('Enter the auction login email to continue.');
        return;
      }

      if (!password.trim()) {
        setStepError('Enter the auction login password to continue.');
        return;
      }
    }

    setStepError(null);
    setCurrentStep((prev) => (prev < 3 ? ((prev + 1) as 1 | 2 | 3) : prev));
  };

  const goToPreviousStep = () => {
    setStepError(null);
    setCurrentStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3) : prev));
  };

  const waitForCopartSessionReadiness = async (accountId: string) => {
    const timeoutAt = Date.now() + 3 * 60 * 1000;

    while (Date.now() < timeoutAt) {
      const response = await get<AuctionAccountStatusResponse>(
        '/auction-accounts?limit=100&offset=0&platform=copart',
      );
      const account = response.data.find((item) => item.id === accountId);

      if (account) {
        const lastRunStatus = (account.lastRunStatus ?? '').toLowerCase();
        const authenticated = Boolean(account.lastRunDetails?.authenticated);
        const cookieExpiry =
          account.lastRunDetails?.cookieExpiresAt ?? account.lastSessionExpiresAt;

        if (lastRunStatus === 'failed') {
          throw new Error(
            account.lastRunDetails?.extractedData ??
              account.lastExtractedValue ??
              'Copart verification failed. Confirm the account credentials and complete any Copart verification requirements before retrying.',
          );
        }

        if (lastRunStatus === 'success' && authenticated && Boolean(cookieExpiry)) {
          return;
        }
      }

      await wait(4000);
    }

    throw new Error(
      'Timed out waiting for Copart session token/cookies. The account is created, but sync is still running.',
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (currentStep !== 3) {
      goToNextStep();
      return;
    }

    if (!dealerId) {
      setCurrentStep(1);
      setStepError('Please select an owner dealership for this account.');
      return;
    }

    if (!email.trim() || !password.trim()) {
      setCurrentStep(2);
      setStepError('Both login email and password are required.');
      return;
    }

    setStepError(null);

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
      const createdAccount = await execute({
        dealerId,
        platform,
        email,
        password,
        status: 'active',
      });

      onSuccess();
      setPassword('');

      if (createdAccount.platform === 'copart') {
        setIsPollingSetup(true);
        setSetupProgress({
          status: 'saving',
          platform: submittedPlatform,
          email: submittedEmail,
          dealerName: submittedDealerName,
          message:
            'Account created. Waiting for Copart verification to finish and store session token/cookies.',
        });

        await waitForCopartSessionReadiness(createdAccount.id);
      }

      setSetupProgress({
        status: 'saved',
        platform: submittedPlatform,
        email: submittedEmail,
        dealerName: submittedDealerName,
        message:
          submittedPlatform === 'copart'
            ? 'Copart verification completed. Session token/cookies and account health are now stored.'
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
    } finally {
      setIsPollingSetup(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
      onClick={handleClose}
    >
      <div
        className="relative w-full max-w-2xl rounded-xl border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-background/95 p-5 backdrop-blur">
          <h2 className="text-xl font-bold tracking-tight">Add Auction Account</h2>
          <Button
            variant="ghost"
            size="icon"
            onClick={handleClose}
            disabled={isLocked}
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

            {!isSubmittingFlow ? (
              <>
                <div className="rounded-lg border border-border bg-background/40 p-4">
                  <div className="grid gap-2 sm:grid-cols-3">
                    {WIZARD_STEPS.map((step) => {
                      const isComplete = step.id < currentStep;
                      const isCurrent = step.id === currentStep;

                      return (
                        <div
                          key={step.id}
                          className={`rounded border p-3 text-xs ${isCurrent ? 'border-gold bg-gold/10' : isComplete ? 'border-success/40 bg-success/10' : 'border-border bg-background'}`}
                        >
                          <p
                            className={`font-semibold ${isCurrent ? 'text-gold' : isComplete ? 'text-success' : 'text-textSecondary'}`}
                          >
                            Step {step.id}
                          </p>
                          <p className="mt-1 text-sm font-medium text-textPrimary">{step.title}</p>
                          <p className="mt-1 text-textSecondary">{step.description}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {currentStep === 1 ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2 sm:col-span-2">
                      <label className="text-sm font-medium">Owner Dealership</label>
                      <select
                        required
                        value={dealerId}
                        onChange={(e) => {
                          setDealerId(e.target.value);
                          setStepError(null);
                        }}
                        disabled={isLocked || setupProgress?.status === 'saved'}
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

                    <div className="space-y-2 sm:col-span-2">
                      <label className="text-sm font-medium">Platform</label>
                      <div className="flex rounded border border-border bg-background p-1">
                        <button
                          type="button"
                          className={`flex-1 rounded py-1.5 text-sm transition-colors ${platform === 'copart' ? 'border border-border bg-card font-semibold text-gold shadow-sm' : 'text-textSecondary hover:text-textPrimary'}`}
                          disabled={isLocked || setupProgress?.status === 'saved'}
                          onClick={() => {
                            setPlatform('copart');
                            setStepError(null);
                          }}
                        >
                          Copart
                        </button>
                        <button
                          type="button"
                          className={`flex-1 rounded py-1.5 text-sm transition-colors ${platform === 'iaai' ? 'border border-border bg-card font-semibold text-gold shadow-sm' : 'text-textSecondary hover:text-textPrimary'}`}
                          disabled={isLocked || setupProgress?.status === 'saved'}
                          onClick={() => {
                            setPlatform('iaai');
                            setStepError(null);
                          }}
                        >
                          IAAI
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}

                {currentStep === 2 ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2 sm:col-span-2">
                      <label className="text-sm font-medium">Login Email</label>
                      <input
                        required
                        type="email"
                        placeholder="buyer@example.com"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          setStepError(null);
                        }}
                        disabled={isLocked || setupProgress?.status === 'saved'}
                        className="w-full rounded border border-border bg-background p-2.5 text-sm outline-none focus:border-gold focus:ring-1 focus:ring-gold"
                      />
                    </div>

                    <div className="space-y-2 sm:col-span-2">
                      <label className="text-sm font-medium">Login Password</label>
                      <input
                        required
                        type="password"
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          setStepError(null);
                        }}
                        disabled={isLocked || setupProgress?.status === 'saved'}
                        className="w-full rounded border border-border bg-background p-2.5 text-sm outline-none focus:border-gold focus:ring-1 focus:ring-gold"
                      />
                    </div>
                  </div>
                ) : null}

                {currentStep === 3 ? (
                  <div className="space-y-3 rounded-lg border border-border bg-background/50 p-4">
                    <h3 className="text-sm font-semibold text-textPrimary">Review Account Setup</h3>
                    <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                      <p className="text-textSecondary">Dealership</p>
                      <p className="font-medium text-textPrimary">
                        {selectedDealer?.name ?? 'Not selected'}
                      </p>
                      <p className="text-textSecondary">Platform</p>
                      <p className="font-medium text-textPrimary">{platform.toUpperCase()}</p>
                      <p className="text-textSecondary">Login Email</p>
                      <p className="font-medium text-textPrimary">{email || 'Not entered'}</p>
                      <p className="text-textSecondary">Password</p>
                      <p className="font-medium text-textPrimary">
                        {password ? '••••••••' : 'Not entered'}
                      </p>
                    </div>
                    <p className="text-xs text-textSecondary">
                      Copart accounts run live verification after creation and stay on this dialog
                      until session token/cookies are persisted.
                    </p>
                  </div>
                ) : null}

                {stepError ? (
                  <div className="bg-danger/10 border-danger/30 text-danger rounded border p-3 text-sm">
                    {stepError}
                  </div>
                ) : null}
              </>
            ) : null}

            {setupProgress ? <AccountSetupProgress {...setupProgress} /> : null}

            {isSubmittingFlow ? (
              <div className="pt-4">
                <Button
                  type={setupProgress?.status === 'saved' ? 'button' : 'submit'}
                  className="w-full"
                  disabled={isLocked && setupProgress?.status !== 'saved'}
                  onClick={setupProgress?.status === 'saved' ? handleClose : undefined}
                >
                  {isLocked ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {isLocked
                    ? createdAccountButtonLabel(platform)
                    : setupProgress?.status === 'saved'
                      ? 'Done'
                      : 'Add Account'}
                </Button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={goToPreviousStep}
                  disabled={currentStep === 1 || isLocked}
                >
                  Back
                </Button>

                {currentStep < 3 ? (
                  <Button type="button" onClick={goToNextStep} disabled={isLocked}>
                    Next Step
                  </Button>
                ) : (
                  <Button type="submit" disabled={isLocked}>
                    Link Account
                  </Button>
                )}
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}

function createdAccountButtonLabel(platform: string) {
  if (platform === 'copart') {
    return 'Linking Copart Account...';
  }

  return 'Adding Account...';
}
