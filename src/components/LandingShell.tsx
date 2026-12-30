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
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#dbe3df]"
      >
        <img
          src="/images/hero-atmosphere.jpg"
          alt=""
          className="animate-ken-burns h-full w-full object-cover object-bottom opacity-95 brightness-[0.94] contrast-[1.12] saturate-[1.18]"
        />
        {/* Deeper sculpted cloud bands for visible atmospheric depth */}
        <div
          className="auth-mist-a absolute inset-x-[-20%] top-[12%] h-[36%]"
          style={{
            background:
              "radial-gradient(50% 50% at 30% 50%, rgb(138 158 154 / 0.38) 0%, rgb(166 184 180 / 0.16) 54%, transparent 80%)",
            filter: "blur(26px)",
          }}
        />
        <div
          className="auth-mist-b absolute inset-x-[-20%] top-[34%] h-[34%]"
          style={{
            background:
              "radial-gradient(52% 48% at 68% 50%, rgb(124 146 142 / 0.32) 0%, rgb(168 184 176 / 0.14) 56%, transparent 82%)",
            filter: "blur(28px)",
          }}
        />
        {/* Golden sunlight warmth rising in sync with the hero climber */}
        <div
          className="dawn-warmth absolute inset-0"
          style={{
            background:
              "radial-gradient(64% 56% at 88% 12%, rgb(255 204 94 / 0.56) 0%, rgb(255 228 152 / 0.26) 40%, transparent 72%)",
          }}
        />
        {/* Light wash kept subtle so clouds stay rich while dark text stays sharp */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#d8e1de]/10 via-[#edf1ee]/24 to-[#f1f4f0]/62" />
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
