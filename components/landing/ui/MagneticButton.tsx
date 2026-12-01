"use client";

import React from "react";
import Link from "next/link";

interface MagneticButtonProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  variant?: "primary" | "amber" | "outline" | "glass";
  href?: string;
  prefetch?: boolean;
}

export function MagneticButton({
  children,
  className = "",
  onClick,
  variant = "primary",
  href,
  prefetch,
}: MagneticButtonProps) {
  const baseStyle =
    "inline-flex h-11 items-center justify-center gap-2 rounded-lg px-5 text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/30 focus-visible:ring-offset-1";

  const variants = {
    primary: "bg-textPrimary text-white hover:bg-textPrimary/90 shadow-card",
    amber: "bg-textPrimary text-white hover:bg-textPrimary/90 shadow-card",
    outline:
      "border border-border bg-card text-textPrimary hover:bg-surfaceRaised shadow-card",
    glass:
      "border border-border bg-card text-textPrimary hover:bg-surfaceRaised shadow-card",
  };

  const combined = `${baseStyle} ${variants[variant]} ${className}`;

  if (href) {
    if (href.startsWith("/")) {
      return (
        <Link
          href={href}
          prefetch={prefetch}
          onClick={onClick}
          className={combined}
        >
          {children}
        </Link>
      );
    }

    return (
      <a href={href} onClick={onClick} className={combined}>
        {children}
      </a>
    );
  }

  return (
    <button type="button" onClick={onClick} className={combined}>
      {children}
    </button>
  );
}
