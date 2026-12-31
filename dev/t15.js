const { webkit, URL_, device, shot, problems, SHOTS } = require('./kit');
const { seed } = require('./seed');
const { execFileSync } = require('child_process');
const assert = require('assert');
const ok = (name) => console.log('  ok', name);
const light = (name) => Number(execFileSync('python', ['-c', `from PIL import Image, ImageStat; print(ImageStat.Stat(Image.open(r'${SHOTS}/${name}.png').convert('L').crop((300, 200, 1700, 900))).mean[0])`]));
// Photos change every 2.6 seconds instead of 12, and the weather is retried after 1.5 instead of 60.
const quick = (page) => page.context().addInitScript(() => { const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms === 12000 ? 2600 : ms === 60000 ? 1500 : ms, ...a); });
const noWorker = (page) => page.context().addInitScript(() => delete Navigator.prototype.serviceWorker);
// The app's own security rules don't allow Playwright's waitForFunction.
const until = async (p, fn) => { for (let i = 0; i < 400; i++) { if (await p.evaluate(fn)) return; await p.waitForTimeout(25); } throw new Error('waited too long for ' + fn); };
const pin = async (p) => { await p.waitForSelector('.keys'); for (const n of '2468') await p.click(`.keys >> text=${n}`); };
(async () => {
  const { code, sync } = await seed();
  const add = async (p, ...names) => { await p.click('nav >> text=Photos'); await p.setInputFiles('input[type=file]', names.map((n) => `${__dirname}/photos/${n}.jpg`)); await p.waitForSelector(`.album button:nth-child(${names.length}) img`, { timeout: 30000 }); };
  const link = `${URL_}/#join=${code}`;
  const browser = await webkit.launch();
  const open = async (kind, ...setup) => { const p = await device(browser, kind); for (const s of setup) await s(p); await p.goto(link); await p.waitForSelector('.week'); return p; };
  const play = async (p) => { await p.click('nav >> text=Photos'); await p.waitForSelector('.album img'); await p.click('.tools >> text=Play'); await p.waitForSelector('.slides img', { state: 'attached' }); };
  const watch = (p) => p.evaluate(() => {
    window.__log = [];
    addEventListener('animationstart', (e) => e.target.tagName === 'IMG' && window.__log.push({ id: e.target.src.slice(-32), ready: e.target.complete && e.target.naturalWidth > 0 }), true);
    const tick = () => {
      const imgs = [...document.querySelectorAll('.slides img')];
      if (imgs.length) window.__log.push({ t: performance.now(), n: imgs.length, top: imgs[imgs.length - 1].src.slice(-32), o: +getComputedStyle(imgs[imgs.length - 1]).opacity, under: imgs.length > 1 ? +getComputedStyle(imgs[0]).opacity : 1 });
      requestAnimationFrame(tick);
    };
    tick();
  });

  console.log('photos');
  const wall = await open('wall', quick);
  await add(wall, 'white1', 'white2');
  await watch(wall);
  await play(wall);
  await wall.waitForTimeout(9000);
  const two = (await wall.evaluate(() => window.__log)).filter((l) => l.id).map((l) => l.id);
  assert(two.length >= 3 && two.every((id, i) => !i || id !== two[i - 1]), String(two)); ok(`two photos take turns, never the same one twice in a row (${two.length} changes)`);
  // Freeze a fade halfway and look at the real picture: two equally bright photos must not dim.
  await until(wall, () => { const a = document.querySelectorAll('.slides img').length === 2 && document.getAnimations().find((x) => x.animationName === 'fade' && x.effect.target.tagName === 'IMG' && x.playState === 'running'); if (!a) return false; a.pause(); a.currentTime = 1000; window.__held = a; return true; });
  await wall.waitForTimeout(150); await shot(wall, '100-halfway');
  await wall.evaluate(() => window.__held.play()); await until(wall, () => window.__held.playState === 'finished'); await shot(wall, '101-after');
  const [half, whole] = [light('100-halfway'), light('101-after')];
  assert(whole > 200 && Math.abs(half - whole) < 3, `${half} vs ${whole}`); ok(`the screen stays as bright halfway through (${half.toFixed(1)} and ${whole.toFixed(1)} of 255)`);
  await wall.evaluate(async () => { const s = await import('/store.js'); s.saveDevice({}); s.saveDevice({}); await new Promise((r) => setTimeout(r, 100)); });
  assert(await wall.locator('.slides img').count() > 0); ok('the clock and other updates leave the photos alone');
  await wall.click('.rest'); await wall.waitForSelector('.rest', { state: 'detached' });
  await wall.evaluate(() => { const Real = window.Image; window.__made = 0; window.Image = function () { window.__made++; return new Real(); }; });
  await wall.waitForTimeout(5500); assert.equal(await wall.evaluate(() => window.__made), 0); ok('a tap goes back, and nothing keeps playing behind it');
  await wall.context().close();

  const more = await open('wall', quick, (p) => p.emulateMedia({ reducedMotion: 'reduce' }));
  await add(more, 'a-sunset', 'b-lake', 'c-dusk', 'd-tall');
  await watch(more); await play(more);
  await more.waitForTimeout(15500);
  const log = await more.evaluate(() => window.__log);
  const starts = log.filter((l) => l.id); const frames = log.filter((l) => l.t);
  assert(starts.length >= 5 && starts.every((s) => s.ready)); ok(`every photo is loaded before it starts to show (${starts.length} photos)`);
  const runs = []; for (const f of frames) { if (runs[runs.length - 1]?.top !== f.top) runs.push({ top: f.top, f: [] }); runs[runs.length - 1].f.push(f); }
  const whole2 = runs.slice(0, -1).map(({ f }) => { const done = f.find((x) => x.o > 0.995); return { ms: done && done.t - f[0].t, first: f[0].o, jump: Math.max(...f.map((x, i) => (i ? x.o - f[i - 1].o : 0))) }; });
  console.log('    ', whole2.map((r) => `${Math.round(r.ms)} ms, biggest step ${Math.round(r.jump * 100)}%`).join(' | '));
  assert(whole2.every((r) => r.ms > 1400 && r.ms < 2600 && r.first < 0.2 && r.jump < 0.3)); ok('every photo fades in over about two seconds, from the very first one');
  assert(frames.every((f) => f.under > 0.999)); ok('the photo underneath stays fully lit while it is covered');
  assert(Math.max(...frames.map((f) => f.n)) === 2); ok('never more than two photos on the page');
  await more.evaluate(async () => { const s = await import('/store.js'); await s.deletePhoto(s.photos()[0]); });
  await more.waitForTimeout(9000); assert(await more.locator('.slides img').count() > 0); ok('it keeps going after a photo is removed');
  await more.context().close();

  console.log('weather');
  const now = { status: 200 };
  const day = (n) => { const d = new Date(Date.now() + n * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const service = async (p) => {
    await p.context().route('https://api.open-meteo.com/**', (r) => r.fulfill({ status: now.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ current: { temperature_2m: 47.6, weather_code: 3, is_day: 1 }, daily: { time: Array.from({ length: 10 }, (_, i) => day(i)), weather_code: Array(10).fill(3), temperature_2m_max: Array(10).fill(51), temperature_2m_min: Array(10).fill(39) } }) }));
    await p.context().route('https://geocoding-api.open-meteo.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ results: [['Redmon', 'Illinois', 170], ['Redmond', 'Washington', 73256], ['Redmond', 'Oregon', 33274]].map(([name, admin1, population], id) => ({ id, name, admin1, population, country: 'United States', country_code: 'US', feature_code: 'PPL', latitude: 47 + id, longitude: -122 })) }) }));
  };
  const ask = 'header >> text=Add weather';
  for (const kind of ['wall', 'upright', 'phone']) {
    const p = await open(kind, noWorker, service);
    const box = async (s) => p.locator(s).first().boundingBox(); const b = await box(ask), d = await box('.date'), w = await box('.wire'), v = p.viewportSize();
    const apart = (x, y) => x.x + x.width <= y.x + 1 || y.x + y.width <= x.x + 1 || x.y + x.height <= y.y + 1 || y.y + y.height <= x.y + 1;
    assert(b.x >= 0 && b.x + b.width <= v.width && apart(b, d) && apart(b, w), `${kind} ${JSON.stringify({ b, d, w })}`);
    await shot(p, `102-ask-${kind}`); await p.context().close();
  }
  ok('without a town, "Add weather" fits on the wall, upright and on a phone');
  const kitchen = await open('wall', noWorker, quick, service);
  now.status = 503;
  await kitchen.click(ask); await kitchen.type('.sheet input', 'Redm', { delay: 60 }); await kitchen.waitForSelector('.sheet .rows button');
  assert.match((await kitchen.innerText('.sheet .rows button >> nth=0')).replace(/\s+/g, ' '), /Redmond Washington/); ok('one tap opens the town list, and the bigger town comes first');
  await kitchen.click('.sheet .rows button >> nth=0');
  await kitchen.waitForSelector('header >> text=isn\u2019t loading'); assert.equal(await kitchen.locator(ask).count(), 0); await shot(kitchen, '103-not-loading'); ok('if the weather service is down, it says so');
  now.status = 200;
  await kitchen.waitForSelector('.weather', { timeout: 6000 }); assert.equal(await kitchen.locator('header >> text=isn\u2019t loading').count(), 0); await shot(kitchen, '104-weather'); ok('and shows the weather by itself once the service is back');
  now.status = 503;
  await kitchen.evaluate(async () => (await import('/store.js')).refreshWeather()); await kitchen.waitForTimeout(400);
  assert(await kitchen.isVisible('.weather')); assert.equal(await kitchen.locator('header >> text=isn\u2019t loading').count(), 0); ok('a later failure keeps the last forecast');
  await kitchen.evaluate(async () => { const s = await import('/store.js'); s.store.weather.at -= 3 * 3600000; s.saveDevice({}); });
  await kitchen.waitForSelector('header >> text=isn\u2019t loading'); assert.equal(await kitchen.locator('.weather').count(), 0); ok('but not for longer than two hours');
  now.status = 200;
  await sync([{ id: 'settings', kind: 'setting', data: { firstDay: 0, fahrenheit: true, hour24: false } }]);
  const locked = await open('wall', noWorker, service);
  await locked.click('nav >> text=Settings'); await locked.click('text=Set a PIN'); await pin(locked); await locked.waitForSelector('text=Turn off the lock'); await locked.click('nav >> text=Calendar');
  await locked.click(ask); await locked.waitForSelector('text=Ask a grown-up'); await pin(locked); await locked.waitForSelector('text=Your town'); ok('with the parent lock on, it asks for the PIN first');
  console.log('problems:', problems.filter((p) => !/style-src|status of 503|Blocked by/.test(p)).join('\n') || 'none');
  await browser.close();
})().catch((e) => { console.error(String(e.stack).split('\n').slice(0, 14).join('\n')); console.log(problems.filter((p) => !/style-src/.test(p)).slice(-6).join('\n')); process.exit(1); });
