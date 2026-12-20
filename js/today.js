import { state, save, ymd, addDays, startOfWeek, helperOn, streakDays, fmtTime, minutesOf, recordCompletion } from './store.js';
import { h, icon, ringSVG, observeReveals, celebrate, bar, append } from './ui.js';
import { eventsOn } from './recur.js';
import { agendaRow } from './calendar.js';
import { goalPct, goalCard } from './goals.js';
import { openTimer } from './timer.js';
import { sortInboxItem } from './braindump.js';
import { itemMenu } from './lists.js';

function greeting(d) {
  const hr = d.getHours();
  const name = state.settings.name ? `, ${state.settings.name}` : '';
  if (hr < 5) return `Still up${name}?`;
  if (hr < 12) return `Good morning${name}`;
  if (hr < 17) return `Good afternoon${name}`;
  return `Good evening${name}`;
}

function avg(list) { return list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null; }

export function progressNumbers(now = new Date()) {
  const today = eventsOn(now);
  const dayDone = today.filter(o => o.done).length;
  const dayPct = today.length ? Math.round(dayDone / today.length * 100) : 0;
  const dayTime = Math.round((now.getHours() * 60 + now.getMinutes()) / 1440 * 100);

  const ws = startOfWeek(now);
  let wTotal = 0, wDone = 0;
  for (let i = 0; i < 7; i++) { const occ = eventsOn(addDays(ws, i)); wTotal += occ.length; wDone += occ.filter(o => o.done).length; }
  const weekGoals = state.goals.filter(g => g.horizon === 'week').map(goalPct);
  const weekParts = [...weekGoals]; if (wTotal) weekParts.push(Math.round(wDone / wTotal * 100));
  const weekPct = avg(weekParts) ?? 0;
  const weekTime = Math.round(((now - ws) / (7 * 86400000)) * 100);

  const yearGoals = state.goals.filter(g => g.horizon === 'year' || g.horizon === 'long' || g.horizon === 'month').map(goalPct);
  const yStart = new Date(now.getFullYear(), 0, 1), yEnd = new Date(now.getFullYear() + 1, 0, 1);
  const yearTime = Math.round((now - yStart) / (yEnd - yStart) * 100);
  const yearPct = avg(yearGoals) ?? 0;

  return {
    day: { pct: dayPct, time: dayTime, sub: today.length ? `${dayDone} of ${today.length} done` : 'Open day' },
    week: { pct: weekPct, time: weekTime, sub: weekParts.length ? `${wDone} of ${wTotal} events${weekGoals.length ? ' + goals' : ''}` : 'No goals yet' },
    year: { pct: yearPct, time: yearTime, sub: yearGoals.length ? `goals · ${yearTime}% of year gone` : `${yearTime}% of year gone` },
  };
}

function ringCard(label, data) {
  return h('div.ring-card.reveal',
    h('div.ring', ringSVG(data.pct, data.time), h('div.pct', `${data.pct}%`)),
    h('div.label', label), h('div.sub', data.sub));
}

