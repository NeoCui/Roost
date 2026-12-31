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

  if (!process.argv.includes('--from-chores')) {  console.log('events');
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

  }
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
  for (const [idea, who, part] of [['Homework', ['Lily'], 'Afternoon'], ['Feed the pet', ['Max'], 'Evening'], ['Take out the trash', ['Dad'], 'Evening'], ['Water the plants', ['Mom'], 'Any time']]) {
    await wall.click('.tools .btn >> text=Chore');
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
  await wall.click('.lane:has-text("Max") >> text=Make the bed');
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

  console.log('meals');
  await wall.click('nav >> text=Meals');
  await wall.click('.tools .btn >> text=Recipes');
  await wall.click('.sheet footer >> text=Recipe');
  await wall.fill('#recipe input', 'Veggie tacos');
  await wall.fill('#recipe textarea >> nth=0', 'Tortillas\nBlack beans\nAvocado\nLime');
  await wall.fill('#recipe textarea >> nth=1', 'Warm the beans.\nFill the tortillas.');
  await wall.click('text=Save recipe');
  await wall.waitForSelector('.rows >> text=4 ingredients');
  await wall.click('[aria-label=Close]');
  await wall.click('[aria-label="Dinner, Tuesday: add"]');
  await wall.click('.sheet .chip >> text=Veggie tacos');
  await wall.click('text=Add ingredients to Groceries');
  await shot(wall, '16-meal-form');
  await wall.click('text=Save meal');
  await wall.waitForSelector('.meal >> text=Veggie tacos'); ok('meal planned');

  console.log('lists');
  await wall.click('nav >> text=Lists');
  await wall.waitForSelector('.item >> text=Avocado'); ok('ingredients arrived');
  await wall.fill('.quick input', 'Oat milk');
  await wall.press('.quick input', 'Enter');
  await wall.waitForSelector('.item >> text=Oat milk');
  await wall.click('.item >> text=Lime');
  await wall.waitForSelector('text=Clear 1 ticked');
  await shot(wall, '17-lists');

  console.log('sync to the other screen');
  const desk = await device(browser, 'desk', { storageState: __dirname + '/desk.json' });
  await clockAt(desk, AT);
  await desk.goto(URL_);
  await desk.waitForSelector('.day.today >> text=Swim practice');
  await desk.waitForSelector('.dinners p:nth-of-type(3) >> text=Veggie tacos'); ok('desk has the event and dinner');
  await desk.click('nav >> text=Lists');
  await desk.fill('.quick input', 'Bananas');
  await desk.press('.quick input', 'Enter');
  await wall.waitForSelector('.item >> text=Bananas', { timeout: 15000 }); ok('wall got an item added elsewhere');

  await wall.context().storageState({ path: __dirname + '/wall.json' });
  await desk.context().storageState({ path: __dirname + '/desk.json' });
  console.log('problems:', problems.filter((p) => !/style-src/.test(p)).join('\n') || 'none');
  await browser.close();
}
if (require.main === module) main().catch((e) => { console.error(e); console.log(problems.join('\n')); process.exit(1); });
