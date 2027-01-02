import { DurableObject } from 'cloudflare:workers';

const KINDS = new Set(['person', 'event', 'chore', 'done', 'reward', 'spend', 'list', 'item', 'recipe', 'meal', 'setting']);
const CODE_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const COOKIE_AGE = 400 * 86400;
const DAY = 86400000;
const MAX_FEED = 12 * 1024 * 1024;

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
const fail = (status, error) => json({ error }, status);

async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const randomHex = (bytes) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');

function newCode() {
  let code = '';
  while (code.length < 12) {
    const [n] = crypto.getRandomValues(new Uint8Array(1));
    if (n < CODE_CHARS.length * 8) code += CODE_CHARS[n % CODE_CHARS.length];
  }
  return code;
}
const cleanCode = (code) => String(code ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');

const readCookie = (request) => (request.headers.get('cookie') ?? '').match(/(?:^|;\s*)roost=([0-9a-f]{64})/)?.[1] ?? '';
const cookieFor = (token, secure, age = COOKIE_AGE) => `roost=${token}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;

/** Only public https addresses can be used as calendar links. The tests also allow http. */
function feedUrl(raw, allowHttp) {
  let url;
  try {
    url = new URL(String(raw).trim().replace(/^webcals?:/i, 'https:'));
  } catch {
    return null;
  }
  if (allowHttp && url.protocol === 'http:') return url;
  const host = url.hostname;
  if (url.protocol !== 'https:' || url.username || !host.includes('.') || /^[\d.]+$|^\[|\.(local|internal|localhost)$/i.test(host)) return null;
  return url;
}

async function openFeed(raw, allowHttp) {
  let url = feedUrl(raw, allowHttp);
  for (let hop = 0; url && hop < 5; hop++) {
    const res = await fetch(url, { redirect: 'manual', headers: { accept: 'text/calendar, */*;q=0.5', 'user-agent': 'Roost family calendar' }, signal: AbortSignal.timeout(25000) });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = feedUrl(new URL(res.headers.get('location'), url).href, allowHttp);
      continue;
    }
    if (!res.ok || !res.body) throw new Error(`The calendar\u2019s server answered with error ${res.status}.`);
    return res;
  }
  throw new Error('That is not a calendar link Roost can use.');
}

const feedProblem = (e) => (e.name === 'TimeoutError' ? 'That calendar took too long to answer.' : e.message);

/** Reads just enough of a feed to know that it is a calendar. */
async function looksLikeCalendar(res) {
  const reader = res.body.getReader();
  let text = '';
  while (text.length < 512) {
    const { done, value } = await reader.read();
    if (done) break;
    text += new TextDecoder().decode(value);
  }
  await reader.cancel();
  return text.replace(/^\uFEFF/, '').trimStart().startsWith('BEGIN:VCALENDAR');
}

const compact = (ms) => new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, '');

/** How far a time zone's clocks are ahead of UTC at a moment, in milliseconds. Null when there's no such zone. */
function clocksIn(zone) {
  if (!/^[\w+/-]+$/.test(zone ?? '')) return null;
  try {
    const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short', timeStyle: 'medium' });
    return (ms) => Date.parse(`${clock.format(ms).replace(' ', 'T')}Z`) - ms;
  } catch {
    return null;
  }
}

/** A time zone's clock changes over nine years. Calendar apps want them spelled out. */
function zoneLines(zone, ahead) {
  const year = new Date().getUTCFullYear();
  const offset = (ms) => `${ms < 0 ? '-' : '+'}${compact(Math.abs(ms)).slice(9, 13)}`;
  const change = (at, from, to) => {
    const kind = to > from ? 'DAYLIGHT' : 'STANDARD';
    return [`BEGIN:${kind}`, `DTSTART:${compact(at + from)}`, `TZOFFSETFROM:${offset(from)}`, `TZOFFSETTO:${offset(to)}`, `END:${kind}`];
  };
  const start = Date.UTC(year - 5, 0, 1);
  const lines = change(start, ahead(start), ahead(start));
  for (let day = start; day < Date.UTC(year + 4, 0, 1); day += DAY) {
    const from = ahead(day);
    if (ahead(day + DAY) === from) continue;
    let at = day;
    while (ahead(at) === from) at += 900000;
    lines.push(...change(at, from, ahead(at)));
  }
  return ['BEGIN:VTIMEZONE', `TZID:${zone}`, ...lines, 'END:VTIMEZONE'];
}

function capped(body, limit) {
  let seen = 0;
  return body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      seen += chunk.byteLength;
      if (seen > limit) controller.error(new Error('too large'));
      else controller.enqueue(chunk);
    },
  }));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const family = env.FAMILY.get(env.FAMILY.idFromName('family'));

    const share = url.pathname.match(/^\/family\/([0-9a-f]{40})\.ics$/);
    if (share && request.method === 'GET') return family.fetch(request);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

    if (request.method !== 'GET') {
      const origin = request.headers.get('origin');
      if (origin && origin !== url.origin) return fail(403, 'Wrong origin.');
    }

    const feed = url.pathname.match(/^\/api\/feed\/([\w-]{1,60})$/);
    if (feed && request.method === 'GET') {
      const link = await family.linkFor(readCookie(request), feed[1]);
      if (link.status) return fail(link.status, link.error);
      try {
        const res = await openFeed(link.url, env.ALLOW_HTTP_FEEDS === '1');
        return new Response(capped(res.body, MAX_FEED), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-store' } });
      } catch (e) {
        return fail(502, feedProblem(e));
      }
    }

    if (url.pathname === '/api/calendar' && request.method === 'POST') {
      if (!(await family.sessionOf(readCookie(request)))) return fail(401, 'Not signed in.');
      const body = await request.json().catch(() => null);
      if (!body) return fail(400, 'Bad request.');
      if (body.url) {
        try {
          if (!(await looksLikeCalendar(await openFeed(body.url, env.ALLOW_HTTP_FEEDS === '1')))) {
            return fail(422, 'That link opened, but it isn\u2019t a calendar. Look for a link that ends in .ics.');
          }
        } catch (e) {
          return fail(422, feedProblem(e));
        }
      }
      return family.fetch(new Request(request.url, { method: 'POST', headers: request.headers, body: JSON.stringify(body) }));
    }

    return family.fetch(request);
  },
};

export class Family extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS rec (id TEXT PRIMARY KEY, kind TEXT NOT NULL, rev INTEGER NOT NULL, data TEXT, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS rec_rev ON rec (rev);
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
      CREATE TABLE IF NOT EXISTS session (hash TEXT PRIMARY KEY, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS link (id TEXT PRIMARY KEY, url TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS photo (id TEXT PRIMARY KEY, thumb BLOB NOT NULL, bytes BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS miss (ip TEXT, at INTEGER);
      CREATE TABLE IF NOT EXISTS seen (edit TEXT PRIMARY KEY, at INTEGER NOT NULL);
    `);
    // Servers from before January 2027 don't have these two yet.
    if (!this.sql.exec('PRAGMA table_info(session)').toArray().some((c) => c.name === 'key')) this.sql.exec('ALTER TABLE session ADD COLUMN key TEXT; ALTER TABLE session ADD COLUMN name TEXT;');
  }

  meta(k) {
    return this.sql.exec('SELECT v FROM meta WHERE k = ?', k).toArray()[0]?.v ?? null;
  }

  setMeta(k, v) {
    this.sql.exec('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v', k, String(v));
  }

  get rev() {
    return Number(this.meta('rev') ?? 0);
  }

  /** Until the first record is saved, setting up can start over: the answer with the family code may have got lost. */
  get started() {
    return this.meta('code') !== null && this.rev > 0;
  }

  /** Whether every device that isn't in yet is turned away. Deploying with LET_IN:1 lifts that, for when all of them are lost. */
  get only() {
    return this.meta('only') === '1' && this.env.LET_IN !== '1';
  }

  put(id, kind, data) {
    const rev = this.rev + 1;
    this.setMeta('rev', rev);
    this.sql.exec(
      'INSERT INTO rec (id, kind, rev, data, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET kind = excluded.kind, rev = excluded.rev, data = excluded.data, at = excluded.at',
      id, kind, rev, data === null ? null : JSON.stringify(data), Date.now(),
    );
  }

  /** The name a signed-in device's session is stored under, or null. */
  async sessionOf(token) {
    if (!token) return null;
    const hash = await sha256(token);
    return this.sql.exec('SELECT 1 FROM session WHERE hash = ?', hash).toArray().length ? hash : null;
  }

  async linkFor(token, id) {
    if (!(await this.sessionOf(token))) return { status: 401, error: 'Not signed in.' };
    const row = this.sql.exec('SELECT url FROM link WHERE id = ?', id).toArray()[0];
    return row ? { url: row.url } : { status: 404, error: 'That calendar was removed.' };
  }

  async signIn() {
    const token = randomHex(32);
    this.sql.exec('INSERT INTO session (hash, at) VALUES (?, ?)', await sha256(token), Date.now());
    return token;
  }

  /** Notes what a device is called, and the key that lets it back in if its cookie gets lost. */
  async introduce(session, { key, name }) {
    if (key) this.sql.exec('UPDATE session SET key = ?, name = ? WHERE hash = ?', await sha256(String(key)), String(name ?? '').slice(0, 40), session);
  }

  /** Who can join while new devices are turned away: one that's in already, going by its cookie or its key. Once nobody is in any more, anyone with the family code. */
  async welcome(session, key) {
    const mine = key && (await sha256(String(key)));
    const keys = this.sql.exec('SELECT key FROM session').toArray().map((r) => r.key);
    return !!session || !keys.length || (!!mine && keys.includes(mine));
  }

  /** Lists the devices that are in, after changing who is. */
  async devices(request, session) {
    const { only, remove } = (request.method === 'POST' && (await request.json().catch(() => null))) || {};
    if (typeof only === 'boolean') this.setMeta('only', only ? 1 : 0);
    if (remove) this.sql.exec('DELETE FROM session WHERE COALESCE(key, hash) = ? AND hash <> ?', String(remove), session);
    // A device that lost its cookie and came back has two sessions, but it's listed once.
    const rows = this.sql.exec('SELECT COALESCE(key, hash) AS id, name, MAX(at) AS at, SUM(hash = ?) AS here FROM session GROUP BY COALESCE(key, hash) ORDER BY here DESC, at DESC', session).toArray();
    return json({ only: this.only, devices: rows.map((r) => ({ ...r, here: !!r.here })) });
  }

  async fetch(request) {
    const url = new URL(request.url);
    const route = `${request.method} ${url.pathname}`;
    const secure = url.protocol === 'https:';

    const share = url.pathname.match(/^\/family\/([0-9a-f]{40})\.ics$/);
    if (share) return share[1] === this.meta('share') && !this.only ? this.calendarFile() : fail(404, 'Not found.');

    const token = readCookie(request);
    const session = await this.sessionOf(token);
    if (route === 'GET /api/hello') return json({ started: this.started, member: !!session });

    if (route === 'POST /api/start') {
      const code = newCode();
      const hash = await sha256(code);
      if (this.started) return fail(409, 'This Roost already belongs to a family. Enter its family code instead.');
      this.sql.exec('DELETE FROM session');
      this.setMeta('code', hash);
      this.setMeta('share', randomHex(20));
      return json({ code }, 201, { 'set-cookie': cookieFor(await this.signIn(), secure) });
    }

    if (route === 'POST /api/join') {
      const ip = request.headers.get('cf-connecting-ip') ?? 'local';
      this.sql.exec('DELETE FROM miss WHERE at < ?', Date.now() - 600000);
      if (this.sql.exec('SELECT COUNT(*) AS n FROM miss WHERE ip = ?', ip).one().n >= 10) return fail(429, 'Too many tries. Wait ten minutes, then try again.');
      const body = await request.json().catch(() => null);
      if ((await sha256(cleanCode(body?.code))) !== this.meta('code')) {
        this.sql.exec('INSERT INTO miss (ip, at) VALUES (?, ?)', ip, Date.now());
        return fail(401, 'That family code didn\u2019t work. Check it and try again.');
      }
      if (this.only && !(await this.welcome(session, body.key))) return fail(401, 'This Roost only lets in devices its family chose. To add this one, open Settings on one of those devices, then Choose which devices can open Roost.');
      const mine = session ? token : await this.signIn();
      await this.introduce(await sha256(mine), body);
      return json({ ok: true }, 200, { 'set-cookie': cookieFor(mine, secure) });
    }

    if (!session) return fail(401, 'Not signed in.');

    if (route === 'POST /api/sync') return this.sync(request, token, session, secure);
    if (route === 'GET /api/devices' || route === 'POST /api/devices') return this.devices(request, session);
    if (route === 'POST /api/calendar') return this.saveCalendar(await request.json());
    if (route === 'POST /api/newcode') return this.replaceCode(session);
    if (route === 'POST /api/leave') {
      this.sql.exec('DELETE FROM session WHERE hash = ?1 OR key = (SELECT key FROM session WHERE hash = ?1)', session);
      return json({ ok: true }, 200, { 'set-cookie': cookieFor('', secure, 0) });
    }

    // New photos stay on the device they were added on. These routes are for the ones that older versions uploaded.
    const photo = url.pathname.match(/^\/api\/photos\/([0-9a-f]{32})$/);
    if (photo && request.method === 'GET') {
      const row = this.sql.exec(`SELECT ${url.searchParams.has('small') ? 'thumb' : 'bytes'} AS bytes FROM photo WHERE id = ?`, photo[1]).toArray()[0];
      if (!row) return fail(404, 'That photo was removed.');
      return new Response(row.bytes, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
    }
    if (photo && request.method === 'DELETE') {
      this.sql.exec('DELETE FROM photo WHERE id = ?', photo[1]);
      this.put(photo[1], 'photo', null);
      return json({ ok: true });
    }
    return fail(404, 'Not found.');
  }

  async sync(request, token, session, secure) {
    const body = await request.json().catch(() => null);
    if (!body || !Number.isInteger(body.since) || !Array.isArray(body.ops) || body.ops.length > 500) return fail(400, 'Bad request.');
    await this.introduce(session, body);
    this.tidy();
    this.ctx.storage.transactionSync(() => {
      for (const op of body.ops) {
        if (!op || typeof op.id !== 'string' || !op.id || op.id.length > 140) continue;
        // A device that never got the answer sends its change again. By then someone else may have changed the same thing.
        if (op.edit && !this.sql.exec('INSERT INTO seen (edit, at) VALUES (?, ?) ON CONFLICT DO NOTHING RETURNING edit', String(op.edit).slice(0, 60), Date.now()).toArray().length) continue;
        if (op.kind === 'cal' && op.data === null) {
          this.sql.exec('DELETE FROM link WHERE id = ?', op.id);
          this.put(op.id, 'cal', null);
        } else if (KINDS.has(op.kind) && (op.data === null || (typeof op.data === 'object' && JSON.stringify(op.data).length <= 20000))) {
          this.put(op.id, op.kind, op.data);
        }
      }
    });

    const full = body.since < Number(this.meta('floor') ?? 0) || body.since > this.rev || body.since === 0;
    const rows = full
      ? this.sql.exec('SELECT id, kind, data FROM rec WHERE data IS NOT NULL').toArray()
      : this.sql.exec('SELECT id, kind, data FROM rec WHERE rev > ? ORDER BY rev', body.since).toArray();

    const headers = {};
    const at = this.sql.exec('SELECT at FROM session WHERE hash = ?', session).toArray()[0]?.at ?? 0;
    if (Date.now() - at > 3600000) {
      this.sql.exec('UPDATE session SET at = ? WHERE hash = ?', Date.now(), session);
      headers['set-cookie'] = cookieFor(token, secure);
    }
    return json({ rev: this.rev, full, only: this.only, share: this.only ? null : this.meta('share'), recs: rows.map((r) => ({ id: r.id, kind: r.kind, data: r.data === null ? null : JSON.parse(r.data) })) }, 200, headers);
  }

  /** Once a day: folds old ticked chores into each person's star total and clears out what nobody needs. */
  tidy() {
    const today = new Date().toISOString().slice(0, 10);
    if (this.meta('tidied') === today) return;
    this.ctx.storage.transactionSync(() => {
      this.setMeta('tidied', today);
      const before = new Date(Date.now() - 62 * DAY).toISOString().slice(0, 10);
      const totals = new Map();
      for (const row of this.sql.exec("SELECT id, kind, data FROM rec WHERE kind IN ('done', 'spend', 'meal') AND data IS NOT NULL").toArray()) {
        const d = JSON.parse(row.data);
        if (!d.date || d.date >= before) continue;
        if (row.kind !== 'meal') totals.set(d.person, (totals.get(d.person) ?? 0) + (row.kind === 'done' ? d.stars || 0 : -(d.cost || 0)));
        this.put(row.id, row.kind, null);
      }
      for (const [person, stars] of totals) {
        const old = this.sql.exec('SELECT data FROM rec WHERE id = ?', `bank:${person}`).toArray()[0]?.data;
        this.put(`bank:${person}`, 'bank', { stars: (old ? JSON.parse(old).stars : 0) + stars });
      }
      const gone = this.sql.exec('SELECT MAX(rev) AS r FROM rec WHERE data IS NULL AND at < ?', Date.now() - 30 * DAY).one().r;
      if (gone) {
        this.sql.exec('DELETE FROM rec WHERE data IS NULL AND at < ?', Date.now() - 30 * DAY);
        this.setMeta('floor', Math.max(gone, Number(this.meta('floor') ?? 0)));
      }
      this.sql.exec('DELETE FROM seen WHERE at < ?', Date.now() - 30 * DAY);
      this.sql.exec('DELETE FROM session WHERE at < ?', Date.now() - COOKIE_AGE * 1000);
    });
  }

  saveCalendar(body) {
    const id = /^[\w-]{1,60}$/.test(body.id ?? '') ? body.id : `cal-${randomHex(8)}`;
    if (body.url) {
      const link = String(body.url).trim().replace(/^webcals?:/i, 'https:');
      this.sql.exec('INSERT INTO link (id, url) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET url = excluded.url', id, link);
    }
    const row = this.sql.exec('SELECT url FROM link WHERE id = ?', id).toArray()[0];
    if (!row) return fail(422, 'Paste the calendar\u2019s link first.');
    this.put(id, 'cal', { name: String(body.name || 'Calendar').slice(0, 60), person: body.person || null, from: new URL(row.url).hostname });
    return json({ id });
  }

  async replaceCode(session) {
    const code = newCode();
    const hash = await sha256(code);
    this.setMeta('code', hash);
    this.setMeta('share', randomHex(20));
    this.sql.exec('DELETE FROM session WHERE hash <> ?', session);
    return json({ code });
  }

  /** The family's own events as a calendar other apps can subscribe to. */
  calendarFile() {
    const esc = (s) => String(s ?? '').replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');
    const stamp = (s) => s.replace(/[-:]/g, '');
    const rules = { day: 'FREQ=DAILY', week: 'FREQ=WEEKLY', '2week': 'FREQ=WEEKLY;INTERVAL=2', month: 'FREQ=MONTHLY', year: 'FREQ=YEARLY' };
    // Short months use their last day, as the app does.
    const ruleFor = (e) => {
      const day = Number(e.start.slice(8, 10));
      if (e.repeat === 'month' && day === 31) return 'FREQ=MONTHLY;BYMONTHDAY=-1';
      if (e.repeat === 'year' && e.start.slice(5, 10) === '02-29') return 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1';
      return rules[e.repeat];
    };
    const februaries = (e) => {
      const first = e.start.slice(0, 10);
      if (e.repeat !== 'month' || !/-(29|30)$/.test(first)) return [];
      return Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(Number(first.slice(0, 4)) + i, 2, 0)).toISOString().slice(0, 10))
        .filter((k) => k > first && k.slice(8) < first.slice(8) && (!e.until || k <= e.until) && !e.skip?.includes(k));
    };
    // Without a time zone, some apps take these times for UTC.
    const { zone } = JSON.parse(this.sql.exec("SELECT data FROM rec WHERE id = 'settings'").toArray()[0]?.data ?? '{}');
    const ahead = clocksIn(zone);
    const until = (day) => {
      const end = Date.parse(`${day}T23:59:59Z`);
      return ahead ? `${compact(end - ahead(end))}Z` : compact(end);
    };
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Roost//Family board//EN', 'X-WR-CALNAME:Roost', ...(ahead ? [`X-WR-TIMEZONE:${zone}`, ...zoneLines(zone, ahead)] : [])];
    for (const row of this.sql.exec("SELECT id, data, at FROM rec WHERE kind = 'event' AND data IS NOT NULL").toArray()) {
      const e = JSON.parse(row.data);
      if (!/^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/.test(e.start ?? '') || !/^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/.test(e.end ?? '')) continue;
      const time = (name, v) => (e.allDay ? `${name};VALUE=DATE:${stamp(v)}` : `${name}${ahead ? `;TZID=${zone}` : ''}:${stamp(v)}00`);
      lines.push('BEGIN:VEVENT', `UID:${row.id}@roost`, `DTSTAMP:${new Date(row.at).toISOString().replace(/[-:]|\.\d+/g, '')}`, time('DTSTART', e.start), time('DTEND', e.end), `SUMMARY:${esc(e.title)}`);
      if (e.place) lines.push(`LOCATION:${esc(e.place)}`);
      if (e.note) lines.push(`DESCRIPTION:${esc(e.note)}`);
      if (rules[e.repeat]) lines.push(`RRULE:${ruleFor(e)}${e.until ? `;UNTIL=${e.allDay ? stamp(e.until) : until(e.until)}` : ''}`);
      const dated = (name, k) => time(name, `${k}${e.start.slice(10)}`);
      for (const k of e.skip ?? []) lines.push(dated('EXDATE', k));
      for (const k of februaries(e)) lines.push(dated('RDATE', k));
      lines.push('END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    const folded = lines.map((l) => l.replace(/(.{60})(?=.)/gu, '$1\r\n ')).join('\r\n');
    return new Response(`${folded}\r\n`, { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-store' } });
  }
}
