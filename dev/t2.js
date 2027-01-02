const { webkit, URL_, device, shot, problems } = require('./kit');
const assert = require('assert');
const AT = '2026-12-29T15:40:00-08:00';
async function clockAt(page, iso) {
  await page.context().addInitScript((t) => {
    const Real = Date;
    const shift = new Real(t).getTime() - Real.now();
    window.__skip = 0;
    window.Date = class extends Real {
      constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift + window.__skip); }
      static now() { return Real.now() + shift + window.__skip; }
    };
  }, iso);
}
module.exports.clockAt = clockAt;
const ok = (name) => console.log('  ok', name);

async function main() {
  const browser = await webkit.launch();
  const wall = await device(browser, 'wall', { storageState: __dirname + '/wall.json' });
  await clockAt(wall, AT);
  await wall.goto(URL_);
  await wall.waitForSelector('.week');

  console.log('events');
  await wall.click('.tools >> text=Event');
  await wall.waitForSelector('#event');
  await shot(wall, '10-event-form');
  await wall.click('text=Save event');
  assert(await wall.isVisible('text=Give the event a name.')); ok('asks for a name');
  await wall.fill('[placeholder="Swim practice"]', 'Swim practice');
  await wall.click('.sheet .chip >> text=Lily');
  await wall.fill('input[type=time] >> nth=0', '17:00');
  assert.equal(await wall.inputValue('input[type=time] >> nth=1'), '18:00'); ok('end follows start');
  await wall.click('text=Save event');
  await wall.waitForSelector('.day.today >> text=Swim practice'); ok('shows on today');

  await wall.click('.tools >> text=Event');
  await wall.fill('[placeholder="Swim practice"]', 'Beach weekend');
  await wall.click('.sheet .switch >> text=All day');
  await wall.fill('input[type=date] >> nth=0', '2027-01-15');
  await wall.fill('input[type=date] >> nth=1', '2027-01-17');
  await wall.click('.switch >> text=Count down');
  await wall.click('text=Save event');
  await wall.waitForSelector('.counts >> text=17'); ok('countdown: ' + (await wall.textContent('.counts')));

  await wall.click('.tools >> text=Event');
  await wall.fill('[placeholder="Swim practice"]', 'Soccer');
  await wall.click('.sheet .chip >> text=Max');
  await wall.click('.sheet .chip >> text=Dad');
  await wall.fill('input[type=date] >> nth=0', '2026-12-24');
  await wall.fill('input[type=time] >> nth=0', '16:30');
  await wall.selectOption('.sheet select', 'week');
  await wall.click('text=Save event');
  await wall.waitForSelector('.day >> text=Soccer');
  await wall.click('.move [aria-label=Later]');
  await wall.waitForSelector('.day >> text=Soccer'); ok('repeats next week');
  await wall.click('.day >> text=Soccer');
  await shot(wall, '11-event-details');
  await wall.click('.sheet >> text=Delete');
  await shot(wall, '12-delete-repeat');
  await wall.click('.sheet >> text=Only Jan 7');
  await wall.waitForTimeout(200);
  assert.equal(await wall.locator('.day >> text=Soccer').count(), 0); ok('one time removed');
  await wall.click('.move [aria-label=Later]');
  await wall.waitForSelector('.day >> text=Soccer'); ok('the rest stay');
  await wall.click('.move >> text=Today');

  console.log('chores');
  await wall.click('nav >> text=Chores');
  await wall.click('.tools .btn >> text=Chore');
  await wall.waitForSelector('#chore');
  await shot(wall, '13-chore-form');
  await wall.click('text=Save chore');
  assert(await wall.isVisible('text=Pick at least one person.')); ok('asks who');
  await wall.click('.ideas >> text=Make the bed');
  await wall.click('.sheet .chip >> text=Lily');
  await wall.click('.sheet .chip >> text=Max');
  await wall.click('.sheet .choice >> text=Morning');
  await wall.click('text=Save chore');
  await wall.click('.tools .btn >> text=Chore');
  const pressed = async () => (await wall.locator('#chore [aria-pressed=true]').allInnerTexts()).map((t) => t.trim());
  assert.deepEqual(await pressed(), ['Kids', 'Every day', 'Any time']);
  await wall.click('.sheet .choice >> text=Home');
  await wall.click('.ideas >> text=Vacuum');
  assert.deepEqual(await pressed(), ['Some days', 'Wed', 'Sat', 'Any time']);
  await wall.fill('[placeholder="Feed the cat"]', '');
  await wall.click('.sheet .choice >> text=Pets');
  await wall.click('.ideas >> text=Scoop the litter box');
  assert.deepEqual(await pressed(), ['Every day', 'Evening']); ok('an idea also fills in its days and part of the day');
  await wall.click('.sheet >> text=Cancel');
  for (const [group, idea, who, part] of [['Kids', 'Homework', ['Lily'], 'Afternoon'], ['Pets', 'Feed the dog', ['Max'], 'Evening'], ['Home', 'Take out the trash', ['Dad'], 'Evening'], ['Home', 'Water the plants', ['Mom'], 'Any time']]) {
    await wall.click('.tools .btn >> text=Chore');
    await wall.click(`.sheet .choice >> text=${group}`);
    await wall.click(`.ideas >> text=${idea}`);
    for (const w of who) await wall.click(`.sheet .chip >> text=${w}`);
    await wall.click(`.sheet .choice >> text=${part}`);
    await wall.click('[aria-label="More stars"]');
    await wall.click('text=Save chore');
  }
  await wall.waitForSelector('.lane >> text=Water the plants');
  await wall.click('.lane:has-text("Lily") >> text=Make the bed');
  await wall.click('.lane:has-text("Lily") >> text=Homework');
  await wall.waitForTimeout(300);
  assert((await wall.textContent('.lane:has-text("Lily") .stars')).trim() === '3'); ok('stars add up: 1 + 2');
  await wall.click('.lane:has-text("Lily") >> text=Homework');
  await wall.waitForTimeout(300);
  assert.equal((await wall.textContent('.lane:has-text("Lily") .stars')).trim(), '1');
  await wall.click('.lane:has-text("Lily") >> text=Homework'); ok('unticking takes the stars back');
  await wall.click('.lane:has-text("Max") >> text=Make the bed');
  await wall.click('.tools .btn >> text=Chore');
  await wall.fill('[placeholder="Feed the cat"]', 'Library books');
  await wall.click('.sheet .chip >> text=Mom');
  await wall.click('.sheet .choice >> text=Once');
  await wall.fill('#chore input[type=date]', '2026-12-30');
  await wall.click('text=Save chore');
  const books = () => wall.locator('.lane >> text=Library books').count();
  await wall.waitForSelector('.sheet', { state: 'detached' });
  assert.equal(await books(), 0);
  await wall.click('[aria-label="Day after"]');
  await wall.waitForSelector('.lane >> text=Library books');
  await wall.click('[aria-label="Day after"]');
  await wall.waitForTimeout(150);
  assert.equal(await books(), 0); ok('a one-time chore shows on its day only');
  await wall.click('.move >> text=Today');
  await shot(wall, '14-chores');

  console.log('rewards');
  await wall.click('nav >> text=Stars');
  await wall.click('.tools .btn >> text=Reward');
  await wall.fill('[placeholder="Pick the movie"]', 'Ice cream');
  await wall.fill('.emoji-input', '🍦');
  await wall.fill('input[type=number]', '3');
  await wall.click('text=Save reward');
  await wall.click('.lane:has-text("Lily") >> text=Use 3 stars');
  await wall.waitForSelector('.lane:has-text("Lily") >> text=Undo');
  assert((await wall.textContent('.lane:has-text("Lily") .total')).trim() === '0'); ok('stars spent');
  await shot(wall, '15-stars');
  await wall.click('.lane:has-text("Lily") >> text=Undo');
  await wall.waitForTimeout(150);
  assert((await wall.textContent('.lane:has-text("Lily") .total')).trim() === '3'); ok('undo gives them back');
  await wall.click('.lane:has-text("Lily") .reward .plain');
  await wall.fill('input[type=number]', '1');
  await wall.click('text=Save reward');
  await wall.waitForSelector('.lane:has-text("Lily") >> text=Use 1 star');
  await wall.click('.lane:has-text("Lily") .reward .plain');
  await wall.click('.sheet >> text=Delete');
  await wall.click('.sheet .btn.danger');
  await wall.waitForSelector('.reward', { state: 'detached' }); ok('rewards can be changed and deleted');

  console.log('to-dos and groceries');
  assert.deepEqual((await wall.locator('nav button:visible').allInnerTexts()).map((t) => t.trim()), ['Calendar', 'Chores', 'To-Dos', 'Groceries', 'Stars', 'Photos', 'Settings']);
  await wall.click('nav >> text=Groceries');
  for (const text of ['Avocado', 'Lime', 'Oat milk']) {
    await wall.fill('[aria-label="Add to Groceries"]', text);
    await wall.press('.quick input', 'Enter');
    await wall.waitForSelector(`.item >> text=${text}`);
  }
  await wall.click('.item >> text=Lime');
  await wall.waitForSelector('text=Clear 1 ticked');
  await shot(wall, '17-groceries'); ok('groceries can be added and ticked off');

  await wall.click('nav >> text=To-Dos');
  assert.equal(await wall.locator('.item').count(), 0);
  await wall.fill('[aria-label="Add a to-do"]', 'Book the ferry');
  await wall.press('.quick input', 'Enter');
  await wall.waitForSelector('.item >> text=Book the ferry');
  assert.equal(await wall.locator('.tools button').count(), 0); ok('to-dos have their own screen, with just a box to add one');
  await wall.evaluate(async () => (await import('/store.js')).put('list', 'list-packing', { name: 'Packing', color: 1, order: 2 }));
  await wall.click('.tabs >> text=Packing');
  await wall.click('text=Edit list');
  await wall.fill('#list input', 'Travel');
  await wall.click('text=Save list');
  for (const text of ['Hat', 'Socks']) {
    await wall.fill('[aria-label="Add to Travel"]', text);
    await wall.press('.quick input', 'Enter');
  }
  await wall.click('.item >> text=Hat');
  await wall.click('text=Edit list');
  await wall.click('text=Delete list');
  await wall.waitForSelector('text=Everything on it goes too: 2 items.');
  await wall.click('.sheet .btn.danger');
  await wall.waitForSelector('.item >> text=Book the ferry');
  assert.equal((await wall.innerText('.tools h1')).trim(), 'To-Dos');
  assert(await wall.evaluate(async () => { const s = await import('/store.js'); return s.all('item').every((i) => s.get(i.list)); }));
  ok('a list from an older version still shows, and can be renamed or deleted');
  await wall.click('nav >> text=Groceries');

  console.log('sync to the other screen');
  const desk = await device(browser, 'desk', { storageState: __dirname + '/desk.json' });
  await clockAt(desk, AT);
  await desk.goto(URL_);
  await desk.waitForSelector('.day.today >> text=Swim practice');
  ok('desk has the event');
  await desk.click('nav >> text=Groceries');
  // Tick the item just before the reply to adding it reaches the store.
  await desk.evaluate(() => {
    const send = window.fetch;
    window.fetch = async (url, options) => {
      const response = await send.call(window, url, options);
      if (url === '/api/sync' && options.body.includes('Bananas') && response.ok) {
        window.fetch = send;
        [...document.querySelectorAll('.item')].find((b) => b.textContent.trim() === 'Bananas').click();
      }
      return response;
    };
  });
  await desk.fill('.quick input', 'Bananas');
  await desk.press('.quick input', 'Enter');
  await wall.waitForSelector('.item >> text=Bananas', { timeout: 15000 }); ok('wall got an item added elsewhere');
  await wall.waitForSelector('.item.ticked >> text=Bananas', { timeout: 15000 }); ok('an edit made while sending an item reaches the other screen');

  await wall.context().storageState({ path: __dirname + '/wall.json' });
  await desk.context().storageState({ path: __dirname + '/desk.json' });
  console.log('problems:', problems.filter((p) => !/style-src/.test(p)).join('\n') || 'none');
  await browser.close();
}
if (require.main === module) main().catch((e) => { console.error(e); console.log(problems.join('\n')); process.exit(1); });
