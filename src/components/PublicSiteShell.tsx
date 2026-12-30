"use client";

import { useEffect, useState } from "react";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { WeatherAtmosphere, WeatherMode } from "@/components/WeatherAtmosphere";
import { getOrPickWeather } from "@/lib/weather";

export function PublicSiteShell({ children }: { children: React.ReactNode }) {
  const [weather, setWeather] = useState<WeatherMode>("sunny");

  useEffect(() => {
    setWeather(getOrPickWeather());
  }, []);

  return (
    <div
      data-weather={weather}
      className="public-page relative flex min-h-screen flex-col text-ink"
    >
      <WeatherAtmosphere mode={weather} />
      <Navbar weather={weather} />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
