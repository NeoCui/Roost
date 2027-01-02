import { holidays } from './holidays.js';
import { addDays, daysBetween, fromKey, keyOf, localDate, localText, monthStart, startDays, textIn, today } from './time.js';

const SAVED = 'roost';
const saved = (name, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(`${SAVED}-${name}`)) ?? fallback;
  } catch {
    return fallback;
  }
};
const keep = (name, value) => {
  try {
    if (value === null) localStorage.removeItem(`${SAVED}-${name}`);
    else localStorage.setItem(`${SAVED}-${name}`, JSON.stringify(value));
    return true;
  } catch {
    return false; // storage is full or blocked
  }
};

export const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const isHomeScreen = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

export const store = {
  phase: 'loading', // loading | start | join | offline | ready
  online: true,
  waiting: 0,
  share: saved('share', ''),
  only: false, // whether new devices are turned away
  feeds: {},
  weather: saved('weather', null),
  weatherFailed: false,
  photoStep: '',
  photoProblem: '',
  // Only an iPad is taken for the wall screen. Any other device can become one in Settings.
  device: { wall: /Mac|iPad/.test(navigator.userAgent) && navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) >= 700, slides: 5, night: true, big: false, theme: 'auto', ...saved('device', {}) },
};

let recs = new Map(saved('recs', []).map((r) => [r.id, r]));
let rev = saved('rev', 0);
let outbox = saved('outbox', []);
let version = 0;
const watchers = new Set();
const lists = new Map();

