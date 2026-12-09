// BursaSuara brain — decides what the agent says on each caller turn.
//
// Two modes:
//   1. Mock (default, no key needed): a small rule-based responder that
//      routes price / gas / floor questions to the tools in tools.js.
//   2. LLM (when LLM_API_KEY is set): an OpenAI-compatible chat call with
//      the same tools. The model picks the tool; the tool result is spoken.
//
// The mock keeps the demo fully working offline and is also the fallback
// if the LLM call fails mid-call.

const tools = require('./tools');

const HELP =
  'I am BursaSuara, your crypto voice hotline. Ask me for a token price, for example, what is the price of B N B? Ask for B S C gas. Or ask for an N F T floor price, for example, what is the floor of Niche Society?';

function detectIntent(text) {
  const t = text.toLowerCase().replace(/[?.!,]+$/, '').trim();
  if (/\b(hi|hello|hey)\b/.test(t) && t.length < 30) return { type: 'greet' };
  if (/gas/.test(t)) return { type: 'gas' };
  if (/floor/.test(t)) {
    const m = t.match(/floor(?: of| for)?(?: the)?\s+([a-z ]+?)(?:\s+(?:nft|collection))?\s*$/);
    return { type: 'floor', name: m ? m[1].trim() : '' };
  }
  if (/price/.test(t)) {
    const m = t.match(/price of(?: the)?\s+([a-z0-9 ]+?)\s*$/)
      || t.match(/\b(bnb|btc|eth|usdt|busd|1up|bao)\b/);
    return { type: 'price', symbol: m ? m[1].trim() : 'BNB' };
  }
  if (/\b(help|what can you do)\b/.test(t)) return { type: 'help' };
  if (/\b(bye|goodbye|thank)/.test(t)) return { type: 'bye' };
  return { type: 'unknown' };
}

async function answerMock(transcript) {
  const intent = detectIntent(transcript);
  switch (intent.type) {
    case 'greet':
      return `Hello! ${HELP}`;
    case 'help':
      return HELP;
    case 'gas': {
      const r = await tools.getBscGas();
      return r.text;
    }
    case 'price': {
      const r = await tools.getTokenPrice(intent.symbol);
      return r.text;
    }
    case 'floor': {
      if (!intent.name) return 'Which collection? I can check Niche Society, HelloAgents, or Nullsector.';
      const r = await tools.getNftFloor(intent.name);
      return r.text;
    }
    case 'bye':
      return 'Thanks for calling BursaSuara. Goodbye!';
    default:
      return `Sorry, I did not catch that. ${HELP}`;
  }
}

async function answerLlm(transcript) {
  const baseUrl = (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const model = process.env.LLM_MODEL || 'gpt-4o-mini';
  const system = [
    'You are BursaSuara, a crypto voice hotline agent on a phone call.',
    'Keep answers to one or two short spoken sentences. Spell out symbols letter by letter when needed.',
    'You have tools: getTokenPrice(symbol), getBscGas(), getNftFloor(collectionName).',
    'Reply with exactly one JSON object: {"tool": "<name>", "args": {...}} or {"say": "<text>"} — no other text.',
  ].join(' ');
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.LLM_API_KEY}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: transcript },
      ],
      temperature: 0.3,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
  const data = await res.json();
  let parsed;
  try {
    parsed = JSON.parse(data.choices[0].message.content);
  } catch {
    return data.choices[0].message.content;
  }
  if (parsed.say) return parsed.say;
  if (parsed.tool === 'getTokenPrice') return (await tools.getTokenPrice(parsed.args.symbol || 'BNB')).text;
  if (parsed.tool === 'getBscGas') return (await tools.getBscGas()).text;
  if (parsed.tool === 'getNftFloor') return (await tools.getNftFloor(parsed.args.collectionName || '')).text;
  return HELP;
}

// Main entry: LLM when a key is configured, mock otherwise (or on LLM error).
async function answer(transcript) {
  if (process.env.LLM_API_KEY) {
    try {
      return await answerLlm(transcript);
    } catch (err) {
      console.error('[brain] LLM failed, falling back to mock:', err.message);
    }
  }
  return answerMock(transcript);
}

module.exports = { answer, answerMock, detectIntent };
