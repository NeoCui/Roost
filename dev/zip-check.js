// Asks the app itself for many ZIP codes and compares each answer with the original list.
const { webkit, URL_, device } = require('./kit'); const fs = require('fs');
(async () => {
  const rows = require('./zip-list')().filter((r) => !/^(APO|FPO|DPO)\b/.test(r[2]) && !['AA', 'AE', 'AP'].includes(r[4]));
  const pick = [...rows.filter((r) => /^10[01]/.test(r[1])), ...rows.filter((_, i) => i % 200 === 0)].map((r) => ({ zip: r[1], name: r[2], state: r[4], lat: +r[9], lon: +r[10] }));
  const browser = await webkit.launch(); const p = await device(browser, 'wall'); await p.goto(`${URL_}/#join=${fs.readFileSync('code.txt', 'utf8').replace(/-/g, '')}`); await p.waitForSelector('.week');
  const bad = await p.evaluate(async (list) => { const { findPlaces } = await import('/store.js'); const out = []; for (const w of list) { const f = await findPlaces(w.zip); if (f.length !== 1 || f[0].name !== w.name || f[0].area !== `${w.state} ${w.zip}` || Math.abs(f[0].lat - w.lat) > 0.006 || Math.abs(f[0].lon - w.lon) > 0.006) out.push([w.zip, w.name, JSON.stringify(f)]); } return out; }, pick);
  const ms = await p.evaluate(async () => { const { findPlaces } = await import('/store.js'); const t = performance.now(); await findPlaces('98052'); return Math.round(performance.now() - t); });
  console.log(`  ${bad.length ? 'WRONG' : 'ok'} ${pick.length - bad.length} of ${pick.length} ZIP codes give the right town; one lookup takes ${ms} ms`, bad.slice(0, 5).join(' ; '));
  await browser.close(); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error(e.stack); process.exit(1); });
