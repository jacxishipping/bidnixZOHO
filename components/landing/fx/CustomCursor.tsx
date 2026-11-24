'use client';

import React, { useEffect, useRef, useState } from 'react';

export function CustomCursor() {
  const [pos, setPos] = useState({ x: -100, y: -100 });
  const [trailer, setTrailer] = useState({ x: -100, y: -100 });
  const [isHovered, setIsHovered] = useState(false);
  const [isClicking, setIsClicking] = useState(false);
  const [isVisible, setIsVisible] = useState(false);

  const targetRef = useRef({ x: -100, y: -100 });
  const trailerRef = useRef({ x: -100, y: -100 });
  const rafRef = useRef<number | null>(null);
  const visibleRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia('(pointer: fine)').matches) {
      return;
    }

    const stepTrailer = () => {
      const dx = targetRef.current.x - trailerRef.current.x;
      const dy = targetRef.current.y - trailerRef.current.y;

      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
        trailerRef.current = { ...targetRef.current };
        setTrailer({ ...trailerRef.current });
        rafRef.current = null;
        return;
      }

      trailerRef.current = {
        x: trailerRef.current.x + dx * 0.2,
        y: trailerRef.current.y + dy * 0.2,
      };
      setTrailer({ ...trailerRef.current });
      rafRef.current = requestAnimationFrame(stepTrailer);
    };

    const scheduleAnimation = () => {
      if (rafRef.current === null) {
        rafRef.current = requestAnimationFrame(stepTrailer);
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      targetRef.current = { x: e.clientX, y: e.clientY };
      setPos({ x: e.clientX, y: e.clientY });

      if (!visibleRef.current) {
        visibleRef.current = true;
        trailerRef.current = { x: e.clientX, y: e.clientY };
        setTrailer({ x: e.clientX, y: e.clientY });
        setIsVisible(true);
      } else {
        scheduleAnimation();
      }

      const target = e.target as HTMLElement | null;
      setIsHovered(
        Boolean(
          target?.closest('button') ||
          target?.closest('a') ||
          target?.closest('[data-cursor="hover"]'),
        ),
      );
    };

    const handleMouseDown = () => setIsClicking(true);
    const handleMouseUp = () => setIsClicking(false);
    const handleMouseLeave = () => {
      visibleRef.current = false;
      setIsVisible(false);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mouseup', handleMouseUp);
    document.body.addEventListener('mouseleave', handleMouseLeave);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mouseup', handleMouseUp);
      document.body.removeEventListener('mouseleave', handleMouseLeave);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  if (!isVisible) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {/* Primary sharp cursor dot */}
      <div
        className="fixed left-0 top-0 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gold shadow-sm transition-transform duration-75"
        style={{
          transform: `translate3d(${pos.x}px, ${pos.y}px, 0) scale(${isClicking ? 0.7 : isHovered ? 1.5 : 1})`,
        }}
      />
      {/* Lagging ring container */}
      <div
        className={`fixed left-0 top-0 -translate-x-1/2 -translate-y-1/2 rounded-full border border-gold/40 bg-gold/5 transition-all duration-300 ease-out ${
          isHovered ? 'h-14 w-14 scale-125 border-gold/60 bg-gold/10' : 'h-9 w-9'
        }`}
        style={{
          transform: `translate3d(${trailer.x}px, ${trailer.y}px, 0) translate(-50%, -50%)`,
        }}
      />
    </div>
  );
}
