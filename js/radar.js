// Rain radar from RainViewer (free, no key). Past frames only, every 10 minutes.
// We read the radar picture around Givatayim and measure how far the nearest rain is.
import { LOCATION, RADAR } from './config.js';

const TILE = 256;

function worldPx(lat, lon, z) {
  const n = 2 ** z * TILE;
  const x = (lon + 180) / 360 * n;
  const y = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n;
  return { x, y };
}

function kmPerPx(lat, z) {
  return 40075 * Math.cos(lat * Math.PI / 180) / (2 ** z * TILE);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('tile ' + src));
    img.src = src;
  });
}

// Draws a size×size square centered on us from map tiles into ctx.
async function drawArea(ctx, size, tileUrl) {
  const z = RADAR.zoom;
  const c = worldPx(LOCATION.lat, LOCATION.lon, z);
  const left = c.x - size / 2, top = c.y - size / 2;
  const jobs = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + size) / TILE); tx++) {
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + size) / TILE); ty++) {
      jobs.push(loadImage(tileUrl(z, tx, ty)).then(img => {
        ctx.drawImage(img, tx * TILE - left, ty * TILE - top);
      }));
    }
  }
  await Promise.all(jobs);
}

// Distance in km from us to the nearest rain pixel, or null if none in view.
function nearestRainKm(ctx, size) {
  const { data } = ctx.getImageData(0, 0, size, size);
  const k = kmPerPx(LOCATION.lat, RADAR.zoom);
  const mid = size / 2;
  let best = null;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (data[(y * size + x) * 4 + 3] > 40) {
        const d = Math.hypot(x - mid, y - mid) * k;
        if (best === null || d < best) best = d;
      }
    }
  }
  return best;
}

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

// Returns { time, distKm, distKm30, overUs, nearby, approaching, frames }
export async function getRadar() {
  const meta = await (await fetch('https://api.rainviewer.com/public/weather-maps.json')).json();
  const past = meta.radar?.past ?? [];
  if (!past.length) throw new Error('no radar frames');
  const now = past[past.length - 1];
  const earlier = past[Math.max(0, past.length - 4)]; // ~30 minutes before
  const size = Math.ceil(RADAR.nearbyKm * 2.4 / kmPerPx(LOCATION.lat, RADAR.zoom)); // a bit wider than "nearby"
  const radarUrl = f => (z, x, y) => `${meta.host}${f.path}/256/${z}/${x}/${y}/2/1_1.png`;

  const measure = async f => {
    const cv = canvas(size);
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    await drawArea(ctx, size, radarUrl(f));
    return nearestRainKm(ctx, size);
  };
  const [distKm, distKm30] = await Promise.all([measure(now), measure(earlier)]);

  return {
    time: now.time * 1000,
    distKm,
    distKm30,
    overUs: distKm !== null && distKm <= RADAR.overUsKm,
    nearby: distKm !== null && distKm <= RADAR.nearbyKm,
    approaching: distKm !== null && (distKm30 === null || distKm < distKm30 - 2),
    // Minutes until the nearest rain could reach us. Rain cells here move up to
    // ~40 km/h; we take a safety margin. No rain within 25 km → about 30 minutes.
    clearMin: distKm === null ? 30 : distKm <= RADAR.overUsKm ? 0 : Math.round(distKm / 40 * 60 * (distKm30 !== null && distKm < distKm30 - 2 ? 0.6 : 0.8)),
    fresh: Date.now() - now.time * 1000 <= 25 * 60000, // an old picture can't be trusted
    host: meta.host,
    frames: past.slice(-6),
    size,
  };
}

// Draws the map + latest radar frame into a visible canvas.
export async function drawRadarMap(target, radar) {
  const size = radar.size * 2; // a wider view for the picture
  target.width = target.height = size;
  const ctx = target.getContext('2d');
  await drawArea(ctx, size, (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`);
  ctx.globalAlpha = 0.8;
  const f = radar.frames[radar.frames.length - 1];
  await drawArea(ctx, size, (z, x, y) => `${radar.host}${f.path}/256/${z}/${x}/${y}/2/1_1.png`);
  ctx.globalAlpha = 1;
  // Us
  const k = kmPerPx(LOCATION.lat, RADAR.zoom);
  ctx.strokeStyle = '#1f6feb';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, RADAR.nearbyKm / k, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#e5484d';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 5, 0, Math.PI * 2);
  ctx.fill();
}
