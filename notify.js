const nodemailer = require('nodemailer');
const fs = require('fs'), crypto = require('crypto');
const env = process.env;
const timeout = 10000;

// Encrypted append-only record of every lead (AES-256-GCM)
exports.store = record => {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', Buffer.from(env.DATA_KEY, 'hex'), iv);
  const body = Buffer.concat([c.update(JSON.stringify(record)), c.final()]);
  fs.appendFileSync(__dirname + '/data/leads.enc', Buffer.concat([iv, c.getAuthTag(), body]).toString('base64') + '\n', { mode: 0o600 });
};

async function email(text) {
  if (!env.SMTP_HOST) return false;
  const t = nodemailer.createTransport({ host: env.SMTP_HOST, port: +env.SMTP_PORT || 465, secure: (+env.SMTP_PORT || 465) === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS }, connectionTimeout: timeout, socketTimeout: timeout });
  const r = await t.sendMail({ from: env.SMTP_USER, to: 'info@unosolution.in', subject: 'Website chatbot enquiry', text });
  return r.accepted.length > 0;
}

// WhatsApp Cloud API: needs an approved template with one body variable
async function whatsapp(text) {
  if (!env.WA_TOKEN || !env.WA_PHONE_ID) return false;
  const r = await fetch(`https://graph.facebook.com/${env.WA_API_VERSION}/${env.WA_PHONE_ID}/messages`, {
    method: 'POST', signal: AbortSignal.timeout(timeout),
    headers: { Authorization: `Bearer ${env.WA_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: '917001503909', type: 'template',
      template: { name: env.WA_TEMPLATE, language: { code: env.WA_LANG || 'en' },
        components: [{ type: 'body', parameters: [{ type: 'text', text: text.replace(/\s+/g, ' ').slice(0, 900) }] }] } })
  });
  return r.ok && Boolean((await r.json()).messages?.[0]?.id);
}

// Each channel is sent once; only a failed channel is retried
exports.send = (state, text) => state.busy ||= (async () => {
  for (const [name, fn] of [['email', email], ['whatsapp', whatsapp]]) {
    if (state[name]) continue;
    try { state[name] = await fn(text); } catch (e) { console.error(name, 'failed:', e.message); }
  }
  state.busy = null;
  return Boolean(state.email || state.whatsapp);
})();
