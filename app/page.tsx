"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import "@/components/landing/landing.css";
import { Navbar, ActiveTab } from "@/components/landing/ui/Navbar";
import { HeroSection } from "@/components/landing/sections/HeroSection";
import { HowItWorksSection } from "@/components/landing/sections/HowItWorksSection";
import { EcosystemSection } from "@/components/landing/sections/EcosystemSection";
import { SecuritySection } from "@/components/landing/sections/SecuritySection";
import { ComplianceSection } from "@/components/landing/sections/ComplianceSection";

const HASH_TO_TAB: Record<string, ActiveTab> = {
  "#overview": "overview",
  "#workflow": "workflow",
  "#how-it-works": "workflow",
  "#ecosystem": "ecosystem",
  "#apps": "ecosystem",
  "#security": "security",
  "#compliance": "security",
};

export default function LandingPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const prefersReducedMotion = useReducedMotion();

  const handleTabChange = useCallback((tab: ActiveTab) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const nextHash = tab === "overview" ? "" : `#${tab}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, "", nextHash || "/");
      }
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, []);

  useEffect(() => {
    const syncFromHash = () => {
      const targetTab = HASH_TO_TAB[window.location.hash.toLowerCase()];
      if (targetTab) {
        setActiveTab(targetTab);
      }
    };

    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  const variants = prefersReducedMotion
    ? {
        initial: { opacity: 1 },
        animate: { opacity: 1 },
        exit: { opacity: 1 },
      }
    : {
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -8 },
      };

  return (
    <div className="landing-body relative flex min-h-screen w-full flex-col overflow-x-hidden bg-background text-textPrimary selection:bg-gold/30 selection:text-textPrimary">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-textPrimary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      <Navbar activeTab={activeTab} onTabChange={handleTabChange} />

      <main id="main-content" className="relative flex-1 pt-20">
        <AnimatePresence mode="wait" initial={false}>
          {activeTab === "overview" && (
            <motion.div
              key="overview"
              id="panel-overview"
              role="tabpanel"
              aria-labelledby="tab-overview"
              initial="initial"
              animate="animate"
              exit="exit"
              variants={variants}
              transition={{
                duration: prefersReducedMotion ? 0 : 0.25,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="w-full"
            >
              <HeroSection
                onOpenEcosystem={() => handleTabChange("ecosystem")}
              />
            </motion.div>
          )}

          {activeTab === "workflow" && (
            <motion.div
              key="workflow"
              id="panel-workflow"
              role="tabpanel"
              aria-labelledby="tab-workflow"
              initial="initial"
              animate="animate"
              exit="exit"
              variants={variants}
              transition={{
                duration: prefersReducedMotion ? 0 : 0.25,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="w-full"
            >
              <HowItWorksSection />
            </motion.div>
          )}

          {activeTab === "ecosystem" && (
            <motion.div
              key="ecosystem"
              id="panel-ecosystem"
              role="tabpanel"
              aria-labelledby="tab-ecosystem"
              initial="initial"
              animate="animate"
              exit="exit"
              variants={variants}
              transition={{
                duration: prefersReducedMotion ? 0 : 0.25,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="w-full"
            >
              <EcosystemSection />
            </motion.div>
          )}

          {activeTab === "security" && (
            <motion.div
              key="security"
              id="panel-security"
              role="tabpanel"
              aria-labelledby="tab-security"
              initial="initial"
              animate="animate"
              exit="exit"
              variants={variants}
              transition={{
                duration: prefersReducedMotion ? 0 : 0.25,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="w-full"
            >
              <SecuritySection />
              <ComplianceSection />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
