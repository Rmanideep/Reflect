import { WEATHER_MODES, WeatherMode } from "@/components/WeatherAtmosphere";

const SESSION_WEATHER_KEY = "reflect_session_weather";
const LAST_WEATHER_KEY = "reflect_last_weather";

let currentSessionWeather: WeatherMode | null = null;
let checkedNavigation = false;

function isPageReload(): boolean {
  try {
    const entries = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    return entries.length > 0 && entries[0].type === "reload";
  } catch {
    return false;
  }
}

export function getOrPickWeather(): WeatherMode {
  if (currentSessionWeather) {
    return currentSessionWeather;
  }

  const shouldReroll = !checkedNavigation && isPageReload();
  checkedNavigation = true;

  if (!shouldReroll) {
    try {
      const saved = window.sessionStorage.getItem(SESSION_WEATHER_KEY) as WeatherMode | null;
      if (saved && WEATHER_MODES.includes(saved)) {
        currentSessionWeather = saved;
        return saved;
      }
    } catch {
      // Ignore storage restrictions.
    }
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
    window.sessionStorage.setItem(SESSION_WEATHER_KEY, chosen);
    window.localStorage.setItem(LAST_WEATHER_KEY, chosen);
  } catch {
    // Ignore storage restrictions.
  }
  return chosen;
}
