'use client';

import { ReactNode, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';

type ProgressiveSectionProps = {
  children: ReactNode;
  advancedContent: ReactNode;
  label?: string;
};

export function ProgressiveSection({
  children,
  advancedContent,
  label = 'Show advanced options',
}: ProgressiveSectionProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="space-y-4">
      {children}

      <Button
        type="button"
        variant="ghost"
        className="h-8 gap-1.5 px-2 text-xs text-textSecondary hover:text-textPrimary"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
      >
        {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        {label}
      </Button>

      {expanded ? <div className="space-y-4">{advancedContent}</div> : null}
    </div>
  );
}
