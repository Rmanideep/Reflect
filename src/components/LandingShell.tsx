"use client";

import { useEffect, useState } from "react";
import { AuthModal, AuthModalMode } from "@/components/AuthModal";
import { CallToAction } from "@/components/CallToAction";
import { ComparisonSection } from "@/components/ComparisonSection";
import { Footer } from "@/components/Footer";
import { Hero } from "@/components/Hero";
import { HomeFaqSection } from "@/components/HomeFaqSection";
import { HowItWorksSection } from "@/components/HowItWorksSection";
import { Navbar } from "@/components/Navbar";
import { PricingSection } from "@/components/PricingSection";
import { PrinciplesSection } from "@/components/PrinciplesSection";
import { ProductIntro } from "@/components/ProductIntro";
import { ReportPreviewSection } from "@/components/ReportPreviewSection";
import { TestsSection } from "@/components/TestsSection";
import { WeatherAtmosphere, WeatherMode } from "@/components/WeatherAtmosphere";
import { getOrPickWeather } from "@/lib/weather";

export function LandingShell({
  initialAuthMode = null,
}: {
  initialAuthMode?: AuthModalMode | null;
}) {
  const [authMode, setAuthMode] = useState<AuthModalMode | null>(initialAuthMode);
  const [weather, setWeather] = useState<WeatherMode>("sunny");

  useEffect(() => {
    setWeather(getOrPickWeather());
  }, []);

  return (
    <div
      data-weather={weather}
      className="relative flex min-h-screen flex-col text-ink"
    >
      <WeatherAtmosphere mode={weather} />

      <Navbar onOpenAuth={setAuthMode} weather={weather} />
      <main className="flex-1">
        <Hero onOpenAuth={setAuthMode} weather={weather} />
        <ComparisonSection />
        <ProductIntro onOpenAuth={setAuthMode} />
        <ReportPreviewSection onOpenAuth={setAuthMode} />
        <TestsSection />
        <HowItWorksSection />
        <PrinciplesSection />
        <PricingSection onOpenAuth={setAuthMode} />
        <HomeFaqSection />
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
