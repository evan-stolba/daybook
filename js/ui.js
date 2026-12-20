import { helperOn } from './store.js';

/** Tiny element builder: h('div.card', {onclick}, child, 'text') */
export function h(tag, props, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { children.unshift(props); props = null; }
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'class') el.className += ' ' + v;
      else if (k === 'html') el.innerHTML = v; // only used with static strings
      else if (k in el && k !== 'list') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4Z"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  note: '<path d="M5 4h14v12l-4 4H5V4Z"/><path d="M15 20v-4h4"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2ZM10 20a2 2 0 0 0 4 0"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  repeat: '<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  send: '<path d="M4 12 20 4l-6 16-3-7-7-1Z"/>',
  car: '<path d="M5 16V11l2-5h10l2 5v5M5 16h14M5 16v2M19 16v2"/><circle cx="8" cy="13" r="1"/><circle cx="16" cy="13" r="1"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
};
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.innerHTML = ICONS[name] || '';
  return s;
}

// ---------- Bottom sheets ----------
const stack = [];
export function openSheet(build, { onClose } = {}) {
  const root = document.getElementById('sheetRoot');
  const backdrop = h('div.sheet-backdrop');
  const sheet = h('div.sheet', { role: 'dialog' }, h('div.grab'));
  const api = {
    close() {
      backdrop.remove(); sheet.remove();
      const i = stack.indexOf(api); if (i >= 0) stack.splice(i, 1);
      onClose && onClose();
    },
    sheet,
    rebuild() { sheet.replaceChildren(h('div.grab')); append(sheet, build(api)); },
  };
  backdrop.addEventListener('click', api.close);
  root.append(backdrop, sheet);
  api.rebuild();
  stack.push(api);
  // swipe down to close from the grab handle area
  let startY = null;
  sheet.addEventListener('touchstart', e => { if (sheet.scrollTop <= 0) startY = e.touches[0].clientY; }, { passive: true });
  sheet.addEventListener('touchend', e => { if (startY != null && e.changedTouches[0].clientY - startY > 110) api.close(); startY = null; });
  return api;
}
export function closeAllSheets() { [...stack].forEach(s => s.close()); }

export function field(label, input) { return h('div.field', h('label', label), input); }

export function toggle(checked, onchange) {
  const input = h('input', { type: 'checkbox', checked, onchange: e => onchange(e.target.checked) });
  return h('label.switch', input, h('span'));
}

/** Simple confirm sheet (no browser dialogs). */
export function confirmSheet(message, okLabel, onOk) {
  openSheet(api => [
    h('h2', message),
    h('div.sheet-actions',
      h('button.btn.secondary', { onclick: api.close }, 'Cancel'),
      h('button.btn', { onclick: () => { api.close(); onOk(); } }, okLabel)),
  ]);
}

/** Simple text prompt sheet. */
export function promptSheet(title, value, onSave, { placeholder = '', multiline = false, okLabel = 'Save' } = {}) {
  openSheet(api => {
    const input = multiline
      ? h('textarea', { value: value || '', placeholder })
      : h('input', { value: value || '', placeholder, enterKeyHint: 'done', onkeydown: e => { if (e.key === 'Enter') save(); } });
    const save = () => { const v = input.value.trim(); if (v) { onSave(v); } api.close(); };
    setTimeout(() => input.focus(), 250);
    return [h('h2', title), h('div.field', input), h('div.sheet-actions',
      h('button.btn.secondary', { onclick: api.close }, 'Cancel'), h('button.btn', { onclick: save }, okLabel))];
  });
}

// ---------- Toasts ----------
export function toast(msg, { action, onAction, duration = 3500, sticky = false } = {}) {
  const root = document.getElementById('toastRoot');
  const el = h('div.toast', h('div.grow', msg));
  const close = () => el.remove();
  if (action) el.append(h('button.btn', { onclick: () => { close(); onAction && onAction(); } }, action));
  root.append(el);
  if (!sticky) setTimeout(close, duration);
  return close;
}

