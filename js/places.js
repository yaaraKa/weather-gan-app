// Home and gan addresses. They are typed in Settings and saved only on this
// phone (localStorage). Nothing about them is in the code or the repo.
import { LOCATION } from './config.js';

const KEY = 'places';
export const STROLLER_KMH = 4; // walking with a twin stroller
const ROUTE_FACTOR = 1.3;      // streets are longer than a straight line

export function loadPlaces() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}

export function savePlaces(p) { localStorage.setItem(KEY, JSON.stringify(p)); }

// Address → coordinates with OpenStreetMap's free geocoder, limited to Israel.
async function geocode(address) {
  const q = new URLSearchParams({ q: address, format: 'json', limit: '1', countrycodes: 'il', 'accept-language': 'he' });
  const r = await fetch(`https://nominatim.openstreetmap.org/search?${q}`);
  if (!r.ok) throw new Error('geocode ' + r.status);
  const [hit] = await r.json();
  return hit ? { lat: Number(hit.lat), lon: Number(hit.lon) } : null;
}

const withCity = a => (/גבעתיים|givat/i.test(a) ? a : `${a}, גבעתיים`);

// Looks up any address that changed. Returns the updated places object.
export async function updatePlaces(old, homeText, ganText) {
  const p = { ...old, home: homeText.trim(), gan: ganText.trim() };
  for (const k of ['home', 'gan']) {
    if (!p[k]) { delete p[`${k}Pos`]; continue; }
    if (p[k] !== old[k] || !p[`${k}Pos`]) p[`${k}Pos`] = await geocode(withCity(p[k]));
  }
  return p;
}

function km(a, b) {
  const R = 6371, rad = x => x * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Rough walking estimate with the stroller, in minutes.
export function walkEstimate(p) {
  if (!p.homePos || !p.ganPos) return null;
  const dist = km(p.homePos, p.ganPos) * ROUTE_FACTOR;
  return { km: dist, min: Math.max(1, Math.round(dist / STROLLER_KMH * 60)) };
}

// Weather and radar for the home spot, if we know it.
export function applyLocation(p) {
  if (p.homePos) { LOCATION.lat = p.homePos.lat; LOCATION.lon = p.homePos.lon; }
}

// Walking directions in Google Maps (opens the Maps app on the phone).
export function routeLink(p, toGan = true) {
  if (!p.home || !p.gan) return null;
  const [o, d] = toGan ? [p.home, p.gan] : [p.gan, p.home];
  const q = new URLSearchParams({ api: '1', origin: withCity(o), destination: withCity(d), travelmode: 'walking' });
  return `https://www.google.com/maps/dir/?${q}`;
}
