// Local data store. Everything lives on this device (localStorage) in version 1.
const KEY = 'daybook-v1';

export const HELPERS = [
  { key: 'brainDump', label: 'Brain dump button', desc: 'A light-bulb button to quickly jot anything down and sort it later.' },
  { key: 'suggestions', label: 'Bucket list suggestions', desc: 'Suggests undated to-dos that fit your open time today.' },
  { key: 'nag', label: 'Gentle repeat reminders', desc: 'Keeps nudging every few minutes until you tap “Got it”.' },
  { key: 'leaveAlert', label: '“Leave in X min” alerts', desc: 'Warns you when it is time to head out for an event with travel time.' },
  { key: 'timers', label: 'Visual countdown timers', desc: 'A shrinking circle timer to make time feel real.' },
  { key: 'breakdown', label: 'Break tasks into steps', desc: 'Splits a big task into small steps (uses AI when a key is added).' },
  { key: 'streaks', label: 'Streaks', desc: 'Counts the days in a row you finished something.' },
  { key: 'celebrations', label: 'Celebrations', desc: 'A little confetti when you finish things.' },
];

function defaults() {
  const helpers = {};
  HELPERS.forEach(h => helpers[h.key] = true);
  return {
    version: 1,
    events: [],
    bucket: [],
    goals: [],
    dontForget: [],
    grocery: [],
    inbox: [],
    completions: {}, // { 'YYYY-MM-DD': count }
    doneOcc: {},     // { eventId|YYYY-MM-DD: true }
    settings: {
      name: '',
      focusMode: true,
      helpers,
      nagMinutes: 5,
      defaultReminder: 10,
      apiKey: '',
      weekStart: 0,
    },
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const d = defaults();
    const s = JSON.parse(raw);
    return { ...d, ...s, settings: { ...d.settings, ...s.settings, helpers: { ...d.settings.helpers, ...(s.settings?.helpers || {}) } } };
  } catch {
    return defaults();
  }
}

export const state = load();
const listeners = new Set();

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('save failed', e); }
  listeners.forEach(fn => fn());
}
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function replaceAll(data) {
  Object.keys(state).forEach(k => delete state[k]);
  Object.assign(state, defaults(), data);
  save();
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** Is a focus helper on? Respects the master switch. */
export function helperOn(key) {
  return state.settings.focusMode && state.settings.helpers[key] !== false;
}

export function recordCompletion(date = ymd(new Date())) {
  state.completions[date] = (state.completions[date] || 0) + 1;
}
export function undoCompletion(date = ymd(new Date())) {
  if (state.completions[date]) state.completions[date]--;
}

export function streakDays() {
  let n = 0; let d = new Date();
  if (!state.completions[ymd(d)]) d = addDays(d, -1); // today not done yet doesn't break it
  while (state.completions[ymd(d)] > 0) { n++; d = addDays(d, -1); }
  return n;
}

// ---------- date helpers ----------
export const pad = n => String(n).padStart(2, '0');
export function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function parseYmd(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
export function sameDay(a, b) { return ymd(a) === ymd(b); }
export function startOfWeek(d, weekStart = state.settings.weekStart) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = (x.getDay() - weekStart + 7) % 7;
  return addDays(x, -diff);
}
export function minutesOf(hhmm) { if (!hhmm) return null; const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; }
export function fmtTime(hhmm) {
  if (!hhmm) return 'All day';
  let [h, m] = hhmm.split(':').map(Number);
  const ap = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return m ? `${h}:${pad(m)}${ap}` : `${h}${ap}`;
}
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function fmtDate(d, opts = { weekday: 'long', month: 'long', day: 'numeric' }) {
  return d.toLocaleDateString(undefined, opts);
}
export function friendlyDate(s) {
  const d = parseYmd(s); const t = new Date();
  if (sameDay(d, t)) return 'Today';
  if (sameDay(d, addDays(t, 1))) return 'Tomorrow';
  if (sameDay(d, addDays(t, -1))) return 'Yesterday';
  const opts = { weekday: 'short', month: 'short', day: 'numeric' };
  if (d.getFullYear() !== t.getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(undefined, opts);
}
