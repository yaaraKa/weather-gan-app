# DryLaGan: design

A small phone app for the two of us: get our toddler twins to the gan **on time and dry**.

- **Route:** home → gan, Givatayim (about a 12-minute walk)
- **When:** Sunday to Friday, arrive by **08:00**
- **How:** walking with the twin stroller is the default. The car is a last resort: there is little parking near the gan, and getting two toddlers out of a car alone in the rain is hard. So we only suggest the car when the rain is **extreme**.
- **Language:** Hebrew (right-to-left)
- **Cost:** ₪0. Only free tiers, no paid services, no App Store account needed.

---

## 1. What the app does (v1)

### A. "Leave by" + rain timing (main screen)
One big answer to one question: **when do we leave, and will we get wet?**

```
┌─────────────────────────────┐
│  Sunday · 07:12             │
│                             │
│   Leave by 07:45            │
│   ☔ Rain starts ~07:55     │
│   → Leave 10 min early,     │
│     dry until 07:55         │
│                             │
│  07:30 ░░  07:45 ░░         │
│  08:00 ▓▓  08:15 ▓▓▓        │  ← rain, in 15-minute steps
└─────────────────────────────┘
```

How it works:
1. `leave_by = 08:00 − walk time − buffer` (12 min walk + 3 min buffer → 07:45). Both are set in Settings.
2. Rate each 15-minute slot between 07:00 and 08:30: dry, maybe, rain, heavy, extreme (see "Accuracy" below).
3. Look at the walk window (leaving to arriving). If it's wet, look for the latest dry departure up to 30 minutes earlier.
4. Pick one message:

| Situation | Message |
|---|---|
| Dry the whole time | ✅ "Dry morning. Leave by 07:45" |
| Rain during the walk, but a dry slot up to 30 min earlier | ⏰ "Leave at 07:30 to stay dry" |
| Light to moderate rain the whole time | 🚶 "Walk with raincoats + stroller cover" |
| Heavy rain (≥ 4 mm/hour) or thunderstorm | 🚗 "By car today" |

Every card says 🚶 walk or 🚗 car explicitly. When to switch to the car is a setting: any rain / heavy (default) / only extreme.
| Very hot / high UV | ☀️ "Hot. Hats, water, sunscreen" |

### A2. Pickup: the way home

The walk **home with the girls** is what decides (the walk there alone, with an umbrella, is easy).

**End time of the day**, in this order:
1. A tap on the card's chips for that day (16:30 / 16:00 / 12:00), for surprises
2. Friday → **12:00**
3. Inside the קייטנה dates set in Settings → **16:00**
4. Otherwise → **16:30**

Plan: leave home at `end − walk − buffer`, ~10 minutes inside the gan, then walk home. If the walk home is wet, look for the closest dry option:
- **Wait at the gan** up to 30 minutes for the rain to pass ("arrive at 16:30, wait 15 minutes")
- **Come earlier**, up to 30 minutes before the end ("pick up early at 16:05")

Car only for extreme rain, same as the morning.

The app shows both trips; whichever comes next is on top.

### B. What to dress them in
Based on the "feels like" temperature for the walk window, plus rain, wind and UV. These are toddler rules (they sit still in a stroller, so they run colder than us):

| Feels like | Outfit |
|---|---|
| ≥ 28° | Thin short sleeves, shorts, sun hat, sunscreen, water |
| 24–27° | Short sleeves, shorts or thin pants |
| 20–23° | Thin long-sleeve shirt, long pants |
| 16–19° | Long-sleeve shirt, long pants, sweatshirt in the bag |
| 12–15° | Long sweatshirt, long pants, coat in the bag |
| 8–11° | Undershirt + sweatshirt, long pants, coat |
| < 8° | Warm layers, coat, warm hat, stroller blanket |
| + maybe rain | Stroller rain cover in the bag |
| + rain | Raincoats, boots, stroller rain cover on |
| + wind > 25 km/h | Hood/hat |

