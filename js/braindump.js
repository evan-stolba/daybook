// Brain dump: capture now, decide later.
import { state, save, uid } from './store.js';
import { h, icon, openSheet, toast } from './ui.js';
import { openAssistant } from './assistant.js';

export function openBrainDump() {
  openSheet(api => {
    const ta = h('textarea', { placeholder: 'Everything on your mind. One thing per line.', style: { minHeight: '180px' } });
    setTimeout(() => ta.focus(), 250);
    const saveIt = () => {
      const lines = ta.value.split('\n').map(s => s.trim()).filter(Boolean);
      if (!lines.length) return api.close();
      lines.forEach(text => state.inbox.push({ id: uid(), text, created: Date.now() }));
      save(); api.close();
      toast(`Saved ${lines.length} thing${lines.length > 1 ? 's' : ''}. Sort them on Today when you're ready.`);
    };
    return [
      h('div.sheet-head', h('h2', 'Brain dump'), h('button.icon-btn', { onclick: api.close, 'aria-label': 'Close' }, icon('x'))),
      h('p.muted', { style: { marginTop: 0 } }, 'Get it out of your head. No need to organize it now.'),
      h('div.field', ta),
      h('button.btn.block', { onclick: saveIt }, 'Save for later'),
    ];
  });
}

export function sortInboxItem(it) {
  const move = (key) => {
    state[key].unshift({ id: uid(), text: it.text, done: false, created: Date.now() });
    state.inbox = state.inbox.filter(x => x !== it); save();
  };
  openSheet(api => [
    h('h2', it.text),
    h('p.muted', { style: { marginTop: 0 } }, 'Where should this go?'),
    h('div', { style: { display: 'grid', gap: '10px' } },
      h('button.btn.secondary.block', { onclick: () => { api.close(); state.inbox = state.inbox.filter(x => x !== it); save(); openAssistant(it.text); } }, '📅 Calendar (has a day or time)'),
      h('button.btn.secondary.block', { onclick: () => { move('bucket'); api.close(); toast('Moved to bucket list'); } }, '🪣 Bucket list (someday)'),
      h('button.btn.secondary.block', { onclick: () => { move('dontForget'); api.close(); toast("Moved to don't forget"); } }, "📌 Don't forget"),
      h('button.btn.secondary.block', { onclick: () => { move('grocery'); api.close(); toast('Moved to groceries'); } }, '🛒 Groceries'),
      h('button.btn.danger.block', { onclick: () => { state.inbox = state.inbox.filter(x => x !== it); save(); api.close(); } }, 'Delete it')),
  ]);
}
