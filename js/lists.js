import { state, save, uid, helperOn, recordCompletion, undoCompletion } from './store.js';
import { h, icon, openSheet, toast, celebrate, promptSheet, append } from './ui.js';
import { openEventForm } from './events.js';
import { aiAvailable, breakDown } from './ai.js';
import { splitItems } from './parse.js';

export const LISTS = [
  ['bucket', 'Bucket list', 'Things to do someday, no date needed', 'e.g. Get a haircut'],
  ['dontForget', "Don't forget", 'Quick things to keep in mind', 'e.g. Return library book'],
  ['grocery', 'Groceries', 'Tap an item to check it off', 'e.g. Milk, eggs, bread'],
];
let current = 'bucket';
export function setList(k) { current = k; }

export function renderLists(view) {
  const [key, , desc, placeholder] = LISTS.find(l => l[0] === current);
  const items = state[key];
  const input = h('input', { placeholder, enterKeyHint: 'done', 'aria-label': 'New item', onkeydown: e => { if (e.key === 'Enter') add(); } });
  const add = () => {
    const v = input.value.trim(); if (!v) return;
    const texts = key === 'grocery' ? splitItems(v) : [v];
    items.unshift(...texts.map(t => ({ id: uid(), text: t, done: false, created: Date.now() })));
    save(); rerender(view);
    setTimeout(() => view.querySelector('.list-add input')?.focus(), 0);
  };
  const open = items.filter(i => !i.done);
  const done = items.filter(i => i.done);

  append(view, 
    h('div.segmented', LISTS.map(([k, label]) => h('button' + (k === current ? '.on' : ''), { onclick: () => { current = k; rerender(view); } }, label))),
    h('p.small.muted', { style: { margin: '-6px 4px 12px' } }, desc),
    h('div.list-add', input, h('button.btn', { onclick: add, 'aria-label': 'Add' }, icon('plus'))),
    !items.length ? h('div.empty', key === 'grocery' ? 'Your grocery list is empty. Type a few things, or tap the mic and say “add milk and eggs to groceries”.' : 'Nothing here yet.') : null,
    open.map(it => row(key, it, view)),
    done.length ? h('div.section-label', h('span', `Done (${done.length})`),
      h('button', { onclick: () => { state[key] = items.filter(i => !i.done); save(); rerender(view); } }, 'Clear')) : null,
    done.map(it => row(key, it, view)),
  );
}
function rerender(view) { view.replaceChildren(); renderLists(view); }

function row(key, it, view) {
  const toggle = () => {
    it.done = !it.done;
    if (it.done) { recordCompletion(); if (key !== 'grocery') celebrate(); else if (navigator.vibrate) navigator.vibrate(15); }
    else undoCompletion();
    save(); rerender(view);
  };
  const steps = it.steps || [];
  return h('div', null,
    h('div.list-item' + (it.done ? '.done' : ''), { onclick: toggle },
      h('span.check' + (it.done ? '.on' : ''), icon('check')),
      h('div.grow', h('div.text', it.text), steps.length ? h('div.sub', `${steps.filter(s => s.done).length} of ${steps.length} steps`) : null),
      key !== 'grocery' ? h('button.more', { 'aria-label': 'More', onclick: e => { e.stopPropagation(); itemMenu(key, it, view); } }, icon('more'))
        : h('button.more', { 'aria-label': 'Remove', onclick: e => { e.stopPropagation(); state[key] = state[key].filter(x => x !== it); save(); rerender(view); } }, icon('x'))),
    steps.length && !it.done ? h('div.steps', steps.map(s => h('div.list-item' + (s.done ? '.done' : ''), {
      onclick: () => { s.done = !s.done; if (s.done) { recordCompletion(); celebrate(); } save(); rerender(view); },
    }, h('span.check' + (s.done ? '.on' : ''), icon('check')), h('div.text', s.text)))) : null,
  );
}

export function itemMenu(key, it, view) {
  openSheet(api => [
    h('h2', it.text),
    h('button.btn.secondary.block', { onclick: () => { api.close(); openEventForm(null, { title: it.text, time: null }); } }, icon('calendar'), 'Put it on the calendar'),
    h('div', { style: { height: '10px' } }),
    helperOn('breakdown') ? h('button.btn.secondary.block', { onclick: async () => { api.close(); await stepsFor(it); view && rerender(view); } }, icon('sparkle'), 'Break into small steps') : null,
    helperOn('breakdown') ? h('div', { style: { height: '10px' } }) : null,
    h('button.btn.secondary.block', { onclick: () => { api.close(); promptSheet('Add a step', '', v => { it.steps = [...(it.steps || []), { id: uid(), text: v, done: false }]; save(); view && rerender(view); }); } }, icon('plus'), 'Add a step myself'),
    h('div', { style: { height: '10px' } }),
    h('button.btn.secondary.block', { onclick: () => { api.close(); promptSheet('Rename', it.text, v => { it.text = v; save(); view && rerender(view); }); } }, icon('edit'), 'Rename'),
    h('button.btn.danger.block', { style: { marginTop: '8px' }, onclick: () => { state[key] = state[key].filter(x => x !== it); save(); api.close(); view && rerender(view); } }, 'Delete'),
  ]);
}

async function stepsFor(it) {
  if (!aiAvailable()) {
    toast('Add an AI key in Settings for automatic steps. You can add steps yourself from this menu.');
    return;
  }
  const close = toast('Breaking it down…', { sticky: true });
  try {
    const steps = await breakDown(it.text);
    close();
    if (steps?.length) { it.steps = steps.map(s => ({ id: uid(), text: s, done: false })); save(); }
    else toast('No steps came back. Try again in a moment.');
  } catch (e) { close(); toast('Could not reach the AI. Check your key in Settings.'); console.warn(e); }
}
