import { Badge } from '@/components/ui/badge';

type StatusTone = 'success' | 'danger' | 'warning' | 'muted' | 'highlight';

const toneMap: Record<StatusTone, string> = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  danger: 'border-red-200 bg-red-50 text-red-700',
  warning: 'border-amber-200 bg-amber-50 text-amber-700',
  muted: 'border-gray-200 bg-gray-50 text-gray-700',
  highlight: 'border-gold/40 bg-gold/10 text-gold',
};

type StatusEntry = { label: string; tone: string };

type StatusBadgeProps =
  | { label: string; tone: StatusTone; status?: never; statusMap?: never }
  | { status: string; statusMap: Record<string, StatusEntry>; label?: never; tone?: never };

export function StatusBadge(props: StatusBadgeProps) {
  if (props.statusMap) {
    const entry = props.statusMap[props.status] ?? { label: props.status, tone: 'muted' };
    const resolvedTone = entry.tone as StatusTone | undefined;
    const className = resolvedTone ? toneMap[resolvedTone] : toneMap.muted;
    return <Badge className={className}>{entry.label}</Badge>;
  }

  return <Badge className={toneMap[props.tone as StatusTone]}>{props.label}</Badge>;
}
