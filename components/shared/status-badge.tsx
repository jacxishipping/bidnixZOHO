import { Badge } from '@/components/ui/badge';

type StatusTone = 'success' | 'danger' | 'warning' | 'muted' | 'highlight';

const toneMap: Record<StatusTone, string> = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  danger: 'border-red-200 bg-red-50 text-red-700',
  warning: 'border-amber-200 bg-amber-50 text-amber-700',
  muted: 'border-gray-200 bg-gray-50 text-gray-700',
  highlight: 'border-gold/40 bg-gold/10 text-gold'
};

export function StatusBadge({ label, tone }: { label: string; tone: StatusTone }) {
  return <Badge className={toneMap[tone]}>{label}</Badge>;
}
