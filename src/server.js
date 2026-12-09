// BursaSuara server — Twilio Conversation Relay voice AI agent.
//
// Endpoints:
//   GET  /health          -> { ok: true } (liveness)
//   POST /voice           -> TwiML that connects the call to Conversation Relay
//   WS   /relay           -> Conversation Relay events (setup / prompt / interrupt / ...)
//   POST /call-test       -> local mock call: { prompt } -> { reply } (no Twilio needed)
//
// Conversation Relay protocol (Twilio): the client sends JSON events
// {type:"setup"|"prompt"|"interrupt"|"dtmf"|"error"|"call_ended"} and the
// server answers with {type:"text", token, last} chunks that Twilio speaks.

const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const { answer } = require('./brain');

const PORT = process.env.PORT || 3000;
const PUBLIC_WS_URL = process.env.PUBLIC_WS_URL || `ws://localhost:${PORT}/relay`;

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.get('/health', (_req, res) => res.json({ ok: true, service: 'bursasuara' }));

// Twilio hits this when the call starts. It connects the caller to our relay.
app.post('/voice', (_req, res) => {
  const greeting =
    'Hello, this is BursaSuara, your crypto voice hotline. Ask me for a token price, B S C gas, or an N F T floor price.';
  const twiml =
    `<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n  <Connect>\n    <ConversationRelay url="${PUBLIC_WS_URL}" welcomeGreeting="${greeting}" />\n  </Connect>\n</Response>`;
  res.type('text/xml').send(twiml);
});

// Local mock call — same brain, no Twilio, no phone.
app.post('/call-test', async (req, res) => {
  const prompt = String(req.body.prompt || '').trim();
  if (!prompt) return res.status(400).json({ error: 'prompt is required' });
  const reply = await answer(prompt);
  res.json({ prompt, reply });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/relay' });

wss.on('connection', (ws) => {
  console.log('[relay] client connected');
  let speaking = false;
  let cancelled = false;

  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    switch (msg.type) {
      case 'setup':
        console.log(`[relay] setup callSid=${msg.callSid || '?'} from=${msg.from || '?'} to=${msg.to || '?'}`);
        break;
      case 'prompt': {
        const transcript = msg.voicePrompt || msg.prompt || '';
        console.log(`[relay] prompt: ${transcript}`);
        cancelled = false;
        speaking = true;
        const reply = await answer(transcript);
        if (cancelled || ws.readyState !== ws.OPEN) break;
        // Stream the reply as text tokens so Twilio speaks it.
        const tokens = reply.match(/.{1,60}(\s|$)/g) || [reply];
        tokens.forEach((token, i) => {
          if (cancelled) return;
          ws.send(JSON.stringify({ type: 'text', token, last: i === tokens.length - 1 }));
        });
        speaking = false;
        break;
      }
      case 'interrupt':
        console.log('[relay] interrupt — caller spoke over the agent');
        cancelled = true;
        speaking = false;
        break;
      case 'dtmf':
        console.log(`[relay] dtmf: ${msg.digit}`);
        break;
      case 'error':
        console.error('[relay] error:', JSON.stringify(msg));
        break;
      case 'call_ended':
        console.log('[relay] call ended');
        break;
      default:
        console.log(`[relay] unknown event: ${msg.type}`);
    }
  });

  ws.on('close', () => console.log('[relay] client disconnected'));
  ws.on('error', (err) => console.error('[relay] ws error:', err.message));
});

server.listen(PORT, () => {
  console.log(`[bursasuara] listening on http://localhost:${PORT}`);
  console.log(`[bursasuara] TwiML endpoint: POST http://localhost:${PORT}/voice`);
  console.log(`[bursasuara] relay endpoint: ${PUBLIC_WS_URL}`);
  console.log(`[bursasuara] brain: ${process.env.LLM_API_KEY ? 'LLM' : 'mock (no LLM_API_KEY set)'}`);
});
