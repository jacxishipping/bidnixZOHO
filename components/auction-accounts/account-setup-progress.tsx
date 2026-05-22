import { AlertCircle, CheckCircle2, Circle, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export type AccountSetupStatus = 'saving' | 'saved' | 'failed';

type AccountSetupProgressProps = {
  status: AccountSetupStatus;
  platform: 'copart' | 'iaai' | string;
  email: string;
  dealerName?: string | null;
  message?: string | null;
  className?: string;
};

type StepState = 'done' | 'active' | 'pending' | 'failed';

type ProgressStep = {
  label: string;
  detail: string;
  state: StepState;
};

const formatPlatform = (platform: string) => platform.toUpperCase();

const getProgressValue = (status: AccountSetupStatus, platform: string) => {
  if (status === 'failed') return 100;
  if (status === 'saving') return 45;
  return platform === 'copart' ? 85 : 100;
};

const getSteps = (status: AccountSetupStatus, platform: string): ProgressStep[] => {
  const isCopart = platform === 'copart';

  return [
    {
      label: 'Details checked',
      detail: 'Dealer, platform, email, and password are ready to submit.',
      state: 'done',
    },
    {
      label: 'Credentials stored',
      detail:
        status === 'saving'
          ? 'Encrypting and saving the auction login.'
          : 'Encrypted credentials were saved to the account.',
      state: status === 'failed' ? 'failed' : status === 'saving' ? 'active' : 'done',
    },
    {
      label: isCopart ? 'Copart verification' : 'Account ready',
      detail: isCopart
        ? status === 'saved'
          ? 'Browser verification has started in the background.'
          : 'A browser session will verify login and collect account health.'
        : 'The account can now be assigned and used in dealer workflows.',
      state: status === 'failed' ? 'pending' : status === 'saved' ? 'done' : 'pending',
    },
    {
      label: isCopart ? 'Session details' : 'Stored account',
      detail: isCopart
        ? 'Login health, session expiry, account name, and auction counts appear in the stored account row.'
        : 'Stored account details appear in the account list.',
      state: status === 'failed' ? 'pending' : status === 'saved' ? 'active' : 'pending',
    },
  ];
};

const StepIcon = ({ state }: { state: StepState }) => {
  if (state === 'done') return <CheckCircle2 size={16} className="text-success" />;
  if (state === 'failed') return <AlertCircle size={16} className="text-danger" />;
  if (state === 'active') return <Loader2 size={16} className="animate-spin text-gold" />;
  return <Circle size={16} className="text-textSecondary" />;
};

export function AccountSetupProgress({
  status,
  platform,
  email,
  dealerName,
  message,
  className,
}: AccountSetupProgressProps) {
  const normalizedPlatform = platform.toLowerCase();
  const progressValue = getProgressValue(status, normalizedPlatform);
  const steps = getSteps(status, normalizedPlatform);
  const isFailed = status === 'failed';
  const isSaved = status === 'saved';

  return (
    <div
      className={cn(
        'rounded-lg border bg-background/70 p-4',
        isFailed ? 'border-danger/30' : isSaved ? 'border-success/30' : 'border-border',
        className,
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-textPrimary">
            {isFailed
              ? 'Account setup stopped'
              : isSaved
                ? 'Account setup in progress'
                : 'Adding auction account'}
          </p>
          <p className="mt-1 text-xs text-textSecondary">
            {formatPlatform(normalizedPlatform)} account for {dealerName || 'selected dealer'} ·{' '}
            {email || 'pending email'}
          </p>
        </div>
        <span
          className={cn(
            'text-xs font-medium',
            isFailed ? 'text-danger' : isSaved ? 'text-success' : 'text-gold',
          )}
        >
          {progressValue}%
        </span>
      </div>

      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-border"
        role="progressbar"
        aria-label="Auction account setup progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progressValue}
      >
        <div
          className={cn(
            'h-full rounded-full transition-all duration-500',
            isFailed ? 'bg-danger' : isSaved ? 'bg-success' : 'bg-gold',
          )}
          style={{ width: `${progressValue}%` }}
        />
      </div>

      {message ? (
        <p className={cn('mt-3 text-sm', isFailed ? 'text-danger' : 'text-textPrimary')}>
          {message}
        </p>
      ) : null}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {steps.map((step) => (
          <div key={step.label} className="flex gap-2">
            <div className="mt-0.5 shrink-0">
              <StepIcon state={step.state} />
            </div>
            <div>
              <p
                className={cn(
                  'text-sm font-medium',
                  step.state === 'pending' ? 'text-textSecondary' : 'text-textPrimary',
                )}
              >
                {step.label}
              </p>
              <p className="mt-0.5 text-xs leading-5 text-textSecondary">{step.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
