// The decision logic: when to leave, will we get wet, what to wear.
import { RAIN, MODELS, OUTFITS } from './config.js';

export const LEVEL = { DRY: 0, MAYBE: 1, RAIN: 2, HEAVY: 3, EXTREME: 4 };

export const toMin = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
export const toHHMM = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

const slotKey = (date, min) => `${date}T${toHHMM(Math.floor(min / 15) * 15)}`;
const hourKey = (date, min) => `${date}T${toHHMM(Math.floor(min / 60) * 60)}`;

// Rates one 15-minute slot. `radar` only counts when the slot is in the next ~45 minutes.
export function rateSlot(fc, date, min, ctx = {}) {
  const mm = fc.slots.get(slotKey(date, min)) ?? 0;
  const h = fc.hours.get(hourKey(date, min)) ?? { prob: 0, modelMm: {}, code: 0 };
  const modelsWet = Object.values(h.modelMm).filter(v => v >= RAIN.modelWetMm).length;
  const modelsTotal = Object.keys(h.modelMm).length;

  let level = LEVEL.DRY;
  if (h.prob >= RAIN.maybeProb || modelsWet >= 1) level = LEVEL.MAYBE;
  if (mm >= RAIN.wetMm || h.prob >= RAIN.rainProb || modelsWet >= 3) level = LEVEL.RAIN;
  // 15-minute values are sometimes smoothed, so also look at the hour's total.
  if (mm >= RAIN.heavyMm || (h.mm ?? 0) >= RAIN.heavyMm * 4) level = LEVEL.HEAVY;
  if (mm >= RAIN.extremeMm || (h.mm ?? 0) >= RAIN.extremeMm * 4 || h.code >= 95) level = LEVEL.EXTREME;

  // Radar wins for the near future.
  const r = ctx.radar;
  if (r && ctx.minutesAhead != null && ctx.minutesAhead <= 45) {
    if (r.overUs && level < LEVEL.RAIN) level = LEVEL.RAIN;
    else if (r.nearby && r.approaching && level < LEVEL.MAYBE) level = LEVEL.MAYBE;
    else if (!r.nearby && ctx.minutesAhead <= 20 && level === LEVEL.RAIN && mm < RAIN.heavyMm) level = LEVEL.MAYBE;
  }
  const mmh = Math.max(mm * 4, h.mm ?? 0); // rain rate, mm per hour
  return { level, mm, mmh, prob: h.prob, modelsWet, modelsTotal, storm: h.code >= 95 };
}

// The whole walk: worst slot between leaving and arriving.
function rateWalk(fc, date, leave, walkMin, ctxFor) {
  let worst = null;
  for (let t = Math.floor(leave / 15) * 15; t < leave + walkMin; t += 15) {
    const s = rateSlot(fc, date, t, ctxFor(t));
    if (!worst || s.level > worst.level) worst = { ...s };
    worst.maxMmh = Math.max(worst.maxMmh ?? 0, s.mmh);
    worst.storm = worst.storm || s.storm;
  }
  return worst;
}

const ctxMaker = (day, radar) => t => ({ radar, minutesAhead: day.isToday ? t - day.nowMin : null });

function timelineAround(fc, date, from, to, ctxFor) {
  const out = [];
  for (let t = Math.floor(from / 15) * 15; t <= to; t += 15) out.push({ min: t, ...rateSlot(fc, date, t, ctxFor(t)) });
  return out;
}

// Car when the rain during the walk is at least your car threshold (learned from
// your answers), or a thunderstorm.
const carMmH = settings => settings.carMmH;
const finalKind = (walk, settings) => (walk.storm || walk.maxMmh >= carMmH(settings)) ? 'car' : 'rain';

// Extra minutes learned from "we were late" answers, per trip and walk/car.
const extraMin = (settings, trip, car) => settings.extra?.[trip]?.[car ? 'car' : 'walk'] ?? 0;

/**
 * Morning: home → gan with the twins.
 * @param fc forecast from weather.js
 * @param settings user settings
 * @param day { date: 'YYYY-MM-DD', isToday, nowMin }
 * @param radar result of getRadar() or null (only for today)
 */
