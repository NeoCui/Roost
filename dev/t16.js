// Right after an upload, the server can answer with the new version of some files and the old version of others.
// Usage: node t16.js <old folder> <new folder>
const { webkit, chromium, device, problems, visit, URL_: REAL } = require('./kit');
const http = require('http'); const fs = require('fs'); const path = require('path'); const assert = require('assert');
const [OLD, NEW] = process.argv.slice(2).map((d) => path.resolve(__dirname, d)); const URL_ = 'http://127.0.0.1:8797';
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
const rulesOf = (d) => fs.readFileSync(path.join(d, '_headers'), 'utf8').match(/Content-Security-Policy: (.*)/)[1].trim();
let late = null; // files still answered from the old version; null means the upload hasn't started
http.createServer((q, r) => {
  const p = q.url.split('?')[0];
  if (p.startsWith('/api/')) { const up = http.request(REAL + q.url, { method: q.method, headers: { ...q.headers, host: '127.0.0.1:8799', ...(q.headers.origin && { origin: REAL }) } }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); }); up.on('error', () => r.destroy()); return q.pipe(up); }
  const from = !late || late.includes(p) ? OLD : NEW; const f = path.join(from, p === '/' ? 'index.html' : p);
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'text/plain', 'cache-control': 'public, max-age=0, must-revalidate', 'content-security-policy': rulesOf(from) }); r.end(fs.readFileSync(f));
}).listen(8797, '127.0.0.1');
const version = (d) => fs.readFileSync(path.join(d, 'sw.js'), 'utf8').match(/roost-app-(\w+)/)[1];
const read = (d, f) => fs.readFileSync(path.join(d, f), 'utf8');
(async () => {
  const code = fs.readFileSync(__dirname + '/code.txt', 'utf8').replace(/-/g, '');
  const changed = fs.readdirSync(NEW).filter((f) => f.endsWith('.js') && f !== 'sw.js' && fs.existsSync(path.join(OLD, f)) && read(OLD, f) !== read(NEW, f));
  console.log('  from', version(OLD), 'to', version(NEW), '| scripts that changed:', changed.join(', '));
  for (const engine of ['webkit', 'edge']) {
    late = null;
    const browser = engine === 'edge' ? await chromium.launch({ channel: 'msedge' }) : await webkit.launch();
    const p = await device(browser, engine === 'edge' ? 'desk' : 'wall');
    // The page may be restarting itself with the new version just now, so ask again if it goes away.
    const again = async (fn) => { for (let i = 0; ; i++) try { return await fn(); } catch (e) { if (i > 5) throw e; await p.waitForTimeout(500); } };
    const stored = () => again(() => p.evaluate(async () => { const out = {}; for (const n of (await caches.keys()).filter((k) => k.startsWith('roost-app-'))) { const c = await caches.open(n); for (const r of await c.keys()) (out[n.slice(10)] ??= {})[new URL(r.url).pathname] = await (await c.match(r)).text(); } return out; }));
    const mixed = async () => { const s = await stored(); return Object.entries(s).filter(([v, files]) => { const d = [OLD, NEW].find((x) => version(x) === v); return changed.some((f) => files[`/${f}`] !== undefined && files[`/${f}`] !== read(d, f)); }).map(([v]) => v); };
    const works = async () => { await p.goto('about:blank'); await visit(p, URL_); return p.waitForSelector('.week', { timeout: 6000 }).then(() => true, () => false); };
    await p.goto(`${URL_}/#join=${code}`); await p.waitForSelector('.week'); await p.evaluate(() => navigator.serviceWorker.ready.then(() => 0)); await p.waitForTimeout(800);
    late = (process.argv[4] ?? changed.filter((f) => f !== 'app.js').map((f) => `/${f}`).join()).split(',');
    assert(await works(), 'blank on the first opening during the gap'); await p.waitForTimeout(3000);
    const [alive, bad] = [await works(), await mixed()];
    console.log(`    ${engine}: opened during the gap -> app ${alive ? 'works' : 'is BLANK'}, stored a mix: ${bad.length ? 'YES' : 'no'}`);
    late = [];
    const later = await works(); console.log(`    ${engine}: opened again after the gap -> app ${later ? 'works' : 'is STILL BLANK'}, versions stored: ${Object.keys(await stored())}`);
    if (!alive || bad.length || !later) process.exitCode = 1; else {
      await p.waitForTimeout(3000); assert(await works(), 'blank after installing the update'); assert.deepEqual(Object.keys(await stored()), [version(NEW)]); assert.equal((await mixed()).length, 0);
      assert.equal(await p.evaluate(async (n) => (await (await caches.open(n)).match('/')).headers.get('content-security-policy'), 'roost-app-' + version(NEW)), rulesOf(NEW), 'the new page was stored with the old security rules');
      console.log(`  ok ${engine}: a device that updates during the gap keeps working, then gets the complete new version`);
      // Pretend the device failed to delete an older, broken version, which comes first in its storage.
      await p.evaluate(async (now) => { const c = await caches.open(now); const kept = await Promise.all((await c.keys()).map(async (k) => [k.url, await c.match(k)])); const bodies = await Promise.all(kept.map(async ([u, r]) => [u, await r.blob(), [...r.headers]])); for (const k of await caches.keys()) if (k.startsWith('roost-app-')) await caches.delete(k); await (await caches.open('roost-app-000000000000')).put('/app.js', new Response('broken(', { headers: { 'content-type': 'text/javascript' } })); const n = await caches.open(now); for (const [u, b, h] of bodies) await n.put(u, new Response(b, { headers: h })); }, 'roost-app-' + version(NEW));
      assert.equal((await p.evaluate(async () => (await caches.keys()).filter((n) => n.startsWith('roost-app-'))))[0], 'roost-app-000000000000');
      assert(await works(), 'blank because of a leftover version'); console.log(`  ok ${engine}: files left over from an older version are ignored`);
    }
    await browser.close();
  }
  process.exit();
})().catch((e) => { console.error(String(e.stack).split('\n').slice(0, 12).join('\n')); console.log(problems.slice(-5).join('\n')); process.exit(1); });
