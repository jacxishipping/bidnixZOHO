'use client';

import React, { useRef, useState } from 'react';

interface MagneticButtonProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  variant?: 'primary' | 'amber' | 'outline' | 'glass';
  href?: string;
}

export function MagneticButton({
  children,
  className = '',
  onClick,
  variant = 'primary',
  href,
}: MagneticButtonProps) {
  const btnRef = useRef<HTMLAnchorElement & HTMLButtonElement>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!btnRef.current) return;
    const { left, top, width, height } = btnRef.current.getBoundingClientRect();
    const x = (e.clientX - (left + width / 2)) * 0.35;
    const y = (e.clientY - (top + height / 2)) * 0.35;
    setPosition({ x, y });
  };

  const handleMouseLeave = () => {
    setPosition({ x: 0, y: 0 });
  };

  const baseStyle =
    'relative inline-flex items-center justify-center font-grotesk font-semibold text-sm tracking-wide rounded-full transition-all duration-200 ease-out select-none active:scale-95 cursor-pointer overflow-hidden';

  const variants = {
    primary:
      'bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-500/25 border border-blue-500/30 hover:shadow-blue-600/35',
    amber:
      'bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-lg shadow-amber-500/25 border border-amber-400/40 hover:shadow-amber-500/40',
    outline:
      'bg-white/80 hover:bg-white text-slate-800 border border-slate-300 hover:border-blue-500 shadow-sm hover:shadow-md',
    glass:
      'glass-panel-light hover:bg-white/90 text-slate-900 border border-slate-200 shadow-sm hover:border-amber-500/50',
  };

  const content = (
    <>
      <span
        className="relative z-10 flex items-center gap-2 px-6 py-3.5"
        style={{
          transform: `translate3d(${position.x * 0.4}px, ${position.y * 0.4}px, 0)`,
          transition: 'transform 0.15s ease-out',
        }}
      >
        {children}
      </span>
      {/* Light sheen spotlight effect */}
      <span className="absolute inset-0 z-0 -translate-x-full bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-1000 ease-in-out hover:translate-x-full" />
    </>
  );

  const style = {
    transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
    transition:
      position.x === 0 ? 'transform 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)' : 'none',
  };

  if (href) {
    return (
      <a
        ref={btnRef}
        href={href}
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
      ref={btnRef}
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
