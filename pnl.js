// Average-cost PnL from figures the user types in; balances come from the chain.
export function position(held, price, t = {}) {
  const bought = +t.bought || 0, paid = +t.paid || 0, sold = +t.sold || 0, got = +t.got || 0;
  const value = held * price;
  if (!(bought > 0 && paid > 0)) return { value, cost: 0, realized: 0, unrealized: 0, paid: 0, tracked: false };
  const avg = paid / bought;
  const covered = Math.min(held, Math.max(0, bought - sold));   // tokens with a known cost
  const cost = avg * covered;
  return { value, cost, paid, tracked: true,
    realized: sold > 0 ? got - avg * Math.min(sold, bought) : 0, unrealized: price * covered - cost };
}
export function summary(list) {
  const s = { value: 0, cost: 0, realized: 0, unrealized: 0, paid: 0 };
  for (const p of list) for (const k in s) s[k] += p[k];
  s.roi = s.paid ? (s.realized + s.unrealized) / s.paid * 100 : null;
  return s;
}
