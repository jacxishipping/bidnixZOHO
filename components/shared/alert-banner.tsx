'use client'

import { AlertCircle, AlertTriangle, Info, X } from 'lucide-react'
import { cn } from '@/lib/utils'

type AlertSeverity = 'info' | 'warning' | 'critical'

type AlertBannerProps = {
  severity?: AlertSeverity
  title: string
  description?: string
  onDismiss?: () => void
  className?: string
}

const config: Record<AlertSeverity, { wrapper: string; icon: typeof Info }> = {
  info: {
    wrapper: 'border-blue-200 bg-blue-50 text-blue-900',
    icon: Info,
  },
  warning: {
    wrapper: 'border-amber-200 bg-amber-50 text-amber-900',
    icon: AlertTriangle,
  },
  critical: {
    wrapper: 'border-red-300 bg-red-50 text-red-900',
    icon: AlertCircle,
  },
}

export function AlertBanner({ severity = 'info', title, description, onDismiss, className }: AlertBannerProps) {
  const { wrapper, icon: Icon } = config[severity]

  return (
    <div
      role="alert"
      className={cn(
        'flex items-start gap-3 rounded-lg border px-4 py-3',
        wrapper,
        className,
      )}
    >
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        {description ? <p className="mt-0.5 text-xs opacity-90">{description}</p> : null}
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 rounded p-1 opacity-70 hover:opacity-100"
          aria-label="Dismiss alert"
        >
          <X size={14} />
        </button>
      ) : null}
    </div>
  )
}
