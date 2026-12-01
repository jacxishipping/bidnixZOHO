import { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type BadgeTone =
  | "default"
  | "success"
  | "warning"
  | "muted"
  | "critical"
  | "info"
  | "neutral";

type BadgeSize = "sm" | "lg";

type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  tone?: BadgeTone;
  size?: BadgeSize;
};

export function Badge({
  className,
  tone = "default",
  size = "sm",
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border font-medium",
        size === "sm" && "px-2 py-0.5 text-xs",
        size === "lg" && "px-3 py-1 text-sm",
        tone === "default" && "border-border bg-surfaceRaised text-textPrimary",
        tone === "success" &&
          "border-emerald-200 bg-emerald-50 text-emerald-800",
        tone === "warning" && "border-amber-200 bg-amber-50 text-amber-900",
        tone === "muted" &&
          "border-transparent bg-surfaceRaised text-textSecondary",
        tone === "critical" && "border-red-200 bg-red-50 text-red-800",
        tone === "info" && "border-blue-200 bg-blue-50 text-blue-800",
        tone === "neutral" && "border-border bg-background text-textSecondary",
        className,
      )}
      {...props}
    />
  );
}
