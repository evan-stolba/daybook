import { state, ymd, parseYmd, addDays, minutesOf, DAY_NAMES, MONTHS, friendlyDate } from './store.js';

/** Does a (possibly repeating) event happen on this date? */
export function occursOn(ev, date) {
  const ds = ymd(date);
  if (ds < ev.date) return false;
  if (ev.skip && ev.skip.includes(ds)) return false;
  const r = ev.recur;
  if (!r) return ds === ev.date || (!!ev.endDate && ds <= ev.endDate);
  if (r.until && ds > r.until) return false;
  const start = parseYmd(ev.date);
  const interval = r.interval || 1;
  const daysBetween = Math.round((date - start) / 86400000);
  switch (r.freq) {
    case 'daily': return daysBetween % interval === 0;
    case 'weekdays': return date.getDay() >= 1 && date.getDay() <= 5;
    case 'weekly': {
      const days = r.days && r.days.length ? r.days : [start.getDay()];
      if (!days.includes(date.getDay())) return false;
      const weeks = Math.floor((daysBetween + start.getDay()) / 7);
      return weeks % interval === 0;
    }
    case 'monthly': {
      const months = (date.getFullYear() - start.getFullYear()) * 12 + date.getMonth() - start.getMonth();
      return date.getDate() === start.getDate() && months % interval === 0;
    }
    case 'yearly': return date.getDate() === start.getDate() && date.getMonth() === start.getMonth();
    default: return ds === ev.date;
  }
}

/** All event occurrences on a date, sorted by time (all-day first). */
export function eventsOn(date) {
  const ds = ymd(date);
  return state.events
    .filter(ev => occursOn(ev, date))
    .map(ev => ({ ev, date: ds, key: `${ev.id}|${ds}`, done: !!state.doneOcc[`${ev.id}|${ds}`], ...spanInfo(ev, ds) }))
    .sort((a, b) => (minutesOf(a.ev.time) ?? -1) - (minutesOf(b.ev.time) ?? -1));
}

/** For multi-day events: which day of how many this date is. */
export function spanInfo(ev, ds) {
  if (!ev.endDate || ev.recur) return {};
  const total = Math.round((parseYmd(ev.endDate) - parseYmd(ev.date)) / 86400000) + 1;
  const day = Math.round((parseYmd(ds) - parseYmd(ev.date)) / 86400000) + 1;
  return { day, total, first: day === 1, last: day === total };
}

export function nextOccurrences(fromDate, days = 14) {
  const out = [];
  for (let i = 0; i < days; i++) out.push(...eventsOn(addDays(fromDate, i)));
  return out;
}

export function describeRecur(r, startDate) {
  if (!r) return '';
  const every = r.interval > 1 ? `Every ${r.interval} ` : 'Every ';
  let s;
  switch (r.freq) {
    case 'daily': s = r.interval > 1 ? `Every ${r.interval} days` : 'Every day'; break;
    case 'weekdays': s = 'Every weekday'; break;
    case 'weekly': {
      const days = (r.days && r.days.length ? r.days : [parseYmd(startDate).getDay()]).slice().sort();
      const names = days.map(d => DAY_NAMES[d]);
      const list = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0];
      s = r.interval > 1 ? `${every}weeks on ${list}` : `Every ${list}`;
      break;
    }
    case 'monthly': s = `Monthly on the ${ordinal(parseYmd(startDate).getDate())}`; break;
    case 'yearly': { const d = parseYmd(startDate); s = `Every year on ${MONTHS[d.getMonth()]} ${d.getDate()}`; break; }
    default: s = '';
  }
  if (r.until) s += ` until ${friendlyDate(r.until)}`;
  return s;
}

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
