// Fills an empty Roost with a believable family week and takes the guide's pictures.
const { chromium, webkit, URL_, device, problems, outside } = require('./kit');
const { clockAt } = require('./t2');
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, 'guide');
fs.mkdirSync(OUT, { recursive: true });
const AT = '2026-12-29T16:12:00-08:00';

async function photo(browser, file, w, h, sky1, sky2, hill, front) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" style="position:fixed;inset:0;width:100%;height:100%">
    <defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="${sky1}"/><stop offset="1" stop-color="${sky2}"/></linearGradient></defs>
    <rect width="1200" height="800" fill="url(#s)"/><circle cx="860" cy="230" r="78" fill="#fff4cf"/>
    <path d="M0 520 260 330l170 130 180-190 260 240 330-150v440H0Z" fill="${hill}" opacity=".75"/><path d="M0 640q300-120 620-20t580-60v240H0Z" fill="${front}"/>
    <g fill="${front}">${[[150, 500, 1], [265, 560, .7], [1010, 430, 1.05], [1115, 500, .75]].map(([x, y, s]) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 0l-36 62h18l-40 70h18l-44 74h168l-44-74h18l-40-70h18Z"/>`).join('')}</g></svg>`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 92 });
  await page.close();
}

(async () => {
  const edge = await chromium.launch({ channel: 'msedge' });
  const start = await device(edge, 'desk');
  await start.goto(URL_);
  await start.waitForSelector('.paper');
  await start.setViewportSize({ width: 1280, height: 1000 });
  const add = async (name, color, animal, kid, last) => {
    await start.fill('input', name);
    await start.click(`[aria-label="${color}"]`);
    await start.click(`.animals >> text=${animal}`);
    await start.click(`text=${kid ? 'Kid' : 'Grown-up'}`);
    if (!last) await start.click('text=Add another person');
  };
  await add('Dad', 'Blue', 'Bear', false); await add('Mom', 'Pink', 'Fox', false); await add('Lily', 'Yellow', 'Cat', true); await add('Max', 'Green', 'Dinosaur', true, true);
  await start.locator('.paper').screenshot({ path: `${OUT}/family.png` });
  await start.click('text=Start using Roost');
  await start.waitForSelector('.qr path');
  await start.waitForTimeout(500);
  const code = (await start.textContent('.code')).trim();
  fs.writeFileSync(__dirname + '/code.txt', code);
  // the guide shows a sample address and code, never real ones
  await start.evaluate(() => { document.querySelector('.address').textContent = 'roost.your-name.workers.dev'; document.querySelector('.code').textContent = 'ABCD-EFGH-JKLM'; });
  await start.locator('.sheet').screenshot({ path: `${OUT}/qr.png` });

  const join = await fetch(URL_ + '/api/join', { method: 'POST', body: JSON.stringify({ code }) });
  const cookie = join.headers.getSetCookie()[0].split(';')[0];
  const sync = async (ops) => (await fetch(URL_ + '/api/sync', { method: 'POST', headers: { cookie }, body: JSON.stringify({ since: 0, ops }) })).json();
  const all = (await sync([])).recs;
  const id = Object.fromEntries(all.filter((r) => r.kind === 'person').map((r) => [r.data.name, r.id]));
  let n = 0;
  const ev = (title, day, from, to, who, more = {}) => ({ id: `event-d${n++}`, kind: 'event', data: { title, allDay: !from, start: from ? `${day}T${from}` : day, end: from ? `${day}T${to}` : to, people: who.map((w) => id[w]), repeat: 'none', place: '', note: '', ...more } });
  const meal = (day, slot, text) => ({ id: `meal:${day}:${slot}`, kind: 'meal', data: { text, date: day, recipe: null } });
  const chore = (key, icon, title, who, part, stars, days = [0, 1, 2, 3, 4, 5, 6]) => ({ id: `chore-${key}`, kind: 'chore', data: { title, icon, people: who.map((w) => id[w]), days, date: '', since: '2026-12-01', part, stars, order: n++ } });
  const done = (key, day, who, stars) => ({ id: `done:chore-${key}:${day}:${id[who]}`, kind: 'done', data: { person: id[who], chore: `chore-${key}`, date: day, stars } });
  const item = (list, text, ticked) => ({ id: `item-d${n++}`, kind: 'item', data: { list, text, done: !!ticked, at: n } });
  const D = (d) => `2026-12-${d}`;
  await sync([
    { id: 'settings', kind: 'setting', data: { firstDay: 0, hour24: false, fahrenheit: true, place: { name: 'Redmond', area: 'Washington, United States', lat: 47.67, lon: -122.12 } } },
    ev('Brunch at Grandma\u2019s', D(27), '11:00', '13:00', []),
    ev('Dentist', D(28), '10:30', '11:15', ['Max', 'Mom']), ev('Piano lesson', D(28), '16:00', '16:45', ['Lily'], { repeat: 'week' }),
    ev('Team call', D(29), '09:00', '09:30', ['Dad']), ev('Swim practice', D(29), '17:00', '18:00', ['Lily'], { place: 'City pool' }), ev('Book club', D(29), '19:30', '21:00', ['Mom']),
    ev('Story time at the library', D(30), '10:00', '11:00', ['Max']), ev('Car service', D(30), '14:00', '15:00', ['Dad']),
    ev('New Year\u2019s Eve party', D(31), '18:30', '21:00', []),
    ev('New Year\u2019s Day', '2027-01-01', '', '2027-01-02', []), ev('Hike with the Parks', '2027-01-01', '13:00', '16:00', []),
    ev('Soccer', '2027-01-02', '09:30', '11:00', ['Max', 'Dad'], { repeat: 'week' }), ev('Sleepover at Ava\u2019s', '2027-01-02', '17:00', '20:00', ['Lily']),
    ev('Beach trip', '2027-01-15', '', '2027-01-19', [], { count: true }), ev('Dad\u2019s birthday', '2027-01-06', '', '2027-01-07', ['Dad'], { repeat: 'year', count: true }),
    ev('Ice skating', '2027-01-04', '14:00', '15:30', ['Lily', 'Max']), ev('Parent evening', '2027-01-07', '18:00', '19:00', ['Mom', 'Dad']),
    meal(D(27), 'dinner', 'Roast veggies'), meal(D(28), 'dinner', 'Pasta night'), meal(D(29), 'dinner', 'Veggie tacos'), meal(D(30), 'dinner', 'Chicken curry'), meal(D(31), 'dinner', 'Fondue'), meal('2027-01-01', 'dinner', 'Leftovers'), meal('2027-01-02', 'dinner', 'Pizza'),
    meal(D(29), 'breakfast', 'Pancakes'), meal(D(29), 'lunch', 'Soup and rolls'), meal(D(30), 'breakfast', 'Oatmeal'), meal(D(31), 'lunch', 'Grilled cheese'), meal('2027-01-01', 'breakfast', 'Waffles'), meal('2027-01-02', 'lunch', 'Sandwiches'), meal(D(28), 'snack', 'Apple slices'), meal(D(30), 'snack', 'Popcorn'),
    chore('bed', '🛏️', 'Make the bed', ['Lily', 'Max'], 'morning', 1), chore('teeth', '🪥', 'Brush teeth', ['Max'], 'morning', 1), chore('piano', '🎹', 'Practice piano', ['Lily'], 'afternoon', 2), chore('table', '🍽️', 'Set the table', ['Lily'], 'evening', 1),
    chore('dog', '🐶', 'Feed the dog', ['Max'], 'evening', 2), chore('toys', '🧸', 'Tidy up toys', ['Max'], 'evening', 1), chore('trash', '🗑️', 'Take out the trash', ['Dad'], 'evening', 1, [2, 5]), chore('laundry', '🧺', 'Fold the laundry', ['Dad'], 'any', 1), chore('plants', '🪴', 'Water the plants', ['Mom'], 'any', 1, [2, 5]), chore('lunch', '🥪', 'Pack snacks', ['Mom'], 'morning', 1),
    ...[21, 22, 23, 24, 26, 27, 28].flatMap((d) => [done('bed', D(d), 'Lily', 1), done('piano', D(d), 'Lily', 2), done('bed', D(d), 'Max', 1), done('dog', D(d), 'Max', 2)]),
    done('bed', D(29), 'Lily', 1), done('piano', D(29), 'Lily', 2), done('table', D(29), 'Lily', 1), done('bed', D(29), 'Max', 1), done('teeth', D(29), 'Max', 1), done('lunch', D(29), 'Mom', 1),
    { id: 'reward-1', kind: 'reward', data: { title: 'Pick the movie', icon: '🍿', cost: 10, people: [id.Lily, id.Max] } }, { id: 'reward-2', kind: 'reward', data: { title: 'Ice cream trip', icon: '🍦', cost: 25, people: [id.Lily, id.Max] } }, { id: 'reward-3', kind: 'reward', data: { title: 'Sleep in on Sunday', icon: '😴', cost: 5, people: [id.Dad, id.Mom] } },
    item('list-groceries', 'Tortillas'), item('list-groceries', 'Black beans'), item('list-groceries', 'Avocados'), item('list-groceries', 'Oat milk'), item('list-groceries', 'Bananas'), item('list-groceries', 'Dog food'), item('list-groceries', 'Eggs', true), item('list-groceries', 'Coffee', true),
    item('list-todo', 'Return library books'), item('list-todo', 'Book the ferry'), { id: 'list-pack', kind: 'list', data: { name: 'Beach packing', color: 1, order: 2 } }, item('list-pack', 'Sunscreen'), item('list-pack', 'Towels'), item('list-pack', 'Snorkels'),
  ]);

  const files = [];
  for (const [i, a] of [[3000, 2000, '#f3a66b', '#fbe6bd', '#6a7fa8', '#20494f'], [2600, 1734, '#79b4e3', '#e9f4fb', '#5f9a7a', '#1f5a4a'], [2400, 1600, '#b99ad6', '#f8dbe3', '#7f76b5', '#2c3b63'], [2400, 1600, '#8fd0c6', '#f3f6e4', '#4f9c94', '#14484c']].entries()) { const f = `${OUT}/p${i}.jpg`; await photo(edge, f, ...a); files.push(f); }
  await start.click('text=Done');

  const days = Array.from({ length: 10 }, (_, i) => { const d = new Date(2026, 11, 29 + i); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const forecast = JSON.stringify({ current: { temperature_2m: 46, weather_code: 2, is_day: 1 }, daily: { time: days, weather_code: [2, 61, 3, 0, 1, 61, 3, 45, 1, 0], temperature_2m_max: [48, 45, 44, 47, 50, 46, 41, 43, 46, 49], temperature_2m_min: [38, 37, 36, 35, 36, 30, 32, 35, 37, 38] } });
  const take = async (browser, kind, engine) => {
    const page = await device(browser, kind);
    await clockAt(page, AT);
    await page.addInitScript(() => { localStorage.setItem('roost-device', JSON.stringify({ theme: 'light' })); });
    await outside(page, [['//api.open-meteo', JSON.parse(forecast)]]);
    await page.goto(`${URL_}/#join=${code.replace(/-/g, '')}`);
    await page.waitForSelector('.day >> text=Swim practice');
    await page.waitForSelector('.weather');
    if (kind === 'wall') { await page.click('nav >> text=Photos'); await page.setInputFiles('input[type=file]', files); await page.waitForSelector('.album button:nth-child(4) img', { timeout: 60000 }); await page.click('nav >> text=Calendar'); }
    await page.waitForTimeout(600);
    const snap = (name) => page.screenshot({ path: `${OUT}/${engine}-${kind}-${name}.png` });
    await snap('week');
    const go = async (view, name) => {
      if (kind === 'phone' && ['Stars', 'Photos', 'Settings'].includes(view)) { await page.click('nav .more'); await page.click(`.sheet .rows >> text=${view}`); } else await page.click(`nav >> text=${view}`);
      await page.waitForTimeout(350);
      await snap(name);
    };
    await go('Chores', 'chores'); await go('Meals', 'meals'); await go('Lists', 'lists'); await go('Stars', 'stars'); await go('Photos', 'photos'); await go('Settings', 'settings');
    await page.click('nav >> text=Calendar');
    for (const m of ['Day', 'Month', 'Schedule']) { await page.click(`.tools .choice >> text=${m}`); await page.waitForTimeout(200); await snap(m.toLowerCase()); }
    if (kind === 'wall') {
      await page.evaluate(async () => (await import('/store.js')).saveDevice({ theme: 'dark', mode: 'week' })); await page.click('nav >> text=Calendar'); await page.waitForTimeout(400); await snap('dark'); await page.click('nav >> text=Chores'); await page.waitForTimeout(300); await snap('dark-chores');
      await page.evaluate(async () => (await import('/store.js')).saveDevice({ theme: 'light' }));
      await page.click('nav >> text=Photos');
      await page.click('.tools >> text=Play');
      await page.waitForSelector('.slides img'); await page.waitForTimeout(2200);
      await snap('slideshow');
      await page.click('.rest');
      await page.evaluate(() => (window.__skip += 6 * 3600000));
      await page.waitForSelector('.rest.night', { timeout: 15000 });
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await page.waitForTimeout(300);
      await snap('night');
    }
    await page.context().close();
  };
  await take(edge, 'wall', 'edge'); await take(edge, 'phone', 'edge');
  const safari = await device(edge, 'wall', { home: false });
  await safari.addInitScript(() => localStorage.setItem('roost-device', JSON.stringify({ theme: 'light' })));
  await safari.goto(`${URL_}/#join=${code.replace(/-/g, '')}`);
  await safari.waitForSelector('.steps');
  await safari.locator('.paper').screenshot({ path: `${OUT}/homesteps.png` });
  await edge.close();
  const wk = await webkit.launch();
  await take(wk, 'wall', 'webkit');
  await wk.close();
  console.log('pictures:', fs.readdirSync(OUT).length, '| problems:', problems.filter((p) => !/style-src/.test(p)).join('\n') || 'none');
  process.exit(0);
})().catch((e) => { console.error(e); console.log(problems.join('\n')); process.exit(1); });
