import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

type StepProgressProps = {
  steps: string[];
  currentStep: number;
  className?: string;
};

export function StepProgress({ steps, currentStep, className }: StepProgressProps) {
  return (
    <div
      className={cn('flex items-center gap-0', className)}
      role="list"
      aria-label="Progress steps"
    >
      {steps.map((step, index) => {
        const isCompleted = index < currentStep;
        const isCurrent = index === currentStep;

        return (
          <div key={index} className="flex flex-1 items-center" role="listitem">
            <div className="flex flex-col items-center gap-1.5">
              <div
                className={cn(
                  'flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold transition-colors',
                  isCompleted && 'bg-emerald-600 text-white',
                  isCurrent && 'bg-gold text-black ring-2 ring-gold/30',
                  !isCompleted && !isCurrent && 'bg-border text-textSecondary',
                )}
                aria-label={`${step}${isCompleted ? ' (completed)' : isCurrent ? ' (current)' : ' (pending)'}`}
              >
                {isCompleted ? <Check size={14} /> : <span>{index + 1}</span>}
              </div>
              <span
                className={cn(
                  'max-w-[80px] text-center text-[11px] leading-tight',
                  isCurrent ? 'font-medium text-textPrimary' : 'text-textSecondary',
                )}
              >
                {step}
              </span>
            </div>
            {index < steps.length - 1 ? (
              <div
                className={cn(
                  'mx-1 mb-5 h-0.5 flex-1 transition-colors',
                  isCompleted ? 'bg-emerald-600' : 'bg-border',
                )}
                aria-hidden="true"
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
