// Choosing which devices can open Roost: the list, turning others away, removing one, and coming back after losing a cookie.
const { webkit, chromium, URL_, device, shot, problems } = require('./kit');
const { seed } = require('./seed');
const assert = require('assert');
const ok = (name) => console.log('  ok', name);
const post = (path, body, headers = {}) => fetch(URL_ + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

(async () => {
  const { code, cookie, sync } = await seed();
  const link = `${URL_}/#join=${code}`;
  const wk = await webkit.launch();
  const edge = await chromium.launch({ channel: 'msedge' });
  const open = async (browser, kind) => {
    const p = await device(browser, kind);
    await p.goto(link);
    await p.waitForSelector('.week');
    return p;
  };
  const wall = await open(wk, 'wall');
  const phone = await open(wk, 'phone');
  const safari = await device(wk, 'wall', { home: false });
  await safari.goto(link);
  await safari.click('text=Use it in Safari instead');
  await safari.waitForSelector('.week');
  const pc = await open(edge, 'desk');
  await pc.waitForTimeout(1000);

  const show = async (p) => {
    if (await p.locator('.sheet').count()) await p.keyboard.press('Escape');
    await p.click('nav >> text=Settings');
    await p.click('text=Choose which devices can open Roost');
    await p.waitForSelector('.device');
  };
  const listed = async (p) => (await p.locator('.device span').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  const member = (p) => p.evaluate(async () => (await (await fetch('/api/hello')).json()).member);
  const until = async (what, check) => {
    for (let i = 0; i < 100; i++) {
      if (await check()) return;
      await pc.waitForTimeout(250);
    }
    throw new Error(`waited too long: ${what}`);
  };

  console.log('the list');
  await show(pc);
  const names = await listed(pc);
  assert.equal(names[0], 'Windows PC (Edge) This device');
  assert.deepEqual(names.slice(1).sort(), ['Unknown device Used today', 'iPad (Safari) Used today', 'iPad Used today', 'iPhone Used today']);
  assert.equal(await pc.locator('.device .btn').count(), 0);
  await shot(pc, '240-devices-open'); ok('every device is listed by name, this one first');

  console.log('only these devices');
  const share = (await sync([])).share;
  assert.equal((await fetch(`${URL_}/family/${share}.ics`)).status, 200);
  await pc.click('.sheet .switch');
  await pc.waitForSelector('[aria-label="Remove iPad"]');
  assert.equal(await pc.locator('.device .btn').count(), 4);
  await shot(pc, '241-devices-only'); ok('with the switch on, every other device can be removed');
  for (const body of [{ code }, { code, key: 'a'.repeat(32), name: 'iPad' }]) assert.equal((await post('/api/join', body)).status, 401);
  const stranger = await device(wk, 'phone');
  await stranger.goto(link);
  await stranger.waitForSelector('text=only lets in devices its family chose');
  assert.equal(await member(stranger), false);
  await shot(stranger, '242-turned-away'); ok('another device is turned away, even with the right family code');
  assert.equal((await fetch(`${URL_}/family/${share}.ics`)).status, 404); ok('the calendar link for phones is off too');

  await wall.click('nav >> text=Groceries');
  await wall.fill('.quick input', 'Apples');
  await wall.press('.quick input', 'Enter');
  await pc.keyboard.press('Escape');
  await pc.click('nav >> text=Groceries');
  await pc.waitForSelector('.item >> text=Apples', { timeout: 20000 }); ok('the chosen devices keep working together');
  await pc.click('nav >> text=Settings');
  await pc.waitForSelector('text=Only the devices you chose can open this Roost.');
  await pc.click('text=Add a phone or tablet');
  await pc.waitForSelector('text=To add another one, first turn off');
  assert.equal(await pc.locator('.qr').count(), 0);
  assert.equal((await pc.innerText('.code')).replace(/\W/g, ''), code);
  await pc.click('text=Cancel');
  await pc.click('text=See Roost events on your phone');
  await pc.waitForSelector('text=This is off');
  assert.equal(await pc.locator('.sheet input').count(), 0); ok('Settings says so, and how to add another device');
  await safari.click('nav >> text=Settings');
  await safari.click('text=Put Roost on this Home Screen');
  await safari.waitForSelector('text=The icon counts as a new device');
  await safari.keyboard.press('Escape'); ok('so does the iPad, before its Home Screen icon would be turned away');

  console.log('losing things');
  await wall.context().clearCookies();
  assert.equal(await member(wall), false);
  await until('the iPad to come back', () => member(wall));
  assert(await wall.isVisible('.item >> text=Apples')); ok('an iPad that lost its cookie comes back by itself');
  await pc.evaluate(() => localStorage.clear());
  await pc.goto('about:blank');
  await pc.goto(link);
  await pc.waitForSelector('.week');
  await show(pc);
  assert.deepEqual((await listed(pc)).filter((n) => /^(Windows|iPad (?!\())/.test(n)), ['Windows PC (Edge) This device', 'iPad Used today']); ok('a PC whose storage was cleared can join again, and nothing is listed twice');

  console.log('removing');
  await pc.click('[aria-label="Remove iPhone"]');
  await pc.click('text=Keep it');
  await pc.waitForSelector('[aria-label="Remove iPhone"]');
  await pc.click('[aria-label="Remove iPhone"]');
  await pc.click('.sheet .btn.danger');
  await pc.waitForSelector('.device');
  assert(!(await listed(pc)).some((n) => n.startsWith('iPhone')));
  await phone.waitForSelector('text=Join your family', { timeout: 25000 });
  assert.deepEqual(await phone.evaluate(() => Object.keys(localStorage).filter((k) => k !== 'roost-device')), []); ok('a removed phone is signed out and keeps nothing of the family');
  await phone.fill('.code-input', code);
  await phone.click('.btn.large');
  await phone.waitForSelector('text=only lets in devices its family chose'); ok('and the family code doesn\u2019t bring it back');
  await pc.click('[aria-label="Remove Unknown device"]');
  await pc.click('.sheet .btn.danger');
  await pc.waitForSelector('.device');
  assert.equal((await post('/api/sync', { since: 0, ops: [] }, { cookie })).status, 401); ok('a device without a name can be removed too');
  const self = await pc.evaluate(async () => {
    const ask = async (body) => (await fetch('/api/devices', { method: 'POST', headers: { 'content-type': 'application/json' }, body })).json();
    const mine = (await ask('{}')).devices.find((d) => d.here).id;
    for (const odd of ['null', '[]', '{oops', '{"only":"yes"}']) await ask(odd);
    return ask(JSON.stringify({ remove: mine }));
  });
  assert(self.only && self.devices[0].here && self.devices.length === 3); ok('nobody can lock themselves out, and odd requests change nothing');

  console.log('letting others in again');
  await pc.click('.sheet .switch');
  await pc.waitForSelector('[aria-label^=Remove]', { state: 'detached' });
  await stranger.fill('.code-input', code);
  await stranger.click('.btn.large');
  await stranger.waitForSelector('.week');
  assert.equal((await fetch(`${URL_}/family/${share}.ics`)).status, 200); ok('with the switch off, a new phone can join and the calendar link works again');
  await pc.evaluate(async () => {
    const { devices } = await import('/store.js');
    for (const d of await devices({ only: true })) if (!d.here) await devices({ remove: d.id });
  });
  assert.equal((await post('/api/join', { code })).status, 401);
  await pc.keyboard.press('Escape');
  await pc.click('text=Remove Roost from this device');
  await pc.waitForSelector('text=one of them also has to let this one in again');
  await pc.click('.sheet .btn.danger');
  await pc.waitForSelector('text=Join your family');
  await pc.fill('.code-input', code);
  await pc.click('.btn.large');
  await pc.waitForSelector('.week');
  assert.equal((await post('/api/join', { code })).status, 401); ok('after the last device leaves, the family code works once more, and then only that device is in');
  for (const [m, body] of [['GET'], ['POST', '{"only":true}']]) assert.equal((await fetch(URL_ + '/api/devices', { method: m, body })).status, 401); ok('strangers can\u2019t see or change the list');

  console.log('problems:', problems.filter((p) => !/style-src|status of 401/.test(p)).join('\n') || 'none');
  await wk.close();
  await edge.close();
})().catch((e) => { console.error(String(e.stack).split('\n').slice(0, 12).join('\n')); console.log(problems.filter((p) => !/style-src/.test(p)).slice(-5).join('\n')); process.exit(1); });
