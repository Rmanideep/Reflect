"use client";

import { useMemo } from "react";

export type WeatherMode = "sunny" | "rainy" | "snowy" | "sunset" | "misty" | "night";

export const WEATHER_MODES: WeatherMode[] = [
  "sunny",
  "rainy",
  "snowy",
  "sunset",
  "misty",
  "night",
];

const WEATHER_META: Record<
  WeatherMode,
  {
    baseBg: string;
    imgFilter: string;
    wash: string;
    cloudColorA: string;
    cloudColorB: string;
  }
> = {
  sunny: {
    baseBg: "#d6e2e0",
    imgFilter: "opacity-95 brightness-[0.98] contrast-[1.08] saturate-[1.18]",
    wash: "linear-gradient(180deg, rgb(216 232 238 / 0.1) 0%, rgb(242 246 244 / 0.22) 55%, rgb(244 246 242 / 0.6) 100%)",
    cloudColorA: "rgb(142 166 168 / 0.36)",
    cloudColorB: "rgb(164 182 180 / 0.3)",
  },
  rainy: {
    baseBg: "#9aa8ac",
    imgFilter: "opacity-92 brightness-[0.68] contrast-[1.24] saturate-[0.62] hue-rotate-[10deg]",
    wash: "linear-gradient(180deg, rgb(42 56 64 / 0.36) 0%, rgb(96 116 124 / 0.22) 52%, rgb(202 212 214 / 0.52) 100%)",
    cloudColorA: "rgb(46 62 70 / 0.62)",
    cloudColorB: "rgb(62 78 86 / 0.54)",
  },
  snowy: {
    baseBg: "#c4d1de",
    imgFilter: "opacity-94 brightness-[0.88] contrast-[1.16] saturate-[0.42]",
    wash: "linear-gradient(180deg, rgb(138 162 188 / 0.28) 0%, rgb(208 220 232 / 0.26) 54%, rgb(238 243 248 / 0.62) 100%)",
    cloudColorA: "rgb(104 128 156 / 0.5)",
    cloudColorB: "rgb(132 154 180 / 0.44)",
  },
  sunset: {
    baseBg: "#e0cfc2",
    imgFilter: "opacity-94 brightness-[0.9] contrast-[1.14] saturate-[1.38] sepia-[0.24]",
    wash: "linear-gradient(180deg, rgb(228 148 96 / 0.24) 0%, rgb(244 212 182 / 0.24) 55%, rgb(245 240 234 / 0.62) 100%)",
    cloudColorA: "rgb(156 104 82 / 0.44)",
    cloudColorB: "rgb(126 98 110 / 0.38)",
  },
  misty: {
    baseBg: "#c6d2cd",
    imgFilter: "opacity-90 brightness-[0.84] contrast-[1.14] saturate-[0.88]",
    wash: "linear-gradient(180deg, rgb(156 176 168 / 0.28) 0%, rgb(210 220 216 / 0.3) 55%, rgb(236 240 236 / 0.66) 100%)",
    cloudColorA: "rgb(92 114 108 / 0.5)",
    cloudColorB: "rgb(112 132 124 / 0.42)",
  },
  night: {
    baseBg: "#0c1622",
    imgFilter: "opacity-70 brightness-[0.34] contrast-[1.35] saturate-[0.6] hue-rotate-[15deg]",
    wash: "linear-gradient(180deg, rgb(8 16 28 / 0.52) 0%, rgb(15 27 42 / 0.44) 55%, rgb(14 24 34 / 0.72) 100%)",
    cloudColorA: "rgb(30 48 72 / 0.52)",
    cloudColorB: "rgb(20 34 54 / 0.46)",
  },
};

