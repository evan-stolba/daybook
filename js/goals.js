import { state, save, uid, ymd, parseYmd, fmtDate, startOfWeek, helperOn, recordCompletion } from './store.js';
import { h, icon, openSheet, field, toast, celebrate, confirmSheet, promptSheet, bar, observeReveals, append } from './ui.js';
import { savingsPace } from './pace.js';
import { aiAvailable, breakDown } from './ai.js';

export const HORIZONS = [['week', 'This week'], ['month', 'This month'], ['year', 'This year'], ['long', 'Long term']];
export const TYPES = [
  ['checklist', 'Checklist', 'A list of steps to tick off'],
  ['count', 'Count', 'Do something a number of times, like “apply to 15 jobs”'],
  ['money', 'Savings', 'Save up toward an amount'],
  ['streak', 'Habit days', 'Do it on a number of days, like “gym 4 days”'],
];

export function periodKey(horizon, d = new Date()) {
  if (horizon === 'week') return ymd(startOfWeek(d));
  if (horizon === 'month') return `${d.getFullYear()}-${d.getMonth() + 1}`;
  if (horizon === 'year') return String(d.getFullYear());
  return 'all';
}

/** New week/month/year: save last period's result and start fresh (savings never reset). */
export function rollGoals() {
  let changed = false;
  for (const g of state.goals) {
    const key = periodKey(g.horizon);
    if (g.period && g.period !== key && g.type !== 'money' && g.horizon !== 'long') {
      g.history = [...(g.history || []), { period: g.period, pct: goalPct(g) }].slice(-12);
      if (g.type === 'count') g.current = 0;
      if (g.type === 'checklist') g.items.forEach(i => i.done = false);
      if (g.type === 'streak') g.log = [];
      changed = true;
    }
    if (g.period !== key) { g.period = key; changed = true; }
  }
  if (changed) save();
}

export function goalPct(g) {
  let p = 0;
  if (g.type === 'checklist') p = g.items.length ? g.items.filter(i => i.done).length / g.items.length : 0;
  else if (g.type === 'streak') p = (g.log || []).length / (g.target || 1);
  else p = (g.current || 0) / (g.target || 1);
  // Only a finished goal shows 100%, so $398,000 of $400,000 isn't rounded up to done
  return p >= 1 ? 100 : Math.min(99, Math.round(p * 100));
}

/** Big savings goals move slowly, so show tenths early on instead of a long stretch of 0%. */
function finePct(g) {
  return g.type === 'money' ? Math.min(100, (g.current || 0) / (g.target || 1) * 100) : goalPct(g);
}
function pctText(g) {
  const p = finePct(g);
  return g.type === 'money' && p > 0 && p < 10 ? `${p < 0.1 ? '<0.1' : p.toFixed(1)}%` : `${goalPct(g)}%`;
}

export function goalNumbers(g) {
  if (g.type === 'checklist') return [`${g.items.filter(i => i.done).length} of ${g.items.length} steps`, ''];
  if (g.type === 'money') return [`$${fmtMoney(g.current || 0)} saved`, `goal $${fmtMoney(g.target)}`];
  if (g.type === 'streak') return [`${(g.log || []).length} of ${g.target} days`, ''];
  return [`${g.current || 0} of ${g.target}`, ''];
}
const fmtMoney = n => Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 });
const dollars = n => '$' + Math.round(n).toLocaleString();

// ---------- Savings pace ----------
/** Progress bar, plus a marker for where savings should be today when the goal has a date. */
function goalBar(g, pace) {
  const b = bar(finePct(g), goalPct(g) >= 100 ? 'sage' : '');
  if (!pace) return b;
  const mark = h('i.pace-mark'); mark.dataset.pct = pace.expectedPct;
  return h('div.pace-bar', b, mark);
}

function paceStatus(pace) {
  if (pace.remaining <= 0) return ['good', 'Goal reached 🎉'];
  const d = Math.round(pace.diff);
  if (d > 0) return ['good', `${dollars(d)} ahead`];
  if (d < 0) return ['behind', `${dollars(-d)} to catch up`];
  return ['good', 'Right on pace'];
}

function pacePanel(g, pace) {
  const [cls, status] = paceStatus(pace);
  const by = fmtDate(parseYmd(g.by), { month: 'long', day: 'numeric', year: 'numeric' });
  const stat = (n, label) => h('div', h('b', dollars(Math.ceil(n))), h('span', label));
  return h('div.pace',
    h('div.small.muted', 'Where you should be today'),
    h('div.pace-num', dollars(pace.expected)),
    h('span.pace-pill.' + cls, status),
    pace.daysLeft > 0 ? h('div.small.muted', `This number grows ${dollars(pace.growsPerDay)} a day until ${by}`) : null,
    pace.remaining <= 0 ? null
      : pace.daysLeft > 0
        ? [h('div.pace-label', 'To get there on time, save about'),
          h('div.pace-stats', stat(pace.perDay, 'a day'), stat(pace.perWeek, 'a week'), stat(pace.perMonth, 'a month'))]
        : h('div.small.muted', `Your finish date was ${by}. Tap Edit to pick a new one.`));
}

