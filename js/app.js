import { onChange, helperOn } from './store.js';
import { renderToday } from './today.js';
import { renderCalendar } from './calendar.js';
import { renderGoals, rollGoals } from './goals.js';
import { renderLists } from './lists.js';
import { openAssistant } from './assistant.js';
import { openSettings } from './settings.js';
import { openBrainDump } from './braindump.js';
import { startReminders } from './reminders.js';

const TITLES = { today: 'Today', calendar: 'Calendar', goals: 'Goals', lists: 'Lists' };
const RENDER = { today: renderToday, calendar: renderCalendar, goals: renderGoals, lists: renderLists };
let tab = (location.hash.slice(1) in RENDER) ? location.hash.slice(1) : 'today';

const view = document.getElementById('view');

function render(soft = false) {
  document.getElementById('screenTitle').textContent = TITLES[tab];
  document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.getElementById('dumpBtn').style.display = helperOn('brainDump') ? '' : 'none';
  // Keep focus in a list's text box while adding several items in a row
  const keepFocus = document.activeElement?.closest?.('.list-add') ? true : false;
  view.replaceChildren();
  RENDER[tab](view, { instant: soft });
  if (keepFocus) view.querySelector('.list-add input')?.focus();
}

function go(next) {
  if (next === tab) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  tab = next;
  history.replaceState(null, '', '#' + tab);
  window.scrollTo(0, 0);
  render();
}

document.getElementById('tabbar').addEventListener('click', e => {
  const b = e.target.closest('button[data-tab]');
  if (b) go(b.dataset.tab);
});
document.getElementById('micBtn').addEventListener('click', () => openAssistant('', { listen: true }));
document.getElementById('settingsBtn').addEventListener('click', openSettings);
document.getElementById('dumpBtn').addEventListener('click', openBrainDump);

// Re-render after any data change (soft: no replayed animations)
let pending = false;
onChange(() => {
  if (pending) return; pending = true;
  requestAnimationFrame(() => { pending = false; render(true); });
});

// Refresh the Today screen every minute so countdowns stay current
setInterval(() => { if (tab === 'today' && !document.querySelector('.sheet')) render(true); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { rollGoals(); render(true); } });

rollGoals();
render();
startReminders();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
