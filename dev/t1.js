const { webkit, URL_, device, shot, problems } = require('./kit');
const fs = require('fs');
(async () => {
  const browser = await webkit.launch();
  console.log('webkit', browser.version());
  const page = await device(browser, 'desk');
  await page.goto(URL_);
  await page.waitForSelector('.paper');
  await shot(page, '01-start');
  const add = async (name, color, kid, last) => {
    await page.fill('input', name);
    await page.click(`[aria-label="${color}"]`);
    await page.click(`text=${kid ? 'Kid' : 'Grown-up'}`);
    if (!last) await page.click('text=Add another person');
  };
  await add('Dad', 'Blue', false);
  await add('Mom', 'Red', false);
  await add('Lily', 'Yellow', true);
  await add('Max', 'Green', true, true);
  await shot(page, '02-start-filled');
  await page.click('text=Start using Roost');
  await page.waitForSelector('.qr path');
  await shot(page, '03-add-ipad');
  const code = (await page.textContent('.code')).trim();
  fs.writeFileSync(__dirname + '/code.txt', code);
  console.log('family code', code);
  await page.click('text=Done');
  await page.waitForTimeout(800);
  await shot(page, '04-desk-week');
  await page.context().storageState({ path: __dirname + '/desk.json' });

  // the iPad scans the code: Safari first, then the Home Screen icon
  const safari = await device(browser, 'wall', { home: false });
  await safari.goto(`${URL_}/#join=${code.replace(/-/g, '')}`);
  await safari.waitForSelector('.steps');
  await shot(safari, '05-ipad-safari-steps');
  console.log('address kept:', safari.url());
  const wall = await device(browser, 'wall');
  await wall.goto(safari.url());
  await wall.waitForSelector('.week');
  await wall.waitForTimeout(500);
  await shot(wall, '06-wall-week');
  console.log('address after joining:', wall.url());
  await wall.context().storageState({ path: __dirname + '/wall.json' });
  console.log('problems:', problems.length ? '\n' + problems.join('\n') : 'none');
  await browser.close();
})().catch((e) => { console.error(e); console.log(problems.join('\n')); process.exit(1); });
