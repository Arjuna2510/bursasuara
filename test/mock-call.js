// Mock Conversation Relay client — tests the live server end to end
// without Twilio, a phone, or any account.
//
// Usage:
//   1. Start the server:  npm start          (or: PORT=3000 node src/server.js)
//   2. In another shell:  npm test
//
// The test opens a WebSocket to /relay, sends a fake `setup` and three
// `prompt` turns (price, gas, floor), collects the `text` tokens the
// server streams back, and asserts each reply contains the expected data.
// Exit 0 = all turns answered correctly.

const { spawn } = require('child_process');
const http = require('http');

const PORT = process.env.PORT || 3000;
const BASE = `http://localhost:${PORT}`;

const TURNS = [
  { prompt: 'What is the price of BNB?', mustContain: ['BNB'] },
  { prompt: 'What is the BSC gas price?', mustContain: ['gwei'] },
  { prompt: 'What is the floor of Niche Society?', mustContain: ['Niche Society', 'B N B'] },
];

function waitForServer(timeoutMs = 15000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      http.get(`${BASE}/health`, (res) => {
        if (res.statusCode === 200) return resolve();
        retry();
      }).on('error', retry);
    };
    const retry = () => {
      if (Date.now() - started > timeoutMs) return reject(new Error('server did not start'));
      setTimeout(tick, 300);
    };
    tick();
  });
}

async function runTurn(ws, turn, i) {
  return new Promise((resolve, reject) => {
    let text = '';
    const onMessage = (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'text') {
        text += msg.token;
        if (msg.last) {
          ws.off('message', onMessage);
          resolve(text);
        }
      }
    };
    ws.on('message', onMessage);
    ws.send(JSON.stringify({ type: 'prompt', voicePrompt: turn.prompt }));
    setTimeout(() => reject(new Error(`turn ${i} timed out`)), 20000);
  });
}

async function main() {
  // Start the server as a child process (unless one is already running).
  let child = null;
  try {
    await waitForServer(1500);
    console.log('[test] server already running');
  } catch {
    console.log('[test] starting server...');
    child = spawn('node', ['src/server.js'], {
      cwd: __dirname + '/..',
      env: { ...process.env, PORT: String(PORT) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (d) => process.stdout.write(`[server] ${d}`));
    child.stderr.on('data', (d) => process.stdout.write(`[server:err] ${d}`));
    await waitForServer();
  }

  const { WebSocket } = require('ws');
  const ws = new WebSocket(`ws://localhost:${PORT}/relay`);
  await new Promise((resolve, reject) => {
    ws.on('open', resolve);
    ws.on('error', reject);
  });
  ws.send(JSON.stringify({ type: 'setup', callSid: 'MOCK-CALL-1', from: '+10000000000', to: '+10000000001' }));

  let failed = 0;
  for (let i = 0; i < TURNS.length; i++) {
    const turn = TURNS[i];
    try {
      const reply = await runTurn(ws, turn, i);
      const missing = turn.mustContain.filter((s) => !reply.includes(s));
      if (missing.length) {
        console.log(`TURN ${i + 1} FAIL: "${turn.prompt}" -> "${reply}" (missing: ${missing.join(', ')})`);
        failed++;
      } else {
        console.log(`TURN ${i + 1} PASS: "${turn.prompt}" -> "${reply}"`);
      }
    } catch (err) {
      console.log(`TURN ${i + 1} FAIL: ${err.message}`);
      failed++;
    }
  }
  // Check the TwiML endpoint BEFORE shutting the server down.
  const twiml = await new Promise((resolve) => {
    http.request({ method: 'POST', host: 'localhost', port: PORT, path: '/voice' }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => resolve(body));
    }).on('error', (e) => resolve(`ERROR: ${e.message}`)).end();
  });
  if (twiml.includes('<ConversationRelay')) {
    console.log('TWIML PASS: /voice returns a ConversationRelay verb');
  } else {
    console.log(`TWIML FAIL: /voice did not return ConversationRelay: ${twiml}`);
    failed++;
  }

  ws.close();
  if (child) child.kill();

  console.log(failed === 0 ? 'ALL MOCK-CALL TESTS PASSED' : `${failed} TEST(S) FAILED`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('[test] fatal:', err.message);
  process.exit(1);
});
