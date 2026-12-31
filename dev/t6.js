const fs = require('fs');
const path = require('path');
const assert = require('assert');
const vm = require('vm');
const B = 'http://127.0.0.1:8799';
const { seed } = require('./seed');
const ok = (name) => console.log('  ok', name);
const cookieOf = (res) => res.headers.getSetCookie()[0]?.split(';')[0];
const post = (p, body, headers = {}) => fetch(B + p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

(async () => {
  console.log('signing in');
  const lost = await post('/api/start', {});
  const { code } = await seed(); // starts again, as a device does when the first answer never arrives
  assert.equal((await post('/api/sync', { since: 0, ops: [] }, { cookie: cookieOf(lost) })).status, 401); ok('setting up can start over until something is saved');
  assert.equal((await post('/api/start', {})).status, 409); ok('a second family can\u2019t take over');
  for (const [m, p] of [['POST', '/api/sync'], ['POST', '/api/calendar'], ['POST', '/api/newcode'], ['POST', '/api/photos'], ['GET', '/api/feed/x'], ['GET', '/api/photos/' + '0'.repeat(32)], ['DELETE', '/api/photos/' + '0'.repeat(32)]]) {
    const r = await fetch(B + p, { method: m, body: m === 'GET' || m === 'DELETE' ? undefined : JSON.stringify({ since: 0, ops: [], url: 'https://example.com/a.ics' }) });
    assert.equal(r.status, 401, `${m} ${p} gave ${r.status}`);
  }
  ok('nothing is readable or changeable without signing in');
  const joined = await post('/api/join', { code: code.toLowerCase().match(/.{4}/g).join(' ') });
  assert.equal(joined.status, 200); ok('code works in lower case and with spaces');
  const flags = joined.headers.getSetCookie()[0];
  assert(/HttpOnly/.test(flags) && /SameSite=Strict/.test(flags) && /Max-Age=34560000\b/.test(flags)); ok('sign-in cookie is protected');
  const cookie = cookieOf(joined);
  assert.equal((await post('/api/sync', { since: 0, ops: [] }, { cookie, origin: 'https://evil.example' })).status, 403); ok('other websites can\u2019t post');
  assert.equal((await post('/api/sync', { since: 'x', ops: [] }, { cookie })).status, 400);
  assert.equal((await fetch(B + '/api/sync', { method: 'POST', headers: { cookie }, body: '{oops' })).status, 400); ok('broken requests are refused');

  const other = cookieOf(await post('/api/join', { code }));
  assert.match((await post('/api/leave', {}, { cookie: other })).headers.getSetCookie()[0], /^roost=;.*Max-Age=0;/);
  assert.equal((await post('/api/sync', { since: 0, ops: [] }, { cookie: other })).status, 401); ok('leaving ends that device\u2019s sign-in');

  console.log('what sync accepts');
  const sync = async (ops, since = 0) => (await post('/api/sync', { since, ops }, { cookie })).json();
  const before = await sync([]);
  const find = (s, id) => s.recs.find((r) => r.id === id);
  await sync([
    { id: 'x-cal', kind: 'cal', data: { name: 'Fake', person: null, from: 'evil' } }, { id: 'bank:x', kind: 'bank', data: { stars: 9999 } },
    { id: 'x-photo', kind: 'photo', data: { at: 1 } }, { id: 'x-big', kind: 'event', data: { title: 'x'.repeat(30000) } }, { id: 'y'.repeat(200), kind: 'item', data: {} }, null, 5,
    { id: 'x-good', kind: 'item', data: { list: 'list-todo', text: '<img src=x onerror=alert(1)>', at: 1 } },
  ]);
  const after = await sync([]);
  assert(!find(after, 'x-cal') && !find(after, 'bank:x') && !find(after, 'x-photo') && !find(after, 'x-big') && find(after, 'x-good'));
  assert.equal(after.recs.length, before.recs.length + 1); ok('only the right kinds of records, of sane size');
  assert.deepEqual((await sync([], after.rev)).recs, []); ok('a poll at the current revision is empty');
  const step = await sync([{ id: 'x-good', kind: 'item', data: null }], after.rev);
  assert.equal(step.full, false); assert.equal(step.recs.length, 1); assert.equal(step.recs[0].data, null); ok('later syncs send only what changed');
  const milk = { id: 'x-milk', kind: 'item', data: { list: 'list-todo', text: 'Milk', at: 1 }, edit: 'edit-1' };
  await sync([milk]); await sync([{ ...milk, data: null, edit: 'edit-2' }]);
  assert(!find(await sync([milk]), 'x-milk')); ok('a change that arrives twice doesn\u2019t undo a newer one');
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd8, 0xff, 0xe0]);
  assert.equal((await fetch(B + '/api/photos?w=1&h=1&thumb=4', { method: 'POST', headers: { cookie, 'content-type': 'application/octet-stream' }, body: jpeg })).status, 404); ok('the server doesn\u2019t take photos, not even from the family');

  console.log('calendar links');
  for (const url of ['https://localhost/a.ics', 'https://127.0.0.1/a.ics', 'https://0x7f000001/a.ics', 'https://10.0.0.1/a.ics', 'https://[::1]/a.ics', 'https://db.internal/a.ics', 'https://user:pw@example.com/a.ics', 'file:///etc/passwd', 'nonsense', 'ftp://example.com/a.ics']) {
    const r = await post('/api/calendar', { name: 'x', url }, { cookie });
    assert.equal(r.status, 422, `${url} gave ${r.status}`);
  }
  ok('private and strange addresses are refused');

  console.log('calendar for phones');
  const share = after.share;
  assert.equal((await fetch(`${B}/family/${'a'.repeat(40)}.ics`)).status, 404); ok('a guessed link finds nothing');
  await sync([
    { id: 'settings', kind: 'setting', data: { ...find(before, 'settings').data, zone: 'America/Los_Angeles' } },
    { id: 'x-e1', kind: 'event', data: { title: 'Rent; due, "31st"', allDay: true, start: '2026-01-31', end: '2026-02-01', repeat: 'month', people: [] } },
    { id: 'x-e2', kind: 'event', data: { title: 'Leap party', allDay: true, start: '2024-02-29', end: '2024-03-01', repeat: 'year', people: [] } },
    { id: 'x-e3', kind: 'event', data: { title: 'Biweekly \u{1F3B9} lesson with a rather long name that has to be folded over two lines to be valid', start: '2026-12-01T17:00', end: '2026-12-01T18:00', repeat: '2week', until: '2027-01-12', skip: ['2026-12-15'], note: 'line one\nline two', people: [] } },
  ]);
  await sync([{ id: 'x-e4', kind: 'event', data: { title: 'Pay the 30th', start: '2026-10-30T09:00', end: '2026-10-30T09:15', repeat: 'month', skip: ['2027-03-30'], people: [] } }, { id: 'x-e5', kind: 'event', data: { title: 'On the 29th', allDay: true, start: '2026-10-29', end: '2026-10-30', repeat: 'month', people: [] } }]);
  const file = await (await fetch(`${B}/family/${share}.ics`)).text();
  assert(file.split('\r\n').every((l) => Buffer.byteLength(l) <= 260)); 
  const sandbox = { self: {}, console };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'vendor', 'ical.js'), 'utf8'), sandbox);
  const ICAL = sandbox.ICAL || sandbox.self.ICAL;
  const { startDays } = await import('file:///' + path.join(__dirname, '..', 'public', 'time.js').replace(/\\/g, '/'));
  const root = new ICAL.Component(ICAL.parse(file));
  const events = new Map(root.getAllSubcomponents('vevent').map((v) => [v.getFirstPropertyValue('uid'), new ICAL.Event(v)]));
  const days = (id, from, to) => { const out = []; const it = events.get(`${id}@roost`).iterator(); for (let n = it.next(), i = 0; n && i < 3000; n = it.next(), i++) { const k = `${n.year}-${String(n.month).padStart(2, '0')}-${String(n.day).padStart(2, '0')}`; if (k >= to) break; if (k >= from) out.push(k); } return out; };
  const inZone = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Los_Angeles', dateStyle: 'short', timeStyle: 'short' });
  const now = await sync([]);
  for (const id of ['x-e1', 'x-e2', 'x-e3', 'x-e4', 'x-e5']) {
    const e = now.recs.find((r) => r.id === id).data;
    assert.deepEqual(days(id, '2026-12-01', '2029-04-01'), startDays(e, '2026-12-01', '2029-04-01').filter((k) => k >= '2026-12-01'), id);
  }
  for (const id of ['x-e3', 'x-e4']) {
    const it = events.get(`${id}@roost`).iterator();
    for (let i = 0, n; i < 40 && (n = it.next()); i++) assert.equal(inZone.format(n.toUnixTime() * 1000).slice(11), now.recs.find((r) => r.id === id).data.start.slice(11), `${id} ${n}`);
  }
  assert.match(file, /DTSTART;TZID=America\/Los_Angeles:20261201T170000/); ok('with the time zone, so no app can show another hour');
  console.log('    month ends:', days('x-e1', '2027-01-01', '2027-06-01').join(' '));
  ok('phones see the same repeat days as the wall');
  assert.match(events.get('x-e3@roost').summary, /\u{1F3B9}/u);
  assert.equal(events.get('x-e1@roost').summary, 'Rent; due, "31st"'); assert.equal(events.get('x-e3@roost').description, 'line one\nline two'); ok('punctuation and emoji survive');
  await sync(['x-e1', 'x-e2', 'x-e3', 'x-e4', 'x-e5'].map((id) => ({ id, kind: 'event', data: null })));

  console.log('guessing the code');
  for (let i = 0; i < 11; i++) {
    const response = await post('/api/join', i ? { code: 'AAAABBBB' + String(1000 + i) } : null);
    assert.equal(response.status, i < 10 ? 401 : 429, `attempt ${i + 1}`);
  }
  ok('guessing is stopped after 10 tries');
  await Promise.all(Array.from({ length: 120 }, (_, i) => post('/api/join', { code: 'nope' }, { 'cf-connecting-ip': `198.51.100.${i}` })));
  assert.equal((await post('/api/join', { code }, { 'cf-connecting-ip': '203.0.113.7' })).status, 200); ok('wrong codes from strangers don\u2019t keep the family out');
  assert.equal((await sync([])).recs.length, before.recs.length); ok('signed-in devices keep working meanwhile');
})().catch((e) => { console.error(e.message, '\n', e.stack.split('\n').slice(0, 6).join('\n')); process.exit(1); });
