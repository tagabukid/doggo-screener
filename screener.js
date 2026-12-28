import { loadMarket } from './core/client.js';
import { formatPrice, format } from './core/normalize.js';
import { balance, rugChecks } from './chain.js';
import { position, summary } from './pnl.js';

const CSS = `:host{display:block;color:#e8e4f5;background:#0f0b1a;font:14px/1.5 system-ui,sans-serif}
*{box-sizing:border-box}button,input{font:inherit;color:inherit;background:#1f1535;border:1px solid #3d2168;border-radius:8px;padding:8px 12px}
button{cursor:pointer}button.on{background:#6a11cb;border-color:#883dff}[hidden]{display:none!important}
nav{display:flex;gap:8px;padding:10px;flex-wrap:wrap;align-items:center}.note{color:#a99fc4;padding:0 10px}
.scroll{overflow-x:auto;-webkit-overflow-scrolling:touch;background:linear-gradient(90deg,#0f0b1a 30%,transparent) left/40px 100% no-repeat local,linear-gradient(270deg,#0f0b1a 30%,transparent) right/40px 100% no-repeat local,radial-gradient(farthest-side at right,#883dff88,transparent) right/14px 100% no-repeat scroll}
table{width:100%;border-collapse:collapse;white-space:nowrap}th,td{padding:11px 8px;text-align:right;border-bottom:1px solid #211934}
th{font-size:11px;color:#8d83a8}th:first-child,td:first-child{text-align:left}tbody tr{cursor:pointer}
.up{color:#26a69a}.down{color:#ef5350}
dialog{color:inherit;background:#171028;border:1px solid #6a11cb;border-radius:16px 16px 0 0;width:min(560px,100%);max-width:100%;max-height:85vh;margin:auto auto 0;padding:16px}
dialog::backdrop{background:#000a}.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0}
.box{background:#0f0b1a;border:1px solid #2b2140;border-radius:8px;padding:8px}.box small{display:block;color:#8d83a8}
.badge{display:inline-block;border:1px solid #8d83a8;border-radius:99px;padding:2px 10px;margin:3px;font-size:12px}
.badge.ok{border-color:#26a69a;color:#26a69a}.badge.warn{border-color:#f7931a;color:#f7931a}
a{color:#ffc107;margin-right:14px}form{padding:0 10px}input{width:100%;margin:4px 0}
@media(max-width:700px){.wide{display:none}th,td{padding:11px 5px;font-size:13px}}`;

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(k => k != null));
  return n;
};
const pct = v => v == null ? '—' : (+v).toFixed(2) + '%';
const tone = v => v > 0 ? 'up' : v < 0 ? 'down' : '';
const age = ms => !ms ? '—' : (Date.now() - ms) / 36e5 < 48 ? Math.floor((Date.now() - ms) / 36e5) + 'h' : Math.floor((Date.now() - ms) / 864e5) + 'd';
const isAddr = a => /^0x[0-9a-fA-F]{40}$/.test(a);
const store = {
  get: k => { try { return JSON.parse(localStorage.getItem('ds:' + k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('ds:' + k, JSON.stringify(v)); } catch {} }
};

export function mountScreener(containerEl, options = {}) {
  const host = el('div'), root = host.attachShadow({ mode: 'open' });
  containerEl.append(host);
  let data = null, unit = 'USD', selected = null, scope = 'all', last = null, alive = true, seq = 0;
  const money = v => format(v, { unit, coreUsd: data?.coreUsd });
  const signed = v => (v < 0 ? '-' : '') + money(Math.abs(v));
  const price = v => formatPrice(v, { unit, coreUsd: data?.coreUsd });
  const box = (label, value, cls = '') => el('div', { className: 'box' }, el('small', { textContent: label }), el('b', { textContent: value, className: cls }));

  const tabM = el('button', { textContent: 'Market', className: 'on' }), tabP = el('button', { textContent: '💼 My PnL' });
  const unitBtn = el('button', { textContent: unit }), retry = el('button', { textContent: 'Retry', hidden: true });
  const note = el('div', { className: 'note', textContent: 'Loading…' });
  const rows = el('tbody'), head = el('tr');
  [['TOKEN'], ['PRICE'], ['24H'], ['MCAP'], ['VOLUME', 1], ['AGE', 1], ['TXNS 24H', 1], ['5M', 1]]
    .forEach(([t, wide]) => head.append(el('th', { textContent: t, className: wide ? 'wide' : '' })));
  const market = el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, head), rows));
  const wallet = el('input', { placeholder: '0x… Core wallet address (read-only)', value: store.get('wallet') || '', ariaLabel: 'Wallet address' });
  const sAll = el('button', { type: 'button', textContent: 'All Tracked Tokens', className: 'on' }), sOne = el('button', { type: 'button', textContent: 'Selected Token' });
  const out = el('div');
  const pnl = el('form', { hidden: true }, wallet, el('nav', {}, sAll, sOne, el('button', { textContent: 'Check PnL' })), out);
  const sheet = el('dialog');
  root.append(el('style', { textContent: CSS }), el('nav', {}, tabM, tabP, unitBtn, retry), note, market, pnl, sheet);

  function show(p) {
    market.hidden = p; pnl.hidden = !p;
    tabM.className = p ? '' : 'on'; tabP.className = p ? 'on' : '';
  }
  function render() {
    rows.replaceChildren(...data.rows.map(t => {
      const tr = el('tr', { tabIndex: 0 });
      [['$' + t.symbol], [price(t.priceUsd)], [pct(t.change24h), tone(t.change24h)], [money(t.marketCapUsd)],
       [money(t.volume24hUsd), 'wide'], [age(t.createdAt), 'wide'], [t.txns24h ?? '—', 'wide'], [pct(t.change5m), 'wide ' + tone(t.change5m)]]
        .forEach(([v, c = '']) => tr.append(el('td', { textContent: v, className: c })));
      tr.onclick = () => open(t);
      tr.onkeydown = e => { if (e.key === 'Enter') open(t); };
      return tr;
    }));
  }
  async function open(t) {
    selected = t;
    const badges = el('div', { textContent: 'Checking contract…' });
    const link = (text, href) => el('a', { textContent: text, href, target: '_blank', rel: 'noopener noreferrer' });
    const close = el('button', { textContent: 'Close', onclick: () => sheet.close() });
    const check = el('button', { textContent: 'Check My PnL for this Token', onclick: () => { sheet.close(); show(true); setScope('one'); } });
    sheet.replaceChildren(el('h3', { textContent: '$' + t.symbol }),
      el('div', { className: 'grid' }, box('Price', price(t.priceUsd)), box('Market cap', money(t.marketCapUsd)),
        box('Volume 24h', money(t.volume24hUsd)), box('Liquidity', money(t.liquidityUsd)), box('Age', age(t.createdAt)),
        box('Txns 24h', t.txns24h ?? '—'), box('5M', pct(t.change5m), tone(t.change5m)), box('24H', pct(t.change24h), tone(t.change24h))),
      badges,
      el('p', {}, link('DexScreener', t.url), link('CoreScan', 'https://scan.coredao.org/token/' + t.address),
        link('ArcherSwap', 'https://archerswap.finance/swap?outputCurrency=' + t.address)),
      el('nav', {}, check, close));
    if (!sheet.open) sheet.showModal();
    const list = await rugChecks(t);
    if (selected === t) badges.replaceChildren(...list.map(([text, lv]) => el('span', { className: 'badge ' + lv, textContent: text })));
  }
  function setScope(s) {
    scope = s; sAll.className = s === 'all' ? 'on' : ''; sOne.className = s === 'one' ? 'on' : '';
    if (isAddr(wallet.value.trim())) check(); else out.textContent = 'Paste a wallet address first.';
  }
  async function check() {
    const addr = wallet.value.trim(), mine = ++seq;
    if (!isAddr(addr)) { out.textContent = 'That is not a valid 0x address.'; return; }
    if (!data) { out.textContent = 'Prices are still loading.'; return; }
    if (scope === 'one' && !selected) { out.textContent = 'Tap a token in Market first.'; return; }
    store.set('wallet', addr);
    out.textContent = 'Reading balances…';
    const tokens = scope === 'one' ? [selected] : data.rows;
    const results = await Promise.allSettled(tokens.map(t => balance(t.address, addr)));
    if (!alive || mine !== seq) return;
    const key = t => `trade:${addr}:${t.address}`.toLowerCase();
    const items = [], failed = [];
    results.forEach((r, i) => {
      const t = tokens[i];
      if (r.status === 'rejected') return failed.push(t.symbol);
      const saved = store.get(key(t));
      if (r.value > 0 || saved || scope === 'one') items.push({ t, held: r.value, saved, p: position(r.value, +t.priceUsd || 0, saved || {}) });
    });
    const s = summary(items.map(i => i.p));
    const missing = items.filter(i => !i.p.tracked && i.held > 0).length;
    last = { s, addr, label: scope === 'one' ? '$' + selected.symbol : 'All tracked tokens' };
    out.replaceChildren(
      el('div', { className: 'grid' }, box('Total value', money(s.value)), box('Cost basis', money(s.cost)),
        box('Realized PnL', signed(s.realized), tone(s.realized)), box('Unrealized PnL', signed(s.unrealized), tone(s.unrealized)),
        box('ROI', s.roi == null ? '—' : pct(s.roi), tone(s.roi)),
        el('button', { type: 'button', textContent: 'Share PnL card', onclick: share })),
      el('p', { textContent: [missing && `${missing} holding(s) have no cost entered, so PnL leaves them out.`,
        failed.length && `Could not read: ${failed.join(', ')}.`, !items.length && 'No tracked tokens found.'].filter(Boolean).join(' ') }),
      ...items.map(i => editor(i, key(i.t))));
  }
  function editor({ t, held, saved }, key) {
    const fields = [['bought', 'Tokens bought'], ['paid', 'Total paid (USD)'], ['sold', 'Tokens sold'], ['got', 'Total received (USD)']]
      .map(([name, label]) => el('input', { name, type: 'number', min: 0, step: 'any', placeholder: label, ariaLabel: label, value: saved?.[name] ?? '' }));
    return el('details', { className: 'box' }, el('summary', { textContent: `$${t.symbol}: ${held.toLocaleString()} held. Edit cost` }), ...fields,
      el('button', { type: 'button', textContent: 'Save', onclick: () => { store.set(key, Object.fromEntries(fields.map(f => [f.name, f.value]))); check(); } }));
  }
  function share() {
    const c = el('canvas', { width: 1200, height: 630 }), g = c.getContext('2d');
    const text = (v, x, y, size, color) => { g.font = `bold ${size}px system-ui`; g.fillStyle = color; g.fillText(v, x, y); };
    g.fillStyle = '#0f0b1a'; g.fillRect(0, 0, 1200, 630);
    const { s, label, addr } = last, total = s.realized + s.unrealized;
    text('DOGGO SCREENER', 70, 100, 40, '#ffc107'); text(label, 70, 170, 34, '#e8e4f5');
    text(s.roi == null ? 'ROI —' : 'ROI ' + pct(s.roi), 70, 320, 110, total < 0 ? '#ef5350' : '#26a69a');
    text('PnL ' + signed(total), 70, 420, 48, '#e8e4f5');
    text(`${addr.slice(0, 6)}…${addr.slice(-4)} · cost figures entered by holder`, 70, 560, 28, '#8d83a8');
    c.toBlob(b => {
      const a = el('a', { href: URL.createObjectURL(b), download: 'doggo-pnl.png' });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  }
  async function load() {
    try {
      const d = await loadMarket();
      if (!alive) return;
      data = d; render();
      note.textContent = d.failed ? `${d.failed} token(s) could not load` : d.stale ? 'Showing saved data' : 'Updated ' + new Date().toLocaleTimeString();
      retry.hidden = !(d.failed || d.stale);
    } catch (e) {
      console.error('[screener]', e); note.textContent = 'Could not load. ' + e.message; retry.hidden = false;
    }
  }
  tabM.onclick = () => show(false); tabP.onclick = () => show(true);
  sAll.onclick = () => setScope('all'); sOne.onclick = () => setScope('one');
  unitBtn.onclick = () => { unit = unit === 'USD' ? 'CORE' : 'USD'; unitBtn.textContent = unit; if (data) render(); if (last) check(); };
  pnl.onsubmit = e => { e.preventDefault(); check(); };
  sheet.onclick = e => { if (e.target === sheet) sheet.close(); };
  retry.onclick = load;
  if (options.tab === 'pnl') show(true);
  load();
  const timer = setInterval(() => { if (!document.hidden) load(); }, 60000);
  return { destroy() { alive = false; clearInterval(timer); host.remove(); } };
}
