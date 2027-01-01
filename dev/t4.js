const { webkit, URL_, device, shot, problems } = require('./kit');
const { clockAt } = require('./t2');
const fs = require('fs');
const assert = require('assert');
const code = fs.readFileSync(__dirname + '/code.txt', 'utf8').replace(/-/g, '');
(async () => {
  const browser = await webkit.launch();
  for (const kind of ['upright', 'phone']) {
    const page = await device(browser, kind);
    await clockAt(page, '2026-12-29T15:40:00-08:00');
    await page.goto(`${URL_}/#join=${code}`);
    await page.waitForSelector('.week');
    await page.waitForSelector('.week >> text=Ski trip', { timeout: 20000 });
    await page.waitForTimeout(700);
    await shot(page, `40-${kind}-week`);
    for (const mode of ['Day', 'Month', 'Schedule']) {
      await page.click(`.tools .choice >> text=${mode}`);
      await page.waitForTimeout(150);
      await shot(page, `41-${kind}-${mode.toLowerCase()}`);
    }
    for (const view of ['Chores', 'To-Dos', 'Groceries', 'Stars', 'Photos', 'Settings']) {
      if (kind === 'phone' && ['Stars', 'Photos', 'Settings'].includes(view)) {
        await page.click('nav .more');
        if (view === 'Stars') await shot(page, '42-phone-more');
        await page.click(`.sheet .rows >> text=${view}`);
      } else await page.click(`nav >> text=${view}`);
      if (view === 'Settings') {
        await page.waitForSelector('.keys');
        for (const n of '2468') await page.click(`.keys >> text=${n}`);
        await page.waitForSelector('.settings');
      }
      await page.waitForTimeout(250);
      await shot(page, `43-${kind}-${view.toLowerCase()}`);
    }
    await page.click('nav >> text=Calendar');
    await page.click('.tools .btn >> text=Event');
    await page.waitForTimeout(250);
    await shot(page, `44-${kind}-event`);
    const wide = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth, [...document.querySelectorAll('.app *')].filter((e) => !e.closest('.wire, .counts, svg') && e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className || e.tagName).slice(0, 5)]);
    assert(wide[0] <= wide[1], `${kind}: ${JSON.stringify(wide)}`);
    const save = await page.locator('button[form=event]').boundingBox();
    assert(save && save.x >= 0 && save.x + save.width <= wide[1], `${kind}: Save event is cut off`);
    console.log('  ok', kind, 'event form fits');
  }
  console.log('problems:', problems.filter((p) => !/style-src/.test(p)).join('\n') || 'none');
  await browser.close();
})().catch((e) => { console.error(String(e.stack).split('\n').slice(0, 20).join('\n')); console.log(problems.join('\n')); process.exit(1); });
