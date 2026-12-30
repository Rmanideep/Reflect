import { WEATHER_MODES, WeatherMode } from "@/components/WeatherAtmosphere";

const LAST_WEATHER_KEY = "reflect_last_weather";

// Module-level cache persists across client-side Link navigations (/ <-> /app <-> /login)
// while resetting automatically on browser refresh (F5 / Cmd+R) so every refresh shows a new weather.
let currentSessionWeather: WeatherMode | null = null;

export function getOrPickWeather(): WeatherMode {
  if (currentSessionWeather) {
    return currentSessionWeather;
  }
  let last: string | null = null;
  try {
    last = window.localStorage.getItem(LAST_WEATHER_KEY);
  } catch {
    last = null;
  }
  const pool = WEATHER_MODES.filter((m) => m !== last);
  const chosen = pool[Math.floor(Math.random() * pool.length)] ?? WEATHER_MODES[0];
  currentSessionWeather = chosen;
  try {
    window.localStorage.setItem(LAST_WEATHER_KEY, chosen);
  } catch {
    // Ignore storage restrictions.
  }
  return chosen;
}
