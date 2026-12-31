// Watches the live site after an update until every file has been the new one for 30 seconds in a row.
const fs = require('fs'), path = require('path'), crypto = require('crypto'); const root = path.join(__dirname, '..', 'public'); const site = fs.readFileSync(path.join(__dirname, '../my-roost-address.txt'), 'utf8').trim(); const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
(async () => {
  const files = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name !== '_headers').map((f) => path.relative(root, path.join(f.parentPath, f.name)).replace(/\\/g, '/')); const want = Object.fromEntries(files.map((f) => [f, sha(fs.readFileSync(path.join(root, f)))]));
  const t0 = Date.now(); let good = 0;
  while (Date.now() - t0 < 240000) { const old = []; await Promise.all(files.map(async (f) => { const r = await fetch(`${site}/${f === 'index.html' ? '' : f}`, { cache: 'no-store' }); if (sha(Buffer.from(await r.arrayBuffer())) !== want[f]) old.push(f); })); const at = ((Date.now() - t0) / 1000).toFixed(0); if (old.length) { good = 0; console.log(`${at}s: still old: ${old.join(', ')}`); } else if (++good === 1) console.log(`${at}s: all ${files.length} files are the new version`); if (good >= 7) { console.log(`${at}s: steady`); break; } await new Promise((r) => setTimeout(r, 5000)); }
  const z = await fetch(`${site}/zips.txt`, { headers: { 'accept-encoding': 'gzip, br' } }); console.log('ZIP list:', z.status, z.headers.get('content-type'), '| compressed:', z.headers.get('content-encoding'), '| 98052 in it:', /^98052\|Redmond/m.test(await z.text()));
  console.log('family still there:', await (await fetch(`${site}/api/hello`)).text());
})();