Our girls like the cold, so the ladder is on the light side (on 6 Dec 2026, feels like 14°, they wore a long sweatshirt and long pants, with coats in the bag they didn't use).

**Adjusting it:** Settings → "הלבשה" (from "get cold easily" to "love the cold"), or in "how was it today?" tap 🥶 cold / 👌 just right / 🥵 too warm. Each tap moves the ladder by 2°.

The rules live in one small config file, so we can change them easily.

### B2. Animated weather background (just for fun)
Behind the cards, an animation of the weather right now: rain drops (heavier rain = more drops, slanted by the wind), drizzle, thunderstorm with lightning flashes, drifting fog, clouds, a turning sun, or a moon with twinkling stars at night. The header says it in words ("🌧️ יורד גשם"). If the radar sees rain over us, the animation shows rain even if the forecast doesn't. It respects the phone's "reduce motion" setting and stops when the app is in the background. Preview any scene with `?scene=rain` (or `storm`, `drizzle`, `fog`, `cloudy`, `partly`, `clear`, `night`, `snow`).

### C. "How was it today?" (learning)
A small card with three answers for the morning or the pickup:
- 🚶 We walked, it was fine
- 🚶 We walked and got wet
- 🚗 We took the car, the rain was too much

After answering, you can fill in **"left home at … / arrived at the gan at …"**. From these the app learns the door-to-door time separately for walking and for the car (median of the last 5), and plans with it. Being late because you left late doesn't change anything; only the trip time counts. Example: on 6 Dec 2026 you left at 07:55 by car and arrived ~08:07, so the car takes 12 minutes and a car morning says leave by 07:45.

Each answer is saved with how hard it **really** rained at that time (Open-Meteo's observed-weather archive). From the answers the app learns the rain amount (mm/hour) from which you prefer the car, and uses it from then on. Example: on Sunday 6 Dec 2026 you took the car at 1.4 mm/hour, so the app now suggests the car from 1.4 mm/hour. "Walked and got wet" answers are counted, and the app reminds you to look at the radar if it keeps happening.

### D. Sharing between the two of us
Everything (settings, addresses, learning) is saved **only on the phone**. Friends who open the app get their own clean copy.
To copy your setup to your partner's phone: Settings → 📤 share. It sends a link (e.g. on WhatsApp).
- **Android:** opening the link copies everything.
- **iPhone:** a Home Screen app keeps its data separately from Safari, so opening the link would only fill Safari. Instead: copy the link, open DryLaGan from the Home Screen → ⚙️ → "הדבקת קישור שיתוף" → paste → 📥 import. Pasting the whole WhatsApp message works too. The data is in the part of the link after `#`, which browsers never send to any server.

---

## 2. How it's built (all free, no servers)

```
 iPhone / Android ── web app on the Home Screen (GitHub Pages)
                        ├──> Open-Meteo forecast + archive (free, no key)
                        ├──> RainViewer radar (free, no key)
                        └──> OpenStreetMap address lookup (only when you save addresses)
```

| Part | Choice | Why |
|---|---|---|
| App | **Web app (PWA)** added to the Home Screen | Works on iPhone and Android, no App Store |
| Code | Plain HTML/CSS/JavaScript, no build step | Small and easy to change |
| Hosting | **GitHub Pages** from the public repo | Free, no extra account. No personal data in the repo. |
| Data | `localStorage` on each phone | No server, nothing to run or pay for |

**Addresses** are typed into Settings and saved only on the phone. They make the weather and radar point at your home, give a walking-time estimate, and add a "walking route" map link. Without them the app uses the center of Givatayim.

**Time zone/DST:** times are computed in Asia/Jerusalem, so summer/winter time just works.

## 3. Build plan

| Phase | What | Status |
|---|---|---|
| **1** | Morning + pickup cards, rain timeline, radar, outfit, walk/car, addresses, learning, share link | ✅ done |
| Later, maybe | Notifications (needs a small always-on service, so it's on hold), live sync between the two phones (same), holidays/gan closures (Hebcal), walk-time learning | ⏸ on hold: no servers for now |

**On each phone:** open the link in Safari (iPhone) or Chrome (Android) → Share / ⋮ → **Add to Home Screen**.

## 4. Decisions
- Walk 12 min, buffer 3 min, arrive 08:00, Sunday to Friday
- Pickup: 16:30 regular, 16:00 קייטנה, 12:00 Friday
- No notifications or servers for now
- Hebrew UI
