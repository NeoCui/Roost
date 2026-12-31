/* Turns a calendar feed into plain events for the days the board shows. */
importScripts('/vendor/ical.js');

const WINDOWS_ZONES = {
  'Hawaiian Standard Time': 'Pacific/Honolulu', 'Alaskan Standard Time': 'America/Anchorage', 'Pacific Standard Time': 'America/Los_Angeles',
  'US Mountain Standard Time': 'America/Phoenix', 'Mountain Standard Time': 'America/Denver', 'Central Standard Time': 'America/Chicago',
  'Eastern Standard Time': 'America/New_York', 'Atlantic Standard Time': 'America/Halifax', 'GMT Standard Time': 'Europe/London',
  'W. Europe Standard Time': 'Europe/Berlin', 'Romance Standard Time': 'Europe/Paris', 'Central Europe Standard Time': 'Europe/Budapest',
  'E. Europe Standard Time': 'Europe/Chisinau', 'FLE Standard Time': 'Europe/Kiev', 'GTB Standard Time': 'Europe/Bucharest',
  'Israel Standard Time': 'Asia/Jerusalem', 'Arabian Standard Time': 'Asia/Dubai', 'India Standard Time': 'Asia/Kolkata',
  'SE Asia Standard Time': 'Asia/Bangkok', 'China Standard Time': 'Asia/Shanghai', 'Singapore Standard Time': 'Asia/Singapore',
  'Taipei Standard Time': 'Asia/Taipei', 'Tokyo Standard Time': 'Asia/Tokyo', 'Korea Standard Time': 'Asia/Seoul',
  'AUS Eastern Standard Time': 'Australia/Sydney', 'E. Australia Standard Time': 'Australia/Brisbane', 'New Zealand Standard Time': 'Pacific/Auckland',
};
const pad = (n) => String(n).padStart(2, '0');
const formats = new Map();

function formatFor(zone) {
  const name = WINDOWS_ZONES[zone] || zone;
  if (!formats.has(name)) {
    let format = null;
    try {
      format = new Intl.DateTimeFormat('en-US', { timeZone: name, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    } catch (e) { /* not a zone this device knows */ }
    formats.set(name, format);
  }
  return formats.get(name);
}

function wallClock(format, ms) {
  const p = {};
  for (const part of format.formatToParts(ms)) p[part.type] = Number(part.value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
}

function toMs(time, zone) {
  const wanted = Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second);
  if (time.zone === ICAL.Timezone.utcTimezone) return wanted;
  const format = zone && formatFor(zone);
  if (format) {
    let ms = wanted - (wallClock(format, wanted) - wanted);
    ms = wanted - (wallClock(format, ms) - ms);
    return ms;
  }
  if (zone && time.zone && time.zone !== ICAL.Timezone.localTimezone) return time.toJSDate().getTime();
  return new Date(time.year, time.month - 1, time.day, time.hour, time.minute, time.second).getTime();
}

const dayOf = (time) => `${time.year}-${pad(time.month)}-${pad(time.day)}`;
const zoneOf = (component, name) => {
  const property = component.getFirstProperty(name);
  return property ? property.getParameter('tzid') : undefined;
};

/** Drops events that ended before the board's first day, so big calendars stay quick on an old iPad. */
function trim(text, from) {
  const first = text.indexOf('BEGIN:VEVENT');
  if (first < 0) return text;
  const oldest = from.replace(/-/g, '');
  const kept = [text.slice(0, first)];
  let at = first;
  while (at >= 0) {
    const end = text.indexOf('END:VEVENT', at);
    if (end < 0) break;
    const block = text.slice(at, end + 10);
    const next = text.indexOf('BEGIN:VEVENT', end);
    let keep;
    if (/\nR(?:RULE|DATE|ECURRENCE-ID)/.test(block)) {
      const until = block.match(/\nRRULE[^\n]*UNTIL=(\d{8})/);
      keep = !until || until[1] >= oldest;
    } else {
      const dates = block.match(/\nDT(?:START|END)[^:\n]*:(\d{8})/g) || [];
      keep = dates.some((d) => d.slice(-8) >= oldest);
    }
    if (keep) kept.push(block);
    kept.push(text.slice(end + 10, next < 0 ? undefined : next));
    at = next;
  }
  return kept.join('');
}

function read(text, from, to) {
  const root = new ICAL.Component(ICAL.parse(trim(text, from)));
  const fromMs = new Date(`${from}T00:00:00`).getTime();
  const toMsLimit = new Date(`${to}T00:00:00`).getTime();
  const found = new Map();
  const groups = new Map();

  for (const component of root.getAllSubcomponents('vevent')) {
    if (component.getFirstPropertyValue('status') === 'CANCELLED' && !component.getFirstProperty('recurrence-id')) continue;
    if (!component.getFirstProperty('dtstart')) continue;
    const event = new ICAL.Event(component);
    const group = groups.get(event.uid) || { main: null, changed: [] };
    if (event.isRecurrenceException()) group.changed.push(event);
    else group.main = event;
    groups.set(event.uid, group);
  }

  const add = (event, start, end) => {
    if (event.component.getFirstPropertyValue('status') === 'CANCELLED') return;
    const allDay = start.isDate;
    const startZone = zoneOf(event.component, 'dtstart');
    const s = allDay ? dayOf(start) : toMs(start, startZone);
    let e = allDay ? dayOf(end) : toMs(end, zoneOf(event.component, 'dtend') || startZone);
    if (allDay ? s >= to || (e <= from && s < from) : s >= toMsLimit || (e < fromMs && s < fromMs)) return;
    if (allDay && e <= s) {
      const after = new Date(start.year, start.month - 1, start.day + 1);
      e = `${after.getFullYear()}-${pad(after.getMonth() + 1)}-${pad(after.getDate())}`;
    }
    found.set(`${event.uid} ${s}`, { t: String(event.summary || 'Busy'), p: String(event.location || ''), s, e });
  };

  for (const { main, changed } of groups.values()) {
    try {
      if (!main) {
        for (const event of changed) add(event, event.startDate, event.endDate);
      } else if (!main.isRecurring()) {
        add(main, main.startDate, main.endDate);
      } else {
        for (const event of changed) main.relateException(event);
        const days = main.iterator();
        for (let next = days.next(), n = 0; next && n < 20000; next = days.next(), n++) {
          if (dayOf(next) >= to) break;
          if (dayOf(next) < from && main.duration.toSeconds() < 86400 && !changed.length) continue;
          const one = main.getOccurrenceDetails(next);
          add(one.item, one.startDate, one.endDate);
        }
      }
    } catch (e) { /* one odd event shouldn't hide the rest */ }
    if (found.size > 6000) break;
  }
  return [...found.values()];
}

self.onmessage = ({ data }) => {
  try {
    self.postMessage({ id: data.id, events: read(data.text, data.from, data.to) });
  } catch (e) {
    self.postMessage({ id: data.id, error: 'Roost couldn\u2019t read that calendar.' });
  }
};
