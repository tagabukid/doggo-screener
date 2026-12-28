import { normalizePair } from './normalize.js';

const TTL = 45000, TIMEOUT = 8000, TRIES = 3, PARALLEL = 4;
const inflight = new Map();
const sleep = ms => new Promise(r => setTimeout(r, ms));

function readCache(key) {
  try { return JSON.parse(sessionStorage.getItem('cds:' + key)); } catch { return null; }
}
function writeCache(key, data) {
  try { sessionStorage.setItem('cds:' + key, JSON.stringify({ at: Date.now(), data })); } catch {}
}
async function request(url) {
  for (let n = 1; ; n++) {
    let status = 0;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT) });
      status = r.status;
      if (!r.ok) throw new Error('HTTP ' + status);
      return await r.json();
    } catch (e) {
      console.warn(`[core-dexscreener] try ${n}: ${e.name} ${e.message}`, url);
      if (n >= TRIES || (status >= 400 && status < 500 && status !== 429)) throw e;
      await sleep(600 * 2 ** (n - 1) + Math.random() * 300);
    }
  }
}
// fresh cache -> network -> stale cache; identical requests share one promise
function cached(key, loader) {
  const hit = readCache(key);
  if (hit && Date.now() - hit.at < TTL) return Promise.resolve({ data: hit.data, stale: false });
  if (!inflight.has(key)) {
    inflight.set(key, loader()
      .then(data => { writeCache(key, data); return { data, stale: false }; })
      .catch(e => { if (hit) return { data: hit.data, stale: true }; throw e; })
      .finally(() => inflight.delete(key)));
  }
  return inflight.get(key);
}

export function getCoreUsd() {
  return cached('core-usd', async () => {
    try {
      const p = Number((await request('https://api.coingecko.com/api/v3/simple/price?ids=coredaoorg&vs_currencies=usd')).coredaoorg.usd);
      if (p > 0) return p;
    } catch {}
    const p = Number((await request('https://www.okx.com/api/v5/market/ticker?instId=CORE-USDT')).data[0].last);
    if (p > 0) return p;
    throw new Error('no CORE price');
  });
}

async function getPair(address) {
  const ca = address.toLowerCase();
  return cached(ca, async () => {
    const d = await request('https://api.dexscreener.com/latest/dex/tokens/' + ca);
    const pairs = (d.pairs || []).filter(p => p.chainId === 'core' && p.baseToken?.address.toLowerCase() === ca);
    pairs.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
    return pairs[0] || null;
  });
}

export async function loadMarket() {
  const core = await getCoreUsd().catch(() => ({ data: 0, stale: true }));
  const res = await fetch(new URL('./tokens.json', import.meta.url));
  if (!res.ok) throw new Error('tokens.json HTTP ' + res.status);
  const seen = new Set();
  const tokens = (await res.json()).tokens.filter(t => {
    const ca = String(t.address).toLowerCase();
    if (!/^0x[0-9a-f]{40}$/.test(ca) || seen.has(ca)) return false;
    return seen.add(ca);
  });
  const rows = [];
  let failed = 0, stale = core.stale;
  for (let i = 0; i < tokens.length; i += PARALLEL) {
    const batch = tokens.slice(i, i + PARALLEL);
    const results = await Promise.allSettled(batch.map(t => getPair(t.address)));
    results.forEach((r, j) => {
      if (r.status === 'rejected') failed++;
      else stale ||= r.value.stale;
      rows.push(normalizePair(batch[j], r.value?.data));
    });
  }
  rows.sort((a, b) => (b.volume24hUsd || 0) - (a.volume24hUsd || 0));
  return { rows, coreUsd: core.data, failed, stale };
}