export function renderToday(view, opts = {}) {
  const now = new Date();
  const p = progressNumbers(now);
  const occ = eventsOn(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();

  // Next timed thing today (or tomorrow morning)
  let next = occ.find(o => o.ev.time && minutesOf(o.ev.time) + (o.ev.duration || 0) > nowMin && !o.done);
  let nextIsTomorrow = false;
  if (!next) { next = eventsOn(addDays(now, 1)).find(o => o.ev.time); nextIsTomorrow = !!next; }

  const streak = streakDays();
  const blocks = [];

  blocks.push(h('div.hero',
    h('h1', greeting(now)),
    h('div.date', now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }))));

  blocks.push(h('div.rings', ringCard('Today', p.day), ringCard('Week', p.week), ringCard('Year', p.year)));
  blocks.push(h('p.small.muted', { style: { margin: '8px 6px 0', textAlign: 'center' } }, 'Thick ring: what you’ve done. Thin ring: how much time has passed.'));

  if (next) {
    const start = minutesOf(next.ev.time);
    const mins = nextIsTomorrow ? null : start - nowMin;
    const leave = !nextIsTomorrow && helperOn('leaveAlert') && next.ev.travel ? mins - next.ev.travel : null;
    let whenText = nextIsTomorrow ? 'Tomorrow' : mins <= 0 ? 'Now' : mins < 60 ? `in ${mins} min` : `in ${Math.floor(mins / 60)}h ${mins % 60}m`;
    blocks.push(h('div.section-label', h('span', 'Up next')));
    blocks.push(h('div.card.reveal', { onclick: () => import('./events.js').then(m => m.openEventDetail(next.ev, next.date)) },
      h('div.next-up',
        h('div.when', h('div', h('b', fmtTime(next.ev.time)), h('small', whenText))),
        h('div.grow', h('div.title', next.ev.title),
          leave != null ? h('div.small', { style: { color: leave <= 5 ? 'var(--rose)' : 'var(--muted)', fontWeight: 600 } }, leave <= 0 ? '🚗 Time to leave now' : leave <= 60 ? `🚗 Leave in ${leave} min` : `🚗 Leave by ${fmtTime(leaveBy(next.ev))}`) : null,
          !nextIsTomorrow && mins > 0 && mins <= 120 ? h('div', { style: { marginTop: '8px' } }, bar(Math.max(4, 100 - mins / 120 * 100))) : null))));
  }

  // Agenda
  blocks.push(h('div.section-label', h('span', 'Today'), h('button', { onclick: () => import('./events.js').then(m => m.openEventForm(null, { date: ymd(now) })) }, '+ Add')));
  blocks.push(occ.length ? occ.map(o => agendaRow(o, { highlightNow: true })) : h('div.empty', 'Nothing on the calendar today. Tap the mic and say something like “gym at 6pm”.'));

  // Brain dump inbox
  if (helperOn('brainDump') && state.inbox.length) {
    blocks.push(h('div.section-label', h('span', `Brain dump (${state.inbox.length})`)));
    blocks.push(h('p.small.muted', { style: { margin: '-4px 4px 10px' } }, 'Tap one to decide where it goes.'));
    blocks.push(state.inbox.map(it => h('div.list-item', { onclick: () => sortInboxItem(it) }, h('span', '💭'), h('div.text', it.text), icon('arrow'))));
  }

  // Bucket suggestions for open time
  if (helperOn('suggestions')) {
    const open = state.bucket.filter(b => !b.done);
    const freeHours = freeTimeToday(occ, nowMin);
    if (open.length && freeHours >= 1 && now.getHours() < 21) {
      const pick = shuffleDaily(open).slice(0, 2);
      blocks.push(h('div.section-label', h('span', 'Got some free time?')));
      blocks.push(h('div.card.reveal',
        h('p', { style: { margin: '0 0 10px' } }, `You have about ${freeHours} open hour${freeHours === 1 ? '' : 's'} left today. Want to knock out one of these?`),
        pick.map(it => h('div.list-item', { style: { boxShadow: 'none', background: 'var(--cream)' }, onclick: () => itemMenu('bucket', it, null) },
          h('span', '🪣'), h('div.text', it.text), icon('more')))));
    }
  }

  // Don't forget
  const df = state.dontForget.filter(i => !i.done);
  if (df.length) {
    blocks.push(h('div.section-label', h('span', "Don't forget")));
    blocks.push(df.slice(0, 6).map(it => h('div.list-item', {
      onclick: () => { it.done = true; recordCompletion(); celebrate(); save(); },
    }, h('span.check', icon('check')), h('div.text', it.text))));
  }

  // Weekly goals
  const weekGoals = state.goals.filter(g => g.horizon === 'week');
  if (weekGoals.length) {
    blocks.push(h('div.section-label', h('span', 'This week’s goals')));
    blocks.push(weekGoals.map(g => goalCard(g, true)));
  }

  // Streak + timer
  const extras = [];
  if (helperOn('streaks')) {
    extras.push(h('div.card.reveal.streak', h('span.flame', streak ? '🔥' : '🌱'),
      h('div.grow', h('div', { style: { fontWeight: 600 } }, streak ? `${streak}-day streak` : 'Start a streak'),
        h('div.small.muted', streak ? 'Days in a row you finished something. Keep it going!' : 'Finish anything today to start one.'))));
  }
  if (helperOn('timers')) {
    extras.push(h('button.card.reveal', { style: { width: '100%', textAlign: 'left' }, onclick: () => openTimer() },
      h('div.row', icon('timer'), h('div.grow', h('div', { style: { fontWeight: 600 } }, 'Focus timer'), h('div.small.muted', 'See time shrink while you work.')), icon('right'))));
  }
  if (extras.length) { blocks.push(h('div', { style: { height: '10px' } })); blocks.push(extras); }

  append(view, blocks);
  observeReveals(view, opts);
}

function leaveBy(ev) {
  const t = minutesOf(ev.time) - ev.travel;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

function freeTimeToday(occ, nowMin) {
  const end = 22 * 60;
  let busy = 0;
  occ.forEach(o => {
    if (!o.ev.time) return;
    const s = Math.max(minutesOf(o.ev.time), nowMin), e = Math.min(minutesOf(o.ev.time) + (o.ev.duration || 60), end);
    if (e > s) busy += e - s;
  });
  return Math.max(0, Math.floor((end - nowMin - busy) / 60));
}

function shuffleDaily(arr) {
  // Same picks all day, different picks tomorrow.
  const seed = Number(ymd(new Date()).replace(/-/g, ''));
  return arr.map((x, i) => [x, Math.sin(seed + i * 99.1) * 10000 % 1]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
}

