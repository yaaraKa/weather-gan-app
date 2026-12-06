# DryGan: design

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
| ≥ 28° | Light short sleeves, sun hat, sunscreen, water |
| 22–27° | Short sleeves, light layer in the bag |
| 17–21° | Long sleeves + light jacket |
| 12–16° | Warm layer + jacket, socks |
| < 12° | Coat, hat, blanket on the stroller |
| + rain | Raincoat, rain boots, stroller rain cover |
| + wind > 25 km/h | Hood/hat, stroller cover on |

The rules live in one small config file, so we can change them easily.

### C. Morning notification
A push notification on both phones at a time we pick (default **07:15**, Sunday to Friday):

> ☔ Rain at 07:55. Leave by 07:40. Raincoats + stroller cover.

A second one in the afternoon, ~45 minutes before the end time (15:45 / 15:15 / 11:15), about the walk home.

Tapping it opens the app on the main screen.

---

## 2. How it's built (all free)

```
 iPhone (yours)  ┐                       ┌──> Open-Meteo weather API (free, no key)
 iPhone (his)    ┼─ PWA on Home Screen ──┤
                 ┘   (Cloudflare Pages)  └──> Cloudflare Worker ──> push notification
                                              (runs every morning)      to both phones
```

| Part | Choice | Why |
|---|---|---|
| App | **PWA** (web app added to the iPhone Home Screen) | Works like an app, no App Store and no $99/year Apple developer fee |
| Code | Plain HTML/CSS/TypeScript built with **Vite** | Small, fast, easy to change |
| Hosting | **Cloudflare Pages** (free) | Works with a **private** GitHub repo. GitHub Pages on a private repo needs a paid plan. |
| Weather | **Open-Meteo** | Free, no API key, 15-minute rain steps, Israel time zone |
| Notifications | **Web Push** from a **Cloudflare Worker** with a cron trigger (free tier) | iPhones get push from Home Screen web apps on iOS 16.4+ |
| Storage | **Cloudflare KV** (free) | Holds our two phones' push subscriptions and the settings |

**Location:** for the weather we use the general Givatayim coordinates (≈ 32.072, 34.811). Rain doesn't differ between two nearby streets, so no exact address is in the app.

**Time zone/DST:** the cron runs every 15 minutes between 04:00 and 06:00 UTC and checks the Israel local time in code, so summer/winter time just works.

**Accuracy: three sources combined**

Being right matters most, so the app doesn't trust a single forecast:

1. **Main forecast:** Open-Meteo `minutely_15=precipitation` (mm per 15 min) and hourly rain probability, temperature, UV and wind.
2. **Second opinions from five weather models** (ECMWF, ICON, GFS, Météo-France, UK Met Office). The app shows how many of the five expect rain at that hour ("4 of 5 models: rain").
3. **Rain radar** (RainViewer, free, updated every 10 minutes): is it raining over Givatayim right now, is rain within ~25 km, and is it getting closer than 30 minutes ago? Radar beats any forecast for the next ~30–45 minutes, so close to departure it overrides the models.

Slot levels:
- **Maybe:** probability 30–59%, or 1–2 of the 5 models expect rain
- **Rain:** ≥ 0.1 mm in the slot, or probability ≥ 60%, or ≥ 3 models, or radar shows rain over us now
- **Heavy:** ≥ 1 mm in 15 minutes
- **Extreme:** ≥ 2 mm in 15 minutes (≈ 8 mm/hour) or a thunderstorm forecast

Lesson from Sunday 6 Dec 2026: the forecast models showed 0 mm for 07:00–08:00, while the observed rain was 1.4–3.7 mm/hour. Forecasts can miss showers completely, which is why the radar check close to leaving time matters most.

Limits: RainViewer gives past radar frames only (no future frames), so "is it coming toward us" is an estimate from the last 30 minutes. The Israel Meteorological Service radar is the most precise source for Israel but has no free open API; the app links to it for a manual look.

---

## 3. Build plan

| Phase | What | Result |
|---|---|---|
| **1** | Morning + pickup cards: leave-by, rain timeline, radar check, outfit tips, end-time chips, Settings (Hebrew) | Usable app on both phones, you check it yourselves |
| **2** | Cloudflare Worker + Web Push morning notification | The app tells *you* every morning |
| **3** (maybe) | Skip notifications on holidays/gan closures (free Hebcal calendar), Friday different time, "who's taking them today", checklist | Extras |

**Works on Android too.** It's a normal web app: on Android, open the link in Chrome → menu → **Add to Home screen** (or "Install app"). Notifications work on Android as well, even more easily than on iPhone.

**Setup we'll need once (free):**
1. A free Cloudflare account (you sign up; I'll guide you step by step).
2. On each iPhone: open the app link in Safari → Share → **Add to Home Screen** → open it → allow notifications.

---

## 4. Decisions
- Walk 12 min, buffer 3 min, arrive 08:00, Sunday to Friday
- Pickup: 16:30 regular, 16:00 קייטנה, 12:00 Friday
- Notification at 07:15
- Hebrew UI
