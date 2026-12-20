import { state, save, uid, ymd, parseYmd, fmtTime, friendlyDate, DAY_SHORT, helperOn, recordCompletion, undoCompletion } from './store.js';
import { h, icon, openSheet, field, toast, celebrate, confirmSheet, toggle } from './ui.js';
import { describeRecur } from './recur.js';
import { downloadICS } from './ics.js';

export const DURATIONS = [[15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 hour'], [90, '1½ hours'], [120, '2 hours'], [180, '3 hours'], [240, '4 hours']];
export const REMINDERS = [[-1, 'No reminder'], [0, 'At start time'], [5, '5 min before'], [10, '10 min before'], [15, '15 min before'], [30, '30 min before'], [60, '1 hour before'], [1440, '1 day before']];
const TRAVEL = [[0, 'None'], [10, '10 min'], [15, '15 min'], [20, '20 min'], [30, '30 min'], [45, '45 min'], [60, '1 hour']];
const COLORS = ['#6B4A33', '#C08552', '#7F9468', '#B8664F', '#8C7662'];

export function addEvent(data) {
  const ev = {
    id: uid(), title: data.title || 'Untitled', date: data.date || ymd(new Date()), time: data.time || null,
    duration: data.duration || 60, recur: data.recur || null, notes: data.notes || '',
    remind: data.remind ?? state.settings.defaultReminder, travel: data.travel || 0,
    goalId: data.goalId || null, color: data.color || COLORS[0], skip: [], created: Date.now(),
  };
  if (data.endDate && data.endDate > ev.date) { ev.endDate = data.endDate; ev.endTime = data.endTime || null; ev.recur = null; }
  if (!ev.time) ev.remind = data.remind ?? -1;
  state.events.push(ev);
  save();
  return ev;
}

export function toggleOccurrence(ev, date) {
  const key = `${ev.id}|${date}`;
  if (state.doneOcc[key]) { delete state.doneOcc[key]; undoCompletion(date); }
  else {
    state.doneOcc[key] = true; recordCompletion(date); celebrate();
    // Linked goal: count it as progress
    const g = ev.goalId && state.goals.find(x => x.id === ev.goalId);
    if (g && (g.type === 'count' || g.type === 'streak')) {
      if (g.type === 'count') g.current = (g.current || 0) + 1;
      else { g.log = g.log || []; if (!g.log.includes(date)) g.log.push(date); }
      toast(`Nice. That counts toward “${g.title}”.`);
    }
  }
  save();
}

export function summary(ev) {
  if (ev.endDate) {
    const a = friendlyDate(ev.date) + (ev.time ? ' ' + fmtTime(ev.time) : '');
    const b = friendlyDate(ev.endDate) + (ev.endTime ? ' ' + fmtTime(ev.endTime) : '');
    return `${a} → ${b}`;
  }
  const parts = [];
  parts.push(ev.time ? `${fmtTime(ev.time)}${ev.duration ? ' – ' + fmtTime(endTime(ev)) : ''}` : 'All day');
  if (ev.recur) parts.push(describeRecur(ev.recur, ev.date));
  return parts.join(' · ');
}
export function endTime(ev) {
  if (!ev.time) return null;
  const [hh, mm] = ev.time.split(':').map(Number);
  const t = hh * 60 + mm + (ev.duration || 0);
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

function select(options, value, onchange) {
  return h('select', { onchange: e => onchange(e.target.value) },
    options.map(([v, label]) => h('option', { value: v, selected: String(v) === String(value) }, label)));
}

/** Add or edit an event. `seed` can prefill fields (e.g. from the assistant). */
export function openEventForm(existing, seed = {}) {
  const ev = existing ? structuredClone(existing) : {
    title: '', date: ymd(new Date()), time: '09:00', duration: 60, recur: null, notes: '',
    remind: state.settings.defaultReminder, travel: 0, goalId: null, color: COLORS[0], ...seed,
  };
  let allDay = !ev.time;
  let repeat = ev.recur?.freq || 'none';
  let days = ev.recur?.days?.slice() || [parseYmd(ev.date).getDay()];
  let everyOther = (ev.recur?.interval || 1) > 1;
  let until = ev.recur?.until || '';
  let multi = !!ev.endDate;
  let endDate = ev.endDate || ev.date;
  let endTime = ev.endTime || '17:00';

  openSheet(api => {
    const titleIn = h('input.title-input', { value: ev.title, placeholder: 'What is it?', oninput: e => ev.title = e.target.value });
    const dateIn = h('input', { type: 'date', value: ev.date, onchange: e => { ev.date = e.target.value; } });
    const timeIn = h('input', { type: 'time', value: ev.time || '09:00', onchange: e => ev.time = e.target.value });

    const dayChips = h('div.chips', DAY_SHORT.map((d, i) => h('button.chip' + (days.includes(i) ? '.on' : ''), {
      onclick: () => { days = days.includes(i) ? days.filter(x => x !== i) : [...days, i]; if (!days.length) days = [i]; api.rebuild(); },
    }, d)));

    const goalOpts = [['', 'None'], ...state.goals.map(g => [g.id, g.title])];

    const doSave = () => {
      if (!ev.title.trim()) { titleIn.focus(); toast('Give it a name first'); return; }
      ev.time = allDay ? null : (ev.time || timeIn.value);
      if (multi) {
        if (!(endDate > ev.date)) { toast('The end date should be after the start date'); return; }
        ev.endDate = endDate; ev.endTime = allDay ? null : endTime; repeat = 'none';
        if (allDay) ev.remind = -1;
      } else { delete ev.endDate; delete ev.endTime; }
      ev.recur = repeat === 'none' ? null : {
        freq: repeat, interval: everyOther ? 2 : 1,
        ...(repeat === 'weekly' ? { days: days.slice().sort() } : {}),
        ...(until ? { until } : {}),
      };
      if (existing) {
        Object.assign(state.events.find(x => x.id === existing.id), ev);
        save();
        toast('Saved');
      } else {
        addEvent(ev);
        toast(`Added “${ev.title}” · ${friendlyDate(ev.date)}`);
      }
      api.close();
    };

    return [
      h('div.sheet-head', h('h2', existing ? 'Edit event' : 'New event'),
        h('button.icon-btn', { onclick: api.close, 'aria-label': 'Close' }, icon('x'))),
      h('div.field', titleIn),
      h('div.field-row',
        field(multi ? 'Starts' : 'Date', dateIn),
        allDay ? null : field(multi ? 'Start time' : 'Time', timeIn)),
      multi ? h('div.field-row',
        field('Ends', h('input', { type: 'date', value: endDate, min: ev.date, onchange: e => endDate = e.target.value })),
        allDay ? null : field('End time', h('input', { type: 'time', value: endTime, onchange: e => endTime = e.target.value }))) : null,
      h('div.toggle-row', h('div.grow', h('div.t', 'Lasts more than one day'), h('div.d', 'For trips, vacations, conferences…')),
        toggle(multi, v => { multi = v; if (v) { allDay = true; if (endDate <= ev.date) { const d = parseYmd(ev.date); d.setDate(d.getDate() + 2); endDate = ymd(d); } } api.rebuild(); })),
      h('div.toggle-row', h('div.grow', h('div.t', 'All day')), toggle(allDay, v => { allDay = v; api.rebuild(); })),
      allDay || multi ? null : field('How long', select(DURATIONS, ev.duration, v => ev.duration = +v)),
      multi ? null : field('Repeat', select([['none', 'Does not repeat'], ['daily', 'Every day'], ['weekdays', 'Every weekday (Mon–Fri)'], ['weekly', 'Weekly on certain days'], ['monthly', 'Monthly'], ['yearly', 'Yearly']], repeat, v => { repeat = v; api.rebuild(); })),
      !multi && repeat === 'weekly' ? h('div.field', h('label', 'On these days'), dayChips,
        h('div.toggle-row', h('div.grow', h('div.t', 'Every other week')), toggle(everyOther, v => everyOther = v))) : null,
      !multi && repeat !== 'none' ? field('Stop repeating after (optional)', h('input', { type: 'date', value: until, onchange: e => until = e.target.value })) : null,
      allDay ? null : field('Remind me', select(REMINDERS, ev.remind, v => ev.remind = +v)),
      !allDay && helperOn('leaveAlert') ? field('Travel time (we\'ll tell you when to leave)', select(TRAVEL, ev.travel || 0, v => ev.travel = +v)) : null,
      state.goals.length ? field('Counts toward a goal', select(goalOpts, ev.goalId || '', v => ev.goalId = v || null)) : null,
      field('Color', h('div.chips', COLORS.map(c => h('button', {
        style: { width: '34px', height: '34px', borderRadius: '50%', background: c, outline: ev.color === c ? '3px solid ' + 'var(--espresso)' : 'none', outlineOffset: '2px' },
        'aria-label': 'Color', onclick: () => { ev.color = c; api.rebuild(); },
      })))),
      field('Notes', h('textarea', { value: ev.notes || '', placeholder: 'Address, what to bring, anything…', oninput: e => ev.notes = e.target.value })),
      h('div.sheet-actions', h('button.btn.secondary', { onclick: api.close }, 'Cancel'), h('button.btn', { onclick: doSave }, 'Save')),
    ];
  });
}

/** Detail sheet for a single occurrence. */
export function openEventDetail(ev, date) {
  openSheet(api => {
    const done = !!state.doneOcc[`${ev.id}|${date}`];
    const goal = ev.goalId && state.goals.find(g => g.id === ev.goalId);
    return [
      h('div.sheet-head', h('h2', ev.title), h('button.icon-btn', { onclick: api.close, 'aria-label': 'Close' }, icon('x'))),
      h('div.card',
        h('div.row', icon('calendar'), h('div', ev.endDate ? summary(ev) : friendlyDate(date))),
        ev.endDate ? null : h('div.row', { style: { marginTop: '8px' } }, icon('timer'), h('div', summary(ev).split(' · ')[0])),
        ev.recur ? h('div.row', { style: { marginTop: '8px' } }, icon('repeat'), h('div', describeRecur(ev.recur, ev.date))) : null,
        ev.time && ev.remind >= 0 ? h('div.row', { style: { marginTop: '8px' } }, icon('bell'), h('div', REMINDERS.find(r => r[0] === ev.remind)?.[1] || '')) : null,
        ev.travel ? h('div.row', { style: { marginTop: '8px' } }, icon('car'), h('div', `${ev.travel} min travel`)) : null,
        goal ? h('div.row', { style: { marginTop: '8px' } }, h('span', '🎯'), h('div', goal.title)) : null,
        ev.notes ? h('div', { style: { marginTop: '12px', whiteSpace: 'pre-wrap' } }, ev.notes) : null),
      h('button.btn.block', { onclick: () => { toggleOccurrence(ev, date); api.close(); } }, done ? 'Mark not done' : 'Mark done'),
      h('div.sheet-actions',
        h('button.btn.secondary', { onclick: () => { api.close(); openEventForm(state.events.find(x => x.id === ev.id)); } }, icon('edit'), 'Edit'),
        h('button.btn.secondary', { onclick: () => downloadICS(ev) }, icon('bell'), 'iPhone alert')),
      h('button.btn.danger.block', { style: { marginTop: '8px' }, onclick: () => { api.close(); deleteFlow(ev, date); } }, 'Delete'),
      h('p.hint', '“iPhone alert” adds it to your phone’s Calendar so you get a real notification even when Daybook is closed.'),
    ];
  });
}

function deleteFlow(ev, date) {
  const remove = () => { state.events = state.events.filter(x => x.id !== ev.id); save(); toast('Deleted'); };
  if (!ev.recur) return confirmSheet(`Delete “${ev.title}”?`, 'Delete', remove);
  openSheet(api => [
    h('h2', `Delete “${ev.title}”?`),
    h('button.btn.secondary.block', { onclick: () => { const e = state.events.find(x => x.id === ev.id); e.skip = [...(e.skip || []), date]; save(); api.close(); toast('Deleted this one'); } }, 'Only this one'),
    h('div', { style: { height: '10px' } }),
    h('button.btn.block', { style: { background: 'var(--rose)' }, onclick: () => { api.close(); remove(); } }, 'All of them'),
    h('button.btn.ghost.block', { style: { marginTop: '8px' }, onclick: api.close }, 'Cancel'),
  ]);
}
