'use client'

import { Heart } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

type WatchlistToggleProps = {
  lotNumber: string
  platform: string
  isWatching: boolean
  onToggle: () => void
  className?: string
}

export function WatchlistToggle({ isWatching, onToggle, className }: WatchlistToggleProps) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn(
        'h-9 w-9',
        isWatching ? 'text-red-500 hover:text-red-600' : 'text-textSecondary hover:text-red-400',
        className,
      )}
      aria-label={isWatching ? 'Remove from watchlist' : 'Add to watchlist'}
      onClick={onToggle}
    >
      <Heart
        size={18}
        className="transition-all duration-150"
        fill={isWatching ? 'currentColor' : 'none'}
      />
    </Button>
  )
}
