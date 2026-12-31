// Events that are easy to lose or get wrong: past midnight, far away, of someone who was removed, or when saving fails.
const { webkit, chromium, URL_, device, shot, problems } = require('./kit');
const { clockAt } = require('./t2');
const { seed } = require('./seed');
const assert = require('assert');
const ok = (name) => console.log('  ok', name);

(async () => {
  const event = (id, title, start, end, people = []) => ({ id, kind: 'event', data: { title, start, end, allDay: start.length === 10, people, repeat: 'none', until: '', place: '', note: '', count: false } });
  const { code, sync } = await seed({ extra: [
    event('event-old', 'Old recital', '2026-08-12T18:00', '2026-08-12T19:00'),
    event('event-max', 'Karate', '2026-12-29T17:00', '2026-12-29T18:00', ['person-3']),
    event('event-lily', 'Ballet', '2026-12-29T16:00', '2026-12-29T17:00', ['person-2']),
    { id: 'chore-max', kind: 'chore', data: { title: 'Feed the fish', people: ['person-3'], days: [0, 1, 2, 3, 4, 5, 6], date: '', part: 'any', stars: 1, since: '2026-12-01' } },
  ] });
  const saved = async (title) => {
    for (let i = 0; i < 50; i++) {
      const found = (await sync([])).recs.find((r) => r.data.title === title);
      if (found) return found;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`${title} never reached the server`);
  };
  const browser = await webkit.launch();
  const wall = await device(browser, 'wall');
  await clockAt(wall, '2026-12-29T15:40:00-08:00');
  await wall.goto(`${URL_}/#join=${code}`);
  await wall.waitForSelector('.week');
  const title = '[placeholder="Swim practice"]', day = 'input[type=date] >> nth=0', starts = 'input[type=time] >> nth=0', ends = 'input[type=time] >> nth=1';

  console.log('the event form');
  await wall.click('.tools >> text=Event');
  await wall.fill(title, 'Sleepover');
  await wall.fill(starts, '20:00');
  await wall.fill(ends, '01:00');
  await wall.fill(starts, '20:30');
  await wall.fill(day, '2027-01-02');
  assert.equal(await wall.inputValue(ends), '01:30'); ok('moving an event that ends after midnight keeps its length');
  await wall.click('.switch >> text=All day');
  await wall.click('.switch >> text=All day');
  assert.equal(await wall.inputValue(starts), '20:30'); ok('All day on and off keeps the times');
  await wall.click('.shade', { position: { x: 20, y: 400 } });
  assert.equal(await wall.inputValue(title), 'Sleepover'); ok('a tap beside the form keeps what was typed');
  await wall.click('text=Save event');
  const { start, end } = (await saved('Sleepover')).data;
  assert.deepEqual([start, end], ['2027-01-02T20:30', '2027-01-03T01:30']);
  await wall.click('.tools >> text=Event');
  await wall.fill(title, 'Bus');
  await wall.fill(starts, '07:45');
  await wall.fill(ends, '07:45');
  await wall.click('text=Save event');
  await wall.waitForSelector('.day.today .timed >> text=Bus');
  assert.equal(await wall.locator('.bar >> text=Bus').count(), 0); ok('an event can start and end at the same time');

  console.log('far away');
  await wall.click('.tools >> text=Event');
  await wall.fill(title, 'Big trip');
  await wall.fill(day, '2028-03-05');
  await wall.click('.switch >> text=Count down');
  await wall.click('text=Save event');
  await wall.waitForSelector('.counts >> text=432 days to Big trip');
  await wall.click('.tools .choice >> text=Month');
  for (let i = 0; i < 15; i++) await wall.click('[aria-label=Later]');
  await wall.waitForSelector('.cell >> text=Big trip');
  await wall.click('.move >> text=Today');
  for (let i = 0; i < 4; i++) await wall.click('[aria-label=Earlier]');
  await wall.waitForSelector('.cell >> text=Old recital'); ok('events over a year ahead and months ago show');
  await wall.click('.tools .choice >> text=Day');
  await wall.click('.move >> text=Today');

  console.log('when saving fails');
  const kept = (name) => wall.evaluate((name) => JSON.parse(localStorage.getItem(`roost-${name}`)), name);
  await wall.evaluate(() => {
    const real = window.fetch;
    window.fetch = async (url, options) => {
      const answer = await real.call(window, url, options);
      if (url !== '/api/sync' || !options.body.includes('Dentist')) return answer;
      window.fetch = real;
      throw new TypeError('The answer got lost.');
    };
  });
  await wall.click('.tools >> text=Event');
  await wall.fill(title, 'Dentist');
  await wall.click('text=Save event');
  const dentist = await saved('Dentist');
  await sync([{ ...dentist, data: { ...dentist.data, start: '2026-12-31T16:00', end: '2026-12-31T17:00' } }]);
  for (let i = 0; i < 150 && (await kept('outbox')).length; i++) await wall.waitForTimeout(100);
  assert.equal((await saved('Dentist')).data.start, '2026-12-31T16:00'); ok('a change that is sent again doesn\u2019t undo a newer one');
  await wall.evaluate(() => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === 'roost-recs') throw new DOMException('', 'QuotaExceededError');
      return real.call(this, name, value);
    };
  });
  const before = await kept('rev');
  await sync([event('event-late', 'Haircut', '2026-12-29T18:00', '2026-12-29T19:00')]);
  await wall.waitForSelector('text=Haircut', { timeout: 15000 });
  await wall.waitForTimeout(600);
  assert.equal(await kept('rev'), before);
  await wall.reload();
  await wall.waitForSelector('text=Haircut', { timeout: 15000 }); ok('a device whose storage was full catches up later');

  console.log('someone is removed');
  await wall.click('.wire .perch >> text=Max');
  await wall.click('nav >> text=Settings');
  await wall.click('.part .rows >> text=Max');
  await wall.click('.sheet >> text=Remove');
  await wall.waitForSelector('text=Max\u2019s stars, chores and rewards are gone for good.');
  await shot(wall, '220-remove-person');
  await wall.click('text=Keep it');
  assert.equal(await wall.locator('.wire .perch').count(), 4); ok('Roost asks first');
  await wall.click('.part .rows >> text=Mom');
  await wall.click('.sheet >> text=Remove');
  await sync([{ id: 'person-1', kind: 'person', data: null }]); // on another device, at the same moment
  await wall.waitForSelector('.wire >> text=Mom', { state: 'detached', timeout: 15000 });
  await wall.click('.sheet .btn.danger');
  await wall.waitForSelector('.sheet', { state: 'detached' }); ok('two people can remove the same person at once');
  await wall.click('.part .rows >> text=Max');
  await wall.click('.sheet >> text=Remove');
  await wall.click('.sheet .btn.danger');
  await wall.waitForSelector('.wire >> text=Max', { state: 'detached' });
  await wall.click('nav >> text=Calendar');
  await wall.click('.tools .choice >> text=Day');
  assert(await wall.isVisible('.lane:has-text("Everyone") >> text=Karate')); ok('their events stay, under Everyone');
  assert(await wall.isVisible('.lane:has-text("Lily") >> text=Ballet')); ok('and nobody else\u2019s are hidden');
  assert.equal(await wall.evaluate(async () => (await import('/store.js')).all('chore').length), 0);

  console.log('a touch laptop');
  const edge = await chromium.launch({ channel: 'msedge' });
  const laptop = await (await edge.newContext({ viewport: { width: 1280, height: 800 }, screen: { width: 1280, height: 800 }, hasTouch: true })).newPage();
  await laptop.goto(`${URL_}/#join=${code}`);
  await laptop.waitForSelector('.week');
  assert.deepEqual(await laptop.evaluate(async () => [navigator.maxTouchPoints > 0, (await import('/store.js')).store.device.wall]), [true, false]); ok('isn\u2019t taken for the wall screen');

  console.log('problems:', problems.filter((p) => !/style-src/.test(p)).join('\n') || 'none');
  await edge.close();
  await browser.close();
})().catch((e) => { console.error(String(e.stack).split('\n').slice(0, 14).join('\n')); console.log(problems.join('\n')); process.exit(1); });
