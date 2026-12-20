// Visual countdown timer: a disc that shrinks as time passes.
import { h, icon, openSheet, toast, celebrate } from './ui.js';
import { recordCompletion, save } from './store.js';

let running = null; // { end, total, label }
let tickHandle = null;

export function openTimer(label = '') {
  openSheet(api => {
    if (!running) {
      let custom = 20;
      return [
        h('div.sheet-head', h('h2', 'Focus timer'), h('button.icon-btn', { onclick: api.close, 'aria-label': 'Close' }, icon('x'))),
        h('p.muted', 'Pick how long. Watching the circle shrink makes time easier to feel.'),
        h('div.chips', { style: { justifyContent: 'center', margin: '16px 0' } },
          [5, 10, 15, 25, 45, 60].map(m => h('button.chip', { style: { height: '48px', padding: '0 20px', fontSize: '17px' }, onclick: () => { start(m, label); api.rebuild(); } }, `${m} min`))),
        h('div.field-row', { style: { alignItems: 'flex-end' } },
          h('div.field', h('label', 'Or minutes'), h('input', { type: 'number', inputMode: 'numeric', value: custom, oninput: e => custom = +e.target.value })),
          h('div.field', h('button.btn.block', { onclick: () => { if (custom > 0) { start(custom, label); api.rebuild(); } } }, 'Start'))),
      ];
    }
    const disc = timerDisc();
    const stop = () => { running = null; clearInterval(tickHandle); api.rebuild(); };
    const loop = setInterval(() => { if (!document.body.contains(disc.root)) return clearInterval(loop); disc.update(); if (!running) { clearInterval(loop); api.rebuild(); } }, 500);
    return [
      h('div.sheet-head', h('h2', running.label || 'Focus time'), h('button.icon-btn', { onclick: api.close, 'aria-label': 'Close' }, icon('x'))),
      h('div.timer-wrap', disc.root),
      h('p.hint', 'You can close this. The timer keeps going and lets you know when it is done.'),
      h('div.sheet-actions', h('button.btn.secondary', { onclick: () => { running.end += 5 * 60000; running.total += 5 * 60000; disc.update(); } }, '+5 min'), h('button.btn.danger', { onclick: stop }, 'Stop')),
    ];
  });
}

function start(mins, label) {
  running = { end: Date.now() + mins * 60000, total: mins * 60000, label };
  clearInterval(tickHandle);
  tickHandle = setInterval(() => {
    if (running && Date.now() >= running.end) {
      clearInterval(tickHandle);
      const l = running.label; running = null;
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      recordCompletion(); save(); celebrate();
      toast(`⏰ Time’s up${l ? `: ${l}` : ''}. Nice focus!`, { sticky: true, action: 'OK' });
    }
  }, 1000);
}

function timerDisc() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 240 240');
  const bg = document.createElementNS(ns, 'circle'); bg.setAttribute('cx', 120); bg.setAttribute('cy', 120); bg.setAttribute('r', 110); bg.setAttribute('fill', '#EADFCC');
  // A pie wedge drawn as a thick stroke
  const r = 55, len = 2 * Math.PI * r;
  const wedge = document.createElementNS(ns, 'circle');
  wedge.setAttribute('cx', 120); wedge.setAttribute('cy', 120); wedge.setAttribute('r', r);
  wedge.setAttribute('fill', 'none'); wedge.setAttribute('stroke', '#C08552'); wedge.setAttribute('stroke-width', 110);
  wedge.setAttribute('stroke-dasharray', len);
  wedge.style.transition = 'stroke-dashoffset .5s linear';
  svg.append(bg, wedge);
  const left = h('div.left');
  const root = h('div.timer-disc', svg, left);
  const update = () => {
    if (!running) return;
    const ms = Math.max(0, running.end - Date.now());
    wedge.setAttribute('stroke-dashoffset', String(len * (1 - ms / running.total)));
    const s = Math.ceil(ms / 1000);
    left.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  update();
  return { root, update };
}
