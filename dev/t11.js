const { webkit, URL_, device, shot, problems } = require('./kit');
const fs = require('fs');
const assert = require('assert');
const ok = (name) => console.log('  ok', name);
const openTown = async (page, phone) => {
  if (phone) { await page.click('nav .more'); await page.click('.sheet .rows >> text=Settings'); } else await page.click('nav >> text=Settings');
  if (await page.waitForSelector('.keys', { timeout: 1500 }).catch(() => null)) for (const n of '2468') await page.click(`.keys >> text=${n}`);
  await page.click('text=/Set your town|Weather for/');
  await page.waitForSelector('.sheet input');
};
const towns = async (page) => (await page.locator('.sheet .rows li').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
const settled = async (page, text) => { await page.fill('.sheet input', text); await page.waitForTimeout(1800); return towns(page); };
(async () => {
  const browser = await webkit.launch();
  const first = await device(browser, 'desk');
  await first.goto(URL_);
  await first.waitForSelector('.paper');
  let code;
  if (await first.isVisible('text=Join your family')) code = fs.readFileSync(__dirname + '/code.txt', 'utf8').trim();
  else {
    await first.fill('input', 'Dad');
    await first.click('text=Start using Roost');
    await first.waitForSelector('.qr path');
    code = (await first.textContent('.code')).trim();
    fs.writeFileSync(__dirname + '/code.txt', code);
  }
  const link = `${URL_}/#join=${code.replace(/-/g, '')}`;

  console.log('typing');
  const slow = await device(browser, 'wall');
  await slow.context().addInitScript(() => delete Navigator.prototype.serviceWorker);
  const asked = [];
  const town = (id, name, admin1) => ({ id, name, admin1, country: 'United States', country_code: 'US', feature_code: 'PPL', latitude: 40 + id, longitude: -100 });
  await slow.context().route('https://geocoding-api.open-meteo.com/**', async (r) => {
    const name = new URL(r.request().url()).searchParams.get('name');
    asked.push(name);
    if (name === 'Redm') await new Promise((d) => setTimeout(d, 1500));
    const results = name === 'Redm' ? [town(1, 'Redmon', 'Illinois')] : name.startsWith('Redmond') ? [town(2, 'Redmond', 'Washington'), town(3, 'Redmond', 'Oregon')] : undefined;
    await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ results }) }).catch(() => {});
  });
  await slow.goto(link);
  await slow.waitForSelector('.week');
  await openTown(slow);
  await slow.type('.sheet input', 'Redmond', { delay: 40 });
  await slow.waitForSelector('.sheet .rows li');
  assert.deepEqual(asked, ['Redmond']); ok('one lookup after a fast typist, not seven');
  assert.deepEqual(await towns(slow), ['Redmond Washington, United States', 'Redmond Oregon, United States']);
  await slow.fill('.sheet input', '');
  await slow.waitForTimeout(400);
  assert.equal((await towns(slow)).length, 0); ok('clearing the box clears the list');
  await slow.fill('.sheet input', 'Redm');
  await slow.waitForTimeout(500);
  await slow.fill('.sheet input', 'Redmond');
  await slow.waitForSelector('.rows >> text=Washington');
  await slow.waitForTimeout(1500);
  assert((await towns(slow))[0].startsWith('Redmond Washington')); ok('a slow, older answer doesn\u2019t replace the newer one');
  await slow.fill('.sheet input', 'Zzyzx');
  await slow.waitForSelector('text=No town matches that'); ok('no match is explained');
  await slow.context().unroute('https://geocoding-api.open-meteo.com/**');
  await slow.context().route('https://geocoding-api.open-meteo.com/**', (r) => r.abort());
  await slow.fill('.sheet input', 'Seattle');
  await slow.waitForSelector('text=can\u2019t look up towns right now'); ok('no internet is explained');
  await slow.focus('.sheet input');
  await slow.keyboard.press('Enter');
  assert.equal(await slow.evaluate(() => document.activeElement.tagName), 'BODY'); ok('Return hides the keyboard, so the whole list shows');

  console.log('the live service');
  const wall = await device(browser, 'wall');
  await wall.goto(link);
  await wall.waitForSelector('.week');
  await openTown(wall);
  for (const [text, want, within = 3] of [['Redm', /^Redmond Washington/, 1], ['Seat', /^Seattle Washington/], ['Redmond WA', /^Redmond Washington/], ['redmond wash', /^Redmond Washington/], ['San Francisco CA', /^San Francisco California/], ['St. Louis MO', /^St Louis Missouri/], ['St Paul MN', /^Saint Paul Minnesota/], ['St Petersburg', /^St\. Petersburg Florida/], ['St. Petersburg FL', /^St\. Petersburg Florida/], ['St Charl', /^Saint Charles Missouri/], ['Ft Worth', /^Fort Worth Texas/], ['mt vernon wa', /^Mount Vernon Washington/], ['Bellevue, W', /^Bellevue Washington/], ['Bellevue w', /^Bellevue Washington/], ['Salt Lake Cit', /^Salt Lake City Utah/], ['98052', /^Redmond WA 98052$/, 1], ['06042', /^Manchester CT 06042$/, 1], ['06042-1234', /^Manchester CT 06042$/, 1], ['98110', /^Bainbridge Island WA/, 1], ['02134', /^Allston MA/, 1], ['99501', /^Anchorage AK/, 1], ['Paris France', /^Paris .*France/], ['Mercer Is', /^Mercer Island Washington/]]) {
    // The live service is sometimes slow, so wait for its answer rather than for a fixed time.
    let list = await settled(wall, text); const asked = Date.now(); while (!list.slice(0, within).some((t) => want.test(t)) && Date.now() - asked < 15000) { await wall.waitForTimeout(300); list = await towns(wall); }
    const at = list.findIndex((t) => want.test(t));
    console.log(`    ${text.padEnd(18)} ${list.slice(0, 3).join('  |  ')}`);
    assert(at >= 0 && at < within, `${text}: wanted ${want} near the top of ${JSON.stringify(list)}`);
    assert(list.length <= 6);
  }
  ok('the right town is in the first three every time');
  const asked0 = Date.now(); await wall.fill('.sheet input', '00000'); await wall.waitForSelector('text=No town has that ZIP code', { timeout: 15000 }); console.log(`    the answer for 00000 took ${((Date.now() - asked0) / 1000).toFixed(1)} s`); assert.deepEqual(await towns(wall), []); ok('a ZIP code that doesn\u2019t exist is explained');
  await settled(wall, '9802'); assert.equal(await wall.locator('text=/^No town/').count(), 0); ok('no error while someone is still typing the digits');
  await wall.fill('.sheet input', 'Redm');
  const redmond = '.rows button:has-text("Redmond"):has-text("Washington")';
  await wall.waitForSelector(redmond);
  await shot(wall, '80-town-suggestions');
  await wall.click(redmond);
  await wall.waitForSelector('text=Weather for Redmond');
  await wall.waitForSelector('.weather'); ok('picking one sets the weather');

  const phone = await device(browser, 'phone');
  await phone.goto(link);
  await phone.waitForSelector('.week');
  await openTown(phone, true);
  await settled(phone, 'Seat');
  await shot(phone, '82-town-phone');
  console.log('problems:', problems.filter((p) => !/style-src|access control|Failed to load|Blocked by/.test(p)).join('\n') || 'none');
  await browser.close();
})().catch((e) => { console.error(String(e.stack).split('\n').slice(0, 14).join('\n')); console.log(problems.slice(-6).join('\n')); process.exit(1); });
