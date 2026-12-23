// Fixed application logic. Only ai() calls the model.
const fs = require('fs');
const kb = require('./knowledge');
const { send, store } = require('./notify');
const PROMPT = fs.readFileSync(__dirname + '/system-prompt.txt', 'utf8').trim();

const OPENING = 'Hi, I am Ask UNO, the chatbot of UNO Solution. I can help with our services, packages and a free audit. First, may I have your name?';
const NEED = 'I need your name, phone number and email so that our team can reply to you. We use them only for that.\n\nIf you prefer, you can call us on +91 7001503909, Monday to Friday, 10 am to 6 pm.';
const MENU = ['See our packages', 'Get a free audit', 'Ask about a service', 'Talk to a person'];
const SERVICES = ['Website', 'Social media', 'Google and SEO', 'App or ERP', 'Design', 'Not sure'];
const FIELDS = [
  ['business', /business called/i, []],
  ['service', /need help with|which service/i, SERVICES],
  ['link', /send (the|your).*link|send your website/i, []],
  ['whatsapp', /reply to you on WhatsApp/i, ['Yes', 'No']],
  ['time', /like to start\?/i, ['This month', 'Next month', 'Just looking']]
];

const valid = {
  name: v => /\p{L}/u.test(v) && v.length <= 60 && !/[?@]/.test(v) && !/^(skip|no|none|later)$/i.test(v),
  phone: v => /^(\d{10}|\+[1-9]\d{7,14})$/.test(v.replace(/[\s()-]/g, '')),
  email: v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)
};
const ASK = { phone: 'May I have your phone number?', email: 'May I have your email address?' };

const create = () => ({ step: 'name', lead: {}, history: [], pending: null, question: '', initial: {}, final: {}, count: 0, seen: Date.now() });

function summary(s) {
  const l = s.lead, v = k => l[k] || 'not given';
  return `New enquiry from the website chatbot:\n${l.name}, ${l.phone}, ${l.email}, ${v('business')}, needs ${v('service')}, link ${v('link')}, WhatsApp allowed ${v('whatsapp')}, wants to start ${v('time')}. Last question asked: ${s.question || 'none'}.`;
}

async function finish(s) {
  if (s.done) return { reply: 'Your details have already been sent to our team.', buttons: [] };
  const text = summary(s);
  if (!s.stored) { store({ at: new Date().toISOString(), text }); s.stored = true; }
  if (!await send(s.final, text))
    return { reply: 'I could not send your details just now. Please try again, or call us on +91 7001503909, Monday to Friday, 10 am to 6 pm.', buttons: ['End chat'] };
  s.done = true;
  return { reply: `Thank you, ${s.lead.name}. I have sent your details to our team. You will hear from us within one business day.`, buttons: [] };
}

async function ai(s, message) {
  const last = s.history.at(-2)?.content || '';
  const known = FIELDS.map(([k]) => `${k}: ${s.lead[k] || 'unknown'}`).join('; ');
  const content = `<knowledge_base>\n${kb.retrieve(`${message} ${message.length < 25 ? last : ''}`) || 'Nothing relevant found.'}\n</knowledge_base>\n<collected>name: ${s.lead.name}; ${known}</collected>\n<customer_message>${message.replace(/</g, '&lt;')}</customer_message>`;
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST', signal: AbortSignal.timeout(30000),
    headers: {
      'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY}`,
      'content-type': 'application/json',
      'X-Title': 'Ask UNO'
    },
    body: JSON.stringify({ model: process.env.MODEL || 'anthropic/claude-haiku-5.5', max_tokens: 300,
      messages: [{ role: 'system', content: PROMPT }, ...s.history.slice(-6), { role: 'user', content }] })
  });
  if (!r.ok) throw new Error(`Model API ${r.status}`);
  const answer = (await r.json()).choices?.[0]?.message?.content;
  const reply = (Array.isArray(answer) ? answer.map(b => b.text || '').join('') : answer || '').trim();
  if (!reply) throw new Error('Empty reply');
  return reply;
}

async function handle(s, message) {
  s.seen = Date.now();
  if (s.step !== 'chat') {
    const k = s.step, ok = valid[k](message);
    if (!ok) return { reply: NEED, buttons: [] };
    s.lead[k] = k === 'phone' ? message.replace(/[\s()-]/g, '') : message;
    s.step = k === 'name' ? 'phone' : k === 'phone' ? 'email' : 'chat';
    if (s.step !== 'chat') return { reply: ASK[s.step], buttons: [] };
    const contact = `New chatbot contact: ${s.lead.name}, ${s.lead.phone}, ${s.lead.email}`;
    store({ at: new Date().toISOString(), text: contact });
    send(s.initial, contact);
    return { reply: `Thank you, ${s.lead.name}. How can I help you today?`, buttons: MENU };
  }
  if (message === 'End chat') return finish(s);
  if (++s.count > 30) return { reply: 'Please call us on +91 7001503909, Monday to Friday, 10 am to 6 pm.', buttons: ['End chat'] };

  const pending = s.pending;
  let reply;
  if (message === 'See our packages') reply = kb.answer('What do you charge?');
  else if (message === 'Get a free audit') reply = `${kb.answer('What is the free audit?')} Please send your website, Facebook, Instagram or Google Maps link.`;
  else if (message === 'Ask about a service') reply = 'Which service would you like to know about?';
  else if (message === 'Talk to a person') { s.question = message; reply = kb.answer('I want to talk to someone.'); }
  else reply = await ai(s, message);

  // Record answers only after a successful reply
  if (!MENU.includes(message)) {
    if (pending && !message.includes('?')) s.lead[pending] = /^skip$/i.test(message) ? 'skipped' : message;
    if (message.includes('?') || !pending) s.question = message;
  }
  s.history.push({ role: 'user', content: message }, { role: 'assistant', content: reply });
  const next = FIELDS.find(([k, re]) => !s.lead[k] && re.test(reply));
  s.pending = next?.[0] || null;
  if (/sent your details/i.test(reply) || FIELDS.every(([k]) => s.lead[k])) return finish(s);
  return { reply, buttons: [...(next ? [...next[2], 'Skip'] : []), 'Talk to a person', 'End chat'] };
}

module.exports = { OPENING, create, handle, finish };
