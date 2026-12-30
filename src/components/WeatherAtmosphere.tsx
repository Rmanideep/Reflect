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
    baseBg: "#aebecd",
    imgFilter: "opacity-92 brightness-[0.76] contrast-[1.22] saturate-[0.3]",
    wash: "linear-gradient(180deg, rgb(104 128 152 / 0.36) 0%, rgb(176 196 214 / 0.3) 52%, rgb(224 234 242 / 0.66) 100%)",
    cloudColorA: "rgb(78 102 128 / 0.6)",
    cloudColorB: "rgb(108 132 158 / 0.52)",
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
    baseBg: "#0a1612",
    imgFilter: "opacity-65 brightness-[0.34] contrast-[1.3] saturate-[0.65] hue-rotate-[38deg]",
    wash: "linear-gradient(180deg, rgb(8 18 14 / 0.56) 0%, rgb(13 28 22 / 0.44) 55%, rgb(10 21 17 / 0.72) 100%)",
    cloudColorA: "rgb(26 48 40 / 0.52)",
    cloudColorB: "rgb(18 34 28 / 0.46)",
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
    return Array.from({ length: 210 }, (_, i) => {
      const near = i % 3 === 0;
      return {
        id: i,
        // Extend beyond the left edge so the reversed 32° slant never leaves a dry corner
        left: `${rand() * 158 - 54}%`,
        delay: `${-rand() * 1.8}s`,
        duration: near ? `${0.62 + rand() * 0.24}s` : `${0.88 + rand() * 0.34}s`,
        height: near ? `${18 + rand() * 11}px` : `${11 + rand() * 7}px`,
        width: near ? `${1.25 + rand() * 0.25}px` : "0.85px",
        opacity: near ? 0.62 + rand() * 0.26 : 0.34 + rand() * 0.2,
      };
    });
  }, []);

  const snowFlakes = useMemo(() => {
    const rand = seededRandom(99);
    return Array.from({ length: 225 }, (_, i) => {
      const layer = i % 5 === 0 ? "near" : i % 2 === 0 ? "mid" : "far";
      const size =
        layer === "near"
          ? 4.6 + rand() * 3.4
          : layer === "mid"
            ? 2.2 + rand() * 2.1
            : 1.2 + rand() * 1.2;
      return {
        id: i,
        layer,
        left: `${rand() * 165 - 70}%`,
        delay: `${-rand() * 6}s`,
        duration:
          layer === "near"
            ? `${1.45 + rand() * 0.85}s`
            : layer === "mid"
              ? `${2.3 + rand() * 1.3}s`
              : `${3.3 + rand() * 1.9}s`,
        size: `${size}px`,
        // Stretch near flakes slightly diagonally into fierce wind streaks
        width: layer === "near" ? `${(size * 1.45).toFixed(1)}px` : `${size}px`,
        opacity:
          layer === "near"
            ? 0.84 + rand() * 0.16
            : layer === "mid"
              ? 0.62 + rand() * 0.28
              : 0.42 + rand() * 0.28,
        blur: layer === "near" ? "blur(0.9px)" : "none",
      };
    });
  }, []);

  const windGusts = useMemo(() => {
    const rand = seededRandom(77);
    return Array.from({ length: 24 }, (_, i) => ({
      id: i,
      top: `${2 + rand() * 94}%`,
      delay: `${-rand() * 3}s`,
      duration: `${1.05 + rand() * 1.05}s`,
      width: `${190 + rand() * 320}px`,
      height: i % 3 === 0 ? "2.4px" : "1.3px",
      opacity: 0.34 + rand() * 0.34,
    }));
  }, []);

  const stars = useMemo(() => {
    const rand = seededRandom(123);
    return Array.from({ length: 86 }, (_, i) => ({
      id: i,
      left: `${rand() * 100}%`,
      top: `${rand() * 68}%`,
      size: i % 14 === 0 ? "3.2px" : i % 5 === 0 ? "2.2px" : i % 2 === 0 ? "1.6px" : "1.1px",
      delay: `${-rand() * 6}s`,
      duration: i % 4 === 0 ? `${1.4 + rand() * 1.4}s` : `${2.6 + rand() * 3.2}s`,
      bright: i % 7 === 0,
    }));
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden transition-colors duration-1000 print:hidden"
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
                className="weather-raindrop absolute -top-32 rounded-full bg-gradient-to-b from-transparent via-[#1f343d]/90 to-[#0d1c22]"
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

      {/* Fierce Himalayan snowstorm / blizzard with driving flakes + whiteout gusts */}
      {mode === "snowy" && (
        <div className="absolute inset-0 overflow-hidden">
          <div
            className="blizzard-whiteout absolute inset-x-[-20%] inset-y-0"
            style={{
              background:
                "radial-gradient(65% 50% at 58% 44%, rgb(248 252 255 / 0.48) 0%, rgb(224 234 244 / 0.22) 52%, transparent 80%)",
              filter: "blur(30px)",
            }}
          />
          {windGusts.map((gust) => (
            <span
              key={gust.id}
              className="weather-wind-gust absolute -right-80 rounded-full bg-gradient-to-l from-transparent via-white/85 to-transparent"
              style={{
                top: gust.top,
                width: gust.width,
                height: gust.height,
                opacity: gust.opacity,
                animationDelay: gust.delay,
                animationDuration: gust.duration,
                filter: "blur(0.9px)",
              }}
            />
          ))}
          {snowFlakes.map((flake) => (
            <span
              key={flake.id}
              className="weather-snowflake-storm absolute -top-8 rounded-full bg-white shadow-[0_0_5px_rgb(255_255_255/0.85)]"
              style={{
                left: flake.left,
                width: flake.width,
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

      {/* Crisp blinking starfield, twin shooting stars, and soft diagonal moonlight */}
      {mode === "night" && (
        <div className="absolute inset-0 overflow-hidden">
          {/* Full-viewport seamless radial moonlight aura (zero clipped arc or edge on any screen) */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(52% 62% at 86% 18%, rgb(232 242 234 / 0.3) 0%, rgb(186 210 194 / 0.14) 24%, rgb(120 152 134 / 0.05) 44%, transparent 68%)",
            }}
          />
          {stars.map((star) => (
            <span
              key={star.id}
              className={`weather-star absolute rounded-full ${
                star.bright
                  ? "bg-white shadow-[0_0_8px_rgb(232_244_236/0.95)]"
                  : "bg-[#e6efe8]"
              }`}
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
          {/* Subtle 4-point twinkling hero stars */}
          {[
            { left: "16%", top: "18%", delay: "-0.8s" },
            { left: "34%", top: "12%", delay: "-2.2s" },
            { left: "62%", top: "22%", delay: "-1.5s" },
            { left: "78%", top: "31%", delay: "-3.1s" },
          ].map((spark, i) => (
            <svg
              key={i}
              viewBox="0 0 16 16"
              className="weather-star-spark absolute h-3.5 w-3.5 text-[#f3faf4]"
              style={{ left: spark.left, top: spark.top, animationDelay: spark.delay }}
            >
              <path
                d="M8 0 L9.4 6.6 L16 8 L9.4 9.4 L8 16 L6.6 9.4 L0 8 L6.6 6.6 Z"
                fill="currentColor"
              />
            </svg>
          ))}
          <span className="weather-shooting-star absolute top-[14%] left-[18%] h-[1.3px] w-28 rounded-full bg-gradient-to-r from-transparent via-[#e8f5ec] to-white" />
          <span
            className="weather-shooting-star absolute top-[26%] left-[38%] h-[1.1px] w-22 rounded-full bg-gradient-to-r from-transparent via-[#d8ebe0] to-white"
            style={{ animationDelay: "-6.5s", animationDuration: "18s" }}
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
