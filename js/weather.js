// Forecast data from Open-Meteo (free, no key).
import { LOCATION, TIMEZONE, MODELS } from './config.js';

const BASE = 'https://api.open-meteo.com/v1/forecast';

function url(params) {
  const q = new URLSearchParams({
    latitude: LOCATION.lat,
    longitude: LOCATION.lon,
    timezone: TIMEZONE,
    forecast_days: 8, // the week screen
    ...params,
  });
  return `${BASE}?${q}`;
}

// Retries twice: the free service sometimes answers 503 for a moment.
async function getJson(u, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(u);
      if (!r.ok) throw new Error(`Open-Meteo ${r.status}`);
      return await r.json();
    } catch (err) {
      if (i >= tries) throw err;
      await new Promise(res => setTimeout(res, 1500 * i));
    }
  }
}

// Returns { slots: Map<"YYYY-MM-DDTHH:MM", mm>, hours: Map<"YYYY-MM-DDTHH:00", {...}> }
export async function getForecast() {
  const [main, models] = await Promise.all([
    getJson(url({
      minutely_15: 'precipitation',
      current: 'weather_code,precipitation,is_day,cloud_cover,wind_speed_10m',
      hourly: 'precipitation_probability,precipitation,apparent_temperature,temperature_2m,uv_index,wind_speed_10m,weather_code',
    })),
    getJson(url({
      hourly: 'precipitation',
      models: MODELS.map(m => m.id).join(','),
    })).catch(() => null), // second opinions are a bonus
  ]);

  const slots = new Map();
  main.minutely_15.time.forEach((t, i) => slots.set(t, main.minutely_15.precipitation[i] ?? 0));

  const h = main.hourly;
  const hours = new Map();
  h.time.forEach((t, i) => {
    const modelMm = {};
    if (models) {
      const mi = models.hourly.time.indexOf(t);
      for (const m of MODELS) {
        const v = models.hourly[`precipitation_${m.id}`]?.[mi];
        if (v != null) modelMm[m.id] = v;
      }
    }
    hours.set(t, {
      prob: h.precipitation_probability[i] ?? 0,
      mm: h.precipitation[i] ?? 0,
      feels: h.apparent_temperature[i],
      temp: h.temperature_2m[i],
      uv: h.uv_index[i] ?? 0,
      wind: h.wind_speed_10m[i] ?? 0,
      code: h.weather_code[i] ?? 0,
      modelMm,
    });
  });
  const c = main.current || {};
  const current = { code: c.weather_code ?? 0, mm: c.precipitation ?? 0, isDay: c.is_day !== 0, cloud: c.cloud_cover ?? 0, wind: c.wind_speed_10m ?? 0 };
  return { slots, hours, current, fetchedAt: Date.now() };
}
