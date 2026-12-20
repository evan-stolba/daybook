import { state, ymd, addDays, sameDay, startOfWeek, MONTHS, DAY_SHORT, fmtTime, friendlyDate, parseYmd } from './store.js';
import { h, icon, append } from './ui.js';
import { eventsOn } from './recur.js';
import { openEventForm, openEventDetail, toggleOccurrence, summary } from './events.js';
import { checkButton } from './ui.js';

let cursor = new Date(); cursor.setDate(1);
let selected = new Date();

export function renderCalendar(view) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const gridStart = startOfWeek(first);
  const today = new Date();
  const rerender = () => { view.replaceChildren(); renderCalendar(view); };

  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = addDays(gridStart, i);
    if (i >= 35 && d.getMonth() !== cursor.getMonth()) break;
    const occ = eventsOn(d);
    cells.push(h('button.day-cell' + (d.getMonth() !== cursor.getMonth() ? '.other' : '') + (sameDay(d, today) ? '.today' : '') + (sameDay(d, selected) ? '.sel' : ''), {
      onclick: () => { selected = d; if (d.getMonth() !== cursor.getMonth()) { cursor = new Date(d.getFullYear(), d.getMonth(), 1); } rerender(); },
      'aria-label': d.toDateString() + (occ.length ? `, ${occ.length} events` : ''),
    }, h('span.num', d.getDate()),
      h('span.spans', occ.filter(o => o.total).slice(0, 2).map(o => {
        const showTitle = o.first || d.getDay() === state.settings.weekStart;
        const s = h('span.span' + (o.first ? '.start' : '') + (o.last ? '.end' : ''), showTitle ? o.ev.title : '\u00a0');
        s.style.background = o.ev.color; return s;
      })),
      h('span.dots', occ.filter(o => !o.total).slice(0, 3).map(o => { const i = h('i'); i.style.background = o.ev.color; return i; }))));
  }

  const dows = Array.from({ length: 7 }, (_, i) => DAY_SHORT[(i + state.settings.weekStart) % 7].slice(0, 2));
  const dayOcc = eventsOn(selected);

  append(view, 
    h('div.card', { style: { padding: '14px 10px' } },
      h('div.month-head',
        h('h2', `${MONTHS[cursor.getMonth()]} ${cursor.getFullYear()}`),
        h('div.nav',
          h('button.chip', { onclick: () => { cursor = new Date(); cursor.setDate(1); selected = new Date(); rerender(); } }, 'Today'),
          h('button.icon-btn', { 'aria-label': 'Previous month', onclick: () => { cursor = new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1); rerender(); } }, icon('left')),
          h('button.icon-btn', { 'aria-label': 'Next month', onclick: () => { cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1); rerender(); } }, icon('right')))),
      h('div.month-grid', dows.map(d => h('div.dow', d)), cells)),
    h('div.section-label', h('span', friendlyDate(ymd(selected))),
      h('button', { onclick: () => openEventForm(null, { date: ymd(selected) }) }, '+ Add')),
    dayOcc.length ? dayOcc.map(o => agendaRow(o)) : h('div.empty', 'Nothing planned. Tap “+ Add” or the mic.'),
  );

  // swipe left/right to change month
  let sx = null;
  const grid = view.querySelector('.month-grid');
  grid.addEventListener('touchstart', e => sx = e.touches[0].clientX, { passive: true });
  grid.addEventListener('touchend', e => {
    if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null;
    if (Math.abs(dx) > 60) { cursor = new Date(cursor.getFullYear(), cursor.getMonth() + (dx < 0 ? 1 : -1), 1); rerender(); }
  });
}

export function agendaRow(o, { highlightNow = false } = {}) {
  const now = new Date();
  let state2 = '';
  if (highlightNow && o.ev.time && sameDay(parseYmd(o.date), now)) {
    const [hh, mm] = o.ev.time.split(':').map(Number);
    const start = hh * 60 + mm, end = start + (o.ev.duration || 0), cur = now.getHours() * 60 + now.getMinutes();
    if (cur >= start && cur < end) state2 = '.now';
    else if (cur >= end && !o.done) state2 = '.past';
  }
  const bar = h('div.bar-col'); bar.style.background = o.ev.color;
  return h('div.agenda-item' + (o.done ? '.done' : '') + state2, { onclick: () => openEventDetail(o.ev, o.date) },
    o.total ? h('div.time', h('b', o.first && o.ev.time ? fmtTime(o.ev.time) : o.last && o.ev.endTime ? 'til ' + fmtTime(o.ev.endTime) : 'All day'), `Day ${o.day}/${o.total}`)
      : h('div.time', o.ev.time ? [h('b', fmtTime(o.ev.time)), o.ev.duration ? `${o.ev.duration >= 60 ? (o.ev.duration / 60) + 'h' : o.ev.duration + 'm'}` : ''] : h('b', 'All day')),
    bar,
    h('div.grow', h('div.title', o.ev.title), o.total ? h('div.meta', o.last ? 'Last day' : `Until ${friendlyDate(o.ev.endDate)}`) : o.ev.recur || o.ev.notes ? h('div.meta', o.ev.recur ? summary(o.ev).split(' · ')[1] : o.ev.notes.split('\n')[0]) : null),
    checkButton(o.done, () => { toggleOccurrence(o.ev, o.date); }));
}
