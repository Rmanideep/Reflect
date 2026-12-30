"use client";

import { useState } from "react";
import { AuthModal, AuthModalMode } from "@/components/AuthModal";
import { CallToAction } from "@/components/CallToAction";
import { ComparisonSection } from "@/components/ComparisonSection";
import { Footer } from "@/components/Footer";
import { Hero } from "@/components/Hero";
import { HowItWorksSection } from "@/components/HowItWorksSection";
import { Navbar } from "@/components/Navbar";
import { PricingSection } from "@/components/PricingSection";
import { PrinciplesSection } from "@/components/PrinciplesSection";
import { ProductIntro } from "@/components/ProductIntro";
import { TestsSection } from "@/components/TestsSection";

export function LandingShell({
  initialAuthMode = null,
}: {
  initialAuthMode?: AuthModalMode | null;
}) {
  const [authMode, setAuthMode] = useState<AuthModalMode | null>(initialAuthMode);

  return (
    <div className="relative flex min-h-screen flex-col text-ink">
      {/* Unified, seamless atmospheric backdrop across the entire landing page */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#f2f5f0]"
      >
        <img
          src="/images/hero-atmosphere.jpg"
          alt=""
          className="animate-ken-burns h-full w-full object-cover object-bottom opacity-80"
        />
        {/* Golden sunlight warmth rising in sync with the hero climber */}
        <div
          className="dawn-warmth absolute inset-0"
          style={{
            background:
              "radial-gradient(68% 58% at 86% 18%, rgb(255 214 122 / 0.55) 0%, rgb(255 232 174 / 0.28) 38%, transparent 72%)",
          }}
        />
        {/* Soft sunlight wash keeping typography effortlessly readable */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#eef3f2]/30 via-[#f4f6f2]/48 to-[#f4f6f2]/76" />
      </div>

      <Navbar onOpenAuth={setAuthMode} />
      <main className="flex-1">
        <Hero onOpenAuth={setAuthMode} />
        <ProductIntro onOpenAuth={setAuthMode} />
        <ComparisonSection />
        <TestsSection />
        <HowItWorksSection />
        <PrinciplesSection />
        <PricingSection onOpenAuth={setAuthMode} />
        <CallToAction onOpenAuth={setAuthMode} />
      </main>
      <Footer onOpenAuth={setAuthMode} />

      <AuthModal
        mode={authMode}
        onClose={() => setAuthMode(null)}
        onSwitchMode={setAuthMode}
      />
    </div>
  );
}
