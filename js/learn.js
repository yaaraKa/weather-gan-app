// "How was it today?" Each answer is saved with how hard it really rained at
// that time; from the answers we learn from how much rain you prefer the car.
// Everything stays on this phone (localStorage).
import { LOCATION, TIMEZONE } from './config.js';

const KEY = 'feedback';
export const DEFAULT_CAR_MMH = 4;

export const CHOICES = {
  walk_ok: { label: '🚶 הלכנו, היה בסדר', car: false },
  walk_wet: { label: '🚶 הלכנו ונרטבנו', car: false, wet: true },
  car: { label: '🚗 לקחנו רכב — גשם חזק מדי', car: true },
};

export function loadFeedback() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}
const saveFeedback = list => localStorage.setItem(KEY, JSON.stringify(list.slice(-200)));

// How much it really rained (mm/hour) around a time. Uses the observed-weather
// archive when it has the day, otherwise the forecast for that hour.
export async function actualRain(date, minute) {
  const hour = `${date}T${String(Math.floor(minute / 60)).padStart(2, '0')}:00`;
  const q = new URLSearchParams({
    latitude: LOCATION.lat, longitude: LOCATION.lon, timezone: TIMEZONE,
    hourly: 'precipitation', start_date: date, end_date: date,
  });
  const get = async base => {
    try {
      const d = await (await fetch(`${base}?${q}`)).json();
      const i = d.hourly?.time?.indexOf(hour) ?? -1;
      return i >= 0 ? d.hourly.precipitation[i] : null;
    } catch { return null; }
  };
  const [archive, forecast] = await Promise.all([
    get('https://archive-api.open-meteo.com/v1/archive'),
    get('https://api.open-meteo.com/v1/forecast'),
  ]);
  const vals = [archive, forecast].filter(v => v != null);
  return vals.length ? Math.max(...vals) : null;
}

// One answer per trip per day; a new answer replaces the old one.
export async function addFeedback({ date, trip, minute, choice, radarOverUs }) {
  let mmh = await actualRain(date, minute);
  if (radarOverUs && (mmh == null || mmh < 0.5)) mmh = 0.5; // radar saw rain the models missed
  const list = loadFeedback().filter(f => !(f.date === date && f.trip === trip));
  list.push({ date, trip, choice, mmh });
  saveFeedback(list);
  return list;
}

// "We arrived N minutes late" for that day's trip (0 = on time).
export function setLate(date, trip, lateMin) {
  const list = loadFeedback();
  const f = list.find(x => x.date === date && x.trip === trip);
  if (!f) return false;
  f.lateMin = lateMin;
  saveFeedback(list);
  return true;
}

// Extra minutes to leave earlier, learned separately for walk days and car days:
// the average lateness of the last 5 answers of that kind (on time counts as 0).
export function learnExtra(list = loadFeedback()) {
  const out = {};
  for (const trip of ['dropoff', 'pickup']) {
    out[trip] = {};
    for (const mode of ['walk', 'car']) {
      const recent = list.filter(f => f.trip === trip && f.lateMin != null && !!CHOICES[f.choice]?.car === (mode === 'car')).slice(-5);
      const avg = recent.length ? recent.reduce((a, f) => a + f.lateMin, 0) / recent.length : 0;
      out[trip][mode] = avg >= 2 ? Math.round(avg) : 0;
    }
  }
  return out;
}

export function removeFeedback(date, trip) {
  saveFeedback(loadFeedback().filter(f => !(f.date === date && f.trip === trip)));
}

// Car threshold that best matches your answers: the rain amount where
// "we walked" turns into "we took the car". null = not enough answers yet.
export function learnCarMmH(list = loadFeedback()) {
  const pts = list.filter(f => f.mmh != null).map(f => ({ mmh: f.mmh, car: CHOICES[f.choice]?.car }));
  if (!pts.some(p => p.car)) return null;
  const cands = [...new Set(pts.map(p => p.mmh))].sort((a, b) => a - b);
  let best = null;
  for (const t of cands) {
    const errors = pts.filter(p => (p.mmh >= t) !== p.car).length;
    if (!best || errors < best.errors) best = { t, errors };
  }
  // Put the line halfway between the heaviest "walked" below it and the threshold.
  const below = pts.filter(p => !p.car && p.mmh < best.t).map(p => p.mmh);
  const t = below.length ? (Math.max(...below) + best.t) / 2 : best.t;
  return Math.max(0.2, Math.round(t * 10) / 10);
}

// How often the app said "dry"/"maybe" but you got wet: a hint the forecasts miss showers.
export function wetSurprises(list = loadFeedback()) {
  return list.filter(f => f.choice === 'walk_wet').length;
}
