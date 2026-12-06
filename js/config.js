// Everything that's easy to tweak lives here.

// General Givatayim coordinates (not the exact home address).
export const LOCATION = { lat: 32.072, lon: 34.811, name: 'גבעתיים' };
export const TIMEZONE = 'Asia/Jerusalem';

export const DEFAULT_SETTINGS = {
  arrive: '08:00',     // must be at the gan by
  walkMin: 12,         // walk with the twin stroller, door to door
  bufferMin: 3,        // getting out the door
  earliestShiftMin: 30, // how much earlier we're willing to leave to stay dry
  days: [0, 1, 2, 3, 4, 5], // Sunday=0 … Friday=5
  notifyAt: '07:15',   // phase 2
  warmthOffset: 0,     // °C: + = the girls like the cold (dress lighter), − = they get cold easily
  carMmH: 4,           // suggest the car from this much rain (mm/hour); "how was it" answers adjust it

  // Pickup
  endRegular: '16:30', // Sunday–Thursday
  endFriday: '12:00',
  endCamp: '16:00',    // קייטנה
  campFrom: '',        // YYYY-MM-DD, קייטנה dates (optional)
  campTo: '',
  pickupMin: 10,       // time inside the gan getting the girls ready
  pickupWaitMin: 30,   // willing to wait at the gan for rain to pass
  pickupEarlyMin: 30,  // willing to come earlier to beat the rain
};

// Rain thresholds for one 15-minute slot.
export const RAIN = {
  wetMm: 0.1,      // any real rain
  heavyMm: 1.0,    // ≈ 4 mm/hour
  extremeMm: 2.0,  // ≈ 8 mm/hour
  maybeProb: 30,
  rainProb: 60,
  modelWetMm: 0.1, // per hour, for a model to count as "rain"
};

// The second-opinion models from Open-Meteo.
export const MODELS = [
  { id: 'ecmwf_ifs025', name: 'ECMWF' },
  { id: 'icon_seamless', name: 'ICON' },
  { id: 'gfs_seamless', name: 'GFS' },
  { id: 'meteofrance_seamless', name: 'Météo-France' },
  { id: 'ukmo_seamless', name: 'UK Met Office' },
];

// Radar: how far around us to look, in km.
export const RADAR = { overUsKm: 3, nearbyKm: 25, zoom: 7 };

// Outfit rules by "feels like" temperature (°C) for the walk, toddlers in a stroller.
// `warmthOffset` in Settings shifts these: + for kids who like the cold.
export const OUTFITS = [
  { min: 28, items: ['חולצה קצרה דקה', 'מכנסיים קצרים', 'כובע שמש', 'קרם הגנה', 'מים'] },
  { min: 24, items: ['חולצה קצרה', 'מכנסיים קצרים או דקים'] },
  { min: 20, items: ['חולצה ארוכה דקה', 'מכנסיים ארוכים'] },
  { min: 16, items: ['חולצה ארוכה', 'מכנסיים ארוכים', 'סווטשירט בתיק'] },
  { min: 12, items: ['סווטשירט/פוטר ארוך', 'מכנסיים ארוכים', 'מעיל בתיק'] },
  { min: 8, items: ['גופייה + סווטשירט', 'מכנסיים ארוכים', 'מעיל'] },
  { min: -99, items: ['שכבות חמות', 'מעיל', 'כובע חם', 'שמיכה לעגלה'] },
];