export const watch = (fn) => {
  watchers.add(fn);
  return () => watchers.delete(fn);
};
const redraw = () => {
  for (const fn of watchers) fn();
};
/** For changes to records and calendars. Everything else only needs a redraw. */
const changed = () => {
  version++;
  redraw();
};
export const newId = (kind) => `${kind}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function all(kind) {
  if (!lists.has(kind)) {
    const found = [];
    for (const r of recs.values()) if (r.kind === kind) found.push({ ...r.data, id: r.id });
    lists.set(kind, found);
  }
  return lists.get(kind);
}
export const get = (id) => recs.get(id)?.data ?? null;
export const settings = () => ({ firstDay: 0, hour24: false, fahrenheit: true, nightFrom: '21:30', nightTo: '06:00', usHolidays: true, chinaHolidays: true, chinaTime: true, ...get('settings') });
export const people = () => [...all('person')].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

let persistTimer = 0;
function persistNow() {
  clearTimeout(persistTimer);
  persistTimer = 0;
  if (!familyCode()) return; // this device has just left the family
  // The revision only counts together with its records, so it comes last.
  const save = () => keep('outbox', outbox) && keep('recs', [...recs.values()]) && keep('rev', rev);
  if (save()) return;
  // Connected calendars can be fetched again, so they make room.
  for (const cal of all('cal')) keep(`feed-${cal.id}`, null);
  save();
}
function persist() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(persistNow, 400);
}

function apply({ id, kind, data }) {
  if (data === null) recs.delete(id);
  else recs.set(id, { id, kind, data });
  lists.delete(kind);
}

let pushTimer;
/** Shows a change at once and sends it when there's a connection. */
export function put(kind, id, data) {
  apply({ id, kind, data });
  outbox = outbox.filter((op) => op.id !== id);
  outbox.push({ id, kind, data, edit: newId('edit') });
  store.waiting = outbox.length;
  persist();
  changed();
  clearTimeout(pushTimer);
  pushTimer = setTimeout(sync, 250);
}
export const remove = (kind, id) => put(kind, id, null);
export const saveSettings = (part) => put('setting', 'settings', { ...get('settings'), ...part });
export function saveDevice(part) {
  store.device = { ...store.device, ...part };
  keep('device', store.device);
  redraw();
}

class Problem extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function call(path, { read = 'json', wait = 20000, ...options } = {}) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), wait);
  try {
    const res = await fetch(path, { credentials: 'same-origin', ...options, signal: abort.signal });
    if (res.ok) return await res[read]();
    const body = await res.json().catch(() => ({}));
    throw new Problem(body.error || 'Something went wrong. Try again.', res.status);
  } catch (e) {
    throw e instanceof Problem ? e : new Problem('Roost can\u2019t reach the internet right now.', 0);
  } finally {
    clearTimeout(timer);
  }
}
const send = (path, body, options) => call(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), ...options });

export const familyCode = () => saved('code', '');
export const showCode = (code) => code.replace(/(.{4})(?=.)/g, '$1-');

/** Such as "iPad" or "Windows PC (Edge)". Each browser signs in separately, and so do Safari and the Home Screen app. */
function deviceName() {
  const of = (...kinds) => kinds.find(([pattern]) => pattern.test(navigator.userAgent))[1];
  const kind = isIos ? of([/iPhone|iPod/, 'iPhone'], [/./, 'iPad']) : of([/Android/, 'Android'], [/Windows/, 'Windows PC'], [/CrOS/, 'Chromebook'], [/Mac/, 'Mac'], [/./, 'Computer']);
  const browser = of([/Edg/, 'Edge'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/./, 'Safari']);
  return isIos && isHomeScreen ? kind : `${kind} (${browser})`;
}
/** Tells the server which device this is. With its own key, it can come back after losing its cookie. */
function thisDevice() {
  const key = saved('key', '') || [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  keep('key', key);
  return { key, name: deviceName() };
}
function setOnly(only) {
  if (store.only === only) return;
  store.only = only;
  redraw();
}
/** Lists the devices that can open this Roost. A change is { only } to turn away all others or not, or { remove } to take one off. */
export async function devices(change) {
  const answer = await (change ? send('/api/devices', change) : call('/api/devices'));
  setOnly(answer.only);
  return answer.devices;
}

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const CHINA = 'Asia/Shanghai';
const isUs = (zone) => /-US$/.test(navigator.language) && /^America\/|^Pacific\/Honolulu$/.test(zone);
const isHere = (zone, now) => textIn(zone, now) === localText(now);
/** The second clock: China's or, on a trip to China, the one at home. */
export function otherClock(now) {
  const { chinaTime, zone: home } = settings();
  if (!chinaTime) return null;
  if (!isHere(CHINA, now)) return { name: 'China', zone: CHINA };
  return home && !isHere(home, now) ? { name: isUs(home) ? 'US' : 'Home', zone: home } : null;
}
/** Whether events also tell their hours in China. Not on a trip to China, because the family's events keep the times from home. */
export const chinaHours = () => settings().chinaTime && !isHere(CHINA, new Date());
export async function start(members) {
  const { code } = await send('/api/start', {});
  keep('code', code);
  rev = 0;
  members.forEach((m, i) => put('person', newId('person'), { ...m, order: i }));
  const us = /-US$/.test(navigator.language);
  put('setting', 'settings', { firstDay: us ? 0 : 1, fahrenheit: us, hour24: /h2/.test(new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hourCycle), zone: timeZone() });
  put('list', 'list-groceries', { name: 'Groceries', color: 4, order: 0 });
  put('list', 'list-todo', { name: 'To-do', color: 6, order: 1 });
  store.phase = 'ready';
  changed();
  begin();
}

export async function join(code) {
  const clean = String(code).toUpperCase().replace(/[^0-9A-Z]/g, '');
  await send('/api/join', { code: clean, ...thisDevice() });
  keep('code', clean);
  recs = new Map();
  lists.clear();
  rev = 0;
  outbox = [];
  await sync();
  store.phase = 'ready';
  changed();
  begin();
}

export async function replaceCode() {
  const { code } = await send('/api/newcode', {});
  keep('code', code);
  await sync();
}

/** Takes the family off this device. */
export async function leave() {
  keep('code', null); // first, so nothing signs this device in again or saves what's still in memory
  await send('/api/leave', {}, { wait: 5000 }).catch(() => {});
  for (const name of Object.keys(localStorage)) if (name.startsWith(`${SAVED}-`)) localStorage.removeItem(name);
  for (const name of [ALBUM, 'roost-photos']) await window.caches?.delete(name);
  location.replace('/');
}

/** The family signed this device out. Its album stays, because nobody else may have those photos. */
async function signedOut() {
  for (const name of Object.keys(localStorage)) if (name.startsWith(`${SAVED}-`) && name !== `${SAVED}-device`) localStorage.removeItem(name);
  await window.caches?.delete('roost-photos');
  location.reload();
}

let syncing = false;
let again = false;
let rejoined = 0;
let introduced = false;
async function sync() {
  if (syncing) {
    again = true;
    return;
  }
  syncing = true;
  const sent = outbox.slice(0, 400);
  try {
    const answer = await send('/api/sync', { since: rev, ops: sent, ...(!introduced && thisDevice()) });
    introduced = true;
    outbox = outbox.filter((op) => !sent.includes(op));
    const mine = new Set(outbox.map((op) => op.id));
    if (answer.full) {
      for (const id of [...recs.keys()]) if (!mine.has(id)) recs.delete(id);
      lists.clear();
    }
    for (const r of answer.recs) if (!mine.has(r.id)) apply(r);
    const news = answer.full || answer.recs.length || !store.online || store.waiting !== outbox.length;
    rev = answer.rev;
    store.online = true;
    store.waiting = outbox.length;
    if (store.share !== answer.share) keep('share', (store.share = answer.share));
    setOnly(answer.only);
    if (news) {
      persist();
      changed();
      catchUp();
    }
    if (outbox.length) again = true;
  } catch (e) {
    if (e.status === 401 && familyCode() && Date.now() - rejoined > 60000) {
      try {
        await send('/api/join', { code: familyCode(), ...thisDevice() });
        rejoined = Date.now();
        again = true;
      } catch (e2) {
        if (e2.status === 401) await signedOut();
      }
    } else if (e.status === 401) {
      store.phase = 'join';
      changed();
    } else if (store.online) {
      store.online = false;
      changed();
    }
  } finally {
    syncing = false;
    if (again) {
      again = false;
      setTimeout(sync, 100);
    }
  }
}

/** Fetches the weather and calendars that another device just set up. */
function catchUp() {
  if (store.phase !== 'ready') return;
  if (store.weather?.of !== weatherOf()) refreshWeather();
  for (const cal of all('cal')) if (!store.feeds[cal.id]) refreshFeed(cal.id);
}

// ---- connected calendars ----

let reader;
let asked = 0;
const waitingFor = new Map();
function readFeed(text) {
  if (!reader) {
    reader = new Worker('/feed-worker.js');
    reader.onmessage = ({ data }) => {
      waitingFor.get(data.id)?.(data);
      waitingFor.delete(data.id);
    };
  }
  const [from, to] = span();
  const id = ++asked;
  return new Promise((done) => {
    waitingFor.set(id, done);
    reader.postMessage({ id, text, from, to });
  });
}
const span = () => [monthStart(addDays(today(), -62)), addDays(today(), 400)];

async function refreshFeed(id) {
  const old = store.feeds[id];
  let feed;
  try {
    const { events, error } = await readFeed(await call(`/api/feed/${id}`, { wait: 40000, read: 'text' }));
    if (error) throw new Problem(error, 422);
    feed = { at: Date.now(), events };
  } catch (e) {
    feed = { at: old?.at ?? 0, events: old?.events ?? [], error: e.message };
  }
  // Meanwhile the calendar may have been removed, refreshed or given another link.
  if (store.feeds[id] !== old && !store.feeds[id]?.error) return;
  store.feeds[id] = feed;
  if (!feed.error) keep(`feed-${id}`, feed);
  changed();
}
async function refreshFeeds() {
  for (const cal of all('cal')) if (Date.now() - (store.feeds[cal.id]?.at ?? 0) > 60000) await refreshFeed(cal.id);
}
export async function saveCalendar(cal) {
  const { id } = await send('/api/calendar', cal, { wait: 40000 });
  if (cal.url || !store.feeds[id]) store.feeds[id] = { at: 0, events: [] };
  await sync();
  await refreshFeed(id);
}

let indexed = [];
/** The events around a day, by day, with all-day events first. */
export function eventsByDay(day = today()) {
  let [from, to] = span();
  // Connected calendars only cover the usual months. The family's own events show wherever someone looks.
  if (day < from || addDays(day, 62) > to) [from, to] = [addDays(monthStart(day), -7), addDays(monthStart(day), 93)];
  indexed = indexed.filter((i) => i.version === version);
  const known = indexed.find((i) => i.from === from);
  if (known) return known.days;
  const days = new Map();
  const current = (ids) => (ids ?? []).filter(get); // without people who were removed
  const place = (event, first, last) => {
    let k = first < from ? from : first;
    for (let n = 0; k <= last && k < to && n < 400; k = addDays(k, 1), n++) {
      if (!days.has(k)) days.set(k, []);
      days.get(k).push(event);
    }
  };
  for (const e of all('event')) {
    const length = Math.max(0, daysBetween(e.start.slice(0, 10), e.end.slice(0, 10)));
    for (const day of startDays(e, from, to)) {
      const start = localDate(e.allDay ? day : `${day}${e.start.slice(10)}`);
      const end = localDate(e.allDay ? addDays(day, length) : `${addDays(day, length)}${e.end.slice(10)}`);
      const last = keyOf(new Date(Math.max(start.getTime(), end.getTime() - 1)));
      place({ key: `${e.id} ${day}`, own: e.id, day, title: e.title, allDay: !!e.allDay, start, end, people: current(e.people), place: e.place || '', note: e.note || '', repeat: e.repeat, count: e.count }, day, last);
    }
  }
  for (const cal of all('cal')) {
    for (const [i, e] of (store.feeds[cal.id]?.events ?? []).entries()) {
      const allDay = typeof e.s === 'string';
      const start = allDay ? localDate(e.s) : new Date(e.s);
      const end = allDay ? localDate(e.e) : new Date(e.e);
      const first = keyOf(start);
      place({ key: `${cal.id} ${i}`, day: first, title: e.t, allDay, start, end, people: current([cal.person]), place: e.p, note: '', calendar: cal.name }, first, keyOf(new Date(Math.max(start.getTime(), end.getTime() - 1))));
    }
  }
  for (const h of holidays(from, to, settings())) {
    place({ key: `${h.first} ${h.title}`, day: h.first, title: h.title, allDay: true, start: fromKey(h.first), end: fromKey(addDays(h.last, 1)), people: [], holiday: h }, h.first, h.last);
  }
  for (const events of days.values()) events.sort((a, b) => b.allDay - a.allDay || a.start - b.start || a.title.localeCompare(b.title));
  indexed.push({ version, from, days });
  return days;
}

export function starsOf(person) {
  let total = get(`bank:${person}`)?.stars ?? 0;
  for (const d of all('done')) if (d.person === person) total += d.stars || 0;
  for (const s of all('spend')) if (s.person === person) total -= s.cost || 0;
  return total;
}

// ---- weather ----

const plain = (text) => text.normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
async function askTowns(name) {
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=50&language=en&format=json&name=${encodeURIComponent(name)}`).catch(() => null);
  if (!res?.ok) throw new Problem('Roost can\u2019t look up towns right now. Check the Wi-Fi, then type again.', res?.status ?? 0);
  return ((await res.json()).results ?? []).filter((r) => r.feature_code?.startsWith('PPL'));
}
const LONG = { st: 'Saint', mt: 'Mount', ft: 'Fort' };
/** The service files St Paul under "Saint" but St Petersburg under "St.", so every spelling is tried. */
const spellings = (text) => {
  const [, short, rest] = text.match(/^(st|mt|ft)\.?\s+(.+)$/i) ?? [];
  return short ? [`${LONG[short.toLowerCase()]} ${rest}`, `${short}. ${rest}`, `${short} ${rest}`] : [text];
};
const splitRegion = (text) => text.match(text.includes(',') ? /^([^,]+),\s*(.*)$/ : /^(.+)\s+(\S+)$/)?.slice(1) ?? ['', ''];

