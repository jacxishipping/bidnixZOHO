'use client';

import { useEffect, useState } from 'react';
import { CheckSquare, Square, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

const STORAGE_KEY = 'jx-onboarding-dismissed';

const CHECKLIST_ITEMS = [
  'Add first dealer',
  'Create auction account',
  'Invite a broker',
  'Verify email',
  'Review notification settings',
];

const CHECKED_KEY = 'jx-onboarding-checked';

export function OnboardingChecklist({ isAdmin }: { isAdmin: boolean }) {
  const [dismissed, setDismissed] = useState(true);
  const [checked, setChecked] = useState<boolean[]>(Array(CHECKLIST_ITEMS.length).fill(false));

  useEffect(() => {
    const isDismissed = localStorage.getItem(STORAGE_KEY) === 'true';
    setDismissed(isDismissed);

    const savedChecked = localStorage.getItem(CHECKED_KEY);
    if (savedChecked) {
      try {
        const parsed = JSON.parse(savedChecked) as boolean[];
        setChecked(parsed);
      } catch {
        console.warn('Failed to parse onboarding checklist state, using defaults');
      }
    }
  }, []);

  const dismiss = () => {
    localStorage.setItem(STORAGE_KEY, 'true');
    setDismissed(true);
  };

  const toggle = (index: number) => {
    setChecked((prev) => {
      const next = [...prev];
      next[index] = !next[index];
      localStorage.setItem(CHECKED_KEY, JSON.stringify(next));
      return next;
    });
  };

  if (!isAdmin || dismissed) return null;

  const completedCount = checked.filter(Boolean).length;

  return (
    <Card className="space-y-4 border-gold/30 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-textPrimary">Getting Started</h2>
          <p className="text-sm text-textSecondary">
            {completedCount} of {CHECKLIST_ITEMS.length} steps completed
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0"
          onClick={dismiss}
          aria-label="Dismiss onboarding"
        >
          <X size={14} />
        </Button>
      </div>

      <div className="space-y-2">
        {CHECKLIST_ITEMS.map((item, index) => (
          <button
            key={item}
            type="button"
            className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-background"
            onClick={() => toggle(index)}
          >
            {checked[index] ? (
              <CheckSquare size={16} className="shrink-0 text-emerald-600" />
            ) : (
              <Square size={16} className="shrink-0 text-textSecondary" />
            )}
            <span
              className={checked[index] ? 'text-textSecondary line-through' : 'text-textPrimary'}
            >
              {item}
            </span>
          </button>
        ))}
      </div>
    </Card>
  );
}
