const { webkit, URL_, device, shot, problems } = require('./kit');
const { clockAt } = require('./t2');
const assert = require('assert');
const fs = require('fs');
(async () => {
  const code = fs.readFileSync('code.txt', 'utf8').replace(/-/g, '');
  const j = await fetch(URL_ + '/api/join', { method: 'POST', body: JSON.stringify({ code }) });
  const cookie = j.headers.getSetCookie()[0].split(';')[0];
  const sync = async (ops) => (await fetch(URL_ + '/api/sync', { method: 'POST', headers: { cookie }, body: JSON.stringify({ since: 0, ops }) })).json();
  const all = (await sync([])).recs;
  const id = (n) => all.find((r) => r.kind === 'person' && r.data.name === n).id;
  const ev = (k, title, start, end, who) => ({ id: `event-demo-${k}`, kind: 'event', data: { title, start, end, allDay: start.length === 10, people: who.map(id), repeat: 'none' } });
  await sync([ev(1, 'Swim practice', '2026-12-29T17:00', '2026-12-29T18:00', ['Lily']), ...Array.from({ length: 7 }, (_, i) => ev(20 + i, ['Dentist', 'Pick up cake', 'Violin', 'Playdate at Sam\u2019s', 'Call plumber', 'Book club', 'Movie night'][i], `2027-01-01T${String(9 + i).padStart(2, '0')}:00`, `2027-01-01T${String(10 + i).padStart(2, '0')}:00`, [['Mom'], ['Dad'], ['Lily'], ['Max'], ['Dad'], ['Mom', 'Dad'], []][i]))]);
  const browser = await webkit.launch();
  for (const big of [false, true]) {
    const wall = await device(browser, 'wall');
    await clockAt(wall, '2026-12-29T15:40:00-08:00');
    await wall.addInitScript((b) => localStorage.setItem('roost-device', JSON.stringify({ big: b, theme: 'light' })), big);
    await wall.goto(`${URL_}/#join=${code}`);
    await wall.waitForSelector('.bar >> text=Ski trip', { timeout: 20000 });
    await wall.waitForTimeout(800);
    await shot(wall, `70-busy-${big ? 'large' : 'normal'}`);
    assert.equal(await wall.locator('.day >> nth=5 >> .timed').count(), 7);
    await wall.click('.heads .top >> nth=5');
    await wall.waitForSelector('.lanes');
    const titles = (who) => wall.locator(`.lane:has-text("${who}") .ev strong`).allTextContents();
    assert.deepEqual(await titles('Dad'), ['Pick up cake', 'Call plumber', 'Book club']);
    assert.deepEqual(await titles('Mom'), ['Dentist', 'Book club']);
    assert.deepEqual(await titles('Everyone'), ['Ski trip', 'New Year\u2019s Day', 'Movie night']);
    console.log('  ok Day shows the right lanes with', big ? 'large' : 'normal', 'text');
  }
  console.log(problems.filter((p) => !/style-src/.test(p)).join('\n') || 'no problems');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
