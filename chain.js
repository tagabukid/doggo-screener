// Read-only Core RPC calls. No wallet connection, no signing.
const RPCS = ['https://rpc.coredao.org', 'https://core.drpc.org'];
const word = a => a.slice(2).toLowerCase().padStart(64, '0');
async function call(to, data) {
  let last;
  for (const url of RPCS) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data }, 'latest'] }) });
      const j = await r.json();
      if (j.result && j.result !== '0x') return BigInt(j.result);
      last = new Error(j.error?.message || 'empty result');
    } catch (e) { last = e; }
  }
  throw last;
}
export async function balance(token, wallet) {
  const key = `bal:${token}:${wallet}`.toLowerCase();
  try { const c = JSON.parse(sessionStorage.getItem(key)); if (Date.now() - c.at < 45000) return c.v; } catch {}
  const [raw, dec] = await Promise.all([call(token, '0x70a08231' + word(wallet)), call(token, '0x313ce567')]);
  const v = Number(raw) / 10 ** Number(dec);
  try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), v })); } catch {}
  return v;
}
// [label, level] where level is ok | warn | unknown
export async function rugChecks(t) {
  const dead = '0x000000000000000000000000000000000000dEaD', zero = '0x' + '0'.repeat(40);
  const owner = call(t.address, '0x8da5cb5b').then(v => v === 0n || v === BigInt(dead)
    ? ['Ownership renounced', 'ok'] : ['Has an owner', 'warn']).catch(() => ['Ownership: unknown', 'unknown']);
  const lp = (async () => {
    if (!t.pair) throw new Error('no pair');
    const [total, a, b] = await Promise.all([call(t.pair, '0x18160ddd'),
      call(t.pair, '0x70a08231' + word(dead)), call(t.pair, '0x70a08231' + word(zero))]);
    const pct = Number((a + b) * 10000n / total) / 100;
    return [`LP burned ${pct}% (lockers not checked)`, pct >= 95 ? 'ok' : 'warn'];
  })().catch(() => ['LP lock: unknown', 'unknown']);
  return [await lp, await owner, ['Tax: not checked', 'unknown'], ['Top 10 holders: not checked', 'unknown']];
}
