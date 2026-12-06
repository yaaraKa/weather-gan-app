// Animated background that shows the weather right now: rain, storm, drizzle,
// fog, clouds, sun or a starry night. One canvas behind the cards.
// Respects "reduce motion" (draws one still frame) and pauses when hidden.

const canvas = document.createElement('canvas');
canvas.id = 'scene';
canvas.setAttribute('aria-hidden', 'true');
document.body.prepend(canvas);
const ctx = canvas.getContext('2d');

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let W = 0, H = 0, dpr = 1;
let kind = null, opts = {}, parts = [], flash = 0, raf = 0, t0 = 0;

function resize() {
  dpr = Math.min(2, devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  build();
}

const rnd = (a, b) => a + Math.random() * (b - a);

// WMO weather codes → our scenes
export function sceneFor(cur, radarOverUs) {
  const c = cur.code;
  let k = 'clear';
  if (c >= 95) k = 'storm';
  else if (c >= 71 && c <= 77 || c === 85 || c === 86) k = 'snow';
  else if (c >= 61 && c <= 67 || c >= 80 && c <= 82) k = 'rain';
  else if (c >= 51 && c <= 57) k = 'drizzle';
  else if (c === 45 || c === 48) k = 'fog';
  else if (c === 3 || cur.cloud >= 70) k = 'cloudy';
  else if (c === 1 || c === 2 || cur.cloud >= 25) k = 'partly';
  if (radarOverUs && !['rain', 'storm', 'snow'].includes(k)) k = cur.mm >= 0.3 ? 'rain' : 'drizzle';
  if (!cur.isDay && (k === 'clear' || k === 'partly')) k = k === 'clear' ? 'night' : 'night-partly';
  return { kind: k, intensity: Math.min(1, 0.35 + (cur.mm || 0) / 3), wind: cur.wind || 0 };
}

function build() {
  parts = [];
  const area = W * H / (390 * 800);
  if (kind === 'rain' || kind === 'storm' || kind === 'drizzle') {
    const n = Math.round((kind === 'drizzle' ? 70 : 160 + 220 * opts.intensity) * area);
    for (let i = 0; i < n; i++) parts.push({ x: rnd(0, W), y: rnd(-H, H), len: kind === 'drizzle' ? rnd(4, 8) : rnd(10, 22), v: kind === 'drizzle' ? rnd(3, 5) : rnd(9, 15) });
  }
  if (kind === 'snow') for (let i = 0; i < 90 * area; i++) parts.push({ x: rnd(0, W), y: rnd(0, H), r: rnd(1.5, 3.5), v: rnd(0.5, 1.3), p: rnd(0, 6) });
  if (['cloudy', 'partly', 'fog', 'rain', 'storm', 'drizzle', 'night-partly'].includes(kind)) {
    const n = kind === 'partly' || kind === 'night-partly' ? 3 : kind === 'fog' ? 7 : 5;
    for (let i = 0; i < n; i++) parts.push({ cloud: true, x: rnd(-200, W), y: kind === 'fog' ? rnd(H * 0.15, H) : rnd(-20, H * 0.35), s: rnd(0.7, 1.5), v: rnd(0.08, 0.25) });
  }
  if (kind === 'night' || kind === 'night-partly') for (let i = 0; i < 70 * area; i++) parts.push({ star: true, x: rnd(0, W), y: rnd(0, H * 0.7), r: rnd(0.5, 1.6), p: rnd(0, 6) });
}

function sky() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  const pal = {
    clear: ['#7cc4ff', '#d9efff'], partly: ['#8ec5ef', '#e1eef8'], cloudy: ['#9fb1c2', '#dfe6ec'],
    fog: ['#c3ccd4', '#e8ecef'], drizzle: ['#8fa3b6', '#d5dde5'], rain: ['#6f8498', '#c6d0da'],
    storm: ['#3e4b5a', '#8a98a8'], snow: ['#c8d6e5', '#f2f6fa'], night: ['#0b1730', '#24365a'], 'night-partly': ['#13203a', '#2d3d5c'],
  }[kind];
  g.addColorStop(0, pal[0]); g.addColorStop(1, pal[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (dark && !kind.startsWith('night')) { ctx.fillStyle = 'rgba(5,12,25,0.55)'; ctx.fillRect(0, 0, W, H); }
}

function cloud(x, y, s, alpha) {
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.beginPath();
  for (const [dx, dy, r] of [[0, 0, 38], [40, -18, 46], [86, 0, 36], [44, 12, 40]]) {
    ctx.moveTo(x + dx * s + r * s, y + dy * s);
    ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2);
  }
  ctx.fill();
}

function frame(ts) {
  const t = (ts - t0) / 1000;
  sky();
  const windX = Math.min(4, opts.wind / 12);

  // Sun with slowly turning rays
  if (kind === 'clear' || kind === 'partly') {
    const cx = W * 0.45, cy = 46, r = 30;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.15);
    ctx.strokeStyle = 'rgba(255,214,102,0.6)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); ctx.beginPath(); ctx.moveTo(r + 10, 0); ctx.lineTo(r + 26 + 4 * Math.sin(t * 2 + i), 0); ctx.stroke(); }
    ctx.restore();
    const g = ctx.createRadialGradient(cx, cy, 5, cx, cy, r * 2.4);
    g.addColorStop(0, 'rgba(255,224,130,1)'); g.addColorStop(0.4, 'rgba(255,214,102,0.9)'); g.addColorStop(1, 'rgba(255,214,102,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r * 2.4, 0, Math.PI * 2); ctx.fill();
  }
  // Moon
  if (kind.startsWith('night')) {
    ctx.fillStyle = '#f4f1de'; ctx.beginPath(); ctx.arc(W * 0.45, 44, 22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#16264a'; ctx.beginPath(); ctx.arc(W * 0.45 + 9, 38, 19, 0, Math.PI * 2); ctx.fill();
  }

  for (const p of parts) {
    if (p.star) {
      ctx.fillStyle = `rgba(255,255,255,${0.4 + 0.6 * Math.abs(Math.sin(t * 1.3 + p.p))})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    } else if (p.cloud) {
      p.x += p.v * (1 + windX); if (p.x > W + 150) p.x = -220;
      const a = kind === 'fog' ? 0.32 : kind === 'storm' ? 0.18 : kind === 'rain' ? 0.35 : 0.75;
      cloud(p.x, p.y, kind === 'fog' ? p.s * 2.4 : p.s, a);
    } else if (p.len) {
      p.y += p.v; p.x += windX * 0.8 + 0.6;
      if (p.y > H) { p.y = rnd(-40, -5); p.x = rnd(-50, W); }
      ctx.strokeStyle = kind === 'drizzle' ? 'rgba(255,255,255,0.45)' : 'rgba(220,235,255,0.6)';
      ctx.lineWidth = kind === 'drizzle' ? 1 : 1.4;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - (windX * 0.8 + 0.6) * 1.5, p.y - p.len); ctx.stroke();
    } else if (p.r) { // snow
      p.y += p.v; p.x += Math.sin(t + p.p) * 0.4 + windX * 0.3;
      if (p.y > H) { p.y = -5; p.x = rnd(0, W); }
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Lightning every few seconds
  if (kind === 'storm') {
    if (flash <= 0 && Math.random() < 0.006) flash = 1;
    if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash * 0.6})`; ctx.fillRect(0, 0, W, H); flash -= 0.08; }
  }

  if (!reduceMotion.matches && !document.hidden) raf = requestAnimationFrame(frame);
}

function start() {
  cancelAnimationFrame(raf);
  if (!kind) return;
  t0 = performance.now();
  raf = requestAnimationFrame(frame);
}

export function setScene(s) {
  if (s.kind === kind && Math.abs((opts.intensity ?? 0) - s.intensity) < 0.15) { opts = s; return; }
  kind = s.kind; opts = s;
  build();
  start();
}

addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => { if (!document.hidden) start(); });
resize();
