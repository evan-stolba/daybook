// Built-in, offline sentence understanding for the voice assistant.
// Handles things like:
//   "add meeting on Wednesday at 3pm"
//   "class every Wednesday and Friday at 3pm until June"
//   "dentist tomorrow from 2 to 3:30"
//   "add milk, eggs and bread to groceries"
//   "put get a haircut on my bucket list"
import { ymd, addDays, pad } from './store.js';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAY_RE = '(sun|mon|tue|tues|wed|weds|thu|thur|thurs|fri|sat)(?:day|nesday|sday|rsday|urday)?s?\\b';
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH_RE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const NUM_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, 'forty five': 45, half: 0.5 };
const GENERIC_TITLES = ['meeting', 'event', 'appointment', 'something', 'thing', 'reminder', 'call', 'plans', 'a meeting', 'an event', 'an appointment'];

export function dayIndex(word) {
  const w = word.toLowerCase().slice(0, 3);
  return DAYS.findIndex(d => d.startsWith(w));
}
function monthIndex(word) {
  const w = word.toLowerCase().slice(0, 3);
  return MONTHS.findIndex(m => m.startsWith(w));
}
function num(s) {
  if (s == null) return null;
  s = s.toLowerCase().trim();
  if (s in NUM_WORDS) return NUM_WORDS[s];
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}

