const { webkit, URL_, device, problems } = require('./kit');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const page = path.join(root, 'public', 'home.js');
const original = fs.readFileSync(page, 'utf8');
const ok = (name) => console.log('  ok', name);
(async () => {
  const code = fs.readFileSync(__dirname + '/code.txt', 'utf8').replace(/-/g, '');
  const browser = await webkit.launch();
  const wall = await device(browser, 'wall');
  await wall.addInitScript(() => {
    const Real = Date;
    window.__skip = 0;
    window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + window.__skip); } static now() { return Real.now() + window.__skip; } };
  });
  try {
    await wall.goto(`${URL_}/#join=${code}`);
    await wall.waitForSelector('.week');
    await wall.evaluate(() => navigator.serviceWorker.ready.then(() => 0));
    await wall.reload();
    await wall.waitForSelector('.week');
    const names = () => wall.evaluate(async () => (await caches.keys()).filter((n) => n.startsWith('roost-app')).join());
    const before = await names();
    await wall.click('nav >> text=Photos'); await wall.setInputFiles('input[type=file]', `${__dirname}/shots/photo-0.jpg`); await wall.waitForSelector('.album img');
    await wall.click('nav >> text=Groceries');
    assert.equal((await wall.textContent('.tools h1')).trim(), 'Groceries');
    await wall.evaluate(() => (window.__old = true));

    fs.writeFileSync(page, original.replace('<h1>Groceries</h1>', '<h1>Groceries v2</h1>'));
    execFileSync(process.execPath, ['build.mjs'], { cwd: root });
    await wall.waitForTimeout(1500);
    await wall.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()).then(() => 0));
    for (let i = 0; i < 40 && (await names()) === before; i++) await wall.waitForTimeout(250);
    await wall.waitForTimeout(1000);
    const after = await names();
    assert.notEqual(after, before); assert(!after.includes(',')); ok(`new version downloaded, old one removed (${before.slice(10)} to ${after.slice(10)})`);
    await wall.waitForTimeout(6000);
    assert.equal(await wall.evaluate(() => window.__old), true); ok('it doesn\u2019t interrupt someone using the screen');
    await wall.evaluate(() => (window.__skip += 6 * 60000));
    for (let i = 0; i < 40 && (await wall.evaluate(() => window.__old).catch(() => true)); i++) await wall.waitForTimeout(500);
    await wall.waitForSelector('.week, .rest');
    assert.equal(await wall.evaluate(() => window.__old), undefined); ok('once nobody is using it, it restarts by itself');
    if (await wall.locator('.rest').count()) await wall.click('.rest');
    await wall.click('nav >> text=Groceries');
    assert.equal((await wall.textContent('.tools h1')).trim(), 'Groceries v2'); ok('and shows the new version, still signed in');
    await wall.click('nav >> text=Photos'); await wall.waitForSelector('.album img'); await wall.waitForTimeout(600); assert(await wall.evaluate(() => document.querySelector('.album img').naturalWidth > 0)); ok('photos kept on the device survive the update');
  } finally {
    fs.writeFileSync(page, original);
    execFileSync(process.execPath, ['build.mjs'], { cwd: root });
    await browser.close();
  }
  console.log('problems:', problems.filter((p) => !/style-src|access control/.test(p)).join('\n') || 'none');
})().catch((e) => { console.error(String(e.stack).split('\n').slice(0, 15).join('\n')); console.log(problems.join('\n')); process.exit(1); });
