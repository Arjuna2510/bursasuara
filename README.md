# BursaSuara — a crypto voice hotline

A Twilio Conversation Relay voice AI agent for the **Twilio Voice AI Hackathon 2027** (Track 1: The Voice AI Agent). Callers dial a phone number and ask, by voice, for live BNB Chain market data: token prices, BSC gas, and NFT floor prices. The agent answers with live data from public APIs.

## Quick start (local, no accounts needed)

```bash
npm install
npm start          # server on http://localhost:3000
npm test           # mock call: fake Conversation Relay client, 3 turns + TwiML check
```

Or try one turn over HTTP, no phone required:

```bash
curl -X POST http://localhost:3000/call-test \
  -H 'Content-Type: application/json' \
  -d '{"prompt": "What is the price of BNB?"}'
```

## How it works

- `POST /voice` returns TwiML connecting the call to Conversation Relay.
- `WS /relay` handles Twilio events (`setup` / `prompt` / `interrupt` / `dtmf` / `error` / `call_ended`) and streams `text` tokens back for text-to-speech.
- `src/brain.js` decides what to say: a rule-based responder by default, or an OpenAI-compatible LLM when `LLM_API_KEY` is set.
- `src/tools.js` fetches live data: token prices (DexScreener public API), BSC gas (public BSC RPC), NFT floors (known-collection table). When a live feed is unreachable, tools fall back to clearly-labelled demo data so the call still works.

## Going live (needs Cindy)

1. Devpost account + "Join Hackathon" on https://twilio.devpost.com/
2. Twilio trial signup (no credit card) + request the $25 promo code **before 23 Dec 2026** (no fulfillment Dec 23 – Jan 4) or after 4 Jan 2027, by 22 Jan 2027 12:00 PT at the latest — Conversation Relay is NOT available on trial accounts without it.
3. Buy a Twilio phone number with the promo credit; point its webhook at `POST https://<public-host>/voice` and set `PUBLIC_WS_URL=wss://<public-host>/relay`.
4. Optional: set `LLM_API_KEY` (+ `LLM_BASE_URL`, `LLM_MODEL`) for the live LLM brain; without it the mock brain answers.
5. Record a <3 min public YouTube demo showing a live call in the first 10–15 seconds, then submit on Devpost by **25 Jan 2027 17:00 PT (26 Jan 2027 08:00 WIB)**. Keep the number live for judges until **16 Feb 2027**.

## Files

- `src/server.js` — Express + WebSocket server (TwiML, relay handler, mock-call endpoint)
- `src/brain.js` — mock responder + optional LLM brain
- `src/tools.js` — live market data tools
- `test/mock-call.js` — mock Conversation Relay client test
- `../hidden_files/prep.md` — verified rules, concept, architecture, build plan

## License

MIT — see `LICENSE`.
