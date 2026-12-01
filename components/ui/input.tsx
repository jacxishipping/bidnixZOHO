import { forwardRef, InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement>
>(function Input({ className, ...props }, ref) {
  return (
    <input
      ref={ref}
      className={cn(
        "h-10 w-full rounded-lg border border-border bg-card px-3 text-sm text-textPrimary placeholder:text-textMuted transition-colors duration-150 focus-visible:border-textPrimary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/15",
        className,
      )}
      {...props}
    />
  );
});
