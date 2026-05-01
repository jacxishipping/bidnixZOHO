import { cn } from '@/lib/utils'

// ── SkeletonText ──────────────────────────────────────────────

type SkeletonTextProps = {
  width?: string
  lines?: number
  className?: string
}

export function SkeletonText({ width = 'w-full', lines = 1, className }: SkeletonTextProps) {
  return (
    <div className={cn('space-y-2', className)}>
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className={cn(
            'h-4 rounded-md bg-border',
            i === lines - 1 && lines > 1 ? 'w-4/5' : width,
          )}
        />
      ))}
    </div>
  )
}

// ── SkeletonCard ───────────────────────────────────────────────

type SkeletonCardProps = {
  height?: string
  className?: string
}

export function SkeletonCard({ height = 'h-32', className }: SkeletonCardProps) {
  return (
    <div className={cn('rounded-xl border border-border bg-card', height, className)} />
  )
}

// ── SkeletonTable ──────────────────────────────────────────────

type SkeletonTableProps = {
  rows?: number
  cols?: number
  className?: string
}

export function SkeletonTable({ rows = 5, cols = 4, className }: SkeletonTableProps) {
  return (
    <div className={cn('overflow-hidden rounded-xl border border-border', className)}>
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            {Array.from({ length: cols }).map((_, i) => (
              <th key={i} className="border-b border-border bg-background px-3 py-3">
                <div className="h-3 w-20 rounded-md bg-border" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }).map((_, r) => (
            <tr key={r}>
              {Array.from({ length: cols }).map((_, c) => (
                <td key={c} className="border-b border-border px-3 py-3">
                  <div className={cn('h-4 rounded-md bg-border', c === 0 ? 'w-32' : 'w-full')} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── SkeletonAvatar ─────────────────────────────────────────────

type SkeletonAvatarProps = {
  size?: string
  className?: string
}

export function SkeletonAvatar({ size = 'h-10 w-10', className }: SkeletonAvatarProps) {
  return <div className={cn('shrink-0 rounded-full bg-border', size, className)} />
}
