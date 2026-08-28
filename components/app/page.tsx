'use client';

import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import '@/components/landing/landing.css';
import { CustomCursor } from '@/components/landing/fx/CustomCursor';
import { Navbar, ActiveTab } from '@/components/landing/ui/Navbar';
import { HeroSection } from '@/components/landing/sections/HeroSection';
import { HowItWorksSection } from '@/components/landing/sections/HowItWorksSection';
import { EcosystemSection } from '@/components/landing/sections/EcosystemSection';
import { SecuritySection } from '@/components/landing/sections/SecuritySection';
import { ComplianceSection } from '@/components/landing/sections/ComplianceSection';

export default function LandingPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');

  const variants = {
    initial: { opacity: 0, scale: 0.98, y: 10 },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: { opacity: 0, scale: 1.02, y: -10 },
  };

  return (
    <div className="landing-body relative h-screen w-screen overflow-hidden bg-background text-textPrimary selection:bg-gold/30 selection:text-textPrimary">
      {/* 2026 Custom Micro-interaction Cursor */}
      <CustomCursor />

      {/* Floating Light Theme Navbar */}
      <Navbar activeTab={activeTab} onTabChange={setActiveTab} />

      {/* Main Content Sections - Positioned absolutely taking full height/width */}
      <main className="relative h-full w-full pt-20">
        <AnimatePresence mode="wait">
          {activeTab === 'overview' && (
            <motion.div
              key="overview"
              initial="initial"
              animate="animate"
              exit="exit"
              variants={variants}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 h-full w-full overflow-y-auto overflow-x-hidden pt-10"
            >
              <HeroSection />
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
              className="absolute inset-0 h-full w-full overflow-y-auto overflow-x-hidden pt-10"
            >
              <HowItWorksSection />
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
              className="absolute inset-0 flex h-full w-full items-center overflow-y-auto overflow-x-hidden pb-20 pt-10"
            >
              <EcosystemSection />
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
              className="absolute inset-0 flex h-full w-full flex-col items-center justify-center overflow-y-auto overflow-x-hidden pb-20 pt-10"
            >
              <SecuritySection />
              <div className="mt-8 w-full origin-top scale-90">
                <ComplianceSection />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
