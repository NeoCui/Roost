// Age the local test family while its server is stopped. No production clock hooks.
const { webkit, device, URL_ } = require('./kit');
const { seed } = require('./seed');
const { DatabaseSync } = require('node:sqlite');
const { spawn, spawnSync } = require('node:child_process');
const { setTimeout: wait } = require('node:timers/promises');
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const state = path.join(__dirname, 'state21');
const root = path.dirname(__dirname);
const wrangler = path.join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const ok = (name) => console.log('  ok', name);
const DAY = 86400000;
async function serve(work, ...more) {
  const server = spawn(process.execPath, [wrangler, 'dev', '--port', new URL(URL_).port, '--ip', '127.0.0.1', '--persist-to', state, ...more], { cwd: root, stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: 'true' } });
  try {
    for (let i = 0; i < 90; i++) {
      await wait(500);
      const ready = await fetch(URL_ + '/api/hello', { signal: AbortSignal.timeout(2000) }).catch(() => null);
      if (ready?.ok) return await work();
    }
    throw new Error('test server did not start');
  } finally {
    spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F']);
  }
}
function database(work) {
  const dir = path.join(state, 'v3', 'do', 'roost-Family');
  const db = new DatabaseSync(path.join(dir, fs.readdirSync(dir).find((f) => /^[0-9a-f]+\.sqlite$/.test(f))));
  try { work(db); } finally { db.close(); }
}
const stars = (p) => p.evaluate(async () => {
  const { starsOf } = await import('/store.js');
  return [starsOf('person-2'), starsOf('person-3')];
});
const item = (name) => ({ id: `item-${name}`, kind: 'item', data: { list: 'list-groceries', text: name, at: Date.now(), done: false } });
async function check(browser) {
  const { code, cookie, since, floor, saved, edge, old } = await serve(async () => {
    const now = Date.now();
    const day = (age) => new Date(now - age * DAY).toISOString().slice(0, 10);
    const old = day(63), edge = day(62);
    const done = (date, person, stars) => ({ id: `done:chore-bed:${date}:${person}`, kind: 'done', data: { chore: 'chore-bed', date, person, stars } });
    const meal = (date) => ({ id: `meal:${date}:dinner`, kind: 'meal', data: { text: 'Soup', date, recipe: null } });
    const { cookie, code, sync } = await seed({ extra: [
      done(old, 'person-2', 7), done(old, 'person-3', 5), done(edge, 'person-2', 2),
      { id: 'spend-treat', kind: 'spend', data: { date: old, person: 'person-2', title: 'Ice cream', cost: 3, at: now - 63 * DAY } },
      meal(old), meal(edge), { id: 'list-groceries', kind: 'list', data: { name: 'Groceries', order: 0, color: 4 } }, item('Flour'), item('Milk'),
    ] });
    const wall = await device(browser, 'wall');
    await wall.goto(`${URL_}/#join=${code}`);
    await wall.waitForSelector('.week');
    assert.deepEqual(await stars(wall), [6, 5]);
    await wall.goto('about:blank');
    const saved = await wall.context().storageState();
    await wall.context().close();
    const since = (await sync([])).rev;
    const floor = (await sync([{ ...item('Flour'), data: null }])).rev;
    await sync([{ ...item('Milk'), data: null }, item('Rice')]);
    return { code, cookie, since, floor, saved, edge, old };
  });
  database((db) => {
    // As on servers from before January 2027.
    db.exec('ALTER TABLE session DROP COLUMN key; ALTER TABLE session DROP COLUMN name;');
    db.exec(`DELETE FROM meta WHERE k='tidied';
      UPDATE session SET at=at-${7 * DAY + 3600000};
      UPDATE rec SET at=at-${31 * DAY} WHERE id='item-Flour' AND data IS NULL;
      UPDATE rec SET at=at-${29 * DAY} WHERE id='item-Milk' AND data IS NULL;`);
  });
  await serve(async () => {
    const poll = (since) => fetch(URL_ + '/api/sync', { method: 'POST', headers: { cookie }, body: JSON.stringify({ since, ops: [] }) });
    const first = await poll(since);
    assert.equal(first.status, 200);
    const renewed = first.headers.getSetCookie()[0];
    assert(renewed?.startsWith(`${cookie};`) && /Max-Age=34560000\b/.test(renewed), 'expected the same cookie with a fresh lifetime');
    const { full, recs, rev } = await first.json();
    assert.equal(full, true);
    const atFloor = await poll(floor);
    assert(!atFloor.headers.has('set-cookie')); ok('a week-old cookie renews once');
    const delta = await atFloor.json();
    assert.equal(delta.full, false);
    assert.equal(delta.rev, rev);
    assert.deepEqual(delta.recs.filter((r) => r.kind === 'item' && !r.data).map((r) => r.id), ['item-Milk']);
    assert(!recs.some((r) => r.data === null || r.data.date === old));
    assert.deepEqual(recs.filter((r) => r.data.date === edge).map((r) => r.kind).sort(), ['done', 'meal']);
    assert.equal(recs.find((r) => r.id === 'bank:person-2').data.stars, 4);
    assert.equal(recs.find((r) => r.id === 'bank:person-3').data.stars, 5); ok('only days older than 62 are folded, with rewards subtracted per person');
    const wall = await device(browser, 'wall', { storageState: { ...saved, cookies: [] } });
    await wall.goto(URL_);
    await wall.click('nav >> text=Groceries');
    await wall.waitForSelector('.item >> text=Rice', { timeout: 5000 });
    assert.deepEqual(await wall.locator('.item').allInnerTexts(), ['Rice']);
    assert.deepEqual(await stars(wall), [6, 5]); ok('a device with just its cookie gone rejoins, replaces stale records and keeps its stars');
    await wall.context().close();
  });
  database((db) => {
    assert.equal(Number(db.prepare("SELECT v FROM meta WHERE k='floor'").get().v), floor);
    assert.deepEqual(db.prepare("SELECT id FROM rec WHERE kind='item' AND data IS NULL").all().map((r) => r.id), ['item-Milk']);
  });
  ok('only deletions older than 30 days disappear; older devices get the full family');

  const post = (path, body, headers) => fetch(URL_ + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const fresh = (n) => ({ code, key: String(n).repeat(32), name: 'iPad' });
  await serve(async () => {
    assert.equal((await (await post('/api/devices', { only: true }, { cookie })).json()).only, true);
    assert.equal((await post('/api/join', fresh(1))).status, 401);
  });
  await serve(async () => assert.equal((await post('/api/join', fresh(1))).status, 200), '--var', 'LET_IN:1');
  await serve(async () => {
    assert.equal((await post('/api/join', fresh(1))).status, 200);
    assert.equal((await post('/api/join', fresh(2))).status, 401);
  });
  ok('when every chosen device is lost, LET_IN lets a new one in, and afterwards only that one');
}
(async () => {
  const clear = () => fs.rmSync(state, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  clear();
  const untilMidnight = DAY - Date.now() % DAY;
  if (untilMidnight < 60000) await wait(untilMidnight);
  const browser = await webkit.launch();
  try { await check(browser); } finally { await browser.close(); clear(); }
})().catch((e) => { console.error(e); process.exit(1); });
