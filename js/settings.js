import { state, save, HELPERS, replaceAll } from './store.js';
import { h, icon, openSheet, toggle, field, toast, confirmSheet } from './ui.js';
import { REMINDERS } from './events.js';
import { enableNotifications } from './reminders.js';

export function openSettings() {
  openSheet(api => {
    const s = state.settings;
    const set = (fn) => { fn(); save(); api.rebuild(); };
    return [
      h('div.sheet-head', h('h2', 'Settings'), h('button.icon-btn', { onclick: api.close, 'aria-label': 'Close' }, icon('x'))),

      h('div.card',
        field('Your first name (for the greeting)', h('input', { value: s.name, placeholder: 'Optional', onchange: e => { s.name = e.target.value.trim(); save(); } })),
        field('Default reminder for new events', h('select', { onchange: e => { s.defaultReminder = +e.target.value; save(); } },
          REMINDERS.map(([v, l]) => h('option', { value: v, selected: v === s.defaultReminder }, l)))),
        field('Week starts on', h('select', { onchange: e => { s.weekStart = +e.target.value; save(); } },
          h('option', { value: 0, selected: s.weekStart === 0 }, 'Sunday'), h('option', { value: 1, selected: s.weekStart === 1 }, 'Monday')))),

      h('div.section-label', h('span', 'Focus helpers')),
      h('div.card',
        h('div.toggle-row', h('div.grow', h('div.t', 'Focus Mode'), h('div.d', 'Master switch. Turn off to hide every helper below.')),
          toggle(s.focusMode, v => set(() => s.focusMode = v))),
        h('div.helpers' + (s.focusMode ? '' : '.off'),
          HELPERS.map(hp => h('div.toggle-row', h('div.grow', h('div.t', hp.label), h('div.d', hp.desc)),
            toggle(s.helpers[hp.key] !== false, v => set(() => s.helpers[hp.key] = v))))),
        s.focusMode && s.helpers.nag ? field('Repeat reminders every', h('select', { onchange: e => { s.nagMinutes = +e.target.value; save(); } },
          [2, 5, 10, 15].map(m => h('option', { value: m, selected: m === s.nagMinutes }, `${m} minutes`)))) : null),

      h('div.section-label', h('span', 'Notifications')),
      h('div.card',
        h('p', { style: { marginTop: 0 } }, 'Daybook reminds you while it is open. For alerts when it is closed, open an event and tap “iPhone alert” to copy it into your phone’s Calendar.'),
        h('button.btn.secondary.block', { onclick: async () => { const ok = await enableNotifications(); toast(ok ? 'Notifications on' : 'Notifications are not allowed on this device yet'); } }, icon('bell'), 'Allow notifications')),

      h('div.section-label', h('span', 'Smart assistant (optional)')),
      h('div.card',
        h('p', { style: { marginTop: 0 } }, 'The assistant already understands everyday sentences on its own. Adding a Claude API key makes it understand anything and powers “Break into steps”. The key stays on this phone.'),
        field('Claude API key', h('input', { type: 'password', value: s.apiKey, placeholder: 'sk-ant-…', autocomplete: 'off', onchange: e => { s.apiKey = e.target.value.trim(); save(); toast(s.apiKey ? 'Smart mode on' : 'Smart mode off'); } })),
        h('p.small.muted', 'Get a key at console.anthropic.com → API keys. Each request costs a fraction of a cent.')),

      h('div.section-label', h('span', 'Your data')),
      h('div.card',
        h('p', { style: { marginTop: 0 } }, 'Everything is saved on this device. Make a backup now and then, or to move to a new phone.'),
        h('div.sheet-actions', { style: { marginTop: 0 } },
          h('button.btn.secondary', { onclick: exportData }, 'Back up'),
          h('button.btn.secondary', { onclick: importData }, 'Restore')),
        h('button.btn.danger.block', { style: { marginTop: '8px' }, onclick: () => confirmSheet('Erase everything on this device?', 'Erase', () => { replaceAll({}); api.close(); toast('Erased'); }) }, 'Erase all data')),
      h('p.hint', 'Daybook · version 1'),
    ];
  });
}

function exportData() {
  const blob = new Blob([JSON.stringify({ ...state, settings: { ...state.settings, apiKey: '' } }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `daybook-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(a); a.click(); a.remove();
}

function importData() {
  const input = h('input', { type: 'file', accept: 'application/json,.json' });
  input.addEventListener('change', async () => {
    try {
      const data = JSON.parse(await input.files[0].text());
      if (!Array.isArray(data.events)) throw new Error('not a backup');
      confirmSheet('Replace everything with this backup?', 'Restore', () => {
        const key = state.settings.apiKey;
        replaceAll(data); state.settings.apiKey = key; save();
        toast('Restored');
      });
    } catch { toast('That file is not a Daybook backup'); }
  });
  input.click();
}
