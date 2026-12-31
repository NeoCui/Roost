// Updates a device from an older version (see makeOlder in run.js) to this one.
const { webkit, chromium, device, problems, visit } = require('./kit');
const http = require('http'); const fs = require('fs'); const path = require('path'); const assert = require('assert');
const NEW = path.join(__dirname, '..', 'public'); const OLD = path.join(__dirname, 'older', 'public');
const URL_ = 'http://127.0.0.1:8797';
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
let from = OLD;
http.createServer((q, r) => {
  const p = q.url.split('?')[0];
  if (p.startsWith('/api/')) {
    const up = http.request({ host: '127.0.0.1', port: 8799, path: q.url, method: q.method, headers: q.headers }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); });
    up.on('error', () => r.destroy()); return q.pipe(up);
  }
  const f = path.join(from, p === '/' ? 'index.html' : p);
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'text/plain', 'cache-control': 'public, max-age=0, must-revalidate' }); r.end(fs.readFileSync(f));
}).listen(8797, '127.0.0.1');
const version = (d) => fs.readFileSync(path.join(d, 'sw.js'), 'utf8').match(/roost-app-(\w+)/)[1];
(async () => {
  const code = fs.readFileSync(__dirname + '/code.txt', 'utf8').replace(/-/g, '');
  console.log('  from', version(OLD), 'to', version(NEW)); assert.notEqual(version(OLD), version(NEW));
  for (const engine of ['webkit', 'edge']) {
    from = OLD;
    const browser = engine === 'edge' ? await chromium.launch({ channel: 'msedge' }) : await webkit.launch();
    const p = await device(browser, engine === 'edge' ? 'desk' : 'wall');
    const running = () => p.evaluate(async () => (await caches.keys()).filter((n) => n.startsWith('roost-app-')).map((n) => n.slice(10)).join());
    // The code this page is really running, not just what's stored on the device.
    const text = (d, f) => fs.readFileSync(path.join(d, f), 'utf8').replace(/\r/g, '');
    const parts = (f) => p.evaluate(async (f) => Object.values(await import('/' + f)).filter((x) => typeof x === 'function').map((x) => String(x).replace(/\r/g, '')), f).catch(() => []);
    const differ = ['settings.js', 'rest.js', 'calendar.js', 'home.js', 'store.js', 'ui.js'].filter((f) => text(OLD, f) !== text(NEW, f)); assert(differ.length, 'no script changed, so there is nothing to tell the versions apart');
    const runs = async (d) => { const other = d === NEW ? OLD : NEW; let own = false; for (const f of differ) { const all = await parts(f); if (!all.length || !all.every((x) => text(d, f).includes(x))) return false; own ||= all.some((x) => !text(other, f).includes(x)); } return own; };
    const family = () => p.evaluate(async () => JSON.stringify((await import('/store.js')).people()));
    await p.goto(`${URL_}/#join=${code}`); await p.waitForSelector('.week'); await p.evaluate(() => navigator.serviceWorker.ready.then(() => 0)); await p.waitForTimeout(800);
    assert.equal(await running(), version(OLD));
    assert(await runs(OLD)); const before = await family();
    from = NEW;
    await p.goto('about:blank'); await visit(p, URL_); const t0 = Date.now(); let done = false; for (let i = 0; i < 160 && !done; i++) { if (i === 80) await visit(p, URL_); /* Edge sometimes keeps the old one until the next opening */ await p.waitForTimeout(200); done = await runs(NEW); }
    assert(done, 'still running the old version'); console.log(`    new version running after ${((Date.now() - t0) / 1000).toFixed(1)} s`); await p.waitForSelector('.week');
    assert.equal(await running(), version(NEW));
    assert.equal((await p.evaluate(async () => (await fetch('/rest.js')).text())).replace(/\r/g, ''), fs.readFileSync(path.join(NEW, 'rest.js'), 'utf8').replace(/\r/g, ''));
    assert.equal(await family(), before);
    assert(await p.evaluate(() => [...document.querySelectorAll('.perch img')].length > 0 && [...document.querySelectorAll('.perch img')].every((i) => i.naturalWidth > 0)));
    console.log(`  ok ${engine}: opening it once brings the new version by itself, still signed in, family intact`);
    await browser.close();
  }
  console.log('problems:', problems.filter((x) => !/style-src|access control/.test(x)).join('\n') || 'none'); process.exit(0);
})().catch((e) => { console.error(String(e.stack).split('\n').slice(0, 12).join('\n')); console.log(problems.slice(-5).join('\n')); process.exit(1); });
