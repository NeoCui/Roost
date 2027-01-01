const { webkit, URL_, device, shot, problems } = require('./kit');
const assert = require('assert');
const fs = require('fs');
const code = fs.readFileSync('code.txt', 'utf8').replace(/-/g, '');
(async () => {
  const j = await fetch(URL_ + '/api/join', { method: 'POST', body: JSON.stringify({ code }) });
  const cookie = j.headers.getSetCookie()[0].split(';')[0];
  const sync = async (ops) => (await fetch(URL_ + '/api/sync', { method: 'POST', headers: { cookie }, body: JSON.stringify({ since: 1e9, ops }) })).json();
  let noisy = true, noise = 0;
  const writer = (async () => { while (noisy) { await sync([{ id: 'x-noise', kind: 'item', data: { list: 'list-todo', text: `noise ${noise++}`, at: 1 } }]); await new Promise((r) => setTimeout(r, 60)); } })();
  { const all = (await sync([])).recs; await sync(all.filter((r) => r.kind === 'person' && /^Guest/.test(r.data.name)).map((r) => ({ id: r.id, kind: 'person', data: null }))); }
  const browser = await webkit.launch();
  const wall = await device(browser, 'wall');
  await wall.goto(`${URL_}/#join=${code}`);
  await wall.waitForSelector('.week');
  await wall.click('nav >> text=Settings');
  await wall.waitForSelector('.keys'); for (const n of '2468') await wall.click(`.keys >> text=${n}`);
  await wall.waitForSelector('.settings');
  let bad = 0;
  for (let i = 0; i < 40; i++) {
    const name = `Guest ${i}`;
    await wall.click('.part .btn >> text=Person');
    await wall.fill('#person input', name);
    await wall.click('.sheet .btn >> text=Save');
    try {
      await wall.waitForSelector(`.wire >> text="${name}"`, { timeout: 1500 });
    } catch {
      bad++;
      console.log(`run ${i}: sheet open ${await wall.locator('.sheet').count()}, field "${await wall.inputValue('#person input').catch(() => 'gone')}", hint "${await wall.innerText('#person').catch(() => '')}"`.replace(/\s+/g, ' '));
      await shot(wall, `stress-${i}`);
      if (await wall.locator('.sheet').count()) await wall.click('[aria-label=Close]');
      continue;
    }
    await wall.waitForTimeout(100 + (i % 5) * 90);
    if (!(await wall.isVisible(`.wire >> text="${name}"`))) { bad++; console.log(`run ${i}: vanished after syncing`); continue; }
    await wall.click(`.part .rows >> text="${name}"`);
    await wall.click('.sheet >> text=Remove');
    await wall.click('.sheet .btn.danger');
    await wall.waitForSelector(`.wire >> text="${name}"`, { state: 'detached', timeout: 2000 }).catch(() => { bad++; console.log(`run ${i}: not removed`); });
  }
  noisy = false;
  await writer;
  await sync([{ id: 'x-noise', kind: 'item', data: null }]);
  let lost = 0;
  for (let i = 0; i < 6; i++) {
    const text = `Quick ${Date.now()}`;
    await wall.click('nav >> text=Groceries');
    await wall.fill('.quick input', text);
    await wall.press('.quick input', 'Enter');
    await wall.reload();
    await wall.waitForSelector('.week');
    await wall.click('nav >> text=Groceries');
    const local = await wall.isVisible(`.item >> text=${text}`);
    let saved = [];
    for (let n = 0; n < 50 && !saved.length; n++) {
      saved = (await sync([])).recs.filter((r) => r.data?.text === text);
      if (!saved.length) await wall.waitForTimeout(100);
    }
    if (!local || !saved.length) lost++;
    await sync(saved.map((r) => ({ id: r.id, kind: 'item', data: null })));
  }
  console.log('changes lost when leaving at once:', lost, 'of 6');
  console.log('bad:', bad, 'of 40; noise:', noise);
  assert(noise > 0);
  assert.equal(bad, 0, 'a person was not added or removed under load');
  assert.equal(lost, 0, 'an item was lost on reload or never reached the server');
  console.log('  ok changes survive background writes and immediate reloads');
  console.log(problems.filter((p) => !/style-src/.test(p)).join('\n'));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