// ---------- Scroll-driven animation ----------
// Elements with .reveal slide in, and any ring/bar inside fills up, as you scroll to them.
let observer;
export function observeReveals(container, { instant = false } = {}) {
  if (instant) {
    // Re-render after a change: show what's on screen right away, no replayed animation.
    container.classList.add('instant');
    container.querySelectorAll('.reveal').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.top < innerHeight && r.bottom > 0) { el.classList.add('in'); fillIn(el); }
    });
    requestAnimationFrame(() => requestAnimationFrame(() => container.classList.remove('instant')));
  }
  if (!observer) {
    observer = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          fillIn(e.target);
        } else if (e.boundingClientRect.top > 0) {
          // scrolled back above: reset so it animates again next time
          e.target.classList.remove('in');
          emptyOut(e.target);
        }
      }
    }, { threshold: 0.25 });
  }
  container.querySelectorAll('.reveal').forEach(el => observer.observe(el));
}
function fillIn(el) {
  el.querySelectorAll('[data-pct]').forEach(n => {
    const p = Math.max(0, Math.min(100, +n.dataset.pct));
    if (n.tagName === 'circle') n.style.strokeDashoffset = String(n.dataset.len * (1 - p / 100));
    else n.style.width = p + '%';
  });
}
function emptyOut(el) {
  el.querySelectorAll('[data-pct]').forEach(n => {
    if (n.tagName === 'circle') n.style.strokeDashoffset = n.dataset.len;
    else n.style.width = '0%';
  });
}

export function ringSVG(pct, timePct = null) {
  const r = 34, len = 2 * Math.PI * r;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 78 78');
  const mk = (cls, extra = {}) => {
    const c = document.createElementNS(ns, 'circle');
    c.setAttribute('cx', 39); c.setAttribute('cy', 39); c.setAttribute('r', r); c.setAttribute('class', cls);
    Object.entries(extra).forEach(([k, v]) => c.setAttribute(k, v));
    return c;
  };
  svg.append(mk('track'));
  const fill = mk('fill', { 'stroke-dasharray': len, 'stroke-dashoffset': len });
  fill.dataset.pct = pct; fill.dataset.len = len;
  svg.append(fill);
  if (timePct != null) {
    const t = mk('fill time', { 'stroke-dasharray': len, 'stroke-dashoffset': len });
    t.dataset.pct = timePct; t.dataset.len = len;
    svg.append(t);
  }
  return svg;
}

export function bar(pct, cls = '') {
  const i = h('i'); i.dataset.pct = pct;
  return h('div.bar' + (cls ? '.' + cls : ''), i);
}

// ---------- Celebrations ----------
export function celebrate() {
  if (!helperOn('celebrations')) return;
  if (navigator.vibrate) navigator.vibrate(30);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = document.getElementById('confetti');
  const ctx = cv.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.scale(dpr, dpr);
  const colors = ['#C08552', '#6B4A33', '#7F9468', '#E8CDB0', '#B8664F'];
  const parts = Array.from({ length: 70 }, () => ({
    x: innerWidth / 2, y: innerHeight * 0.55,
    vx: (Math.random() - 0.5) * 11, vy: -Math.random() * 13 - 4,
    r: Math.random() * 5 + 3, c: colors[Math.floor(Math.random() * colors.length)],
    rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
  }));
  let frames = 0;
  (function tick() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    parts.forEach(p => {
      p.vy += 0.4; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c;
      ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore();
    });
    if (++frames < 90) requestAnimationFrame(tick); else ctx.clearRect(0, 0, innerWidth, innerHeight);
  })();
}

export function checkButton(on, onclick, label = 'Mark done') {
  return h('button.check' + (on ? '.on' : ''), { onclick: e => { e.stopPropagation(); onclick(); }, 'aria-label': label, 'aria-pressed': String(on) }, icon('check'));
}

/** Append children, flattening arrays and skipping empty values. */
export function append(parent, ...children) {
  for (const c of children.flat(Infinity)) if (c != null && c !== false) parent.append(c);
}