function seededRandom(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function WeatherAtmosphere({ mode }: { mode: WeatherMode }) {
  const meta = WEATHER_META[mode];

  const rainDrops = useMemo(() => {
    const rand = seededRandom(42);
    return Array.from({ length: 112 }, (_, i) => {
      const heavy = i % 3 === 0;
      return {
        id: i,
        left: `${rand() * 118 - 4}%`,
        delay: `${-rand() * 1.4}s`,
        duration: heavy ? `${0.48 + rand() * 0.22}s` : `${0.68 + rand() * 0.3}s`,
        height: heavy ? `${26 + rand() * 12}px` : `${15 + rand() * 11}px`,
        width: heavy ? "1.35px" : "0.95px",
        opacity: heavy ? 0.42 + rand() * 0.28 : 0.22 + rand() * 0.24,
      };
    });
  }, []);

  const snowFlakes = useMemo(() => {
    const rand = seededRandom(99);
    return Array.from({ length: 135 }, (_, i) => {
      const close = i % 4 === 0;
      const size = close ? 6.5 + rand() * 5 : 2.5 + rand() * 4;
      return {
        id: i,
        left: `${rand() * 122 - 4}%`,
        delay: `${-rand() * 7}s`,
        duration: close ? `${2.9 + rand() * 1.8}s` : `${4.4 + rand() * 3.6}s`,
        size: `${size}px`,
        opacity: close ? 0.78 + rand() * 0.22 : 0.52 + rand() * 0.4,
        blur: close ? "blur(1.5px)" : "none",
      };
    });
  }, []);

  const windGusts = useMemo(() => {
    const rand = seededRandom(77);
    return Array.from({ length: 14 }, (_, i) => ({
      id: i,
      top: `${5 + rand() * 86}%`,
      delay: `${-rand() * 4}s`,
      duration: `${1.8 + rand() * 1.4}s`,
      width: `${180 + rand() * 260}px`,
      opacity: 0.28 + rand() * 0.28,
    }));
  }, []);

  const stars = useMemo(() => {
    const rand = seededRandom(123);
    return Array.from({ length: 58 }, (_, i) => ({
      id: i,
      left: `${rand() * 100}%`,
      top: `${rand() * 64}%`,
      size: i % 6 === 0 ? "2.6px" : i % 3 === 0 ? "1.9px" : "1.3px",
      delay: `${-rand() * 5}s`,
      duration: `${2.4 + rand() * 3.4}s`,
    }));
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden transition-colors duration-1000"
      style={{ backgroundColor: meta.baseBg }}
    >
      {/* Painted Himalayan atmosphere tinted smoothly per weather */}
      <img
        src="/images/hero-atmosphere.jpg"
        alt=""
        className={`animate-ken-burns h-full w-full object-cover object-bottom transition-[filter,opacity] duration-1000 ${meta.imgFilter}`}
      />

      {/* Sculpted drifting cloud bands */}
      <div
        className="auth-mist-a absolute inset-x-[-20%] top-[6%] h-[40%] transition-colors duration-1000"
        style={{
          background: `radial-gradient(50% 50% at 30% 50%, ${meta.cloudColorA} 0%, transparent 78%)`,
          filter: "blur(26px)",
        }}
      />
      <div
        className="auth-mist-b absolute inset-x-[-20%] top-[28%] h-[38%] transition-colors duration-1000"
        style={{
          background: `radial-gradient(52% 48% at 68% 50%, ${meta.cloudColorB} 0%, transparent 80%)`,
          filter: "blur(30px)",
        }}
      />

      {/* Sunlight warmth for Clear & Dusk */}
      {(mode === "sunny" || mode === "sunset") && (
        <div
          className="dawn-warmth absolute inset-0 transition-opacity duration-1000"
          style={{
            background:
              mode === "sunset"
                ? "radial-gradient(66% 58% at 86% 18%, rgb(255 144 74 / 0.52) 0%, rgb(255 198 122 / 0.28) 42%, transparent 74%)"
                : "radial-gradient(64% 56% at 88% 12%, rgb(255 204 94 / 0.56) 0%, rgb(255 228 152 / 0.26) 40%, transparent 72%)",
          }}
        />
      )}

      {/* Rolling low valley fog for Mist */}
      {mode === "misty" && (
        <div
          className="auth-mist-a absolute inset-x-[-25%] bottom-[12%] h-[42%]"
          style={{
            background:
              "radial-gradient(55% 50% at 50% 50%, rgb(244 248 246 / 0.78) 0%, rgb(210 224 218 / 0.38) 55%, transparent 82%)",
            filter: "blur(24px)",
          }}
        />
      )}

      {/* Intense wind-driven monsoon storm + lightning flashes */}
      {mode === "rainy" && (
        <>
          <div className="weather-lightning absolute inset-0 bg-[#eef5f8]" />
          <div className="absolute inset-0 overflow-hidden">
            {rainDrops.map((drop) => (
              <span
                key={drop.id}
                className="weather-raindrop absolute -top-32 rounded-full bg-gradient-to-b from-transparent via-[#2c424b]/80 to-[#18282f]/90"
                style={{
                  left: drop.left,
                  width: drop.width,
                  height: drop.height,
                  opacity: drop.opacity,
                  animationDelay: drop.delay,
                  animationDuration: drop.duration,
                }}
              />
            ))}
          </div>
        </>
      )}

      {/* Fierce Himalayan snowstorm / blizzard with driving flakes + gale streaks */}
      {mode === "snowy" && (
        <div className="absolute inset-0 overflow-hidden">
          <div
            className="auth-mist-a absolute inset-x-[-20%] inset-y-0"
            style={{
              background:
                "radial-gradient(60% 45% at 55% 42%, rgb(255 255 255 / 0.36) 0%, transparent 76%)",
              filter: "blur(28px)",
            }}
          />
          {windGusts.map((gust) => (
            <span
              key={gust.id}
              className="weather-wind-gust absolute -left-80 h-[2px] rounded-full bg-gradient-to-r from-transparent via-white/80 to-transparent"
              style={{
                top: gust.top,
                width: gust.width,
                opacity: gust.opacity,
                animationDelay: gust.delay,
                animationDuration: gust.duration,
                filter: "blur(1px)",
              }}
            />
          ))}
          {snowFlakes.map((flake) => (
            <span
              key={flake.id}
              className="weather-snowflake-storm absolute -top-8 rounded-full bg-white shadow-[0_0_8px_rgb(255_255_255/0.9)]"
              style={{
                left: flake.left,
                width: flake.size,
                height: flake.size,
                opacity: flake.opacity,
                filter: flake.blur,
                animationDelay: flake.delay,
                animationDuration: flake.duration,
              }}
            />
          ))}
        </div>
      )}

      {/* Starry Himalayan night sky + shooting star */}
      {mode === "night" && (
        <div className="absolute inset-0 overflow-hidden">
          {stars.map((star) => (
            <span
              key={star.id}
              className="weather-star absolute rounded-full bg-[#f5f9ff] shadow-[0_0_6px_rgb(220_236_255/0.85)]"
              style={{
                left: star.left,
                top: star.top,
                width: star.size,
                height: star.size,
                animationDelay: star.delay,
                animationDuration: star.duration,
              }}
            />
          ))}
          <span
            className="weather-shooting-star absolute top-[14%] left-[22%] h-[1.5px] w-28 rounded-full bg-gradient-to-r from-transparent via-white to-[#fff9e2]"
            style={{ filter: "drop-shadow(0 0 6px rgb(255 248 214 / 0.85))" }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(56% 48% at 88% 12%, rgb(186 210 245 / 0.26) 0%, rgb(118 152 204 / 0.12) 42%, transparent 74%)",
            }}
          />
        </div>
      )}

      {/* Subtle readability wash */}
      <div
        className="absolute inset-0 transition-[background] duration-1000"
        style={{ background: meta.wash }}
      />
    </div>
  );
}
