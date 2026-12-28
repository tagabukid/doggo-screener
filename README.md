# doggo-screener
Read-only Core screener. Static, no build step, no keys, no wallet connection.
`core/` is a copy of core-dexscreener (client, normalize, tokens.json).

Deploy on Vercel as framework "Other". Local: `npx serve .`

Lazy-load from the game (nothing downloads until clicked):
```js
button.onclick = async () => {
  const { mountScreener } = await import('https://YOUR-SCREENER.vercel.app/screener.js');
  mountScreener(document.getElementById('screener'));
};
```
PnL cost figures are typed by the user and kept in their browser.
