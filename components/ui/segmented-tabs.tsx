'use client';

import { type KeyboardEvent, type ReactNode, useRef } from 'react';

import { cn } from '@/lib/utils';

export type SegmentedTab = {
  id: string;
  label: string;
  icon?: ReactNode;
  count?: number;
};

type SegmentedTabsProps = {
  tabs: readonly SegmentedTab[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
};

export function SegmentedTabs({ tabs, value, onChange, ariaLabel, className }: SegmentedTabsProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const selectTab = (index: number) => {
    const nextTab = tabs[index];
    if (!nextTab) return;

    onChange(nextTab.id);
    tabRefs.current[index]?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      selectTab((index + 1) % tabs.length);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      selectTab((index - 1 + tabs.length) % tabs.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      selectTab(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      selectTab(tabs.length - 1);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'flex w-full gap-1 overflow-x-auto rounded-lg border border-border bg-card p-1',
        className,
      )}
    >
      {tabs.map((tab, index) => {
        const isActive = value === tab.id;

        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            ref={(element) => {
              tabRefs.current[index] = element;
            }}
            className={cn(
              'inline-flex min-h-9 shrink-0 items-center justify-center gap-2 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold',
              isActive
                ? 'bg-background text-textPrimary shadow-sm'
                : 'text-textSecondary hover:bg-background/70 hover:text-textPrimary',
            )}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.count !== undefined ? (
              <span className="rounded bg-card px-1.5 py-0.5 text-xs tabular-nums text-textSecondary">
                {tab.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
