import { DEFAULT_SETTINGS, TIMEZONE, MODELS } from './config.js';
import { getForecast } from './weather.js';
import { getRadar, drawRadarMap } from './radar.js';
import { makeDropoff, makePickup, LEVEL, toMin, toHHMM } from './plan.js';
import { setScene, sceneFor } from './scene.js';
import { loadPlaces, savePlaces, updatePlaces, walkEstimate, applyLocation, routeLink } from './places.js';
import { CHOICES, loadFeedback, addFeedback, removeFeedback, learnCarMmH, wetSurprises, setTimes, learnTravel } from './learn.js';

// ---------- import from a partner's share link (#import=...) ----------
const enc = obj => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(obj))))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = str => JSON.parse(new TextDecoder().decode(Uint8Array.from(
  atob(str.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
// Writes shared data into this phone. Returns true if something was imported.
function importShared(text) {
  const m = String(text).match(/#import=([A-Za-z0-9_-]+)/) || String(text).trim().match(/^([A-Za-z0-9_-]{20,})$/);
  if (!m) { alert('לא נמצא קישור שיתוף בטקסט — העתיקו את כל הקישור מההודעה'); return false; }
  let data;
  try { data = dec(m[1]); } catch { alert('הקישור לא תקין או נחתך — נסו להעתיק שוב'); return false; }
  if (!confirm('לייבא את ההגדרות, הכתובות והלמידה מהקישור? זה יחליף את מה שיש בטלפון הזה.')) return false;
  for (const k of ['settings', 'places', 'feedback', 'endOverrides']) {
    if (data[k] !== undefined) localStorage.setItem(k, JSON.stringify(data[k]));
  }
  return true;
}

// Opening the link directly (works on Android, and in Safari on iPhone).
if (location.hash.startsWith('#import=')) {
  importShared(location.hash);
  history.replaceState(null, '', location.pathname + location.search);
}

const $ = sel => document.querySelector(sel);
const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const LEVEL_TEXT = ['יבש', 'אולי', 'גשם', 'גשם חזק', 'גשם קיצוני'];
const FRIDAY = 5;

// ---------- settings + per-day end-time overrides ----------
function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
let settings = { ...DEFAULT_SETTINGS, ...load('settings', {}) };
let overrides = load('endOverrides', {}); // { 'YYYY-MM-DD': 'HH:MM' }
let places = loadPlaces();
applyLocation(places);
const saveSettings = () => localStorage.setItem('settings', JSON.stringify(settings));
const saveOverrides = () => localStorage.setItem('endOverrides', JSON.stringify(overrides));

const inCamp = date => settings.campFrom && settings.campTo && date >= settings.campFrom && date <= settings.campTo;

// The gan's end time on a date: a tap override wins, then Friday, then קייטנה dates, then regular.
function endTime(date, dow) {
  if (overrides[date]) return { time: overrides[date], why: 'שונה ידנית' };
  if (dow === FRIDAY) return { time: settings.endFriday, why: 'יום שישי' };
  if (inCamp(date)) return { time: settings.endCamp, why: 'קייטנה' };
  return { time: settings.endRegular, why: 'רגיל' };
}

// ---------- Israel time ----------
function israelNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map(x => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  return { date, dow: new Date(`${date}T12:00:00Z`).getUTCDay(), min: Number(p.hour) * 60 + Number(p.minute) };
}

function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return { date: d.toISOString().slice(0, 10), dow: d.getUTCDay() };
}

// Next gan day whose trip hasn't finished yet. `doneAt(date, dow)` = minute the trip is over.
function nextDay(doneAt) {
  const now = israelNow();
  for (let i = 0; i <= 7; i++) {
    const d = i === 0 ? now : addDays(now.date, i);
    if (!settings.days.includes(d.dow)) continue;
    if (i === 0 && now.min >= doneAt(d.date, d.dow)) continue;
    const label = i === 0 ? 'היום' : i === 1 ? 'מחר' : `יום ${DAY_NAMES[d.dow]}`;
    return { date: d.date, dow: d.dow, isToday: i === 0, nowMin: now.min, label };
  }
}

// ---------- rendering ----------
const NOW_TEXT = {
  clear: '☀️ שמשי עכשיו', partly: '🌤️ מעונן חלקית', cloudy: '☁️ מעונן', fog: '🌫️ ערפל', drizzle: '🌦️ טפטוף',
  rain: '🌧️ יורד גשם', storm: '⛈️ סופת רעמים', snow: '❄️ שלג!', night: '🌙 לילה בהיר', 'night-partly': '🌙 לילה מעונן חלקית',
};
const ICON = { dry: '✅', maybe: '🌦️', earlier: '⏰', early: '⏰', wait: '⏳', rain: '🧥', car: '🚗' };

function dropoffText(p) {
  const leave = toHHMM(p.leaveAt);
  switch (p.kind) {
    case 'dry': return [`לצאת עד ${leave}`, '🚶 ברגל · בוקר יבש 🙂'];
    case 'maybe': return [`לצאת עד ${leave}`, '🚶 ברגל · סיכוי קטן לגשם — כיסוי לעגלה בתיק'];
    case 'earlier': return [`לצאת ב-${leave}`, `🚶 ברגל · ${p.planned - p.leaveAt} דק׳ מוקדם מהרגיל כדי להישאר יבשות` +
      (p.rainStart ? ` (גשם מ-${toHHMM(p.rainStart)})` : '')];
    case 'rain': return [`לצאת עד ${leave}`, '🚶 ברגל עם מעילי גשם וכיסוי לעגלה — גשם קל-בינוני'];
    case 'car': return [`ברכב היום`, `גשם חזק בזמן ההליכה. לצאת עד ${leave}`];
  }
}

function pickupText(p) {
  const at = toHHMM(p.pickupAt), end = toHHMM(p.endMin), leave = toHHMM(p.leaveAt);
  switch (p.kind) {
    case 'dry': return [`איסוף ב-${at}`, `🚶 ברגל · דרך יבשה הביתה 🙂 · לצאת מהבית ב-${leave}`];
    case 'maybe': return [`איסוף ב-${at}`, `🚶 ברגל · סיכוי קטן לגשם — כיסוי לעגלה · לצאת מהבית ב-${leave}`];
    case 'wait': return [`לאסוף ב-${at}`, `🚶 ברגל · להגיע ב-${end} ולחכות בגן ${p.pickupAt - p.endMin} דק׳ — הגשם אמור להיחלש`];
    case 'early': return [`לאסוף מוקדם ב-${at}`, `🚶 ברגל · ${p.endMin - p.pickupAt} דק׳ לפני הסיום כדי להקדים את הגשם · לצאת מהבית ב-${leave}`];
    case 'rain': return [`איסוף ב-${at}`, `🚶 ברגל עם מעילי גשם וכיסוי לעגלה — גשם קל-בינוני`];
    case 'car': return [`ברכב היום`, `גשם חזק בדרך הביתה. סיום ב-${end}`];
  }
}

function renderTrip(el, plan, day) {
  const [title, sub] = plan.trip === 'dropoff' ? dropoffText(plan) : pickupText(plan);
  el.dataset.kind = plan.kind;
  el.querySelector('.trip-name').textContent = plan.trip === 'dropoff' ? '🌅 בוקר — לגן' : '🏡 איסוף — הביתה';
  el.querySelector('.day').textContent = plan.trip === 'dropoff'
    ? `${day.label} · הגעה עד ${settings.arrive}`
    : `${day.label} · סיום ${toHHMM(plan.endMin)}`;
  el.querySelector('.big-icon').textContent = ICON[plan.kind];
  el.querySelector('.title').textContent = title;
  el.querySelector('.sub').textContent = sub;

  const tl = el.querySelector('.timeline');
  tl.innerHTML = '';
  for (const s of plan.timeline) {
    const inWalk = s.min + 15 > plan.walkFrom && s.min < plan.walkTo;
    const d = document.createElement('div');
    d.className = `slot lvl${s.level}${inWalk ? ' walk' : ''}`;
    const height = s.level === LEVEL.DRY ? 4 : Math.min(60, 10 + s.mm * 25 + s.level * 6);
    d.innerHTML = `<div class="bar" style="height:${height}px"></div><div class="t">${toHHMM(s.min)}</div>`;
    d.title = `${LEVEL_TEXT[s.level]} · ${s.mm.toFixed(1)} מ״מ · ${s.prob}% · ${s.modelsWet}/${s.modelsTotal} מודלים`;
    tl.appendChild(d);
  }

  const w = plan.walk;
  const why = [`בזמן ההליכה (${toHHMM(plan.walkFrom)}): ${LEVEL_TEXT[w.level]}, ${w.mm.toFixed(1)} מ״מ ברבע שעה, סיכוי ${w.prob}%`];
  if (w.modelsTotal) why.push(`${w.modelsWet} מתוך ${w.modelsTotal} מודלים צופים גשם בשעה הזו`);
  if (w.radarNote === 'clear') why.unshift('📡 המכ״ם: אין גשם קרוב שיגיע עד אז — גובר על התחזית');
  if (w.radarNote === 'over') why.unshift('📡 המכ״ם: יורד גשם מעלינו עכשיו');
  if (w.radarNote === 'near') why.unshift('📡 המכ״ם: גשם מתקרב');
  el.querySelector('.why').innerHTML = why.map(x => `<li>${x}</li>`).join('');

  const link = routeLink(places, plan.trip === 'dropoff');
  const a = el.querySelector('.route');
  if (link) { a.href = link; a.hidden = false; }

  const o = plan.outfit;
  el.querySelector('.temp').textContent = o ? `מה להלביש · ${o.temp}° (מרגיש ${o.feels}°) · רוח ${o.wind} קמ״ש · UV ${o.uv}` : '';
  el.querySelector('.outfit').innerHTML = o ? o.items.map(i => `<li>${i}</li>`).join('') : '';
}

// Quick end-time chips on the pickup card: 16:30 / 16:00 / 12:00 for that day.
function renderEndChips(el, day) {
  const box = el.querySelector('.end-chips');
  box.hidden = false;
  const current = endTime(day.date, day.dow);
  const options = [...new Set([settings.endRegular, settings.endCamp, settings.endFriday])];
  const now = israelNow();
  // Today was changed by mistake and the card moved to tomorrow: offer to undo it here.
  const undoToday = day.date !== now.date && overrides[now.date]
    ? `<button data-undo="1" class="on">↺ ביטול השינוי של היום (${overrides[now.date]})</button>` : '';
  box.innerHTML = undoToday + `<span>סיום ${day.label}:</span>` + options.map(t =>
    `<button data-t="${t}" class="${t === current.time ? 'on' : ''}">${t}</button>`).join('') +
    (overrides[day.date] ? '<button data-t="" title="חזרה לברירת המחדל">↺</button>' : '');
  box.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.undo) { delete overrides[now.date]; saveOverrides(); safeRefresh(); return; }
    const t = b.dataset.t;
    if (t === undefined) return;
    if (t && day.isToday && now.min >= toMin(t) + settings.pickupWaitMin + settings.pickupMin + settings.walkMin &&
        !confirm(`${t} כבר עבר — האיסוף של היום יסומן כגמור והכרטיס יעבור למחר. להמשיך?`)) return;
    if (t) overrides[day.date] = t; else delete overrides[day.date];
    saveOverrides();
    safeRefresh();
  };
}

function renderRadar(radar) {
  const box = $('#radar-text');
  if (!radar) { box.textContent = 'המכ״ם לא זמין כרגע'; return; }
  const age = Math.round((Date.now() - radar.time) / 60000);
  let text;
  if (radar.overUs) text = '🌧️ יורד גשם מעלינו עכשיו';
  else if (radar.nearby) text = `🌦️ גשם במרחק ~${Math.round(radar.distKm)} ק״מ` + (radar.approaching ? ' ומתקרב' : '');
  else text = '☀️ אין גשם באזור כרגע';
  box.textContent = `${text} · לפני ${age} דק׳ · משפיע על התחזית רק לשעה הקרובה`;
  drawRadarMap($('#radar-map'), radar).catch(() => {});
}

// ---------- main ----------
let fc = null, radar = null, fetchedAt = 0;

async function refresh(force = true) {
  $('#status').textContent = 'מעדכן…';
  if (force || !fc || Date.now() - fetchedAt > 5 * 60 * 1000) {
    [fc, radar] = await Promise.all([
      getForecast(),
      getRadar().catch(err => { console.warn(err); return null; }),
    ]);
    fetchedAt = Date.now();
  }

  // Drop-off is "done" once we should have arrived; pickup once we're home.
  const dDay = nextDay(() => toMin(settings.arrive));
  const pDay = nextDay((date, dow) => toMin(endTime(date, dow).time) + settings.pickupWaitMin + settings.pickupMin + settings.walkMin);
  const travel = learnTravel();
  const learned = { ...settings, walkMin: travel.walk ?? settings.walkMin, carMin: travel.car ?? undefined };
  const drop = makeDropoff(fc, learned, dDay, dDay.isToday ? radar : null);
  const end = toMin(endTime(pDay.date, pDay.dow).time);
  const pick = makePickup(fc, learned, pDay, pDay.isToday ? radar : null, end);

  // The trip that comes first goes on top.
  const dropFirst = dDay.date < pDay.date || (dDay.date === pDay.date);
  const box = $('#trips');
  box.innerHTML = '';
  const tpl = $('#trip-tpl').content;
  for (const [plan, day] of dropFirst ? [[drop, dDay], [pick, pDay]] : [[pick, pDay], [drop, dDay]]) {
    const el = tpl.firstElementChild.cloneNode(true);
    renderTrip(el, plan, day);
    if (plan.trip === 'pickup') renderEndChips(el, day);
    box.appendChild(el);
  }
  if ($('#radar-screen').open) renderRadar(radar);
  if ($('#week-screen').open) renderWeek();

  // Animated background for the weather right now (?scene=rain etc. to preview).
  const forced = new URLSearchParams(location.search).get('scene');
  const sc = forced ? { kind: forced, intensity: 0.7, wind: 15 } : sceneFor(fc.current, radar?.overUs);
  setScene(sc);
  $('#now').textContent = NOW_TEXT[sc.kind] ?? '';

  const t = new Intl.DateTimeFormat('he-IL', { timeZone: TIMEZONE, hour: '2-digit', minute: '2-digit' }).format(new Date(fetchedAt));
  $('#status').textContent = `עודכן ב-${t}`;
}

function safeRefresh(force = false) {
  refresh(force).catch(err => {
    console.error(err);
    $('#status').textContent = 'אין חיבור לתחזית — נסו שוב';
  });
}

// ---------- settings form ----------
const FIELDS = ['warmthOffset', 'carMmH', 'arrive', 'walkMin', 'bufferMin', 'earliestShiftMin', 'endRegular', 'endFriday', 'endCamp',
  'campFrom', 'campTo', 'pickupMin', 'pickupWaitMin', 'pickupEarlyMin'];

function openSettings() {
  const f = $('#settings-form');
  for (const k of FIELDS) f[k].value = settings[k];
  f.querySelectorAll('[name=day]').forEach(cb => { cb.checked = settings.days.includes(Number(cb.value)); });
  const n = loadFeedback().length;
  $('#learned').textContent = n ? `נלמד מ-${n} תשובות ב״איך היה היום?״` : 'יתעדכן לבד לפי התשובות ב״איך היה היום?״';
  f.home.value = places.home || '';
  f.gan.value = places.gan || '';
  showEstimate();
  $('#share-text').hidden = true;
  $('#copy-share').textContent = '📋 להעתיק את הקישור (ואז להדביק בוואטסאפ)';
  showScreen('settings');
}

$('#settings-form').addEventListener('submit', e => {
  const f = e.target;
  if (e.submitter?.value !== 'save') return;
  for (const k of FIELDS) {
    const def = DEFAULT_SETTINGS[k];
    const v = f[k].value;
    settings[k] = typeof def === 'number' ? (v === '' ? def : Number(v)) : (v || (k.startsWith('camp') ? '' : def));
  }
  settings.days = [...f.querySelectorAll('[name=day]:checked')].map(cb => Number(cb.value));
  if (!settings.days.length) settings.days = DEFAULT_SETTINGS.days;
  saveSettings();
  const [home, gan] = [f.home.value, f.gan.value];
  updatePlaces(places, home, gan)
    .then(p => {
      places = p; savePlaces(p); applyLocation(p);
      const missing = [p.home && !p.homePos && 'הבית', p.gan && !p.ganPos && 'הגן'].filter(Boolean);
      if (missing.length) alert(`לא נמצאה הכתובת של ${missing.join(' ו')} — בדקו את הכתיב`);
      else if (p.homePos && p.ganPos) {
        const e = walkEstimate(p);
        if (e && Math.abs(e.min - settings.walkMin) >= 3 &&
            confirm(`לפי הכתובות, הליכה עם עגלה ≈ ${e.min} דק׳ (כרגע מוגדר ${settings.walkMin}). לעדכן?`)) {
          settings.walkMin = e.min; saveSettings();
        }
      }
    })
    .catch(() => alert('אין חיבור לחיפוש כתובות — נסו שוב מאוחר יותר'))
    .finally(() => safeRefresh(true));
});

function showEstimate() {
  const e = walkEstimate(places);
  $('#walk-estimate').textContent = e ? `לפי הכתובות: ~${e.km.toFixed(1)} ק״מ, כ-${e.min} דק׳ הליכה עם עגלה` : '';
}

// Drop overrides for days that have passed.
const today = israelNow().date;
for (const d of Object.keys(overrides)) if (d < today) delete overrides[d];
saveOverrides();

// ---------- "how was it today?" ----------
let fbTrip = 'dropoff';

function fbMinute(trip) {
  const now = israelNow();
  if (trip === 'dropoff') return toMin(settings.arrive) - settings.walkMin - settings.bufferMin;
  return toMin(endTime(now.date, now.dow).time) + settings.pickupMin;
}

function renderFeedback() {
  const today = israelNow().date;
  const mine = loadFeedback().find(f => f.date === today && f.trip === fbTrip);
  document.querySelectorAll('#fb-trip button').forEach(b => b.classList.toggle('on', b.dataset.trip === fbTrip));
  $('#fb-choices').innerHTML = Object.entries(CHOICES).map(([k, c]) =>
    `<button data-choice="${k}" class="${mine?.choice === k ? 'on' : ''}">${c.label}</button>`).join('');
  const learned = learnCarMmH();
  const parts = [];
  if (mine) parts.push(`נשמר ✓ · גשם בפועל באותה שעה: ${mine.mmh == null ? 'לא ידוע' : mine.mmh.toFixed(1) + ' מ״מ לשעה'}` +
    ` · <button class="link-btn" id="fb-undo">ביטול</button>`);
  if (mine) {
    const left = mine.leftAt != null ? toHHMM(mine.leftAt) : '';
    const arr = mine.arrivedAt != null ? toHHMM(mine.arrivedAt) : '';
    parts.push(`<span class="times">יצאנו מהבית <input type="time" id="fb-left" value="${left}"> ` +
      `הגענו לגן <input type="time" id="fb-arr" value="${arr}"> ` +
      `<button class="late" id="fb-times">שמירה</button></span>`);
  }
  if (learned != null) parts.push(`למדנו: רכב מגשם של ${learned} מ״מ לשעה ומעלה`);
  const tr = learnTravel();
  if (tr.walk != null) parts.push(`למדנו: ברגל לוקח ${tr.walk} דק׳ מהבית לגן`);
  if (tr.car != null) parts.push(`למדנו: ברכב לוקח ${tr.car} דק׳ מהבית לגן`);
  const wet = wetSurprises();
  if (wet) parts.push(`נרטבתם ${wet} פעמים בלי אזהרה — כדאי להסתכל על המכ״ם לפני היציאה`);
  $('#fb-status').innerHTML = parts.join('<br>');
  $('#fb-undo')?.addEventListener('click', () => { removeFeedback(today, fbTrip); afterLearn(); });
  $('#fb-times')?.addEventListener('click', () => {
    const l = $('#fb-left').value, r = $('#fb-arr').value;
    if (!l || !r || toMin(r) <= toMin(l)) { alert('צריך שעת יציאה ושעת הגעה מאוחרת יותר'); return; }
    setTimes(today, fbTrip, toMin(l), toMin(r));
    afterLearn();
  });
}

function afterLearn() {
  const learned = learnCarMmH();
  if (learned != null && learned !== settings.carMmH) { settings.carMmH = learned; saveSettings(); }
  renderFeedback();
  safeRefresh();
}

$('#fb-trip').addEventListener('click', e => {
  if (!e.target.dataset.trip) return;
  fbTrip = e.target.dataset.trip;
  renderFeedback();
});

$('#fb-choices').addEventListener('click', async e => {
  const choice = e.target.closest('button')?.dataset.choice;
  if (!choice) return;
  $('#fb-status').textContent = 'שומר ובודק כמה ירד גשם…';
  const now = israelNow();
  const minute = fbMinute(fbTrip);
  await addFeedback({ date: now.date, trip: fbTrip, minute, choice,
    radarOverUs: !!radar?.overUs && Math.abs(now.min - minute) <= 45 });
  afterLearn();
});

// ---------- clothes: "they were cold / just right / too warm" ----------
const OFFSET_TEXT = o => o === 0 ? 'רגילה' : o > 0 ? `קלה יותר (כאילו חם ב-${o}°)` : `חמה יותר (כאילו קר ב-${-o}°)`;

function renderClothes(msg = '') {
  $('#clothes-status').textContent = (msg ? msg + ' · ' : '') + `ההלבשה המומלצת עכשיו: ${OFFSET_TEXT(settings.warmthOffset)}`;
}

document.querySelector('.fb-clothes').addEventListener('click', e => {
  const d = e.target.dataset?.warm;
  if (d === undefined) return;
  const delta = Number(d);
  // "Too warm" → dress lighter next time (offset up); "cold" → warmer (offset down).
  settings.warmthOffset = Math.max(-6, Math.min(8, settings.warmthOffset + delta));
  saveSettings();
  renderClothes(delta === 0 ? 'מעולה, נשאר ככה' : 'עודכן');
  safeRefresh();
});
renderClothes();

// Pickup answers make sense in the afternoon.
if (israelNow().min >= 12 * 60) fbTrip = 'pickup';
renderFeedback();

// ---------- share with partner ----------
function shareMessage() {
  const data = { settings, places, feedback: loadFeedback(), endOverrides: overrides };
  const url = `${location.origin}${location.pathname}#import=${enc(data)}`;
  const text = 'ההגדרות שלנו ב-DryLaGan.\nבאייפון: להעתיק את כל ההודעה, לפתוח את DryLaGan ממסך הבית → ⚙️ → "הדבקת קישור שיתוף" → ייבוא.\nבאנדרואיד: פשוט לפתוח את הקישור.';
  return { text, url, full: url }; // only the link: one long-press → "Copy link"
}
$('#share').addEventListener('click', async () => {
  const m = shareMessage();
  try {
    if (navigator.share) await navigator.share({ url: m.url });
    else await copyShare();
  } catch { /* cancelled */ }
});

// Copies the whole message; if the phone refuses, shows it selected for a manual copy.
async function copyShare() {
  const m = shareMessage();
  const box = $('#share-text');
  box.value = m.full; box.hidden = false;
  try {
    await navigator.clipboard.writeText(m.full);
    $('#copy-share').textContent = '✅ הועתק! עכשיו להדביק בוואטסאפ';
  } catch {
    box.focus(); box.select(); box.setSelectionRange(0, box.value.length);
    $('#copy-share').textContent = '📋 סמנו את הטקסט למטה ולחצו "העתק"';
  }
}
$('#copy-share').addEventListener('click', copyShare);
$('#share-text').addEventListener('focus', e => e.target.select());

// iPhone: the Home Screen app has its own storage, so the partner pastes the link here.
$('#paste-import').addEventListener('click', async () => {
  let text = $('#import-text').value;
  if (!text && navigator.clipboard?.readText) {
    try { text = await navigator.clipboard.readText(); } catch { /* not allowed */ }
  }
  if (!text) { alert('הדביקו את הקישור בשדה ואז לחצו ייבוא'); return; }
  if (importShared(text)) location.reload();
});

// ---------- burger menu and its screens ----------
// Opens a screen at its top (not where it was last time, not at the first field).
function showScreen(id) {
  const d = document.getElementById(id);
  const scroller = d.querySelector('#settings-form, .dlg-scroll');
  d.showModal();
  const top = () => { scroller.scrollTop = 0; };
  top(); requestAnimationFrame(top); setTimeout(top, 50);
}
$('#open-menu').addEventListener('click', () => showScreen('menu'));
const OPENERS = { settings: openSettings, 'week-screen': openWeek, 'radar-screen': openRadar };
$('#menu').addEventListener('click', e => {
  const id = e.target.closest('[data-open]')?.dataset.open;
  if (!id) return;
  $('#menu').close();
  OPENERS[id]();
});
for (const d of document.querySelectorAll('dialog')) {
  // ✕ / Cancel, or tapping the dark area outside the window, closes it.
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
}

function openRadar() {
  showScreen('radar-screen');
  renderRadar(radar);
}

function openWeek() {
  renderWeek();
  showScreen('week-screen');
}

// Every gan day of the coming week: when to leave, pickup and what to wear.
function renderWeek() {
  const box = $('#week');
  if (!fc) { box.textContent = 'טוען…'; return; }
  const now = israelNow();
  const travel = learnTravel();
  const learned = { ...settings, walkMin: travel.walk ?? settings.walkMin, carMin: travel.car ?? undefined };
  const lastDate = [...fc.hours.keys()].pop().slice(0, 10);
  let html = '', shown = 0;
  for (let i = 0; i < 8 && shown < 6; i++) {
    const d = i === 0 ? now : addDays(now.date, i);
    if (!settings.days.includes(d.dow) || d.date > lastDate) continue;
    const day = { date: d.date, dow: d.dow, isToday: i === 0, nowMin: now.min };
    const r = i === 0 ? radar : null;
    const drop = makeDropoff(fc, learned, day, r);
    const endT = endTime(d.date, d.dow);
    const pick = makePickup(fc, learned, day, r, toMin(endT.time));
    const [dd, mm] = [d.date.slice(8), d.date.slice(5, 7)];
    const name = i === 0 ? 'היום' : i === 1 ? 'מחר' : `יום ${DAY_NAMES[d.dow]}`;
    const trip = (p, label, [title, sub]) => {
      const o = p.outfit;
      return `<div class="week-trip" data-kind="${p.kind}">
        <span class="ic">${ICON[p.kind]}</span>
        <b>${label}: ${title}</b>
        <span class="sub">${sub}</span>
        ${o ? `<span class="wear">👕 ${o.temp}° (מרגיש ${o.feels}°): ${o.items.join(' · ')}</span>` : ''}
      </div>`;
    };
    // Today: show only what's still ahead.
    const dropDone = i === 0 && now.min >= toMin(settings.arrive);
    const pickDone = i === 0 && now.min >= pick.homeFrom + learned.walkMin;
    if (dropDone && pickDone) continue;
    shown++;
    html += `<div class="week-day"><h3>${name} · ${dd}.${mm}</h3>
      ${dropDone ? '' : trip(drop, '🌅 בוקר', dropoffText(drop))}
      ${pickDone ? '' : trip(pick, `🏡 איסוף (סיום ${endT.time})`, pickupText(pick))}
    </div>`;
  }
  box.innerHTML = html || '<div class="muted">אין ימי גן בשבוע הקרוב</div>';
}
$('#refresh').addEventListener('click', () => safeRefresh(true));
document.addEventListener('visibilitychange', () => { if (!document.hidden) safeRefresh(); });
setInterval(() => safeRefresh(true), 5 * 60 * 1000);

$('#models').textContent = MODELS.map(m => m.name).join(', ');

// Self-update: a Home Screen app can stay open for days, so check for a new
// version whenever it comes back to the front, and reload once when one arrives.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded) { reloaded = true; location.reload(); }
  });
}
safeRefresh(true);
