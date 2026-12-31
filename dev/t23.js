// US and China: holidays, days off and China's time.
const { webkit, URL_, device, shot, problems } = require('./kit');
const { clockAt } = require('./t2');
const { seed } = require('./seed');
const assert = require('assert');
const ok = (name) => console.log('  ok', name);

// The weekdays off in the US government's own list on opm.gov, from 2026 to 2030.
const US_OFF = `2026-01-01 2026-01-19 2026-02-16 2026-05-25 2026-06-19 2026-07-03 2026-09-07 2026-10-12 2026-11-11 2026-11-26 2026-12-25
  2027-01-01 2027-01-18 2027-02-15 2027-05-31 2027-06-18 2027-07-05 2027-09-06 2027-10-11 2027-11-11 2027-11-25 2027-12-24 2027-12-31
  2028-01-17 2028-02-21 2028-05-29 2028-06-19 2028-07-04 2028-09-04 2028-10-09 2028-11-10 2028-11-23 2028-12-25
  2029-01-01 2029-01-15 2029-02-19 2029-05-28 2029-06-19 2029-07-04 2029-09-03 2029-10-08 2029-11-12 2029-11-22 2029-12-25
  2030-01-01 2030-01-21 2030-02-18 2030-05-27 2030-06-19 2030-07-04 2030-09-02 2030-10-14 2030-11-11 2030-11-28 2030-12-25`.split(/\s+/);
// China's days off in 2027, as announced on www.gov.cn.
const CHINA_OFF = [['01-01', 3], ['02-05', 9], ['04-03', 3], ['05-01', 5], ['06-09', 1], ['09-15', 1], ['10-01', 7]];

const event = (id, title, start, end, people = []) => ({ id, kind: 'event', data: { title, start, end, allDay: start.length === 10, people, repeat: 'none', until: '', place: '', note: '', count: false } });
const texts = (page, selector) => page.locator(selector).allInnerTexts().then((all) => all.map((t) => t.replace(/\s+/g, ' ').trim()));

