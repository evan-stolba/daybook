// Optional smarter assistant using Claude. Only used when an API key is saved in Settings.
// The key stays on this device and is sent only to Anthropic.
import { state, ymd, DAY_NAMES } from './store.js';

const MODEL = 'claude-opus-5-5';
let clientPromise = null;
let clientKey = null;

async function client() {
  const key = state.settings.apiKey;
  if (!key) return null;
  if (!clientPromise || clientKey !== key) {
    clientKey = key;
    clientPromise = import('https://esm.sh/@anthropic-ai/sdk@1.23.0').then(({ default: Anthropic }) =>
      new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true }));
  }
  return clientPromise;
}

export const aiAvailable = () => !!state.settings.apiKey;

const ASSIST_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'action', 'title', 'date', 'end_date', 'time', 'duration_minutes', 'repeat', 'repeat_days', 'repeat_interval', 'repeat_until', 'items'],
  properties: {
    reply: { type: 'string', description: 'One short, friendly sentence to say back. A question if info is missing.' },
    action: { type: 'string', enum: ['ask', 'event', 'bucket', 'dont_forget', 'grocery', 'none'] },
    title: { type: 'string', description: 'Event or item title. Empty string if unknown.' },
    date: { type: 'string', description: 'YYYY-MM-DD start date, or empty string.' },
    end_date: { type: 'string', description: 'YYYY-MM-DD last day for events lasting several days (trips), else empty string.' },
    time: { type: 'string', description: '24h HH:MM, or empty string for all-day/unknown.' },
    duration_minutes: { type: 'integer', description: '0 if not given.' },
    repeat: { type: 'string', enum: ['none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'] },
    repeat_days: { type: 'array', items: { type: 'integer' }, description: 'For weekly: 0=Sunday..6=Saturday.' },
    repeat_interval: { type: 'integer', description: '1 normally, 2 for every other.' },
    repeat_until: { type: 'string', description: 'YYYY-MM-DD last date, or empty string.' },
    items: { type: 'array', items: { type: 'string' }, description: 'Grocery items when action is grocery.' },
  },
};

function systemPrompt() {
  const now = new Date();
  return `You are the voice assistant inside a personal calendar app for someone with ADHD. Keep replies short, warm and clear.
Today is ${DAY_NAMES[now.getDay()]} ${ymd(now)}, local time ${now.toTimeString().slice(0, 5)}.
Turn what the user says into one action:
- event: something with a date (and usually a time). Supports repeating events.
- bucket: an undated to-do to do someday ("get a haircut", "find a house").
- dont_forget: a quick undated reminder item.
- grocery: items to buy; put each item in items.
- ask: you need one missing detail. Ask for ONE thing at a time, e.g. "What should I call this meeting?" or "What time?". Fill in every field you already know so far.
An event can span several days (a trip from Dec 26 to Jan 2): set date and end_date, usually all day.
For "until June" on a repeating event, use the last day before June 1.
If an event has a generic title like "meeting", ask what to name it. If an event has no time, ask once; if the user says all day, leave time empty.
When the action is complete, reply with a one-line confirmation of what will be added.`;
}

/** Run one assistant turn. history = [{role:'user'|'assistant', content:string}] */
export async function assistantTurn(history) {
  const c = await client();
  if (!c) return null;
  const res = await c.beta.messages.create({
    model: MODEL,
    max_tokens: 2000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: ASSIST_SCHEMA } },
    system: systemPrompt(),
    messages: history,
  });
  if (res.stop_reason === 'refusal') return null;
  const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
  try { return JSON.parse(text); } catch { return null; }
}

const STEPS_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['steps'],
  properties: { steps: { type: 'array', items: { type: 'string' } } },
};

/** Break a task into small, concrete steps. */
export async function breakDown(task, context = '') {
  const c = await client();
  if (!c) return null;
  const res = await c.beta.messages.create({
    model: MODEL,
    max_tokens: 2000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: STEPS_SCHEMA } },
    system: 'You help someone with ADHD get started on tasks. Break the task into 3 to 8 small, concrete, physical next steps. Each step starts with a verb, is under 10 words, and takes under 30 minutes. The first step should be tiny and easy.',
    messages: [{ role: 'user', content: `Task: ${task}${context ? `\nContext: ${context}` : ''}` }],
  });
  if (res.stop_reason === 'refusal') return null;
  const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
  try { return JSON.parse(text).steps; } catch { return null; }
}
