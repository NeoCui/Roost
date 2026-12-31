const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');

export const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = (k) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const today = () => keyOf(new Date());
export const addDays = (k, n) => {
  const d = fromKey(k);
  d.setDate(d.getDate() + n);
  return keyOf(d);
};
export const daysBetween = (a, b) => Math.round((fromKey(b) - fromKey(a)) / DAY);
export const weekStart = (k, first) => addDays(k, -((fromKey(k).getDay() - first + 7) % 7));
export const monthStart = (k) => `${k.slice(0, 8)}01`;

/** Moves by whole months, staying on the last day when the month is too short. */
export const addMonths = (k, n) => {
  const [y, m, d] = k.split('-').map(Number);
  const last = new Date(y, m + n, 0).getDate();
  return keyOf(new Date(y, m - 1 + n, Math.min(d, last)));
};

export const localDate = (s) => {
  const d = fromKey(s.slice(0, 10));
  if (s.length > 10) d.setHours(Number(s.slice(11, 13)), Number(s.slice(14, 16)));
  return d;
};
export const localText = (d) => `${keyOf(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

const zones = new Map();
/** Like localText, but with the clocks of another time zone. */
export function textIn(zone, date) {
  // Sweden writes dates as 2026-12-29 17:00.
  if (!zones.has(zone)) zones.set(zone, new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short', timeStyle: 'short' }));
  return zones.get(zone).format(date).replace(' ', 'T');
}

const formats = new Map();
export function say(date, options) {
  const id = JSON.stringify(options);
  if (!formats.has(id)) formats.set(id, new Intl.DateTimeFormat(undefined, options));
  return formats.get(id).format(typeof date === 'string' ? fromKey(date) : date);
}

/** Takes a date, or text like localText's. */
export function clock(at, hour24) {
  const [h, m] = typeof at === 'string' ? at.slice(11).split(':').map(Number) : [at.getHours(), at.getMinutes()];
  return hour24 ? { time: `${pad(h)}:${pad(m)}`, half: '' } : { time: `${h % 12 || 12}:${pad(m)}`, half: h < 12 ? 'AM' : 'PM' };
}
export function timeText(at, hour24) {
  const { time, half } = clock(at, hour24);
  return hour24 ? time : `${time.replace(':00', '')} ${half}`;
}

const step = {
  day: (k, i) => addDays(k, i),
  week: (k, i) => addDays(k, 7 * i),
  '2week': (k, i) => addDays(k, 14 * i),
  month: (k, i) => addMonths(k, i),
  year: (k, i) => addMonths(k, 12 * i),
};
const length = { day: 1, week: 7, '2week': 14, month: 31, year: 366 };

/** The start days of one of the family's own events, for every time it falls between from and to. */
export function startDays(event, from, to) {
  const first = event.start.slice(0, 10);
  const span = Math.max(0, daysBetween(first, event.end.slice(0, 10)));
  const next = step[event.repeat];
  if (!next) return daysBetween(first, to) > 0 && daysBetween(from, first) + span >= 0 ? [first] : [];
  const found = [];
  let i = Math.max(0, Math.floor((daysBetween(first, from) - span) / length[event.repeat]) - 1);
  for (let k = next(first, i); k < to && (!event.until || k <= event.until); k = next(first, ++i)) {
    if (daysBetween(from, k) + span >= 0 && !(event.skip || []).includes(k)) found.push(k);
  }
  return found;
}

export const choreIsDue = (chore, k) => (chore.date ? chore.date === k : (chore.days || []).includes(fromKey(k).getDay()) && (!chore.since || k >= chore.since));