/** Looks a ZIP code up in Roost's own list, because the weather service doesn't know about one in ten. */
async function findZip(zip) {
  const list = await fetch('/zips.txt').then((r) => r.text(), () => '');
  const [, name, state, lat, lon] = list.match(new RegExp(`^${zip}\\|(.+)\\|(.+)\\|(.+)\\|(.+)$`, 'm')) ?? [];
  return name && { name, area: `${state} ${zip}`, lat: Number(lat), lon: Number(lon) };
}

/** Suggests towns for what's been typed so far, such as "Redm", "Redmond WA", "Bellevue, W" or a ZIP code. */
export async function findTowns(text) {
  const zip = text.match(/^(\d{5})(-\d{0,4})?$/)?.[1];
  const town = zip && (await findZip(zip));
  if (town) return [town];
  const tries = spellings(text);
  // The service only understands a state or country after a comma, and few people type one.
  const matches = async (t) => {
    const [name, region] = splitRegion(t);
    const [typed, split] = await Promise.all([askTowns(t), name && !t.includes(',') ? askTowns(`${name}, ${region}`) : []]);
    const exact = split.filter((r) => plain(r.name) === plain(name));
    return exact.length || typed.length ? [...exact, ...typed] : split;
  };
  let found = (await Promise.all(tries.map(matches))).flat();
  const [name, region] = splitRegion(text);
  if (!found.length && name) {
    const any = (await Promise.all(spellings(name).map(askTowns))).flat();
    const near = any.filter((r) => [r.admin1, r.country].some((a) => a && plain(a).startsWith(plain(region))));
    found = near.length ? near : any;
  }
  // Someone typing "Redm" wants Redmond, not a village called Redmon. Postal codes keep the service's own order.
  const full = [text, name].map(plain);
  const exact = (r) => full.includes(plain(r.name));
  if (!/\d/.test(text)) found.sort((a, b) => exact(b) - exact(a) || (b.population ?? 0) - (a.population ?? 0));
  const [best, ...rest] = found.filter((r, i) => found.findIndex((o) => o.id === r.id) === i);
  if (!best) return [];
  const here = navigator.language.split('-')[1];
  const ranked = [best, ...rest.filter((r) => r.country_code === here), ...rest.filter((r) => r.country_code !== here)];
  return ranked.slice(0, 6).map((r) => ({ name: r.name, area: [r.admin1, r.country].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude }));
}
/** Suggests places, shops and addresses for an event, nearby ones first. */
export async function findPlaces(text) {
  const { place } = settings();
  const query = new URLSearchParams({ q: text, lang: 'en', limit: '15', ...(place && { lat: place.lat, lon: place.lon }) });
  const res = await fetch(`https://photon.komoot.io/api/?${query}`);
  if (!res.ok) throw new Problem('The map search is busy.', res.status);
  const home = navigator.language.split('-')[1];
  const found = (await res.json()).features.map(({ properties: p, geometry: { coordinates: [lon, lat] } }) => {
    const street = [p.housenumber, p.street].filter(Boolean).join(' ');
    const parts = [p.name, street, p.type !== 'city' && (p.city ?? p.district ?? p.county), p.state, p.countrycode !== home && p.country];
    return { text: [...new Set(parts.filter(Boolean))].join(', '), far: !!place && Math.hypot(lat - place.lat, lon - place.lon) > 1.5 };
  });
  return [...new Set([...found.filter((f) => !f.far), ...found.filter((f) => f.far)].map((f) => f.text))].filter(Boolean);
}
const weatherOf = () => {
  const { place, fahrenheit } = settings();
  return place ? `${place.lat} ${place.lon} ${fahrenheit}` : undefined;
};
let weatherRetry;
export async function refreshWeather() {
  const { place, fahrenheit } = settings();
  if (!place) return;
  const of = weatherOf();
  clearTimeout(weatherRetry);
  if (store.weather && store.weather.of !== of) {
    store.weather = null; // for another town, or in the other unit
    redraw();
  }
  try {
    const query = new URLSearchParams({ latitude: place.lat, longitude: place.lon, current: 'temperature_2m,weather_code,is_day', daily: 'weather_code,temperature_2m_max,temperature_2m_min', temperature_unit: fahrenheit ? 'fahrenheit' : 'celsius', timezone: 'auto', forecast_days: '10' });
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${query}`);
    if (!res.ok) throw new Error(`Weather service: ${res.status}`);
    const w = await res.json();
    store.weather = {
      of, at: Date.now(), now: Math.round(w.current.temperature_2m), code: w.current.weather_code, day: !!w.current.is_day,
      days: Object.fromEntries(w.daily.time.map((d, i) => [d, { code: w.daily.weather_code[i], hi: Math.round(w.daily.temperature_2m_max[i]), lo: Math.round(w.daily.temperature_2m_min[i]) }])),
    };
    keep('weather', store.weather);
    store.weatherFailed = false;
  } catch {
    store.weatherFailed = true;
    weatherRetry = setTimeout(refreshWeather, 60000);
  }
  redraw();
}

// ---- photos ----

// Photos never leave the device they were added on. The names in this cache are the album: /album/<fingerprint>-<width>x<height>.
const ALBUM = 'roost-album';
let album = [];

async function openAlbum() {
  if (!window.caches) return;
  const names = (await (await caches.open(ALBUM)).keys()).map((r) => new URL(r.url)).filter((u) => !u.search).map((u) => u.pathname);
  album = names.reverse().map((src) => {
    const [w, h] = src.split('-')[1].split('x').map(Number);
    return { src, w, h };
  });
  changed();
}

/** Photos that older versions of Roost put on the server. */
export const uploaded = () => all('photo').map(({ id, w, h, at }) => ({ src: `/api/photos/${id}`, w, h, at })).sort((a, b) => b.at - a.at);
export const photos = () => [...album, ...uploaded()];

const unreadable = () => new Problem('That photo couldn\u2019t be opened.', 415);

/** Works through photos one at a time, so an old iPad keeps up. The progress is in the store, because people wander off to other screens. */
async function eachPhoto(items, doing, done, job) {
  if (store.photoStep) return;
  store.photoProblem = '';
  // Asks the device not to clear Roost's photos when it runs low on space.
  navigator.storage?.persist?.()?.catch(() => {});
  let fine = 0;
  let problem;
  for (const [i, item] of items.entries()) {
    store.photoStep = `${doing} ${i + 1} of ${items.length}`;
    redraw();
    try {
      await job(item);
      fine++;
    } catch (e) {
      problem = e instanceof Problem ? e : new Problem('Something went wrong. Try again.', 500);
      // A photo that can't be opened is skipped. Anything else would stop the next ones too.
      if (problem.status !== 415) break;
    }
  }
  if (problem) store.photoProblem = items.length === 1 ? problem.message : `${items.length - fine} of ${items.length} photos weren\u2019t ${done}. ${problem.message}`;
  store.photoStep = '';
  redraw();
}

/** The service worker shows the album's pictures, so it has to be in charge of this page. */
async function inCharge(worker) {
  await worker.ready;
  if (!worker.controller) await new Promise((done) => worker.addEventListener('controllerchange', done, { once: true }));
}
const albumReady = () => Promise.race([
  inCharge(navigator.serviceWorker),
  new Promise((_, stop) => setTimeout(stop, 20000)),
]).catch(() => {
  throw new Problem('Roost can\u2019t keep photos on this device yet. Close Roost, open it again and retry.', 503);
});

async function keepPhoto(small, full, w, h) {
  await albumReady();
  const print = new Uint8Array(await crypto.subtle.digest('SHA-256', full));
  const src = `/album/${[...print.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('')}-${w}x${h}`;
  const cache = await caches.open(ALBUM);
  if (await cache.match(src)) return;
  const headers = { 'content-type': 'image/jpeg' };
  try {
    await cache.put(`${src}?small`, new Response(small, { headers }));
    await cache.put(src, new Response(full, { headers }));
    const kept = await (await cache.match(src)).arrayBuffer();
    if (kept.byteLength !== full.byteLength) throw new Error('The copy is incomplete.');
  } catch (e) {
    await forget(ALBUM, src);
    throw e.name === 'QuotaExceededError' ? new Problem('This device has no room for more photos. Remove some first.', 507) : new Problem('That photo couldn\u2019t be saved. Try again.', 500);
  }
  album = [{ src, w, h }, ...album];
}

export const addPhotos = (files) => eachPhoto(files, 'Adding', 'added', async (file) => {
  const url = URL.createObjectURL(file);
  const canvas = document.createElement('canvas');
  try {
    const img = new Image();
    img.src = url;
    await new Promise((done, stop) => {
      img.onload = done;
      img.onerror = () => stop(unreadable());
    });
    const shrink = async (size, quality) => {
      const scale = Math.min(1, size / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', quality));
      if (!blob) throw unreadable();
      return blob.arrayBuffer();
    };
    const small = await shrink(400, 0.75);
    const full = await shrink(2048, 0.82);
    await keepPhoto(small, full, canvas.width, canvas.height);
  } finally {
    canvas.width = 0;
    URL.revokeObjectURL(url);
  }
});

/** Takes the older photos off the server. Each one is deleted there only once this device has its own copy. */
export const movePhotos = () => eachPhoto(uploaded().reverse(), 'Moving', 'moved', async (photo) => {
  const [small, full] = await Promise.all([`${photo.src}?small`, photo.src].map((src) => call(src, { read: 'arrayBuffer' })));
  await keepPhoto(small, full, photo.w, photo.h);
  await deletePhoto(photo);
});

async function forget(name, src) {
  const cache = await caches.open(name);
  for (const file of [src, `${src}?small`]) await cache.delete(file);
}
export async function deletePhoto({ src }) {
  if (src.startsWith('/api/')) {
    await call(src, { method: 'DELETE' });
    await forget('roost-photos', src);
    return sync();
  }
  await forget(ALBUM, src);
  album = album.filter((p) => p.src !== src);
  changed();
}

// ---- starting up ----

let running = false;
function begin() {
  if (running) return;
  running = true;
  for (const cal of all('cal')) store.feeds[cal.id] = saved(`feed-${cal.id}`, { at: 0, events: [] });
  const visible = (fn) => () => document.visibilityState === 'visible' && store.phase === 'ready' && fn();
  setInterval(visible(sync), 10000);
  setInterval(visible(refreshFeeds), 600000);
  setInterval(visible(refreshWeather), 1800000);
  document.addEventListener('visibilitychange', visible(() => {
    sync();
    refreshWeather();
    refreshFeeds();
  }));
  window.addEventListener('online', visible(sync));
  const leaving = () => {
    if (persistTimer) persistNow();
    if (outbox.length) sync();
  };
  window.addEventListener('pagehide', leaving);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && leaving());
  sync().then(() => {
    refreshFeeds();
    // The wall screen hangs at home, so its time zone is the family's. The calendar link for phones needs it.
    if (store.online && store.device.wall && settings().zone !== timeZone()) saveSettings({ zone: timeZone() });
  });
  refreshWeather();
  openAlbum();
  // Copies of photos that have left the server since.
  if (!uploaded().length) window.caches?.delete('roost-photos');
}

export async function openStore() {
  if (familyCode() && recs.size) {
    store.phase = 'ready';
    begin();
    changed();
    return;
  }
  try {
    const hello = await call('/api/hello');
    if (hello.member && familyCode()) {
      await sync();
      store.phase = 'ready';
      begin();
    } else {
      store.phase = hello.started ? 'join' : 'start';
    }
  } catch {
    store.phase = 'offline';
    setTimeout(openStore, 5000);
  }
  changed();
}
