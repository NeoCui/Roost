const { webkit, URL_, device, outside, shot, problems, SHOTS } = require('./kit');
const { clockAt } = require('./t2');
const assert = require('assert');
const path = require('path');
const AT = '2026-12-29T15:40:00-08:00';
const ok = (name) => console.log('  ok', name);
const FEEDS = 'http://127.0.0.1:8798';

async function picture(browser, file, w, h, a, b, c) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(`<style>*{margin:0}body{background:linear-gradient(${a},${b});height:100vh;overflow:hidden}i{position:absolute;border-radius:50%}</style>
    <i style="width:${w * 0.13}px;height:${w * 0.13}px;left:68%;top:14%;background:#fff3c4"></i>
    <i style="width:${w * 1.4}px;height:${h}px;left:-30%;top:62%;background:${c}"></i>
    <i style="width:${w * 1.2}px;height:${h}px;left:35%;top:70%;background:#17454a"></i>`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
  await page.close();
}

(async () => {
  const browser = await webkit.launch();
  const wall = await device(browser, 'wall', { storageState: __dirname + '/wall.json' });
  await clockAt(wall, AT);
  // a fixed forecast, so the test doesn't depend on the real weather
  const days = Array.from({ length: 10 }, (_, i) => { const d = new Date(2026, 11, 29 + i); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  await outside(wall, [
    ['//geocoding-api.*Redmond', { results: [{ id: 1, feature_code: 'PPL', country_code: 'US', name: 'Redmond', admin1: 'Washington', country: 'United States', latitude: 47.67, longitude: -122.12 }, { id: 2, feature_code: 'PPL', country_code: 'US', name: 'Redmond', admin1: 'Oregon', country: 'United States', latitude: 44.27, longitude: -121.17 }] }], ['//geocoding-api', {}],
    ['//api.open-meteo', { current: { temperature_2m: 46.4, weather_code: 2, is_day: 1 }, daily: { time: days, weather_code: [2, 61, 63, 0, 1, 71, 3, 45, 95, 0], temperature_2m_max: [48, 45, 44, 47, 50, 36, 41, 43, 46, 49], temperature_2m_min: [38, 37, 36, 35, 36, 30, 32, 35, 37, 38] } }]]);
  await wall.goto(URL_);
  await wall.waitForSelector('.week');

  console.log('settings');
  await wall.click('nav >> text=Settings');
  await wall.waitForSelector('.settings');
  await wall.click('text=/Set your town|Weather for/');
  await wall.fill('.sheet input', 'Nowhereville');
  await wall.waitForSelector('text=No town matches that'); ok('unknown town is explained');
  await wall.fill('.sheet input', 'Redmond');
  await wall.click('.rows >> text=Washington, United States');
  await wall.waitForSelector('.weather >> text=46°', { timeout: 3000 }); ok('weather in the header');

  console.log('calendars');
  const connect = async (name, url, who) => {
    await wall.click('.part .btn >> text=Calendar');
    await wall.fill('.sheet input[type=url]', url);
    await wall.fill('[placeholder=School]', name);
    if (who) await wall.click(`.sheet .chip >> text=${who}`);
    await wall.click('.sheet footer >> text=Save');
  };
  await wall.click('.part .btn >> text=Calendar');
  await shot(wall, '20-calendar-form');
  await wall.click('[aria-label=Close]');
  await connect('Oops', `${FEEDS}/page`);
  await wall.waitForSelector('text=it isn\u2019t a calendar'); ok('a web page is refused');
  await wall.click('[aria-label=Close]');
  await connect('Family Google', `${FEEDS}/google.ics`);
  await wall.waitForSelector('.rows >> text=Family Google');
  await connect('Work', `${FEEDS}/outlook.ics`, 'Dad');
  await wall.waitForSelector('.rows >> text=Work');
  await connect('Birthdays', `${FEEDS}/moved.ics`);
  await wall.waitForSelector('.rows >> text=Birthdays'); ok('three calendars, one through a redirect');
  // An old iPad needs a while to read a big calendar. Here that keeps two answers on their way at once.
  await wall.evaluate(() => { const post = Worker.prototype.postMessage; Worker.prototype.postMessage = function (m) { setTimeout(() => post.call(this, m), 1000); }; window.quickAgain = () => { Worker.prototype.postMessage = post; }; });
  await connect('Slow', `${FEEDS}/slow.ics`);
  const reading = () => wall.evaluate(async () => Object.values((await import('/store.js')).store.feeds).some((f) => !f.at && !f.error));
  while (!(await reading())) await wall.waitForTimeout(50);
  await wall.waitForTimeout(300);
  await wall.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // as when someone comes back from another app
  await wall.waitForSelector('.sheet', { state: 'detached', timeout: 8000 }); ok('two refreshes at once don\u2019t leave the form waiting');
  await wall.evaluate(() => window.quickAgain());
  await connect('Slow too', `${FEEDS}/slow.ics`);
  await wall.click('.sheet >> text=Cancel');
  await wall.click('.part .btn >> text=Person');
  await wall.fill('#person input', 'Grandma');
  await wall.waitForSelector('.rows >> text=Slow too', { timeout: 8000 });
  await wall.waitForTimeout(2500);
  assert.equal(await wall.inputValue('#person input'), 'Grandma'); ok('a calendar that finishes late doesn\u2019t close another form');
  await wall.click('[aria-label=Close]');
  await wall.click('.part .rows >> text=Slow too');
  await wall.fill('[placeholder=School]', 'Soccer club');
  await wall.click('.sheet footer >> text=Save');
  await wall.waitForSelector('.sheet', { state: 'detached' });
  for (const name of ['Soccer club', 'Slow']) {
    await wall.click(`.part .rows >> text="${name}"`);
    await wall.click('.sheet >> text=Remove');
    await wall.click('.sheet .btn.danger');
    await wall.waitForSelector(`.part .rows >> text="${name}"`, { state: 'detached' });
  }
  ok('calendars can be renamed and removed');
  await wall.waitForTimeout(500);
  await shot(wall, '21-settings');
  const leaked = await wall.evaluate(async () => (await (await fetch('/api/sync', { method: 'POST', body: JSON.stringify({ since: 0, ops: [] }) })).text()).includes('.ics'));
  assert(!leaked); ok('private calendar links never leave the server');

  await wall.click('nav >> text=Calendar');
  await wall.waitForSelector('.bar >> text=Ski trip');
  await wall.waitForTimeout(300);
  await shot(wall, '22-week-full');
  // Each day as text: its bars, then its events with their times.
  const column = (n) => wall.evaluate((n) => { const head = document.querySelectorAll('.heads .top')[n].getBoundingClientRect(), mid = (head.left + head.right) / 2; return [...[...document.querySelectorAll('.bar')].filter((b) => { const r = b.getBoundingClientRect(); return r.left < mid && r.right > mid; }).map((b) => b.innerText.trim()), ...[...document.querySelectorAll('.hours .day')[n].querySelectorAll('.timed')].map((t) => t.getAttribute('aria-label'))].join(' | '); }, n);
  const tue = await column(2), wed = await column(3), thu = await column(4), fri = await column(5), sat = await column(6), mon = await column(1);
  console.log('   ', [mon, tue, wed, thu, fri, sat].join('\n    '));
  assert(/Local dinner, 7 PM/.test(tue)); ok('a time without a zone stays local');
  assert(/2027-01-02, 7 PM/.test(tue)); ok('an odd title doesn\u2019t break the calendar');
  assert(/Team stand-up, 8:30 AM/.test(tue)); ok('Outlook time zone name');
  assert(/Call with Grandma[^|]*, 3 PM/.test(wed)); ok('New York 6pm is 3pm here');
  assert(/Piano lesson \(moved later\), 5:30 PM/.test(wed) && !/Piano[^|]*, 4 PM/.test(wed)); ok('moved lesson replaces the usual one');
  assert(!/Piano/.test(mon)); ok('skipped lesson is gone');
  assert(/Berlin review[^|]*, 9 AM/.test(thu)); ok('Berlin 6pm is 9am here');
  assert(/Ski trip/.test(thu) && /Ski trip/.test(fri) && /Ski trip/.test(sat)); ok('three-day trip covers three days');
  assert(/Aunt Rosa/.test(sat)); ok('birthday repeats');
  assert(/Late flight[^|]*, 10 PM to 1:30 AM/.test(tue) && !/Late flight/.test(wed)); ok('event past midnight shows on the evening it starts, with both times');
  assert(!/Cancelled/.test(fri)); ok('cancelled event hidden');

  for (const [mode, name] of [['Month', '23-month'], ['Schedule', '24-schedule'], ['Day', '25-day']]) {
    await wall.click(`.tools .choice >> text=${mode}`);
    await wall.waitForTimeout(150);
    await shot(wall, name);
  }
  await wall.click('.tools .choice >> text=Month');
  for (let i = 0; i < 3; i++) await wall.click('[aria-label=Later]');
  assert(/March 2027/.test(await wall.textContent('.tools h1')));
  await wall.click('.cell[aria-label^="March 14"]');
  assert(/6 PM UTC after clocks change/.test((await wall.innerText('.lanes')).replace(/\s+/g, ' '))); ok('correct after clocks change in March');
  await wall.click('.move >> text=Today');
  await wall.click('.tools .choice >> text=Week');

  console.log('birds filter the week');
  await wall.click('.wire .perch >> text=Lily');
  assert.equal(await wall.locator('.day >> text=Team stand-up').count(), 0);
  assert(await wall.isVisible('.day >> text=Swim practice')); ok('only Lily and shared events');
  await shot(wall, '26-filtered');
  await wall.click('.wire .perch >> text=Lily');

  console.log('photos');
  const files = [];
  for (const [i, a] of [[3000, 2000, '#f6b26b', '#f9e3b4', '#2f7f7a'], [2000, 3000, '#7fb7e6', '#e8f3fb', '#4a8a55'], [2400, 1600, '#c79ad9', '#f7d9e6', '#5b5aa8']].entries()) {
    const f = path.join(SHOTS, `photo-${i}.jpg`);
    await picture(browser, f, ...a);
    files.push(f);
  }
  await wall.click('nav >> text=Photos');
  await shot(wall, '27-photos-empty');
  await wall.setInputFiles('input[type=file]', files);
  await wall.waitForSelector('.album button:nth-child(3) img', { timeout: 60000 }); ok('three photos added');
  await wall.setInputFiles('input[type=file]', { name: 'not.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('nope') });
  await wall.waitForSelector('text=couldn\u2019t be opened'); ok('a broken file is explained');
  await wall.waitForTimeout(600);
  await shot(wall, '28-album');
  const sizes = await wall.evaluate(async () => { const out = []; for (const i of document.querySelectorAll('.album img')) { const small = await (await fetch(i.src)).blob(); const big = await (await fetch(i.src.replace('?small', ''))).blob(); out.push([small.size, big.size]); } return out; });
  console.log('    thumb/full bytes', JSON.stringify(sizes));
  assert(sizes.every(([s, b]) => s < 60000 && b > s)); ok('small thumbnails, full photos');

  console.log('parent lock');
  await wall.click('nav >> text=Settings');
  await wall.click('text=Set a PIN');
  for (const n of '2468') await wall.click(`.keys >> text=${n}`);
  await wall.waitForSelector('text=Turn off the lock');
  await wall.click('nav >> text=Calendar');
  await wall.click('nav >> text=Settings');
  await wall.waitForSelector('text=Ask a grown-up');
  for (const n of '1111') await wall.click(`.keys >> text=${n}`);
  await wall.waitForSelector('text=didn\u2019t match');
  await shot(wall, '29-pin');
  for (const n of '2468') await wall.click(`.keys >> text=${n}`);
  await wall.waitForSelector('.settings'); ok('wrong PIN refused, right PIN opens');

  console.log('left alone');
  await wall.click('nav >> text=Groceries');
  const advance = (minutes) => wall.evaluate(async (minutes) => {
    window.__skip += minutes * 60000;
    (await import('/store.js')).saveDevice({}); // looks at the clock again
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, minutes);
  await advance(2.25);
  assert(await wall.isVisible('.quick'));
  await advance(1);
  assert(await wall.isVisible('.week') && !(await wall.isVisible('.rest'))); ok('returns after three idle minutes, not two');
  await advance(2.75);
  await wall.waitForSelector('.rest.slides img', { timeout: 15000 });
  await wall.waitForTimeout(2200);
  await shot(wall, '30-slideshow'); ok('photos after five minutes');
  await wall.click('.rest');
  await wall.waitForSelector('.week'); ok('a tap goes back to the calendar');
  await wall.click('nav >> text=Settings');
  await wall.waitForSelector('text=Ask a grown-up'); ok('locked again after a rest');
  await wall.click('[aria-label=Close]');
  await wall.evaluate(() => (window.__skip += 6.5 * 3600000));
  await wall.waitForSelector('.rest.night', { timeout: 15000 });
  const galaxyAngle = () => wall.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.galaxy img')).transform); return Math.atan2(m.b, m.a); });
  const firstAngle = await galaxyAngle();
  await wall.waitForTimeout(1500);
  assert.notEqual(await galaxyAngle(), firstAngle);
  assert(await wall.evaluate(() => [...document.querySelectorAll('.night img')].every((i) => i.naturalWidth > 0)));
  await shot(wall, '31-night'); ok('at night a galaxy turns behind the clock');
  await wall.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await galaxyAngle(), 0); ok('with Reduce Motion on, it stands still');
  await wall.emulateMedia({ reducedMotion: null });
  await wall.click('.rest');
  await wall.waitForSelector('.rest', { state: 'detached' });
  await shot(wall, '32-evening-dark'); ok('tap wakes it');
  await advance(240);
  assert(await wall.isVisible('.rest.night'));
  await advance(240);
  assert(await wall.isVisible('.rest.slides')); ok('the screen stays dark past midnight and wakes after six');
  await wall.context().storageState({ path: __dirname + '/wall.json' });
  console.log('weather calls:', await wall.evaluate(() => window.__outside.length));
  console.log('problems:', problems.filter((p) => !/style-src/.test(p)).join('\n') || 'none');
  await browser.close();
})().catch((e) => { console.error(String(e.stack).split('\n').slice(0, 30).join('\n')); console.log(problems.filter((p) => !/style-src/.test(p)).join('\n')); process.exit(1); });
