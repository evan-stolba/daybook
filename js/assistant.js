// Voice-to-calendar assistant: talk or type, it asks follow-ups for anything missing.
import { state, save, uid, friendlyDate, fmtTime, ymd, addDays } from './store.js';
import { h, icon, openSheet, toast, celebrate } from './ui.js';
import { parseCommand, parseAnswer } from './parse.js';
import { addEvent, openEventForm } from './events.js';
import { describeRecur } from './recur.js';
import { aiAvailable, assistantTurn } from './ai.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

export function openAssistant(prefill = '', { listen = false } = {}) {
  const convo = { msgs: [], draft: null, awaiting: null, history: [], spoke: false, busy: false };
  let recog = null;
  let listening = false;
  let voiceBlocked = false;
  let toggleListenRef = null;

  openSheet(api => {
    const chat = h('div.chat');
    const input = h('input', { placeholder: 'Type or tap the mic…', enterKeyHint: 'send', 'aria-label': 'Message', onkeydown: e => { if (e.key === 'Enter') send(); } });
    const micBtn = h('button.talk-mic', { 'aria-label': 'Talk', onclick: () => toggleListen() }, icon('mic'));
    const sendBtn = h('button.talk-mic', { 'aria-label': 'Send', style: { background: 'var(--caramel)', display: 'none' }, onclick: () => send() }, icon('send'));
    input.addEventListener('input', () => { sendBtn.style.display = input.value.trim() ? 'grid' : 'none'; micBtn.style.display = input.value.trim() ? 'none' : 'grid'; });

    const render = () => {
      chat.replaceChildren(...convo.msgs.map(m => m.node || h('div.bubble.' + m.who, m.text, m.chips ? h('div.chips', m.chips) : null)));
      requestAnimationFrame(() => { api.sheet.scrollTop = api.sheet.scrollHeight; });
    };
    const bot = (text, chips) => {
      convo.msgs.push({ who: 'bot', text, chips });
      render();
    };
    const me = text => { convo.msgs.push({ who: 'me', text }); render(); };

    function send(text = input.value) {
      text = text.trim();
      if (!text || convo.busy) return;
      input.value = ''; input.dispatchEvent(new Event('input'));
      me(text);
      handle(text);
    }

    async function handle(text) {
      if (aiAvailable()) {
        convo.busy = true;
        const thinking = { who: 'bot', text: '…' }; convo.msgs.push(thinking); render();
        try {
          convo.history.push({ role: 'user', content: text });
          const r = await assistantTurn(convo.history);
          convo.msgs = convo.msgs.filter(m => m !== thinking);
          if (r) {
            convo.history.push({ role: 'assistant', content: JSON.stringify(r) });
            convo.busy = false;
            return applyAI(r);
          }
        } catch (e) { console.warn('AI failed, using built-in', e); convo.msgs = convo.msgs.filter(m => m !== thinking); }
        convo.busy = false;
      }
      handleLocal(text);
    }

    function applyAI(r) {
      if (r.action === 'ask' || r.action === 'none') return bot(r.reply);
      if (r.action === 'grocery') return addList('grocery', r.items.length ? r.items : [r.title]);
      if (r.action === 'bucket') return addList('bucket', [r.title]);
      if (r.action === 'dont_forget') return addList('dontForget', [r.title]);
      if (r.action === 'event') {
        convo.draft = {
          title: r.title, date: r.date, endDate: r.end_date || null, time: r.time || null, duration: r.duration_minutes || null,
          recur: r.repeat && r.repeat !== 'none' ? {
            freq: r.repeat, interval: r.repeat_interval > 1 ? r.repeat_interval : 1,
            ...(r.repeat === 'weekly' && r.repeat_days?.length ? { days: r.repeat_days } : {}),
            ...(r.repeat_until ? { until: r.repeat_until } : {}),
          } : null,
          timeAnswered: true,
        };
        return confirmDraft(r.reply);
      }
      bot(r.reply);
    }

    function handleLocal(text) {
      // Answering a follow-up question?
      if (convo.awaiting && convo.draft) {
        const f = convo.awaiting;
        const v = parseAnswer(f, text);
        if (f === 'title') convo.draft.title = v || text;
        else if (f === 'date' && v) convo.draft.date = v;
        else if (f === 'time' && v) {
          convo.draft.timeAnswered = true;
          if (v !== 'allday') { convo.draft.time = v.time; if (v.duration) convo.draft.duration = v.duration; }
        } else if (f === 'kind') return chooseKind(text);
        else {
          // Didn't understand the answer; maybe it's a whole new request.
          const fresh = parseCommand(text);
          if (fresh.intent === 'event' && (fresh.date || fresh.time)) { mergeDraft(fresh); }
          else return bot(f === 'date' ? 'Sorry, which day? You can say “Friday” or “March 3rd”.' : 'Sorry, what time? Like “3pm”, or say “all day”.');
        }
        convo.awaiting = null;
        return nextStep();
      }

      const r = parseCommand(text);
      if (r.intent === 'grocery') return addList('grocery', r.items);
      if (r.intent === 'bucket') return addList('bucket', [r.title]);
      if (r.intent === 'dontForget') return addList('dontForget', [r.title]);
      if (r.intent === 'unknown') {
        convo.draft = { title: r.title || text };
        convo.awaiting = 'kind';
        return bot(`Where should “${convo.draft.title}” go?`, [
          h('button.chip', { onclick: () => { me('Calendar'); chooseKind('calendar'); } }, '📅 Calendar'),
          h('button.chip', { onclick: () => { me('Bucket list'); chooseKind('bucket'); } }, '🪣 Bucket list'),
          h('button.chip', { onclick: () => { me("Don't forget"); chooseKind('dont'); } }, "📌 Don't forget"),
          h('button.chip', { onclick: () => { me('Groceries'); chooseKind('grocery'); } }, '🛒 Groceries'),
        ]);
      }
      convo.draft = null;
      mergeDraft(r);
      nextStep();
    }

    function chooseKind(text) {
      const t = text.toLowerCase(); const title = convo.draft.title;
      convo.awaiting = null;
      if (/bucket|someday/.test(t)) return addList('bucket', [title]);
      if (/forget|remember|pin/.test(t)) return addList('dontForget', [title]);
      if (/grocer|shop|store/.test(t)) return addList('grocery', [title]);
      convo.draft = { title, titleIsGeneric: false };
      nextStep();
    }

    function mergeDraft(r) {
      const d = convo.draft || {};
      convo.draft = {
        ...d,
        title: r.titleIsGeneric && d.title && !d.titleIsGeneric ? d.title : (r.title || d.title),
        titleIsGeneric: r.titleIsGeneric && !(d.title && !d.titleIsGeneric),
        date: r.date || d.date, endDate: r.endDate || d.endDate, time: r.time || d.time, duration: r.duration || d.duration,
        recur: r.recur || d.recur, timeAnswered: d.timeAnswered || !!r.time || !!r.endDate,
      };
    }

    function nextStep() {
      const d = convo.draft;
      if (!d.title || d.titleIsGeneric) {
        convo.awaiting = 'title'; d.titleIsGeneric = false;
        const what = d.title ? d.title.toLowerCase() : 'this';
        return bot(d.title ? `Sure. What should I name this ${what}?` : 'What should I call it?');
      }
      if (!d.date && d.time) {
        // "remind me to call mom at 6" means today (or tomorrow if that time already passed)
        const now = new Date(); const [hh, mm] = d.time.split(':').map(Number);
        d.date = ymd(hh * 60 + mm > now.getHours() * 60 + now.getMinutes() ? now : addDays(now, 1));
      }
      if (!d.date) { convo.awaiting = 'date'; return bot(`What day is “${d.title}”?`, quickDates()); }
      if (!d.time && !d.timeAnswered) { convo.awaiting = 'time'; return bot('What time? Or say “all day”.', [h('button.chip', { onclick: () => { me('All day'); handleLocal('all day'); } }, 'All day')]); }
      confirmDraft();
    }

    function quickDates() {
      return ['Today', 'Tomorrow'].map(l => h('button.chip', { onclick: () => { me(l); handleLocal(l.toLowerCase()); } }, l));
    }

    function confirmDraft(intro) {
      const d = convo.draft;
      if (!d.date) { convo.awaiting = 'date'; return bot(intro || `What day is “${d.title}”?`, quickDates()); }
      const when = d.endDate && d.endDate > d.date
        ? `${friendlyDate(d.date)} → ${friendlyDate(d.endDate)}${d.time ? ' · starts ' + fmtTime(d.time) : ''}`
        : `${friendlyDate(d.date)}${d.time ? ' at ' + fmtTime(d.time) : ' · all day'}`;
      const card = h('div.confirm-card',
        h('div.t', d.title),
        h('div.m', when + (d.duration && !d.endDate ? ` · ${d.duration >= 60 ? (d.duration / 60) + ' hr' : d.duration + ' min'}` : '')),
        d.recur ? h('div.m', '🔁 ' + describeRecur(d.recur, d.date)) : null,
        h('div.sheet-actions', { style: { marginTop: '12px' } },
          h('button.btn.secondary', { onclick: () => { api.close(); openEventForm(null, { ...d, time: d.time || null, duration: d.duration || 60 }); } }, 'Change'),
          h('button.btn', { onclick: () => {
            const ev = addEvent({ ...d, duration: d.duration || 60 });
            celebrate();
            convo.msgs = convo.msgs.filter(m => m.node !== card);
            convo.draft = null; convo.awaiting = null; convo.history = [];
            bot(`Done! “${ev.title}” is on your calendar. Anything else?`);
          } }, 'Add it')));
      if (intro) bot(intro);
      else bot('Here’s what I got:');
      convo.msgs.push({ node: card }); render();
    }

    function addList(key, items) {
      items = items.filter(Boolean);
      const ids = items.map(text => { const id = uid(); state[key].unshift({ id, text, done: false, created: Date.now() }); return id; });
      save();
      const name = { grocery: 'groceries', bucket: 'your bucket list', dontForget: "don't forget" }[key];
      const q = items.map(i => `“${i}”`);
      const list = q.length > 1 ? q.slice(0, -1).join(', ') + ' and ' + q.at(-1) : q[0];
      convo.draft = null; convo.awaiting = null; convo.history = [];
      bot(`Added ${list} to ${name}. Anything else?`, [h('button.chip', { onclick: () => { state[key] = state[key].filter(i => !ids.includes(i.id)); save(); toast('Undone'); } }, 'Undo')]);
    }

    function toggleListen() {
      if (!SR || voiceBlocked) {
        input.focus();
        toast('Tap the 🎤 on your keyboard to talk.');
        return;
      }
      if (listening) { recog && recog.stop(); return; }
      recog = new SR();
      recog.lang = navigator.language || 'en-US';
      recog.interimResults = true;
      recog.continuous = false;
      let finalText = '';
      recog.onresult = e => {
        const parts = [...e.results].map(r => r[0].transcript.trim()).filter(Boolean);
        // iPhone sometimes repeats the whole sentence in each result; keep the longest version.
        const last = parts.at(-1) || '';
        const joined = parts.join(' ');
        const text = parts.length > 1 && last.toLowerCase().startsWith(parts[0].toLowerCase()) ? last : joined;
        input.value = text;
        if ([...e.results].every(r => r.isFinal)) finalText = text;
      };
      recog.onend = () => {
        listening = false; micBtn.classList.remove('listening'); input.placeholder = 'Type or tap the mic…';
        if (finalText || input.value.trim()) { convo.spoke = true; send(finalText || input.value); }
      };
      recog.onerror = e => {
        listening = false; micBtn.classList.remove('listening');
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          voiceBlocked = true;
          bot('I can’t use the microphone here. Tap the text box and use the 🎤 on your keyboard instead. It works the same.');
          input.focus();
        } else if (e.error === 'no-speech') bot('I didn’t hear anything. Tap the mic and try again.');
      };
      try { speechSynthesis?.cancel(); } catch { /* ignore */ }
      try { recog.start(); listening = true; micBtn.classList.add('listening'); input.placeholder = 'Listening… tap the mic when done'; } catch { input.focus(); }
    }

    if (!convo.msgs.length) {
      convo.msgs.push({
        who: 'bot', text: 'Hi! What should I add?', chips: [
          'Meeting Wednesday at 3pm', 'Class every Wed and Fri at 3pm until June', 'Add milk and eggs to groceries', 'Get a haircut to my bucket list',
        ].map(s => h('button.chip', { onclick: () => send(s) }, s)),
      });
    }
    render();
    toggleListenRef = toggleListen;
    if (prefill) setTimeout(() => send(prefill), 300);

    return [
      h('div.sheet-head', h('h2', 'Add anything'), h('button.icon-btn', { onclick: () => { recog && recog.abort(); api.close(); }, 'aria-label': 'Close' }, icon('x'))),
      chat,
      h('div.talk-row', input, micBtn, sendBtn),
      h('p.hint', aiAvailable() ? 'Smart mode is on (AI).' : 'Say it like you would to a friend: “dentist Tuesday at 2 for an hour”.'),
    ];
  }, { onClose: () => { try { recog && recog.abort(); speechSynthesis?.cancel(); } catch { /* ignore */ } } });
  // Start listening right away, inside the same tap (iPhone requires that).
  if (listen && SR && toggleListenRef) toggleListenRef();
}