function bump(g, delta) {
  const before = goalPct(g);
  if (g.type === 'streak') {
    const today = ymd(new Date());
    g.log = g.log || [];
    if (delta > 0 && !g.log.includes(today)) g.log.push(today);
    if (delta < 0) g.log = g.log.filter(d => d !== today);
  } else {
    g.current = Math.max(0, Math.round(((g.current || 0) + delta) * 100) / 100);
  }
  if (delta > 0) recordCompletion();
  save();
  if (goalPct(g) >= 100 && before < 100) { celebrate(); setTimeout(celebrate, 400); toast(`🎉 You did it: ${g.title}!`); }
  else if (delta > 0) celebrate();
}

// ---------- Goals screen ----------
let horizon = 'week';
export function renderGoals(view, opts = {}) {
  const goals = state.goals.filter(g => g.horizon === horizon);
  append(view, 
    h('div.segmented', HORIZONS.map(([k, label]) => h('button' + (k === horizon ? '.on' : ''), { onclick: () => { horizon = k; rerender(view); } }, label))),
    goals.length ? null : h('div.empty', emptyText(horizon)),
    goals.map(g => goalCard(g)),
    h('button.btn.secondary.block', { onclick: () => openGoalForm(null, horizon), style: { marginTop: '6px' } }, icon('plus'), 'New goal'),
  );
  observeReveals(view, opts);
}
function rerender(view) { view.replaceChildren(); renderGoals(view); }
function emptyText(hz) {
  return {
    week: 'No goals for this week yet. Something like “apply to 15 jobs” or “gym 4 days”.',
    month: 'No monthly goals yet. Something like “read 2 books”.',
    year: 'No goals for this year yet. Something like “save $5,000”.',
    long: 'No long-term dreams yet. Something like “buy a house”. Each one gets its own vision board.',
  }[hz];
}

export function goalCard(g, compact = false) {
  const [left, right] = goalNumbers(g);
  const pace = savingsPace(g, ymd(new Date()));
  const cover = (g.canvas || []).find(c => c.kind === 'image');
  return h('div.card.goal-card.reveal', { onclick: () => openGoalDetail(g.id) },
    !compact && cover ? h('div.goal-cover', { style: { backgroundImage: `url(${cover.src})` } }) : null,
    h('div.top', h('h3', g.title), h('span.kind', TYPES.find(t => t[0] === g.type)[1])),
    goalBar(g, pace),
    h('div.nums', h('span', left), h('span', right || pctText(g))),
    pace ? h('div.pace-line', h('span', 'Today’s target ', h('b', dollars(pace.expected))), h('span.pace-pill.' + paceStatus(pace)[0], paceStatus(pace)[1])) : null,
  );
}

// ---------- Create / edit ----------
export function openGoalForm(existing, defaultHorizon = 'week') {
  const g = existing ? structuredClone(existing) : { title: '', horizon: defaultHorizon, type: 'count', target: 10, current: 0, items: [], log: [], canvas: [] };
  openSheet(api => {
    const title = h('input.title-input', { value: g.title, placeholder: 'Your goal', oninput: e => g.title = e.target.value });
    const doSave = () => {
      if (!g.title.trim()) { title.focus(); return; }
      if (g.type !== 'checklist' && !(g.target > 0)) { toast('Set a target number'); return; }
      if (g.type === 'money' && g.by) {
        g.paceStart = g.paceStart || ymd(new Date());
        if (g.by <= g.paceStart) { toast('Pick a finish date after the start date'); return; }
      }
      if (existing) Object.assign(state.goals.find(x => x.id === existing.id), g);
      else state.goals.push({ ...g, id: uid(), created: Date.now(), period: periodKey(g.horizon) });
      save(); api.close();
      toast(existing ? 'Goal saved' : 'Goal added');
    };
    return [
      h('div.sheet-head', h('h2', existing ? 'Edit goal' : 'New goal'), h('button.icon-btn', { onclick: api.close, 'aria-label': 'Close' }, icon('x'))),
      h('div.field', title),
      field('When', h('div.chips', HORIZONS.map(([k, l]) => h('button.chip' + (g.horizon === k ? '.on' : ''), { onclick: () => { g.horizon = k; api.rebuild(); } }, l)))),
      field('How do you want to track it?', h('div', TYPES.map(([k, l, d]) => h('button.card', {
        style: { width: '100%', textAlign: 'left', marginBottom: '8px', outline: g.type === k ? '2px solid var(--caramel)' : 'none' },
        onclick: () => { g.type = k; if (k === 'money' && g.target === 10) g.target = 1000; api.rebuild(); },
      }, h('div', { style: { fontWeight: 600 } }, l), h('div.small.muted', d))))),
      g.type === 'checklist'
        ? h('p.small.muted', 'You can add the steps on the goal page after saving.')
        : h('div.field-row',
          field(g.type === 'money' ? 'Goal amount ($)' : g.type === 'streak' ? 'Number of days' : 'Target number',
            h('input', { type: 'number', inputMode: 'decimal', value: g.target, oninput: e => g.target = +e.target.value })),
          g.type === 'money' ? field('Saved so far ($)', h('input', { type: 'number', inputMode: 'decimal', value: g.current || 0, oninput: e => g.current = +e.target.value })) : null),
      g.type === 'money' ? paceFields(g) : null,
      h('div.sheet-actions', h('button.btn.secondary', { onclick: api.close }, 'Cancel'), h('button.btn', { onclick: doSave }, 'Save')),
    ];
  });
}

