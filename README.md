# Ask UNO

Website chatbot for UNO Solution. Uses OpenRouter for the model call.

## Run
1. Install Node 20.6 or later.
2. `npm install`, then copy `.env.example` to `.env` and fill it in.
   - `OPENROUTER_API_KEY`: your OpenRouter API key.
   - `MODEL`: OpenRouter model ID (default `anthropic/claude-haiku-5.5`).
   - `DATA_KEY`: generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
3. `npm start`, then open http://localhost:3000

## Before going live
- **WhatsApp:** use Meta's WhatsApp Cloud API. The sending number must be different from +91 7001503909, which receives the leads. Create an approved template with one body variable, for example "New website lead: {{1}}".
- **Hosting:** use an always-on Node server behind HTTPS. Add per-IP rate limiting at the proxy.
- **Privacy:** leads are saved encrypted in `data/leads.enc`. Keep `.env` private and back up `DATA_KEY`.
- Sessions are held in memory, so a restart ends open chats.

## Files
`bot.js` chat flow, `knowledge.js` retrieval, `notify.js` email, WhatsApp and storage, `server.js` web server, `system-prompt.txt` protected prompt, `data/knowledge.txt` knowledge base.

## How tokens are kept low
Name, phone, email and menu buttons use no model calls. Each model call carries the prompt, up to 5 matching knowledge entries and the last 3 exchanges. Phone and email are never sent to the model.