/** Find a date in text. Returns {date: 'YYYY-MM-DD', match} or null. */
export function findDate(text, now = new Date()) {
  const t = text.toLowerCase();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let m;
  if ((m = t.match(/\b(the )?day after tomorrow\b/))) return { date: ymd(addDays(today, 2)), match: m[0] };
  if ((m = t.match(/\b(today|tonight|this (morning|afternoon|evening))\b/))) return { date: ymd(today), match: m[0], tonight: /tonight|evening/.test(m[0]) };
  if ((m = t.match(/\btomorrow( (morning|afternoon|evening|night))?\b/))) return { date: ymd(addDays(today, 1)), match: m[0] };
  if ((m = t.match(/\bin (\d+|a|an|one|two|three|four|five|six|seven|ten) (day|week|month)s?\b/))) {
    const n = num(m[1]); const d = new Date(today);
    if (m[2] === 'day') d.setDate(d.getDate() + n);
    if (m[2] === 'week') d.setDate(d.getDate() + 7 * n);
    if (m[2] === 'month') d.setMonth(d.getMonth() + n);
    return { date: ymd(d), match: m[0] };
  }
  if ((m = t.match(/\bnext week\b/))) return { date: ymd(addDays(today, ((1 - today.getDay() + 7) % 7) || 7)), match: m[0] };
  // "march 3rd", "dec 3", "march 3rd 2027"
  const re1 = new RegExp(`\\b(?:on )?${MONTH_RE} (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?\\b`);
  if ((m = t.match(re1))) return { date: buildDate(monthIndex(m[1]), +m[2], m[3], today), match: m[0] };
  // "3rd of march", "the 3rd of march"
  const re2 = new RegExp(`\\b(?:on )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)? of ${MONTH_RE}(?:,? (\\d{4}))?\\b`);
  if ((m = t.match(re2))) return { date: buildDate(monthIndex(m[2]), +m[1], m[3], today), match: m[0] };
  // 12/3 or 12/3/2027
  if ((m = t.match(/\b(?:on )?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) {
    let y = m[3] ? +m[3] : null; if (y && y < 100) y += 2000;
    return { date: buildDate(+m[1] - 1, +m[2], y, today), match: m[0] };
  }
  // "next friday", "this friday", "on friday", "friday"
  const re3 = new RegExp(`\\b(?:(next|this|on|coming) )?${DAY_RE}\\b`);
  if ((m = t.match(re3)) && !/every|each/.test(t.slice(Math.max(0, m.index - 7), m.index))) {
    const target = dayIndex(m[2]);
    let diff = (target - today.getDay() + 7) % 7;
    if (m[1] === 'next' && diff === 0) diff = 7;
    return { date: ymd(addDays(today, diff)), match: m[0] };
  }
  // "the 15th"
  if ((m = t.match(/\b(?:on )?the (\d{1,2})(?:st|nd|rd|th)\b/))) {
    const d = new Date(today.getFullYear(), today.getMonth(), +m[1]);
    if (d < today) d.setMonth(d.getMonth() + 1);
    return { date: ymd(d), match: m[0] };
  }
  return null;
}

function buildDate(month, day, year, today) {
  let y = year ? +year : today.getFullYear();
  let d = new Date(y, month, day);
  if (!year && d < today) d = new Date(y + 1, month, day);
  return ymd(d);
}

/** Find a "through" date for a phrase like "until june" or "until march 3". */
function findUntil(text, now) {
  const m = text.toLowerCase().match(/\b(?:until|till|til|through|thru|ending|ends)\s+(?:the end of\s+)?([^,.]+?)(?=$|,|\.| at | from | starting | every )/);
  if (!m) return null;
  const phrase = m[1].trim();
  const monthOnly = phrase.match(new RegExp(`^${MONTH_RE}(?: (\\d{4}))?$`));
  if (monthOnly) {
    const mi = monthIndex(monthOnly[1]);
    let y = monthOnly[2] ? +monthOnly[2] : now.getFullYear();
    if (!monthOnly[2] && mi < now.getMonth()) y++;
    // "until June" means it stops once June starts.
    const end = /end of/.test(m[0]) ? new Date(y, mi + 1, 0) : new Date(y, mi, 1);
    return { until: ymd(end), match: m[0] };
  }
  const d = findDate(phrase, now);
  if (d) return { until: d.date, match: m[0] };
  return null;
}

/** Find a span of days: "from dec 26 to jan 2", "friday through sunday", "for 3 days". */
export function findDateRange(text, now = new Date()) {
  const t = text.toLowerCase();
  const re = /\s+(?:to|through|thru|until|till|-|–)\s+/g;
  let m;
  while ((m = re.exec(t))) {
    const left = t.slice(0, m.index), right = t.slice(m.index + m[0].length);
    const a = findDate(left, now), b = findDate(right, now);
    if (!a || !b) continue;
    if (!left.trimEnd().endsWith(a.match.trim())) continue;
    if (!right.trimStart().startsWith(b.match.replace(/^on /, '').trim()) && !right.trimStart().startsWith(b.match.trim())) continue;
    let end = b.date;
    if (end < a.date) { const d = new Date(end.slice(0, 4), +end.slice(5, 7) - 1, +end.slice(8, 10)); while (ymd(d) < a.date) d.setDate(d.getDate() + 7); end = ymd(d); }
    const startIdx = left.lastIndexOf(a.match.trim());
    let piece = text.slice(startIdx, m.index + m[0].length + right.indexOf(b.match.replace(/^on /, '').trim()) + b.match.replace(/^on /, '').trim().length);
    const from = text.slice(0, startIdx).match(/\bfrom\s*$/i);
    if (from) piece = from[0] + piece;
    return { date: a.date, endDate: end, match: piece };
  }
  const n = t.match(/\bfor (\d+|two|three|four|five|six|seven|ten) (?:days|nights)\b/);
  if (n) {
    const start = findDate(t.replace(n[0], ' '), now);
    const base = start ? new Date(+start.date.slice(0, 4), +start.date.slice(5, 7) - 1, +start.date.slice(8, 10)) : new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const count = num(n[1]) + (/night/.test(n[0]) ? 1 : 0);
    return { date: ymd(base), endDate: ymd(addDays(base, count - 1)), match: n[0], startMatch: start?.match };
  }
  return null;
}

/** Parse a time phrase. Returns {time:'HH:MM', duration, match}. */
export function findTime(text, { evening = false } = {}) {
  const t = text.toLowerCase();
  let m;
  const T = '(\\d{1,2})(?::(\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?|am|pm)?';
  // range "from 2 to 3:30pm", "2-4pm"
  const range = new RegExp(`\\b(?:from )?${T}\\s*(?:-|to|until|till)\\s*${T}\\b`);
  if ((m = t.match(range)) && (m[3] || m[6] || /from|at/.test(t.slice(Math.max(0, m.index - 6), m.index + 5)))) {
    const ap2 = m[6] ? m[6][0] : null;
    const ap1 = m[3] ? m[3][0] : ap2;
    const s = to24(+m[1], +(m[2] || 0), ap1, evening);
    let e = to24(+m[4], +(m[5] || 0), ap2, evening);
    let sMin = s.h * 60 + s.m, eMin = e.h * 60 + e.m;
    if (eMin <= sMin) eMin += 12 * 60;
    return { time: `${pad(s.h)}:${pad(s.m)}`, duration: Math.min(eMin - sMin, 24 * 60), match: m[0] };
  }
  if ((m = t.match(/\b(?:at )?noon\b/))) return { time: '12:00', match: m[0] };
  if ((m = t.match(/\b(?:at )?midnight\b/))) return { time: '00:00', match: m[0] };
  // Prefer "at 3", "3pm", "3:30"
  if ((m = t.match(new RegExp(`\\b(?:at|@)\\s*${T}(?!\\s*(?:st|nd|rd|th|/|day|week|month|hour|min))`)))) {
    const r = to24(+m[1], +(m[2] || 0), m[3] ? m[3][0] : null, evening);
    if (r.h < 24) return { time: `${pad(r.h)}:${pad(r.m)}`, match: m[0] };
  }
  if ((m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|am|pm)\b/))) {
    const r = to24(+m[1], +(m[2] || 0), m[3][0], evening);
    return { time: `${pad(r.h)}:${pad(r.m)}`, match: m[0] };
  }
  if ((m = t.match(/\b(\d{1,2}):(\d{2})\b/))) {
    const r = to24(+m[1], +m[2], null, evening);
    return { time: `${pad(r.h)}:${pad(r.m)}`, match: m[0] };
  }
  if ((m = t.match(/\b(?:in the )?morning\b/))) return { time: '09:00', match: m[0], soft: true };
  if ((m = t.match(/\b(?:in the )?afternoon\b/))) return { time: '14:00', match: m[0], soft: true };
  if ((m = t.match(/\b(?:in the )?evening\b|\btonight\b/))) return { time: '19:00', match: m[0], soft: true };
  return null;
}

