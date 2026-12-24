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
    <div className="flex min-h-screen flex-col text-ink">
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
