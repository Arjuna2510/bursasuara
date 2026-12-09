// BursaSuara tools — live market data with clearly-labelled offline stubs.
//
// Every tool tries its real public upstream first and falls back to a stub
// ONLY when the network call fails, so the demo still works offline. The
// stub value is flagged in the returned text so nobody mistakes it for a
// live quote.

const BSC_RPC = 'https://bsc-dataseed1.binance.org';

// Small map of collections the hotline knows by name (floor lookups for
// anything else answer honestly that the collection is unknown).
const KNOWN_COLLECTIONS = {
  'niche society': { display: 'Niche Society', stubFloorBnb: '0.000052' },
  'helloagents': { display: 'HelloAgents', stubFloorBnb: '0.0048' },
  'nullsector': { display: 'Nullsector', stubFloorBnb: '0.0095' },
};

async function fetchJson(url, options) {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), ...options });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Canonical CoinGecko ids for the majors the hotline quotes most often.
const COINGECKO_IDS = {
  BNB: 'binancecoin',
  BTC: 'bitcoin',
  ETH: 'ethereum',
  USDT: 'tether',
  BUSD: 'binance-usd',
  SOL: 'solana',
};

const STABLES = new Set(['BUSD', 'USDT', 'USDC', 'DAI', 'FDUSD', 'TUSD']);

// Live BNB/token price. Primary source: CoinGecko public API for the
// majors (canonical price, no key). Fallback: DexScreener search, preferring
// BSC pairs quoted in a stablecoin, then most liquid.
async function getTokenPrice(symbol) {
  const sym = symbol.toUpperCase();
  if (COINGECKO_IDS[sym]) {
    try {
      const data = await fetchJson(
        `https://api.coingecko.com/api/v3/simple/price?ids=${COINGECKO_IDS[sym]}&vs_currencies=usd`
      );
      const price = data[COINGECKO_IDS[sym]]?.usd;
      if (price) {
        const priceText = price >= 1 ? Number(price).toFixed(2) : Number(price).toPrecision(4);
        return { ok: true, text: `${sym} is trading at ${priceText} U S dollars.` };
      }
    } catch (err) {
      // Fall through to DexScreener.
    }
  }
  // On BSC the wrapped coin trades as WBNB; search that so the real
  // high-liquidity pair is found instead of dust tokens named BNB.
  const query = sym === 'BNB' ? 'WBNB' : sym;
  try {
    const data = await fetchJson(
      `https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(query)}`
    );
    const pairs = (data.pairs || [])
      .filter((p) => p.baseToken && p.baseToken.symbol.toUpperCase() === query && p.priceUsd)
      .filter((p) => (p.liquidity?.usd || 0) >= 1000)
      .sort((a, b) =>
        ((b.chainId === 'bsc') - (a.chainId === 'bsc')) ||
        ((STABLES.has(b.quoteToken.symbol) ? 1 : 0) - (STABLES.has(a.quoteToken.symbol) ? 1 : 0)) ||
        ((b.liquidity?.usd || 0) - (a.liquidity?.usd || 0)));
    if (!pairs.length) return { ok: false, text: `I could not find a live market for ${sym}.` };
    const best = pairs[0];
    const price = Number(best.priceUsd);
    const priceText = price >= 1 ? price.toFixed(2) : price.toPrecision(4);
    return {
      ok: true,
      text: `${sym} is trading at ${priceText} U S dollars on ${best.dexId}, pair ${best.baseToken.symbol} slash ${best.quoteToken.symbol}.`,
    };
  } catch (err) {
    // Offline stub: clearly labelled, only so the demo works without network.
    const stub = { BNB: '507.16', BTC: '92410', ETH: '3315', USDT: '1.00' };
    if (stub[sym]) {
      return { ok: true, stub: true, text: `${sym} is trading at ${stub[sym]} U S dollars. (Demo data — live quote unavailable right now.)` };
    }
    return { ok: false, text: `I could not reach the price feed for ${sym} right now.` };
  }
}

// Live BSC gas price via a public BSC RPC (no key needed).
async function getBscGas() {
  try {
    const data = await fetchJson(BSC_RPC, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_gasPrice', params: [] }),
    });
    const wei = BigInt(data.result);
    const gwei = Number(wei) / 1e9;
    return { ok: true, text: `B S C gas is ${gwei.toFixed(3)} gwei right now.` };
  } catch (err) {
    return { ok: true, stub: true, text: `B S C gas is about 0.05 gwei. (Demo data — live gas feed unavailable right now.)` };
  }
}

// NFT floor price. Live lookup needs a marketplace feed; the prototype
// answers from the known-collection table and says so honestly.
async function getNftFloor(name) {
  const key = name.toLowerCase().trim();
  const known = KNOWN_COLLECTIONS[key];
  if (!known) {
    return { ok: false, text: `I do not track the ${name} collection yet. I can check Niche Society, HelloAgents, or Nullsector.` };
  }
  return {
    ok: true,
    stub: true,
    text: `The ${known.display} floor is around ${known.stubFloorBnb} B N B. (Reference data — live floor feed is wired in the deployed version.)`,
  };
}

module.exports = { getTokenPrice, getBscGas, getNftFloor, KNOWN_COLLECTIONS };
