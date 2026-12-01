"use client";

import React, { useRef, useState } from "react";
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
  const anchorRef = useRef<HTMLAnchorElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - (rect.left + rect.width / 2)) * 0.25;
    const y = (e.clientY - (rect.top + rect.height / 2)) * 0.25;
    setPosition({ x, y });
  };

  const handleMouseLeave = () => {
    setPosition({ x: 0, y: 0 });
  };

  const baseStyle =
    "relative inline-flex items-center justify-center font-grotesk font-semibold text-sm tracking-wide rounded-full transition-[transform,background-color,border-color,box-shadow] duration-200 ease-out select-none active:scale-95 cursor-pointer overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary focus-visible:ring-offset-2";

  const variants = {
    primary:
      "bg-gold hover:bg-[#c7a129] text-textPrimary shadow-md shadow-gold/25 border border-[#b5911f]/50 hover:shadow-lg",
    amber:
      "bg-gold hover:bg-[#c7a129] text-textPrimary shadow-md shadow-gold/25 border border-[#b5911f]/50 hover:shadow-lg",
    outline:
      "bg-card hover:bg-background text-textPrimary border border-border hover:border-textPrimary/30 shadow-sm hover:shadow",
    glass:
      "bg-card/85 backdrop-blur-md hover:bg-card text-textPrimary border border-border shadow-sm hover:border-textPrimary/30",
  };

  const content = (
    <span
      className="relative z-10 flex items-center gap-2 px-5 py-3"
      style={{
        transform: `translate3d(${position.x * 0.35}px, ${position.y * 0.35}px, 0)`,
        transition: "transform 0.15s ease-out",
      }}
    >
      {children}
    </span>
  );

  const style = {
    transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
    transition:
      position.x === 0
        ? "transform 0.35s cubic-bezier(0.175, 0.885, 0.32, 1.275)"
        : "none",
  };

  if (href) {
    const isInternal = href.startsWith("/");
    if (isInternal) {
      return (
        <Link
          ref={anchorRef}
          href={href}
          prefetch={prefetch}
          onClick={onClick}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          className={`${baseStyle} ${variants[variant]} ${className}`}
          style={style}
        >
          {content}
        </Link>
      );
    }

    return (
      <a
        ref={anchorRef}
        href={href}
        onClick={onClick}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className={`${baseStyle} ${variants[variant]} ${className}`}
        style={style}
      >
        {content}
      </a>
    );
  }

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`${baseStyle} ${variants[variant]} ${className}`}
      style={style}
    >
      {content}
    </button>
  );
}
