'use client';

import React, { useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import '@/components/landing/landing.css';
import { CustomCursor } from '@/components/landing/fx/CustomCursor';
import { Navbar, ActiveTab } from '@/components/landing/ui/Navbar';
import { HeroSection } from '@/components/landing/sections/HeroSection';
import { HowItWorksSection } from '@/components/landing/sections/HowItWorksSection';
import { EcosystemSection } from '@/components/landing/sections/EcosystemSection';
import { SecuritySection } from '@/components/landing/sections/SecuritySection';
import { ComplianceSection } from '@/components/landing/sections/ComplianceSection';

function ViewportContent({ children }: { children: React.ReactNode }) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const content = contentRef.current;
    const container = content?.parentElement;

    if (!content || !container) {
      return;
    }

    const updateScale = () => {
      const availableHeight = container.clientHeight - 80;
      setScale(Math.min(1, availableHeight / content.scrollHeight));
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(content);
    observer.observe(container);
    window.addEventListener('resize', updateScale);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateScale);
    };
  }, []);

  return (
    <div
      ref={contentRef}
      className="origin-top-left"
      style={{ transform: `scale(${scale})`, width: `${100 / scale}%` }}
    >
      {children}
    </div>
  );
}

export default function LandingPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');

  const variants = {
    initial: { opacity: 0, scale: 0.98, y: 10 },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: { opacity: 0, scale: 1.02, y: -10 },
  };

  return (
    <div className="landing-body relative flex h-[100dvh] w-full flex-col overflow-hidden bg-background text-textPrimary selection:bg-gold/30 selection:text-textPrimary">
      {/* 2026 Custom Micro-interaction Cursor */}
      <CustomCursor />

      {/* Floating Light Theme Navbar */}
      <Navbar activeTab={activeTab} onTabChange={setActiveTab} />

      {/* Main Content Sections - Positioned absolutely taking full height/width */}
      <main className="relative min-h-0 w-full flex-1">
        <AnimatePresence mode="wait">
          {activeTab === 'overview' && (
            <motion.div
              key="overview"
              initial="initial"
              animate="animate"
              exit="exit"
              variants={variants}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 h-full w-full overflow-hidden px-0 pt-20"
            >
              <ViewportContent>
                <HeroSection />
              </ViewportContent>
            </motion.div>
          )}

          {activeTab === 'workflow' && (
            <motion.div
              key="workflow"
              initial="initial"
              animate="animate"
              exit="exit"
              variants={variants}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 h-full w-full overflow-hidden px-0 pt-20"
            >
              <ViewportContent>
                <HowItWorksSection />
              </ViewportContent>
            </motion.div>
          )}

          {activeTab === 'ecosystem' && (
            <motion.div
              key="ecosystem"
              initial="initial"
              animate="animate"
              exit="exit"
              variants={variants}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 flex h-full w-full items-center overflow-hidden px-0 pt-20"
            >
              <ViewportContent>
                <EcosystemSection />
              </ViewportContent>
            </motion.div>
          )}

          {activeTab === 'security' && (
            <motion.div
              key="security"
              initial="initial"
              animate="animate"
              exit="exit"
              variants={variants}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 flex h-full w-full flex-col items-center justify-center overflow-hidden px-0 pt-20"
            >
              <ViewportContent>
                <div className="grid w-full grid-cols-1 lg:grid-cols-2">
                  <SecuritySection />
                  <ComplianceSection />
                </div>
              </ViewportContent>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