/** Finish date for a savings goal. The start date only shows once there is a finish date. */
function paceFields(g) {
  const start = field('Start the count at $0 on', h('input', { type: 'date', value: g.paceStart || ymd(new Date()), oninput: e => g.paceStart = e.target.value }));
  start.hidden = !g.by;
  return [
    field('Reach it by (optional)', h('input', { type: 'date', value: g.by || '', oninput: e => { g.by = e.target.value; start.hidden = !g.by; } })),
    h('p.small.muted.field-hint', 'Pick a date, like your 30th birthday, to see how much you should have saved by each day.'),
    start,
  ];
}

// ---------- Detail page with tracker + vision board ----------
export function openGoalDetail(id) {
  openSheet(api => {
    const g = state.goals.find(x => x.id === id);
    if (!g) { setTimeout(api.close); return []; }
    const [left, right] = goalNumbers(g);
    const pace = savingsPace(g, ymd(new Date()));
    const refresh = () => api.rebuild();

    let tracker;
    if (g.type === 'checklist') {
      tracker = h('div',
        g.items.map(it => h('div.list-item' + (it.done ? '.done' : ''), {
          onclick: () => { it.done = !it.done; if (it.done) { recordCompletion(); celebrate(); } save(); refresh(); },
        }, h('span.check' + (it.done ? '.on' : ''), icon('check')), h('div.text', it.text),
        h('button.more', { 'aria-label': 'Remove step', onclick: e => { e.stopPropagation(); g.items = g.items.filter(x => x !== it); save(); refresh(); } }, icon('x')))),
        h('div.row', { style: { gap: '8px' } },
          h('button.btn.secondary.grow', { onclick: () => promptSheet('Add a step', '', v => { g.items.push({ id: uid(), text: v, done: false }); save(); refresh(); }) }, icon('plus'), 'Add step'),
          helperOn('breakdown') ? h('button.btn.secondary', { onclick: () => aiSteps(g, refresh) }, icon('sparkle'), 'Suggest steps') : null));
    } else if (g.type === 'money') {
      tracker = h('div.stepper',
        h('button.btn', { onclick: () => promptSheet('Add to savings ($)', '', v => { const n = parseFloat(v.replace(/[$,]/g, '')); if (n) bump(g, n); refresh(); }, { okLabel: 'Add', placeholder: 'e.g. 50' }) }, icon('plus'), 'Add money'),
        h('button.btn.secondary', { onclick: () => promptSheet('Take out ($)', '', v => { const n = parseFloat(v.replace(/[$,]/g, '')); if (n) bump(g, -n); refresh(); }, { okLabel: 'Take out' }) }, 'Take out'));
    } else if (g.type === 'streak') {
      const doneToday = (g.log || []).includes(ymd(new Date()));
      tracker = h('div.stepper', h('button.btn' + (doneToday ? '.secondary' : ''), { onclick: () => { bump(g, doneToday ? -1 : 1); refresh(); } },
        icon('check'), doneToday ? 'Done today ✓ (tap to undo)' : 'I did it today'));
    } else {
      tracker = h('div.stepper',
        h('button.btn.secondary', { style: { width: '56px' }, 'aria-label': 'Minus one', onclick: () => { bump(g, -1); refresh(); } }, '−1'),
        h('button.btn', { onclick: () => { bump(g, 1); refresh(); } }, icon('plus'), 'Add one'));
    }

    const last = (g.history || []).at(-1);
    const view = [
      h('div.sheet-head', h('h2', g.title), h('button.icon-btn', { onclick: api.close, 'aria-label': 'Close' }, icon('x'))),
      h('div.card',
        h('div.big-progress', h('div.num', pctText(g)), h('div.muted', left + (right ? ' · ' + right : ''))),
        (() => { const b = goalBar(g, pace); requestAnimationFrame(() => requestAnimationFrame(() => b.querySelectorAll('[data-pct]').forEach(n => n.style.width = n.dataset.pct + '%'))); return b; })(),
        pace ? pacePanel(g, pace) : null,
        h('div', { style: { marginTop: '14px' } }, tracker),
        last ? h('p.small.muted', { style: { textAlign: 'center', marginTop: '12px' } }, `Last ${g.horizon === 'week' ? 'week' : g.horizon === 'month' ? 'month' : 'year'}: ${last.pct}%`) : null),
      h('div.section-label', h('span', 'Vision board'),
        h('div.row', { style: { gap: '4px' } },
          h('button.icon-btn', { 'aria-label': 'Add note', onclick: () => promptSheet('Add a note', '', v => addCanvas(g, { kind: 'note', text: v }, refresh), { multiline: true, placeholder: 'e.g. Needs to be 3 acres. Big porch. Kitchen island from…' }) }, icon('note')),
          h('button.icon-btn', { 'aria-label': 'Add photo', onclick: () => pickImage(g, refresh) }, icon('image')),
          h('button.icon-btn', { 'aria-label': 'Add link', onclick: () => promptSheet('Paste a link', '', v => addCanvas(g, { kind: 'link', url: v, text: '' }, refresh), { placeholder: 'https://…' }) }, icon('link')))),
      (g.canvas || []).length ? h('div.canvas-grid', g.canvas.map(c => canvasItem(g, c, refresh)))
        : h('div.empty', 'Your open canvas. Add notes, photos and links: the style you want, what goes in each room, must-haves. Anything that gets you excited about this goal.'),
      h('div.sheet-actions',
        h('button.btn.secondary', { onclick: () => { api.close(); openGoalForm(g); } }, icon('edit'), 'Edit'),
        h('button.btn.danger', { onclick: () => confirmSheet(`Delete “${g.title}”?`, 'Delete', () => { state.goals = state.goals.filter(x => x.id !== g.id); save(); api.close(); }) }, 'Delete')),
    ];
    return view;
  });
}