function to24(h, m, ap, evening) {
  if (ap === 'p' && h < 12) h += 12;
  else if (ap === 'a' && h === 12) h = 0;
  else if (!ap) {
    if (h >= 1 && h <= 7) h += 12;     // "at 3" almost always means 3pm
    else if (evening && h < 12) h += 12;
  }
  return { h, m };
}

function findDuration(text) {
  const m = text.toLowerCase().match(/\bfor (\d+(?:\.\d+)?|an?|one|two|three|four|half an?|thirty|forty five|fifteen|twenty) ?(hours?|hrs?|minutes?|mins?)\b/);
  if (!m) return null;
  let n = /half/.test(m[1]) ? 0.5 : num(m[1]);
  const mins = /h/.test(m[2]) ? Math.round(n * 60) : Math.round(n);
  return { duration: mins, match: m[0] };
}

function findRecur(text) {
  const t = text.toLowerCase();
  let m;
  if ((m = t.match(/\b(every ?day|daily|each day)\b/))) return { recur: { freq: 'daily', interval: 1 }, match: m[0] };
  if ((m = t.match(/\b(every weekday|weekdays|monday (?:through|to|thru) friday)\b/))) return { recur: { freq: 'weekdays', interval: 1 }, match: m[0] };
  if ((m = t.match(/\bevery weekend\b|\bweekends\b/))) return { recur: { freq: 'weekly', days: [0, 6], interval: 1 }, match: m[0] };
  const dayList = `((?:${DAY_RE}(?:\\s*(?:,|and|&|\\+)\\s*|\\s+)?)+)`;
  if ((m = t.match(new RegExp(`\\b(?:every|each|on) (other )?${dayList}`))) && (/every|each/.test(m[0]) || /s\b/.test(m[2].trim()))) {
    const days = [...new Set([...m[2].matchAll(new RegExp(DAY_RE, 'g'))].map(x => dayIndex(x[1])))];
    if (days.length) return { recur: { freq: 'weekly', days, interval: m[1] ? 2 : 1 }, match: m[0] };
  }
  // Plural days without "every": "class mondays and wednesdays at 3"
  if ((m = t.match(new RegExp(`\\b((?:(?:sun|mon|tues|wednes|thurs|fri|satur)days(?:\\s*(?:,|and|&)\\s*)?)+)`)))) {
    const days = [...new Set([...m[1].matchAll(/(sun|mon|tue|wed|thu|fri|sat)/g)].map(x => dayIndex(x[1])))];
    if (days.length) return { recur: { freq: 'weekly', days, interval: 1 }, match: m[0] };
  }
  if ((m = t.match(/\bevery (other )?week\b|\bweekly\b|\bbiweekly\b/))) return { recur: { freq: 'weekly', interval: (m[1] || /biweekly/.test(m[0])) ? 2 : 1 }, match: m[0] };
  if ((m = t.match(/\bevery month\b|\bmonthly\b/))) return { recur: { freq: 'monthly', interval: 1 }, match: m[0] };
  if ((m = t.match(/\bevery year\b|\byearly\b|\bannually\b/))) return { recur: { freq: 'yearly', interval: 1 }, match: m[0] };
  return null;
}

