const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { webkit, device, problems } = require('./kit');
const site = fs.readFileSync(path.join(__dirname, '../my-roost-address.txt'), 'utf8').trim(), root = path.join(__dirname, '..', 'public');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
(async () => {
  const files = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name !== '_headers').map((f) => path.relative(root, path.join(f.parentPath, f.name)).replace(/\\/g, '/'));
  let same = 0; const bad = [], types = new Set();
  for (const f of files) {
    const r = await fetch(`${site}/${f === 'index.html' ? '' : f}?check=${Date.now()}`, { cache: 'no-store' });
    const body = Buffer.from(await r.arrayBuffer());
    if (r.ok && sha(body) === sha(fs.readFileSync(path.join(root, f)))) same++; else bad.push(`${f} (${r.status})`);
    if (/\.webp$/.test(f)) types.add(r.headers.get('content-type'));
  }
  console.log(`live files identical to the tested ones: ${same} of ${files.length}`, bad.join(', '), '| animal picture type:', [...types].join());
  console.log('family still there:', await (await fetch(site + '/api/hello')).text());
  console.log('live version:', (await (await fetch(site + '/sw.js?x=' + Date.now())).text()).match(/roost-app-[0-9a-f]+/)[0]);
  const browser = await webkit.launch();
  const wall = await device(browser, 'wall');
  const failed = []; wall.on('response', (r) => r.status() >= 400 && failed.push(r.status() + ' ' + r.url()));
  await wall.goto(site); await wall.waitForSelector('text=Join your family'); await wall.waitForTimeout(2500);
  const shown = await wall.evaluate(async () => { const m = await import('/animals.js'); const names = (m.ANIMALS ?? Object.values(m).find(Array.isArray)).map((a) => (Array.isArray(a) ? a[0] : a.id ?? a)); const ok = await Promise.all(names.map((n) => new Promise((d) => { const i = new Image(); i.onload = () => d(i.naturalWidth === 256); i.onerror = () => d(false); i.src = `/animals/${n}.webp`; }))); return { names: names.length, ok: ok.filter(Boolean).length }; });
  console.log('animals that load on the live site in Safari 15:', `${shown.ok} of ${shown.names}`);
  console.log('kept for offline use:', await wall.evaluate(async () => { const n = (await caches.keys()).find((k) => k.startsWith('roost-app')); return n + ', ' + (await (await caches.open(n)).keys()).length + ' files'; }));
  await wall.screenshot({ path: 'shots/live.png' });
  console.log('failed requests:', failed.join(', ') || 'none', '| page errors:', problems.filter((p) => !/style-src/.test(p)).join(' ') || 'none');
  await browser.close();
})().catch((e) => { console.error(e.stack); process.exit(1); });