function addCanvas(g, item, refresh) {
  if (item.kind === 'link' && !/^https?:\/\//i.test(item.url)) item.url = 'https://' + item.url;
  g.canvas = [...(g.canvas || []), { id: uid(), ...item }];
  save(); refresh();
}

function canvasItem(g, c, refresh) {
  const remove = h('button.x', { 'aria-label': 'Remove', onclick: () => confirmSheet('Remove this from the board?', 'Remove', () => { g.canvas = g.canvas.filter(x => x.id !== c.id); save(); refresh(); }) }, icon('x'));
  if (c.kind === 'image') return h('div.canvas-item', h('img', { src: c.src, alt: '' }), c.text ? h('div.txt', c.text) : null, remove);
  if (c.kind === 'link') {
    let host = c.url; try { host = new URL(c.url).hostname.replace(/^www\./, ''); } catch { /* keep raw */ }
    return h('div.canvas-item.link', h('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer' }, '🔗 ', host), remove);
  }
  return h('div.canvas-item.note', h('div.txt', c.text), remove);
}

function pickImage(g, refresh) {
  const input = h('input', { type: 'file', accept: 'image/*' });
  input.addEventListener('change', async () => {
    const file = input.files[0]; if (!file) return;
    try {
      const src = await shrinkImage(file, 900);
      addCanvas(g, { kind: 'image', src }, refresh);
    } catch { toast('Could not read that photo'); }
  });
  input.click();
}

/** Downscale photos so they fit in on-device storage. */
function shrinkImage(file, max) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.78));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

async function aiSteps(g, refresh) {
  if (!aiAvailable()) { toast('Add an AI key in Settings to get suggested steps. You can still add steps yourself.'); return; }
  const close = toast('Thinking of steps…', { sticky: true });
  try {
    const steps = await breakDown(g.title, (g.canvas || []).filter(c => c.kind === 'note').map(c => c.text).join('\n'));
    close();
    if (!steps?.length) { toast('No steps came back. Try again in a moment.'); return; }
    steps.forEach(s => g.items.push({ id: uid(), text: s, done: false }));
    save(); refresh();
  } catch (e) { close(); toast('Could not reach the AI. Check your key in Settings.'); console.warn(e); }
}
