const { webkit, chromium, device, problems } = require('./kit');
const http = require('http');
// The local dev server keeps a file's old ETag after an edit, unlike a real deployment, so the relay drops the question.
const URL_ = 'http://127.0.0.1:8797';
http.createServer((q, r) => {
  delete q.headers['if-none-match'];
  const up = http.request({ host: '127.0.0.1', port: 8799, path: q.url, method: q.method, headers: q.headers }, (a) => { delete a.headers.etag; r.writeHead(a.statusCode, a.headers); a.pipe(r); });
  up.on('error', () => r.destroy()); q.pipe(up);
}).listen(8797, '127.0.0.1');
const fs = require('fs'); const path = require('path'); const assert = require('assert');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'); const page = path.join(root, 'public', 'home.js');
const original = fs.readFileSync(page, 'utf8');
(async () => {
  const code = fs.readFileSync(__dirname + '/code.txt', 'utf8').replace(/-/g, '');
  for (const engine of ['webkit', 'edge']) {
    const browser = engine === 'edge' ? await chromium.launch({ channel: 'msedge' }) : await webkit.launch();
    const p = await device(browser, engine === 'edge' ? 'desk' : 'wall');
    try {
      await p.goto(`${URL_}/#join=${code}`);
      await p.waitForSelector('.week');
      await p.evaluate(() => navigator.serviceWorker.ready.then(() => 0));
      await p.waitForTimeout(800);
      fs.writeFileSync(page, original.replace('<h1>Groceries</h1>', `<h1>Groceries ${engine}</h1>`));
      execFileSync(process.execPath, ['build.mjs'], { cwd: root });
      await p.waitForTimeout(1200);
      let loads = 0; p.on('load', () => loads++);
      await p.goto(URL_); // someone opens Roost after an update: the old copy shows first
      for (let i = 0; i < 40 && loads < 2; i++) await p.waitForTimeout(250);
      await p.waitForTimeout(5000);
      assert.equal(loads, 2, `${engine}: loaded ${loads} times`);
      await p.waitForSelector('.week');
      await p.click('nav >> text=Groceries');
      assert.equal((await p.textContent('.tools h1')).trim(), `Groceries ${engine}`);
      console.log(`  ok ${engine}: opening Roost after an update shows the new version by itself, with one refresh`);
    } finally {
      fs.writeFileSync(page, original); execFileSync(process.execPath, ['build.mjs'], { cwd: root }); await browser.close();
    }
  }
  console.log('problems:', problems.filter((x) => !/style-src|access control/.test(x)).join('\n') || 'none'); process.exit(0);
})().catch((e) => { console.error(String(e.stack).split('\n').slice(0, 10).join('\n')); process.exit(1); });