(async () => {
  console.log('the dates');
  const { holidays } = await import('../public/holidays.js');
  const { addDays, fromKey } = await import('../public/time.js');
  const us = holidays('2026-01-01', '2031-01-01', { usHolidays: true }).filter((h) => h.off && fromKey(h.first).getDay() % 6);
  assert.deepEqual(us.map((h) => h.first).sort(), US_OFF); ok('US days off are those of the government\u2019s list');
  const china = holidays('2027-01-01', '2027-12-31', { chinaHolidays: true });
  const off = china.filter((h) => h.off).flatMap((h) => Array.from({ length: 366 }, (_, i) => addDays(h.first, i)).filter((day) => day <= h.last));
  assert.deepEqual(off.sort(), CHINA_OFF.flatMap(([first, days]) => Array.from({ length: days }, (_, i) => addDays(`2027-${first}`, i)))); ok('so are China\u2019s, and no day is listed twice');
  const newYear = (year) => holidays(`${year}-01-01`, `${year}-03-01`, { chinaHolidays: true }).find((h) => h.title === 'Chinese New Year').first;
  assert.deepEqual([2027, 2030].map(newYear), ['2027-02-06', '2030-02-03']); ok('Chinese New Year is right in the years browsers get wrong');

  const { code, sync } = await seed({ extra: [
    event('event-call', 'Call Grandma', '2027-01-02T17:00', '2027-01-02T18:00'),
    event('event-spring', 'Call in spring', '2027-03-15T09:00', '2027-03-15T10:00'),
    ...[1, 2, 3].map((i) => event(`event-${i}`, `Visit ${i}`, `2027-02-06T1${i}:00`, `2027-02-06T1${i}:30`)),
  ] });
  const browser = await webkit.launch();
  const open = async (kind, at, { zone, look = {} } = {}) => {
    const page = await device(browser, kind, { zone });
    await page.addInitScript((look) => localStorage.setItem('roost-device', JSON.stringify(look)), look);
    await clockAt(page, at);
    await page.goto(`${URL_}/#join=${code}`);
    await page.waitForSelector('.week');
    return page;
  };

  console.log('on the wall');
  const wall = await open('wall', '2026-12-29T16:12:00-08:00');
  assert.deepEqual(await texts(wall, '.second'), ['China 8:12 AM Wed']);
  assert.deepEqual(await texts(wall, '.hour >> nth=0'), ['8 AM']); ok('China\u2019s time is under the clock, and the week keeps its own hours');
  assert.deepEqual(await texts(wall, '.bar'), ['New Year\u2019s Day', 'Days off in China']);
  assert.equal(await wall.getAttribute('.bar >> text=New Year >> .flags', 'aria-label'), 'US and China');
  await wall.click('.bar >> text=New Year');
  await wall.waitForSelector('text=Public holiday in the US and China');
  await wall.waitForSelector('text=China is off from Friday, January 1 to Sunday, January 3.'); ok('a holiday both countries have shows once, and says how long China is off');
  await wall.click('[aria-label=Close]');
  await wall.click('.timed >> text=Call Grandma');
  await wall.waitForSelector('text=China: Sunday, January 3, 9 AM to 10 AM');
  await wall.click('.sheet >> text=Change');
  await wall.fill('input[type=time] >> nth=0', '23:30');
  await wall.waitForSelector('text=China: Sunday, 3:30 PM to 4:30 PM'); ok('an event tells its hours in China, also while someone picks the time');
  await wall.click('.sheet >> text=Cancel');

  console.log('Chinese New Year');
  await wall.click('.tools .choice >> text=Month');
  for (let i = 0; i < 2; i++) await wall.click('[aria-label=Later]');
  await wall.waitForSelector('[aria-label="February 6, Chinese New Year, 3 events"]');
  assert.deepEqual(await texts(wall, '[aria-label^="February 6,"] > :not(.num)'), ['Chinese New Year', 'Visit 1', '2 more']);
  assert.equal(await wall.locator('[aria-label="February 10, Days off in China, 0 events"]').count(), 1); ok('Month names the holidays and still fits the events');
  await shot(wall, '230-new-year-month');
  await wall.click('.tools .choice >> text=Schedule');
  assert.deepEqual((await texts(wall, '.ev.holiday')).filter((t) => /Chinese|to Sat/.test(t)), ['Chinese New Year\u2019s Eve', 'Chinese New Year', 'Days off in China to Sat, Feb 13']); ok('Schedule lists a long break once');

  console.log('with the photos');
  await wall.click('nav >> text=Photos');
  await wall.setInputFiles('input[type=file]', `${__dirname}/photos/a-sunset.jpg`);
  await wall.waitForSelector('.album img');
  await wall.click('.tools >> text=Play');
  await wall.waitForSelector('.slides img');
  const after = async (days) => {
    await wall.evaluate((days) => {
      window.__skip += days * 86400000;
      document.dispatchEvent(new Event('visibilitychange'));
    }, days);
    await wall.waitForTimeout(200);
    return (await texts(wall, '.slides .big-clock > span')).slice(2);
  };
  assert.deepEqual(await after(0), ['New Year\u2019s Day in 3 days']);
  assert.equal(await wall.getAttribute('.slides .flags', 'aria-label'), 'US and China');
  assert.deepEqual(await after(2), ['New Year\u2019s Day tomorrow']);
  assert.deepEqual(await after(1), ['New Year\u2019s Day']);
  assert.deepEqual(await after(1), ['Martin Luther King Jr. Day in 16 days', 'Days off in China to Sunday']);
  assert.deepEqual(await after(2), ['Martin Luther King Jr. Day in 14 days', 'Chinese New Year\u2019s Eve in 32 days']); ok('today\u2019s holiday or the next one shows, for each country');
  await wall.click('.rest');

  console.log('when the US changes its clocks');
  const spring = await open('wall', '2027-03-13T10:30:00-08:00');
  assert.deepEqual(await texts(spring, '.second'), ['China 2:30 AM Sun']);
  await spring.click('[aria-label=Later]');
  await spring.click('.timed >> text=Call in spring');
  await spring.waitForSelector('text=China: Tuesday, March 16, 12 AM to 1 AM'); ok('China is one hour closer, and its clock stays right');

  console.log('on a trip to China');
  // Not the wall screen: that one hangs at home and sets the family's time zone.
  const trip = await open('upright', '2026-12-29T16:12:00-08:00', { zone: 'Asia/Shanghai', look: { wall: false } });
  await trip.waitForSelector('.second >> text=US 4:12 PM Tue');
  await trip.click('.timed >> text=Call Grandma');
  assert.equal(await trip.locator('.sheet >> text=China:').count(), 0); ok('the second clock is the one at home, and events keep their times');

  console.log('switches');
  const phone = await open('phone', '2026-12-29T16:12:00-08:00');
  await phone.waitForSelector('.ev.holiday >> text=Days off in China');
  await wall.click('nav >> text=Settings');
  await wall.click('.switch >> text=China holidays');
  await phone.waitForSelector('.ev.holiday >> text=Days off in China', { state: 'detached', timeout: 15000 });
  assert.equal(await phone.getAttribute('.ev.holiday .flags', 'aria-label'), 'US');
  await wall.click('.switch >> text=US holidays');
  await wall.click('.switch >> text=China time');
  await phone.waitForSelector('.second', { state: 'detached', timeout: 15000 });
  assert.equal(await phone.locator('.holiday').count(), 0); ok('turn each part off on every device');

  console.log('problems:', problems.filter((p) => !/style-src/.test(p)).join('\n') || 'none');
  await browser.close();
})().catch((e) => { console.error(String(e.stack).split('\n').slice(0, 14).join('\n')); console.log(problems.join('\n')); process.exit(1); });
