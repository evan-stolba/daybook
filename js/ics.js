// Export an event as a .ics file so iPhone Calendar can hold it and send real alerts.
import { parseYmd, pad } from './store.js';
import { toast } from './ui.js';

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

function stamp(d) {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
}
function esc(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, m => '\\' + m); }

export function eventToICS(ev) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Daybook//EN', 'BEGIN:VEVENT',
    `UID:${ev.id}@daybook`, `DTSTAMP:${stamp(new Date())}`, `SUMMARY:${esc(ev.title)}`];
  const d = parseYmd(ev.date);
  if (ev.time) {
    const [hh, mm] = ev.time.split(':').map(Number);
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, mm);
    let end = new Date(start.getTime() + (ev.duration || 60) * 60000);
    if (ev.endDate) {
      const e = parseYmd(ev.endDate); const [eh, em] = (ev.endTime || '23:59').split(':').map(Number);
      end = new Date(e.getFullYear(), e.getMonth(), e.getDate(), eh, em);
    }
    lines.push(`DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`);
  } else {
    const next = ev.endDate ? parseYmd(ev.endDate) : new Date(d); next.setDate(next.getDate() + 1);
    const f = x => `${x.getFullYear()}${pad(x.getMonth() + 1)}${pad(x.getDate())}`;
    lines.push(`DTSTART;VALUE=DATE:${f(d)}`, `DTEND;VALUE=DATE:${f(next)}`);
  }
  if (ev.recur) {
    const r = ev.recur;
    let rule = '';
    if (r.freq === 'daily') rule = 'FREQ=DAILY';
    if (r.freq === 'weekdays') rule = 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR';
    if (r.freq === 'weekly') rule = `FREQ=WEEKLY;BYDAY=${(r.days?.length ? r.days : [d.getDay()]).map(x => DAYS[x]).join(',')}`;
    if (r.freq === 'monthly') rule = 'FREQ=MONTHLY';
    if (r.freq === 'yearly') rule = 'FREQ=YEARLY';
    if (r.interval > 1 && r.freq !== 'weekdays') rule += `;INTERVAL=${r.interval}`;
    if (r.until) rule += `;UNTIL=${r.until.replace(/-/g, '')}T235959Z`;
    lines.push('RRULE:' + rule);
    (ev.skip || []).forEach(s => {
      if (!ev.time) lines.push(`EXDATE;VALUE=DATE:${s.replace(/-/g, '')}`);
      else { const [hh, mm] = ev.time.split(':').map(Number); const x = parseYmd(s); x.setHours(hh, mm); lines.push(`EXDATE:${stamp(x)}`); }
    });
  }
  if (ev.notes) lines.push(`DESCRIPTION:${esc(ev.notes)}`);
  const before = ev.time ? Math.max(0, ev.remind ?? 10) + (ev.travel || 0) : 0;
  if (ev.time && (ev.remind ?? 0) >= 0) {
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(ev.title)}`, `TRIGGER:-PT${before}M`, 'END:VALARM');
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.join('\r\n');
}

export async function downloadICS(ev) {
  const text = eventToICS(ev);
  const name = (ev.title || 'event').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '.ics';
  const file = new File([text], name, { type: 'text/calendar' });
  // On iPhone the share sheet lets you pick Calendar; elsewhere it downloads.
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad/.test(navigator.userAgent)) {
    try { await navigator.share({ files: [file] }); return; } catch { /* fall through */ }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast('Open the downloaded file to add it to your calendar');
}
