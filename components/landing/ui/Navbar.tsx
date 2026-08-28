'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Gavel, Volume2, VolumeX, ArrowRight } from 'lucide-react';
import { MagneticButton } from './MagneticButton';

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const toggleSound = () => {
    setSoundEnabled(!soundEnabled);
    if (!soundEnabled) {
      const audioCtx = new (
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      )();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5 tone
      gain.gain.setValueAtTime(0.05, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.3);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.3);
    }
  };

  return (
    <header
      className={`fixed left-0 right-0 top-0 z-40 transition-all duration-300 ${
        scrolled
          ? 'border-b border-border bg-card/80 py-3 shadow-sm backdrop-blur-xl'
          : 'bg-transparent py-5'
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Brand Logo */}
        <Link href="/" className="group flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-textPrimary via-textSecondary to-gold p-0.5 shadow-md transition-transform group-hover:scale-105">
            <div className="flex h-full w-full items-center justify-center rounded-[10px] bg-card">
              <Gavel className="h-5 w-5 text-textPrimary transition-transform group-hover:rotate-12" />
            </div>
          </div>
          <div className="flex flex-col">
            <span className="font-grotesk flex items-center gap-1.5 text-xl font-extrabold tracking-tight text-textPrimary">
              JXbidding{' '}
              <span className="font-jakarta relative overflow-hidden rounded-full border border-border bg-background px-2 py-0.5 text-xs font-semibold text-textSecondary">
                <span className="relative z-10">2026 PRO</span>
              </span>
            </span>
            <span className="font-jakarta hidden text-[11px] font-medium text-textSecondary sm:inline-block">
              USA Auto Auction Engine
            </span>
          </div>
        </Link>

        {/* Center Nav Links */}
        <nav className="hidden items-center gap-1 rounded-full border border-border bg-background/90 p-1.5 shadow-inner md:flex">
          <a
            href="#hero"
            className="font-grotesk rounded-full px-4 py-2 text-xs font-semibold text-textSecondary transition-all hover:bg-card hover:text-textPrimary"
          >
            Overview
          </a>
          <a
            href="#how-it-works"
            className="font-grotesk rounded-full px-4 py-2 text-xs font-semibold text-textSecondary transition-all hover:bg-card hover:text-textPrimary"
          >
            Workflow
          </a>
          <a
            href="#ecosystem"
            className="font-grotesk rounded-full px-4 py-2 text-xs font-semibold text-textSecondary transition-all hover:bg-card hover:text-textPrimary"
          >
            Apps
          </a>
          <a
            href="#security"
            className="font-grotesk rounded-full px-4 py-2 text-xs font-semibold text-textSecondary transition-all hover:bg-card hover:text-textPrimary"
          >
            Security & Policy
          </a>
        </nav>

        {/* Right CTA / Audio & Status */}
        <div className="flex items-center gap-3">
          {/* Sound Micro-interaction Toggle */}
          <button
            onClick={toggleSound}
            title={soundEnabled ? 'Disable UI Audio' : 'Enable UI Audio Feedback'}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-textSecondary transition-colors hover:bg-card"
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4 text-textPrimary" />
            ) : (
              <VolumeX className="h-4 w-4 text-textSecondary/50" />
            )}
          </button>

          {/* Live Engine Status Indicator */}
          <div className="font-jakarta hidden items-center gap-2 rounded-full border border-gold/30 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-gold lg:flex">
            <span className="h-2 w-2 animate-ping rounded-full bg-gold" />
            <span>Proxy Grid: Online</span>
          </div>

          <MagneticButton href="/login" variant="outline" className="hidden sm:inline-flex">
            <span>Sign In</span>
          </MagneticButton>

          <MagneticButton href="/login" variant="amber">
            <span>Launch Console</span>
            <ArrowRight className="h-4 w-4" />
          </MagneticButton>
        </div>
      </div>
    </header>
  );
}
