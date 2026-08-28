'use client';

import React from 'react';
import '@/components/landing/landing.css';
import { CustomCursor } from '@/components/landing/fx/CustomCursor';
import { Navbar } from '@/components/landing/ui/Navbar';
import { HeroSection } from '@/components/landing/sections/HeroSection';
import { Marquee } from '@/components/landing/ui/Marquee';
import { HowItWorksSection } from '@/components/landing/sections/HowItWorksSection';
import { EcosystemSection } from '@/components/landing/sections/EcosystemSection';
import { SecuritySection } from '@/components/landing/sections/SecuritySection';
import { ComplianceSection } from '@/components/landing/sections/ComplianceSection';
import { FooterCTA } from '@/components/landing/sections/FooterCTA';

export default function LandingPage() {
  return (
    <div className="landing-body relative min-h-screen bg-background text-textPrimary selection:bg-gold/30 selection:text-textPrimary">
      {/* 2026 Custom Micro-interaction Cursor */}
      <CustomCursor />

      {/* Floating Light Theme Navbar */}
      <Navbar />

      {/* Main Content Sections */}
      <main>
        {/* Section 1: Hero with WebGL 3D Car */}
        <HeroSection />

        {/* Marquee Auction Partners */}
        <Marquee />

        {/* Section 2: How It Works & Interactive Live Simulator */}
        <HowItWorksSection />

        {/* Section 3: Native Desktop & Mobile Apps Ecosystem */}
        <EcosystemSection />

        {/* Section 4: 3D Security Shield & Zero Trust Architecture */}
        <SecuritySection />

        {/* Section 5: USA Auto Auction Policy Compliance */}
        <ComplianceSection />

        {/* Section 6: Sprawling Final CTA & Footer */}
        <FooterCTA />
      </main>
    </div>
  );
}