export function makeDropoff(fc, settings, day, radar) {
  const arrive = toMin(settings.arrive);
  const planned = arrive - settings.walkMin - settings.bufferMin - extraMin(settings, 'dropoff', false);
  const ctxFor = ctxMaker(day, radar);
  const walk = rateWalk(fc, day.date, planned, settings.walkMin, ctxFor);
  const timeline = timelineAround(fc, day.date, Math.min(7 * 60, planned - 30), arrive + 30, ctxFor);

  let kind, leaveAt = planned;
  if (walk.level <= LEVEL.MAYBE) {
    kind = walk.level === LEVEL.DRY ? 'dry' : 'maybe';
  } else {
    // Latest dry departure up to N minutes earlier, not before "now".
    let found = null;
    for (let t = planned - 5; t >= planned - settings.earliestShiftMin; t -= 5) {
      if (day.isToday && t < day.nowMin) break;
      if (rateWalk(fc, day.date, t, settings.walkMin, ctxFor).level <= LEVEL.MAYBE) { found = t; break; }
    }
    if (found !== null) { kind = 'earlier'; leaveAt = found; }
    else kind = finalKind(walk, settings);
  }
  // Car days have their own learned extra time (parking, getting two toddlers out).
  if (kind === 'car') leaveAt = arrive - settings.walkMin - settings.bufferMin - extraMin(settings, 'dropoff', true);
  const firstWet = timeline.find(s => s.min >= leaveAt - 15 && s.level >= LEVEL.RAIN);

  return {
    trip: 'dropoff', kind, planned, leaveAt, extra: extraMin(settings, 'dropoff', kind === 'car'), arrive, walk, timeline,
    walkFrom: leaveAt, walkTo: leaveAt + settings.walkMin,
    rainStart: firstWet ? firstWet.min : null,
    outfit: makeOutfit(fc, day.date, leaveAt, settings.walkMin, walk.level),
  };
}

/**
 * Afternoon: walk to the gan, pick up, walk home with the twins.
 * The walk home with the girls is what decides. If it's wet we look for a dry
 * pickup time: waiting a bit at the gan (later) or coming a bit earlier.
 * @param endMin the gan's end time that day, in minutes
 */
export function makePickup(fc, settings, day, radar, endMin) {
  const ctxFor = ctxMaker(day, radar);
  const ret = p => rateWalk(fc, day.date, p + settings.pickupMin, settings.walkMin, ctxFor);
  const walk = ret(endMin);
  const timeline = timelineAround(fc, day.date, endMin - 45, endMin + settings.pickupMin + settings.walkMin + 30, ctxFor);

  let kind, pickupAt = endMin;
  if (walk.level <= LEVEL.MAYBE) {
    kind = walk.level === LEVEL.DRY ? 'dry' : 'maybe';
  } else {
    let found = null;
    // Try the closest times first: +5, −5, +10, −10 …
    for (let d = 5; d <= Math.max(settings.pickupWaitMin, settings.pickupEarlyMin) && found === null; d += 5) {
      for (const p of [endMin + d, endMin - d]) {
        if (p > endMin + settings.pickupWaitMin || p < endMin - settings.pickupEarlyMin) continue;
        if (day.isToday && p - settings.walkMin < day.nowMin) continue;
        if (ret(p).level <= LEVEL.MAYBE) { found = p; break; }
      }
    }
    if (found !== null) { kind = found > endMin ? 'wait' : 'early'; pickupAt = found; }
    else kind = finalKind(walk, settings);
  }
  const homeFrom = pickupAt + settings.pickupMin;
  const firstWet = timeline.find(s => s.min >= homeFrom - 15 && s.level >= LEVEL.RAIN);

  return {
    trip: 'pickup', kind, endMin, pickupAt, extra: extraMin(settings, 'pickup', kind === 'car'),
    leaveAt: pickupAt - settings.walkMin - settings.bufferMin - extraMin(settings, 'pickup', kind === 'car'),
    homeFrom, walk, timeline, walkFrom: homeFrom, walkTo: homeFrom + settings.walkMin,
    rainStart: firstWet ? firstWet.min : null,
    outfit: makeOutfit(fc, day.date, homeFrom, settings.walkMin, walk.level),
  };
}

function makeOutfit(fc, date, leave, walkMin, level) {
  const hs = [fc.hours.get(hourKey(date, leave)), fc.hours.get(hourKey(date, leave + walkMin))].filter(Boolean);
  if (!hs.length) return null;
  const feels = Math.min(...hs.map(h => h.feels));
  const temp = Math.round(hs[0].temp);
  const wind = Math.max(...hs.map(h => h.wind));
  const uv = Math.max(...hs.map(h => h.uv));
  const items = [...OUTFITS.find(o => feels >= o.min).items];
  if (level >= LEVEL.MAYBE) items.push(level === LEVEL.MAYBE ? 'כיסוי גשם לעגלה בתיק' : 'מעילי גשם', 'מגפיים');
  if (level >= LEVEL.RAIN) items.push('כיסוי גשם על העגלה');
  if (wind > 25 && level < LEVEL.RAIN) items.push('כובע/ברדס — רוח');
  if (uv >= 6 && !items.includes('כובע שמש')) items.push('כובע שמש');
  return { feels: Math.round(feels), temp, wind: Math.round(wind), uv: Math.round(uv), items: [...new Set(items)] };
}

export { MODELS };
