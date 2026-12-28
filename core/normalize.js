const isNum = v => v !== null && v !== '' && Number.isFinite(Number(v));
const UNITS = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']];

function compact(n) {
  const i = UNITS.findIndex(([size]) => n >= size * 0.99995);
  if (i < 0) return n.toFixed(2);
  const [size, letter] = UNITS[i];
  return (n / size).toFixed(1) + letter;
}
// Prices under 1 need more than 2 decimals or they would all read 0.00
function small(n) {
  return n.toFixed(Math.min(14, 3 - Math.floor(Math.log10(n))));
}
export function format(usd, { kind = 'amount', unit = 'USD', coreUsd = 0 } = {}) {
  const core = unit === 'CORE';
  const sign = core ? '' : '$', tail = core ? ' CORE' : '';
  if (!isNum(usd) || Number(usd) <= 0 || (core && !(coreUsd > 0))) return sign + '0.00' + tail;
  const n = core ? Number(usd) / coreUsd : Number(usd);
  const text = n < 1 && (kind === 'price' || n < 0.01) ? small(n) : compact(n);
  return sign + text + tail;
}
export const formatPrice = (v, o = {}) => format(v, { ...o, kind: 'price' });
export const formatMarketCap = (v, o) => format(v, o);
export const formatVolume = (v, o) => format(v, o);

export function normalizePair(token, pair) {
  return {
    symbol: pair?.baseToken?.symbol || token.symbol,
    address: token.address,
    priceUsd: pair?.priceUsd ?? null,
    change24h: pair?.priceChange?.h24 ?? null,
    marketCapUsd: pair?.marketCap ?? pair?.fdv ?? null,
    volume24hUsd: pair?.volume?.h24 ?? null,
    liquidityUsd: pair?.liquidity?.usd ?? null,
    change5m: pair?.priceChange?.m5 ?? null,
    txns24h: pair?.txns?.h24 ? pair.txns.h24.buys + pair.txns.h24.sells : null,
    createdAt: pair?.pairCreatedAt ?? null,
    pair: pair?.pairAddress ?? null,
    url: pair?.url || 'https://scan.coredao.org/token/' + token.address
  };
}
