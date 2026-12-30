"use client";

import { useMemo } from "react";
import { Cloud, CloudRain, Snowflake, Sun, Sunset } from "lucide-react";

export type WeatherMode = "sunny" | "rainy" | "snowy" | "sunset" | "misty";

export const WEATHER_MODES: WeatherMode[] = [
  "sunny",
  "rainy",
  "snowy",
  "sunset",
  "misty",
];

export const WEATHER_META: Record<
  WeatherMode,
  {
    label: string;
    icon: typeof Sun;
    baseBg: string;
    imgFilter: string;
    wash: string;
    cloudColorA: string;
    cloudColorB: string;
  }
> = {
  sunny: {
    label: "Clear",
    icon: Sun,
    baseBg: "#d6e2e0",
    imgFilter: "opacity-95 brightness-[0.98] contrast-[1.08] saturate-[1.18]",
    wash: "linear-gradient(180deg, rgb(216 232 238 / 0.12) 0%, rgb(242 246 244 / 0.24) 55%, rgb(244 246 242 / 0.62) 100%)",
    cloudColorA: "rgb(146 168 170 / 0.34)",
    cloudColorB: "rgb(168 184 182 / 0.28)",
  },
  rainy: {
    label: "Rain",
    icon: CloudRain,
    baseBg: "#b9c5c7",
    imgFilter: "opacity-90 brightness-[0.78] contrast-[1.16] saturate-[0.72] hue-rotate-[8deg]",
    wash: "linear-gradient(180deg, rgb(64 80 86 / 0.26) 0%, rgb(130 148 152 / 0.18) 52%, rgb(214 222 222 / 0.56) 100%)",
    cloudColorA: "rgb(72 88 94 / 0.48)",
    cloudColorB: "rgb(88 104 110 / 0.42)",
  },
  snowy: {
    label: "Snow",
    icon: Snowflake,
    baseBg: "#d8e0e8",
    imgFilter: "opacity-92 brightness-[0.96] contrast-[1.08] saturate-[0.55]",
    wash: "linear-gradient(180deg, rgb(184 202 220 / 0.24) 0%, rgb(228 236 244 / 0.28) 54%, rgb(244 247 250 / 0.66) 100%)",
    cloudColorA: "rgb(142 160 182 / 0.36)",
    cloudColorB: "rgb(166 184 202 / 0.3)",
  },
  sunset: {
    label: "Dusk",
    icon: Sunset,
    baseBg: "#e0cfc2",
    imgFilter: "opacity-94 brightness-[0.92] contrast-[1.12] saturate-[1.35] sepia-[0.22]",
    wash: "linear-gradient(180deg, rgb(228 152 104 / 0.22) 0%, rgb(244 214 186 / 0.24) 55%, rgb(245 240 234 / 0.64) 100%)",
    cloudColorA: "rgb(168 118 96 / 0.38)",
    cloudColorB: "rgb(138 110 120 / 0.32)",
  },
  misty: {
    label: "Mist",
    icon: Cloud,
    baseBg: "#cfd9d5",
    imgFilter: "opacity-90 brightness-[0.88] contrast-[1.12] saturate-[0.92]",
    wash: "linear-gradient(180deg, rgb(182 198 192 / 0.24) 0%, rgb(220 228 224 / 0.32) 55%, rgb(238 242 238 / 0.68) 100%)",
    cloudColorA: "rgb(112 132 126 / 0.44)",
    cloudColorB: "rgb(128 148 140 / 0.38)",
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
    return Array.from({ length: 42 }, (_, i) => ({
      id: i,
      left: `${rand() * 104 - 2}%`,
      delay: `${-rand() * 1.8}s`,
      duration: `${0.72 + rand() * 0.48}s`,
      height: `${44 + rand() * 38}px`,
      opacity: 0.22 + rand() * 0.32,
    }));
  }, []);

  const snowFlakes = useMemo(() => {
    const rand = seededRandom(99);
    return Array.from({ length: 40 }, (_, i) => {
      const size = 3 + rand() * 5;
      return {
        id: i,
        left: `${rand() * 100}%`,
        delay: `${-rand() * 14}s`,
        duration: `${9 + rand() * 9}s`,
        size: `${size}px`,
        opacity: 0.45 + rand() * 0.45,
        blur: size > 6.5 ? "blur(1px)" : "none",
      };
    });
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
        className="auth-mist-a absolute inset-x-[-20%] top-[8%] h-[38%] transition-colors duration-1000"
        style={{
          background: `radial-gradient(50% 50% at 30% 50%, ${meta.cloudColorA} 0%, transparent 78%)`,
          filter: "blur(26px)",
        }}
      />
      <div
        className="auth-mist-b absolute inset-x-[-20%] top-[30%] h-[36%] transition-colors duration-1000"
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
          className="auth-mist-a absolute inset-x-[-25%] bottom-[12%] h-[40%]"
          style={{
            background:
              "radial-gradient(55% 50% at 50% 50%, rgb(244 248 246 / 0.72) 0%, rgb(210 224 218 / 0.34) 55%, transparent 82%)",
            filter: "blur(24px)",
          }}
        />
      )}

      {/* Rain streaks + occasional soft lightning flash */}
      {mode === "rainy" && (
        <>
          <div className="weather-lightning absolute inset-0 bg-white" />
          <div className="absolute inset-0 overflow-hidden">
            {rainDrops.map((drop) => (
              <span
                key={drop.id}
                className="weather-raindrop absolute -top-24 w-[1.5px] rounded-full bg-gradient-to-b from-transparent via-[#3f555e]/70 to-[#24363d]/80"
                style={{
                  left: drop.left,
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

      {/* Gently drifting Himalayan snowflakes */}
      {mode === "snowy" && (
        <div className="absolute inset-0 overflow-hidden">
          {snowFlakes.map((flake) => (
            <span
              key={flake.id}
              className="weather-snowflake absolute -top-6 rounded-full bg-white shadow-[0_0_6px_rgb(255_255_255/0.85)]"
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

      {/* Subtle readability wash */}
      <div
        className="absolute inset-0 transition-[background] duration-1000"
        style={{ background: meta.wash }}
      />
    </div>
  );
}

export function WeatherSwitcher({
  mode,
  onSelect,
}: {
  mode: WeatherMode;
  onSelect: (next: WeatherMode) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Preview weather"
      className="inline-flex items-center gap-1 rounded-full border border-white/70 bg-white/60 p-1 shadow-[0_8px_24px_rgb(31_53_34/0.08)] backdrop-blur-md"
    >
      {WEATHER_MODES.map((key) => {
        const { label, icon: Icon } = WEATHER_META[key];
        const active = mode === key;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onSelect(key)}
            title={label}
            aria-label={label}
            aria-pressed={active}
            className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition-all ${
              active
                ? "bg-accent text-white shadow-xs"
                : "text-ink/70 hover:bg-white/70 hover:text-ink"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
            <span className="hidden sm:inline">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
