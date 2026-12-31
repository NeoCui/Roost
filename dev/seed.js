const fs = require('fs');
const { URL_ } = require('./kit');
// A family made straight through the app's own server, so a test starts in a second.
exports.seed = async ({ photos = [], extra = [] } = {}) => {
  const start = await fetch(URL_ + '/api/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  if (!start.ok) throw new Error('start ' + start.status + ' ' + await start.text());
  const { code } = await start.json();
  const cookie = start.headers.getSetCookie()[0].split(';')[0];
  const sync = async (ops, since = 0) => (await fetch(URL_ + '/api/sync', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ since, ops }) })).json();
  const people = [['Dad', 5, 'bear', false], ['Mom', 8, 'fox', false], ['Lily', 2, 'cat', true], ['Max', 3, 'dino', true]];
  await sync([...people.map(([name, color, animal, kid], order) => ({ id: `person-${order}`, kind: 'person', data: { name, color, animal, kid, order } })), { id: 'settings', kind: 'setting', data: { firstDay: 0, fahrenheit: true, hour24: false } }, ...extra]);
  const addPhoto = async (name, w = 2048, h = 1536) => {
    const small = fs.readFileSync(`photos/${name}-small.jpg`), full = fs.readFileSync(`photos/${name}.jpg`);
    const r = await fetch(`${URL_}/api/photos?w=${w}&h=${h}&thumb=${small.length}`, { method: 'POST', headers: { cookie, 'content-type': 'application/octet-stream' }, body: Buffer.concat([small, full]) });
    if (!r.ok) throw new Error('photo ' + r.status + ' ' + await r.text());
  };
  for (const p of photos) await addPhoto(...(Array.isArray(p) ? p : [p]));
  fs.writeFileSync(__dirname + '/code.txt', code);
  return { code: code.replace(/-/g, ''), cookie, sync, addPhoto };
};
