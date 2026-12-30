"use client";

import { useEffect, useState } from "react";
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
import {
  WEATHER_MODES,
  WeatherAtmosphere,
  WeatherMode,
} from "@/components/WeatherAtmosphere";

export function LandingShell({
  initialAuthMode = null,
}: {
  initialAuthMode?: AuthModalMode | null;
}) {
  const [authMode, setAuthMode] = useState<AuthModalMode | null>(initialAuthMode);
  const [weather, setWeather] = useState<WeatherMode>("sunny");

  useEffect(() => {
    const sessionKey = "reflect_session_weather";
    const lastKey = "reflect_last_weather";
    try {
      const existing = window.sessionStorage.getItem(sessionKey) as WeatherMode | null;
      if (existing && WEATHER_MODES.includes(existing)) {
        setWeather(existing);
        return;
      }
    } catch {
      // Ignore storage restrictions.
    }

    let last: string | null = null;
    try {
      last = window.localStorage.getItem(lastKey);
    } catch {
      last = null;
    }
    const pool = WEATHER_MODES.filter((m) => m !== last);
    const chosen = pool[Math.floor(Math.random() * pool.length)] ?? WEATHER_MODES[0];
    setWeather(chosen);
    try {
      window.sessionStorage.setItem(sessionKey, chosen);
      window.localStorage.setItem(lastKey, chosen);
    } catch {
      // Ignore storage restrictions.
    }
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
