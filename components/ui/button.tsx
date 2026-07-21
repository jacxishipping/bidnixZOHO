import { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'outline' | 'ghost' | 'link';
  size?: 'sm' | 'md' | 'lg' | 'icon';
};

export function Button({ className, variant = 'primary', size = 'md', ...props }: ButtonProps) {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:cursor-not-allowed disabled:opacity-60',
        variant === 'primary' && 'bg-textPrimary text-white hover:bg-black',
        variant === 'outline' &&
          'border border-border bg-card text-textPrimary hover:bg-background',
        variant === 'ghost' &&
          'bg-transparent text-textSecondary hover:bg-card hover:text-textPrimary',
        variant === 'link' && 'text-primary bg-transparent px-0 hover:underline',
        size === 'sm' && 'px-3 py-1.5 text-xs',
        size === 'md' && 'px-4 py-2 text-sm',
        size === 'lg' && 'px-6 py-3 text-base',
        size === 'icon' && 'p-2',
        className,
      )}
      {...props}
    />
  );
}