function cut(text, piece) {
  if (!piece) return text;
  const i = text.toLowerCase().indexOf(piece.toLowerCase());
  if (i < 0) return text;
  return text.slice(0, i) + ' ' + text.slice(i + piece.length);
}

function cleanTitle(s) {
  let t = ' ' + s + ' ';
  const fillers = [
    /\b(hey|ok|okay|please|can you|could you|would you|i need to|i need you to|i want to|i'd like to|i have|i've got|we have|there's|there is)\b/gi,
    /^\s*(add|schedule|put|create|make|set up|book|plan)\b/gi,
    /\b(add|schedule|put|set up)\b/gi,
    /\b(to|on|in|onto|into) (my|the|our) (calendar|schedule|agenda)\b/gi,
    /\b(my|the|our) (calendar|schedule)\b/gi,
    /\bstarting\b/gi, /\bfrom\b/gi,
  ];
  fillers.forEach(re => { t = t.replace(re, ' '); });
  t = t.replace(/\s+(on|at|for|from|to|and|the|a|an|this|next|by|starting|until|till)\s*$/i, ' ');
  t = t.replace(/^\s*(on|at|for|a|an|the|to|and)\s+/i, ' ');
  t = t.replace(/[,.!?]+/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/\s+(on|at|for|from|to|and|the|a|an|this|next|by|until|till)$/i, '').trim();
  t = t.replace(/^(a|an|the|my)\s+/i, '');
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}

export function splitItems(s) {
  return s.split(/,|\band\b|&|\+/i).map(x => x.trim().replace(/^(some|a|an|the|more)\s+/i, '').replace(/[.!?]$/, '')).filter(Boolean)
    .map(x => x[0].toUpperCase() + x.slice(1));
}

/** Main entry: understand one sentence. */
export function parseCommand(text, now = new Date()) {
  const raw = text.trim();
  const t = raw.toLowerCase();
  let m;

  // Lists
  if ((m = t.match(/^(?:please )?(?:add |put |we need |i need |buy |get )?(.+?) (?:to|on|onto) (?:the |my |our )?(?:grocery|groceries|shopping)(?: list)?[.!]?$/)) ||
      (m = t.match(/^(?:we need|i need to buy|buy|pick up|grab) (.+?)( from the store)?[.!]?$/))) {
    return { intent: 'grocery', items: splitItems(m[1]) };
  }
  if ((m = t.match(/^(?:please )?(?:add |put )?(.+?) (?:to|on|onto) (?:the |my |our )?bucket ?list[.!]?$/)) ||
      (m = t.match(/^(?:at some point|someday|eventually),? (?:i (?:want|need) to )?(.+?)[.!]?$/))) {
    return { intent: 'bucket', title: cleanTitle(m[1]) };
  }
  if ((m = t.match(/^(?:please )?(?:add |put )?(.+?) (?:to|on|onto) (?:the |my |our )?(?:don'?t forget|do not forget|remember)(?: list)?[.!]?$/))) {
    return { intent: 'dontForget', title: cleanTitle(m[1]) };
  }

  let work = raw;
  const out = { intent: 'event', title: '', date: null, time: null, duration: null, recur: null };
  const remind = t.match(/^(?:please )?(?:remind me to|reminder to|don'?t let me forget to|don'?t forget to|remember to)\s+/);
  if (remind) { work = work.slice(remind[0].length); out.isReminder = true; }

  const range = findDateRange(work, now);
  if (range && range.endDate > range.date) {
    out.date = range.date; out.endDate = range.endDate;
    work = cut(work, range.match); if (range.startMatch) work = cut(work, range.startMatch);
  }
  const rec = range ? null : findRecur(work);
  if (rec) { out.recur = rec.recur; work = cut(work, rec.match); }
  const until = findUntil(work, now);
  if (until && out.recur) { out.recur.until = until.until; work = cut(work, until.match); }
  const dur = findDuration(work);
  if (dur) { out.duration = dur.duration; work = cut(work, dur.match); }
  const date = out.date ? null : findDate(work, now);
  if (date) { out.date = date.date; work = cut(work, date.match); }
  const time = findTime(work, { evening: date?.tonight });
  if (time) { out.time = time.time; if (time.duration) out.duration = time.duration; work = cut(work, time.match); }

  const called = work.match(/\b(?:called|named|titled|for)\s+["“]?(.+?)["”]?\s*$/i);
  if (called && /called|named|titled/i.test(called[0])) { out.title = cleanTitle(called[1]); work = cut(work, called[0]); }
  if (!out.title) out.title = cleanTitle(work);
  out.titleIsGeneric = !out.title || GENERIC_TITLES.includes(out.title.toLowerCase());

  if (out.recur && !out.date) {
    // Start the series at its next matching day.
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (out.recur.freq === 'weekly' && out.recur.days) {
      for (let i = 0; i < 7; i++) { const d = addDays(today, i); if (out.recur.days.includes(d.getDay())) { out.date = ymd(d); break; } }
    } else out.date = ymd(today);
  }

  // A "remember to …" with no date or time is a don't-forget item, not an event.
  if (out.isReminder && !out.date && !out.time && !out.recur) return { intent: 'dontForget', title: out.title };
  if (!out.date && !out.time && !out.recur && !/\b(add|schedule|book|meeting|appointment|calendar)\b/.test(t)) {
    return { intent: 'unknown', title: out.title };
  }
  return out;
}

/** Parse a short follow-up answer for one missing field. */
export function parseAnswer(field, text, now = new Date()) {
  const t = text.trim();
  if (field === 'title') return cleanTitle(t.replace(/^(call it|name it|it's|it is|call this|name this)\s+/i, '')) || null;
  if (field === 'date') return findDate(t, now)?.date || null;
  if (field === 'time') {
    if (/all ?day|no time|none|doesn'?t matter/i.test(t)) return 'allday';
    const r = findTime(/\d/.test(t) && !/at|am|pm|:/.test(t) ? 'at ' + t : t);
    return r ? { time: r.time, duration: r.duration } : null;
  }
  return null;
}
