// In-app reminders: event alerts, "leave now" alerts and gentle repeat nudges.
// They run while Daybook is open. (Alerts while closed need a server; that comes with accounts.)
import { state, ymd, minutesOf, helperOn } from './store.js';
import { eventsOn } from './recur.js';
import { toast } from './ui.js';
import { openEventDetail } from './events.js';

const fired = new Set();           // keys already shown this session
const acked = new Set(JSON.parse(sessionStorage.getItem('daybook-acked') || '[]'));
const nagTimers = new Map();

export async function enableNotifications() {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  try { return (await Notification.requestPermission()) === 'granted'; } catch { return false; }
}

function notify(title, body, onOpen) {
  if (navigator.vibrate) navigator.vibrate([120, 80, 120]);
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try {
      navigator.serviceWorker?.ready.then(reg => reg.showNotification(title, { body, icon: 'icons/icon-192.png', tag: title }))
        .catch(() => new Notification(title, { body }));
    } catch { /* ignore */ }
  }
  return toast(`${title}${body ? ' · ' + body : ''}`, { sticky: true, action: 'Got it', onAction: onOpen });
}

function ack(key) {
  acked.add(key);
  sessionStorage.setItem('daybook-acked', JSON.stringify([...acked]));
  clearInterval(nagTimers.get(key)); nagTimers.delete(key);
}

function check() {
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const today = ymd(now);
  for (const o of eventsOn(now)) {
    const ev = o.ev;
    if (!ev.time || o.done || (o.day && o.day > 1)) continue;
    const start = minutesOf(ev.time);
    const alerts = [];
    if (ev.remind >= 0) alerts.push({ at: start - ev.remind, kind: 'remind', title: ev.title, body: ev.remind ? `in ${ev.remind} min` : 'starting now' });
    if (helperOn('leaveAlert') && ev.travel) alerts.push({ at: start - ev.travel - 5, kind: 'leave', title: `Leave soon for ${ev.title}`, body: `${ev.travel} min trip, starts at ${ev.time}` });
    for (const a of alerts) {
      const key = `${ev.id}|${today}|${a.kind}`;
      if (fired.has(key) || acked.has(key)) continue;
      if (nowMin >= a.at && nowMin <= start + 5) {
        fired.add(key);
        const show = () => {
          let closeToast;
          closeToast = notify(a.title, a.body, () => { ack(key); openEventDetail(ev, today); });
          return closeToast;
        };
        let close = show();
        if (helperOn('nag')) {
          const every = (state.settings.nagMinutes || 5) * 60000;
          nagTimers.set(key, setInterval(() => {
            const m = new Date(); const mm = m.getHours() * 60 + m.getMinutes();
            if (acked.has(key) || mm > start + 15 || state.doneOcc[o.key]) { clearInterval(nagTimers.get(key)); return; }
            close && close(); close = show();
          }, every));
        }
      }
    }
  }
}

export function startReminders() {
  check();
  setInterval(check, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
}
