import { html, useEffect, useLayoutEffect, useRef, useState } from './vendor/preact-htm.js';
import { CHINA, all, chinaHours, eventsByDay, findPlaces, get, newId, people, put, remove, saveDevice, settings, store } from './store.js';
import { addDays, addMonths, choreIsDue, daysBetween, fromKey, keyOf, localDate, localText, monthStart, say, textIn, timeText, today, weekStart } from './time.js';
import { Animal, Choice, Field, Flags, Icon, People, Sheet, Switch, skyIcon, tint, tintFor } from './ui.js';

const REPEATS = [['none', 'Never'], ['day', 'Every day'], ['week', 'Every week'], ['2week', 'Every 2 weeks'], ['month', 'Every month'], ['year', 'Every year']];
export const SLOTS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snack']];

const when = (e, k, hour24) => {
  if (e.allDay) return '';
  if (keyOf(e.start) === k) return timeText(e.start, hour24);
  return keyOf(e.end) === k ? `to ${timeText(e.end, hour24)}` : 'all day';
};
/** Such as "Tuesday, 10 PM to Wed 1:30 AM", with "at" turning a moment into the text of a clock. */
const hoursOn = (at, { start, end }, day, hour24) => {
  const [from, to, last] = [start, end, new Date(end - 1)].map(at);
  return `${say(from.slice(0, 10), day)}, ${timeText(from, hour24)} to ${from.slice(0, 10) === last.slice(0, 10) ? '' : `${say(to.slice(0, 10), { weekday: 'short' })} `}${timeText(to, hour24)}`;
};
const inChina = (date) => textIn(CHINA, date);

/** Past events fade, and whatever is going on right now gets an outline. */
const moment = (e, now = new Date()) => (e.end <= now ? 'past' : !e.allDay && e.start <= now ? 'live' : '');
const Flock = ({ e, size }) => e.people.length > 1 && html`<span class="flock">${people().filter((p) => e.people.includes(p.id)).map((p) => html`<${Animal} who=${p} size=${size} />`)}</span>`;

function Card({ e, day, open }) {
  const state = moment(e);
  const time = when(e, day, settings().hour24);
  if (e.holiday) {
    const { of, last } = e.holiday;
    return html`
      <button class=${`ev holiday ${state}`} onClick=${() => open(() => html`<${Details} e=${e} open=${open} />`)}>
        <${Flags} of=${of} /> <strong>${e.title}</strong>${last > e.day && html` <small>to ${say(last, { weekday: 'short', month: 'short', day: 'numeric' })}</small>`}
      </button>`;
  }
  return html`
    <button class=${`ev ${e.allDay ? 'all' : ''} ${state}`} style=${tintFor(e.people)} onClick=${() => open(() => html`<${Details} e=${e} open=${open} />`)}>
      ${time && html`<time>${state === 'live' ? 'Now' : time}</time>`}
      <strong>${e.title}</strong>
      <${Flock} e=${e} size=${24} />
    </button>`;
}

const Forecast = ({ day }) => {
  const w = store.weather?.days?.[day];
  return w ? html`<span class="sky" title="Forecast"><${Icon} name=${skyIcon(w.code)} size=${17} />${w.hi}°</span>` : null;
};

const dinnerOn = (day) => get(`meal:${day}:dinner`)?.text;
const dayState = (day) => (day === today() ? 'today' : day < today() ? 'gone' : '');
const DayTop = ({ day, go }) => html`
  <button class=${`top ${dayState(day)}`} aria-label=${say(day, { weekday: 'long', month: 'long', day: 'numeric' })} onClick=${() => go({ mode: 'day', day })}>
    <span>${say(day, { weekday: 'short' })}</span><b>${fromKey(day).getDate()}</b><${Forecast} day=${day} />
  </button>`;

/** A phone is too small for a grid of hours, so there the week is a list of days. */
function WeekList({ days, find, open, go }) {
  const box = useRef();
  const touched = useRef(false);
  useLayoutEffect(() => {
    const now = box.current.querySelector('.day.today');
    if (now && !touched.current) box.current.parentNode.scrollTop = now.offsetTop - box.current.offsetTop;
  });
  return html`
    <div class="week daily" ref=${box} onTouchStart=${() => (touched.current = true)} onWheel=${() => (touched.current = true)}>
      ${days.map((day) => html`
        <section key=${day} class=${`day ${dayState(day)}`}>
          <${DayTop} day=${day} go=${go} />
          ${find(day).map((e) => html`<${Card} key=${e.key} e=${e} day=${day} open=${open} />`)}
          ${dinnerOn(day) && html`<p class="dinner"><${Icon} name="meals" size=${17} />${dinnerOn(day)}</p>`}
        </section>`)}
    </div>`;
}

/** Puts overlapping items side by side: each gets a lane and spreads over the free ones next to it. */
function sideBySide(items, least = 0) {
  const groups = [];
  for (const item of items.sort((a, b) => a.from - b.from || b.to - a.to)) {
    item.end = Math.max(item.to, item.from + least);
    let group = groups[groups.length - 1];
    if (!group || item.from >= Math.max(...group.map((o) => o.end))) groups.push((group = []));
    const taken = group.filter((o) => o.end > item.from).map((o) => o.lane);
    item.lane = 0;
    while (taken.includes(item.lane)) item.lane++;
    group.push(item);
  }
  for (const group of groups) {
    const lanes = Math.max(...group.map((o) => o.lane)) + 1;
    for (const item of group) {
      const beside = group.filter((o) => o.lane > item.lane && o.from < item.end && o.end > item.from).map((o) => o.lane);
      Object.assign(item, { lanes, wide: Math.min(lanes, ...beside) - item.lane });
    }
  }
  return items;
}

const isLong = (e) => e.allDay || e.end - e.start >= 86400000;
const hourOf = (date) => date.getHours() + date.getMinutes() / 60;
const SHORTEST = 1.4; // rem, as in styles.css: a block with one line of text

/** The wall's week: a column for each day and a row for each hour, stretched to fill the screen. */
function WeekHours({ days, find, open, go }) {
  const { hour24 } = settings();
  const grid = useRef();
  const kept = useRef({ top: 0, at: 0 });
  // In pixels: the height of an hour, the width of a day and the text size everything else follows.
  const [row, setRow] = useState(40);
  const [column, setColumn] = useState(120);
  const [rem, setRem] = useState(16);
  const now = hourOf(new Date());

  const bars = new Map();
  days.forEach((day, i) => find(day).filter(isLong).forEach((e) => bars.set(e.key, { e, from: bars.get(e.key)?.from ?? i, to: i + 1 })));
  const long = sideBySide([...bars.values()]);
  const timed = days.map((day) => {
    const blocks = find(day).filter((e) => !isLong(e)).map((e) => {
      const from = keyOf(e.start) === day ? hourOf(e.start) : 0;
      return { e, from, to: keyOf(e.end) === day ? Math.max(from + 0.25, hourOf(e.end)) : 24 };
    });
    // An event that ends in the small hours only shows on the evening it began.
    return sideBySide(blocks.filter((b) => keyOf(b.e.start) === day || b.to > 5), (SHORTEST * rem) / row);
  });
  const first = Math.floor(Math.min(8, ...timed.flat().map((b) => b.from)));
  const last = Math.ceil(Math.max(20, ...timed.flat().map((b) => b.to)));
  const count = last - first;
  const dinners = days.map(dinnerOn);

  useLayoutEffect(() => {
    const height = grid.current.clientHeight / count;
    setRow(height);
    setColumn(grid.current.firstChild.clientWidth);
    setRem(parseFloat(getComputedStyle(document.documentElement).fontSize));
    // Where the hours don't all fit, the present stays in view, except for a while after someone scrolls.
    const view = grid.current.closest('.scroll');
    if (view.scrollTop !== kept.current.top) kept.current = { top: view.scrollTop, at: Date.now() };
    if (Date.now() - kept.current.at < 180000) return;
    view.scrollTop = days.includes(today()) ? (Math.floor(now) - 1 - first) * height : 0;
    kept.current.top = view.scrollTop;
  });

  const show = (e) => open(() => html`<${Details} e=${e} open=${open} />`);
  const add = (day) => (tap) => {
    const { top, height } = tap.currentTarget.getBoundingClientRect();
    const hour = tap.detail ? first + Math.floor(((tap.clientY - top) / height) * count) : undefined;
    open(() => html`<${EventForm} day=${day} hour=${hour} open=${open} />`);
  };
  // As large as the space allows, while an hour still fits two lines.
  const size = Math.max(0.8125 * rem, Math.min(rem, row * 0.36, column * 0.145));
  const line = Math.floor(size * 1.13);
  const block = (day) => ({ e, from, to, lane, lanes, wide }) => {
    const lines = Math.max(1, Math.floor(((to - from) * row - 4) / line));
    const place = `top:min(${(100 * (from - first)) / count}%,100% - ${SHORTEST}rem);height:${(100 * (to - from)) / count}%;left:${(100 * lane) / lanes}%;width:${(100 * wide) / lanes}%`;
    const time = `${when(e, day, hour24)}${keyOf(e.start) === day && keyOf(e.end) !== day ? ` to ${timeText(e.end, hour24)}` : ''}`;
    return html`
      <button key=${e.key} class=${`timed ${lines === 1 ? 'short' : ''} ${moment(e)}`} aria-label=${`${e.title}, ${time}`} style=${`${tintFor(e.people)};--lines:${lines};${place}`} onClick=${() => show(e)}>
        <span><strong>${e.title}</strong><time><${Flock} e=${e} size=${16} />${time}</time></span>
      </button>`;
  };
  return html`
    <div class="week hours" style=${`--count:${count};--size:${size}px;--leading:${line}px`}>
      <div class="heads">
        <div class="cols"><span></span>${days.map((day) => html`<${DayTop} key=${day} day=${day} go=${go} />`)}</div>
        ${long.length > 0 && html`
          <div class="cols bars" style=${`grid-template-rows:repeat(${Math.max(...long.map((b) => b.lane)) + 1},auto)`}>
            <small>All day</small>
            ${days.map((day, i) => html`<i key=${day} class=${dayState(day)} style=${`grid-column:${i + 2}`}></i>`)}
            ${long.map(({ e, from, to, lane }) => html`<button key=${e.key} class=${`bar ${e.holiday ? 'holiday' : ''} ${moment(e)}`} style=${`${tintFor(e.people)};grid-area:${lane + 1}/${from + 2}/auto/span ${to - from}`} onClick=${() => show(e)}><span>${e.holiday && html`<${Flags} of=${e.holiday.of} /> `}${e.title}</span><${Flock} e=${e} size=${18} /></button>`)}
          </div>`}
      </div>
      <div class="cols body" ref=${grid}>
        ${days.map((day, i) => html`
          <section key=${day} class=${`day ${dayState(day)}`} style=${`grid-column:${i + 2}`}>
            <button class="blank" aria-label=${`Add an event on ${say(day, { weekday: 'long' })}`} onClick=${add(day)}></button>
            ${day === today() && now >= first && now < last && html`<i class="nowline" style=${`top:${(100 * (now - first)) / count}%`}></i>`}
            ${timed[i].map(block(day))}
          </section>`)}
        ${Array.from({ length: count }, (_, i) => html`<div key=${i} class="hour" style=${`grid-row:${i + 1}`}><small>${timeText(new Date(2000, 0, 1, first + i), hour24)}</small></div>`)}
      </div>
      ${dinners.some(Boolean) && html`<div class="cols dinners"><${Icon} name="meals" size=${20} />${dinners.map((text, i) => html`<p key=${days[i]}><span>${text}</span></p>`)}</div>`}
    </div>`;
}

const Week = ({ first, ...rest }) => html`<${innerWidth < 700 || innerHeight < 480 ? WeekList : WeekHours} days=${Array.from({ length: 7 }, (_, i) => addDays(first, i))} ...${rest} />`;

function Day({ day, find, open, show }) {
  const events = find(day);
  const meals = SLOTS.map(([slot, name]) => [name, get(`meal:${day}:${slot}`)?.text]).filter(([, text]) => text);
  const shared = events.filter((e) => !e.people.length);
  return html`
    <div class="lanes">
      ${(shared.length > 0 || !people().length) && html`<section class="lane"><h3>Everyone</h3>${shared.map((e) => html`<${Card} key=${e.key} e=${e} day=${day} open=${open} />`)}</section>`}
      ${people().map((p) => {
        const mine = events.filter((e) => e.people.includes(p.id));
        const due = all('chore').filter((c) => c.people?.includes(p.id) && choreIsDue(c, day));
        const left = due.filter((c) => !get(`done:${c.id}:${day}:${p.id}`)).length;
        return html`
          <section class="lane" key=${p.id} style=${tint(p.color)}>
            <h3><${Animal} who=${p} size=${44} />${p.name}</h3>
            ${mine.map((e) => html`<${Card} key=${e.key} e=${e} day=${day} open=${open} />`)}
            ${!mine.length && html`<p class="quiet">Nothing planned</p>`}
            ${due.length > 0 && html`<button class="btn soft small" onClick=${() => show('chores')}>${left ? `${left} ${left === 1 ? 'chore' : 'chores'} left` : 'All chores done'}</button>`}
          </section>`;
      })}
      ${meals.length > 0 && html`<section class="lane menu"><h3><${Icon} name="meals" />Meals</h3>${meals.map(([name, text]) => html`<p><small>${name}</small>${text}</p>`)}</section>`}
    </div>`;
}

function Month({ day, find, go }) {
  const first = weekStart(monthStart(day), settings().firstDay);
  const weeks = Math.ceil((daysBetween(first, addMonths(monthStart(day), 1))) / 7);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => addDays(first, i));
  return html`
    <div class="month" style=${`--weeks:${weeks}`}>
      ${cells.slice(0, 7).map((k) => html`<span class="name">${say(k, { weekday: 'short' })}</span>`)}
      ${cells.map((k) => {
        const named = find(k).filter((e) => e.holiday);
        const events = find(k).filter((e) => !e.holiday);
        const most = named.length ? 2 : 3;
        return html`
          <button key=${k} class=${`cell ${k.slice(0, 7) === day.slice(0, 7) ? '' : 'other'} ${k === today() ? 'today' : ''}`} aria-label=${`${[say(k, { month: 'long', day: 'numeric' }), ...named.map((e) => e.title)].join(', ')}, ${events.length} ${events.length === 1 ? 'event' : 'events'}`} onClick=${() => go({ mode: 'day', day: k })}>
            <span class="num"><b>${fromKey(k).getDate()}</b>${named.length > 0 && html`<${Flags} of=${['us', 'china'].filter((c) => named.some((e) => e.holiday.of.includes(c)))} />`}</span>
            ${named.length > 0 && html`<small class=${named.every((e) => e.holiday.rest) ? 'soft' : ''}>${named.map((e) => e.title).join(', ')}</small>`}
            ${events.slice(0, events.length > most ? most - 1 : most).map((e) => html`<span class=${`line ${e.allDay ? 'all' : ''}`} style=${tintFor(e.people)}>${e.title}</span>`)}
            ${events.length > most && html`<span class="rest-count">${events.length - most + 1} more</span>`}
          </button>`;
      })}
    </div>`;
}

function Schedule({ day, find, open }) {
  // A break of many days is listed once.
  const list = (k) => find(k).filter((e) => !e.holiday || e.day === k || k === day);
  const days = Array.from({ length: 60 }, (_, i) => addDays(day, i)).map((k) => [k, list(k)]).filter(([, events]) => events.length);
  if (!days.length) return html`<p class="empty">Nothing is planned for the next two months. Tap <b>Event</b> to add something.</p>`;
  return html`
    <div class="agenda">
      ${days.map(([k, events]) => html`
        <section key=${k} class=${k === today() ? 'today' : ''}>
          <h3><b>${fromKey(k).getDate()}</b><span>${k === today() ? 'Today' : k === addDays(today(), 1) ? 'Tomorrow' : say(k, { weekday: 'long' })}<small>${say(k, { month: 'long' })}</small></span></h3>
          <div>${events.map((e) => html`<${Card} key=${e.key} e=${e} day=${k} open=${open} />`)}</div>
        </section>`)}
    </div>`;
}

/** The next three things the family counts down to, however far away they are. */
function countdowns() {
  const found = new Map();
  for (const [k, events] of [...eventsByDay()].filter(([k]) => k >= today()).sort(([a], [b]) => (a < b ? -1 : 1))) {
    for (const e of events) if (e.count && e.own && !found.has(e.own)) found.set(e.own, { title: e.title, days: daysBetween(today(), k), people: e.people });
  }
  for (const e of all('event')) if (e.count && !found.has(e.id) && e.start > today()) found.set(e.id, { title: e.title, days: daysBetween(today(), e.start.slice(0, 10)), people: e.people });
  return [...found.values()].sort((a, b) => a.days - b.days).slice(0, 3);
}

export function Calendar({ nav, setNav, picked, open, show }) {
  const { firstDay } = settings();
  const { mode } = nav;
  const day = nav.day ?? today();
  const days = eventsByDay(day);
  const counts = countdowns();
  const find = (k) => (days.get(k) ?? []).filter((e) => !picked.size || !e.people.length || e.people.some((id) => picked.has(id)));
  const first = weekStart(day, firstDay);
  const last = addDays(first, 6);
  const short = (k, options = { month: 'short', day: 'numeric' }) => say(k, options).replace(' ', '\u00a0');
  const title = {
    day: () => (innerWidth < 1000 ? `${say(day, { weekday: 'short' })}, ${short(day)}` : say(day, { weekday: 'long', month: 'long', day: 'numeric' })),
    week: () => `${short(first)}\u00a0\u2013 ${short(last, first.slice(0, 7) === last.slice(0, 7) ? { day: 'numeric' } : undefined)}`,
    month: () => say(day, { month: 'long', year: 'numeric' }),
    schedule: () => 'Coming up',
  }[mode]();
  const move = (n) => setNav({ mode, day: { day: () => addDays(day, n), week: () => addDays(day, 7 * n), month: () => addMonths(monthStart(day), n), schedule: () => addDays(day, 14 * n) }[mode]() });
  const View = { day: Day, week: Week, month: Month, schedule: Schedule }[mode];
  return html`
    <div class="tools">
      <${Choice} label="Calendar view" value=${mode} onChange=${(m) => { saveDevice({ mode: m }); setNav({ mode: m, day: m === 'schedule' && day < today() ? null : nav.day }); }} options=${[['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['schedule', 'Schedule']]} />
      <h1>${title}</h1>
      <div class="move">
        <button class="round" aria-label="Earlier" onClick=${() => move(-1)}><${Icon} name="left" /></button>
        <button class="btn soft" onClick=${() => setNav({ mode, day: null })}>Today</button>
        <button class="round" aria-label="Later" onClick=${() => move(1)}><${Icon} name="right" /></button>
      </div>
      <button class="btn add" onClick=${() => open(() => html`<${EventForm} day=${mode === 'day' ? day : today()} open=${open} />`)}><${Icon} name="plus" />Event</button>
    </div>
    ${counts.length > 0 && html`<div class="counts">${counts.map((c) => html`<span style=${tintFor(c.people)}><b>${c.days || 'Today'}</b> ${c.days === 0 ? '' : c.days === 1 ? 'day to ' : 'days to '}${c.title}</span>`)}</div>`}
    <div class="scroll" key=${`${mode} ${day}`}><${View} day=${day} first=${first} find=${find} open=${open} go=${setNav} show=${show} /></div>`;
}

function Details({ e, open }) {
  const { hour24 } = settings();
  const long = { weekday: 'long', month: 'long', day: 'numeric' };
  const lastDay = keyOf(new Date(e.end.getTime() - 1));
  const text = e.allDay
    ? keyOf(e.start) === lastDay ? say(e.start, long) : `${say(e.start, long)} to ${say(lastDay, long)}`
    : hoursOn(localText, e, long, hour24);
  const { of, off, around = [] } = e.holiday ?? {};
  const who = people().filter((p) => e.people.includes(p.id));
  const close = () => open(null);
  return html`
    <${Sheet} title=${e.title} onClose=${close} actions=${e.own && html`
      <button class="btn soft danger" onClick=${() => open(() => html`<${ConfirmDelete} e=${e} open=${open} />`)}><${Icon} name="bin" />Delete</button>
      <button class="btn" onClick=${() => open(() => html`<${EventForm} id=${e.own} open=${open} />`)}><${Icon} name="edit" />Change</button>`}>
      <ul class="facts">
        <li><${Icon} name="calendar" />${text}</li>
        ${!e.allDay && chinaHours() && html`<li><${Icon} name="globe" />China: ${hoursOn(inChina, e, long, hour24)}</li>`}
        ${of && html`<li><${Flags} of=${of} />${off ? 'Public holiday' : 'Celebrated'} in ${of.map((c) => ({ us: 'the US', china: 'China' })[c]).join(' and ')}</li>`}
        ${e.repeat && e.repeat !== 'none' && html`<li><${Icon} name="repeat" />${REPEATS.find(([v]) => v === e.repeat)?.[1]}</li>`}
        ${e.place && html`<li><${Icon} name="pin" />${e.place}</li>`}
        ${who.map((p) => html`<li><${Animal} who=${p} size=${34} />${p.name}</li>`)}
      </ul>
      ${e.note && html`<p class="note">${e.note}</p>`}
      ${around[0] !== around[1] && html`<p class="hint">China is off from ${say(around[0], long)} to ${say(around[1], long)}.</p>`}
      ${e.calendar && html`<p class="hint">From the ${e.calendar} calendar. Change it there and Roost follows within about ten minutes.</p>`}
    <//>`;
}

function ConfirmDelete({ e, open }) {
  const repeats = e.repeat && e.repeat !== 'none';
  const drop = () => {
    remove('event', e.own);
    open(null);
  };
  const dropOne = () => {
    const event = get(e.own);
    put('event', e.own, { ...event, skip: [...(event.skip || []), e.day] });
    open(null);
  };
  return html`
    <${Sheet} title=${`Delete \u201c${e.title}\u201d?`} onClose=${() => open(null)} actions=${html`
      <button class="btn soft" onClick=${() => open(null)}>Keep it</button>
      ${repeats && html`<button class="btn soft danger" onClick=${dropOne}>Only ${say(e.day, { month: 'short', day: 'numeric' })}</button>`}
      <button class="btn danger" onClick=${drop}>${repeats ? 'All of them' : 'Delete'}</button>`}>
      <p>${repeats ? 'This event repeats. You can remove just this one or every one.' : 'It disappears from every screen.'}</p>
    <//>`;
}

/** The "Where" box. Places the family has used before come first, then matches from the map. */
function Where({ value, onChange }) {
  const box = useRef();
  const [active, setActive] = useState(false);
  const [found, setFound] = useState([]);
  const typed = value.trim();
  const used = [...new Set(all('event').map((e) => e.place).reverse())].filter((p) => p && p !== typed && p.toLowerCase().includes(typed.toLowerCase())).slice(0, 3);
  const rows = active ? [...used, ...found.filter((p) => p !== typed && !used.includes(p))].slice(0, 5) : [];

  useEffect(() => {
    if (!active || typed.length < 3) return setFound([]);
    let timer;
    let live = true;
    const look = async (again) => {
      const places = await findPlaces(typed).catch(() => null);
      if (!live) return;
      // The map search turns people away for a moment when it's asked too often.
      if (!places && again) timer = setTimeout(look, 1500);
      else setFound(places ?? []);
    };
    timer = setTimeout(look, 350, true);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [typed, active]);

  // The on-screen keyboard covers part of the form, so the list moves up to where it can be seen.
  const reveal = () => {
    const list = box.current?.querySelector('.found');
    if (!list) return;
    const fill = box.current.closest('.fill');
    const { top, bottom } = fill.getBoundingClientRect();
    const hidden = list.getBoundingClientRect().bottom - Math.min(bottom, visualViewport.offsetTop + visualViewport.height);
    fill.scrollTop += Math.min(Math.max(0, hidden), box.current.getBoundingClientRect().top - Math.max(top, visualViewport.offsetTop));
  };
  useLayoutEffect(reveal, [rows.join('|')]);
  useEffect(() => {
    visualViewport.addEventListener('resize', reveal);
    return () => visualViewport.removeEventListener('resize', reveal);
  }, []);

  const pick = (text) => {
    onChange(text.slice(0, 160));
    box.current.querySelector('input').blur();
  };
  const leave = (e) => box.current.contains(e.relatedTarget) || setActive(false);
  return html`
    <div class="where" ref=${box} onfocusin=${() => setActive(true)} onfocusout=${leave}>
      <${Field} label="Where"><input value=${value} maxlength="160" autocomplete="off" autocorrect="off" spellcheck=${false} placeholder="Place or address" onInput=${(e) => onChange(e.target.value)} /><//>
      ${rows.length > 0 && html`
        <div class="found" onMouseDown=${(e) => e.preventDefault()}>
          <ul class="rows" aria-label="Suggested places">${rows.map((text) => {
            const [name, ...rest] = text.split(', ');
            return html`<li key=${text}><button type="button" onClick=${() => pick(text)}><${Icon} name=${used.includes(text) ? 'recent' : 'pin'} /><span>${name}<small>${rest.join(', ')}</small></span></button></li>`;
          })}</ul>
          ${found.length > 0 && html`<p class="hint">${settings().place ? '' : 'To see places near you first, set your town in Settings. '}Places \u00a9 OpenStreetMap contributors</p>`}
        </div>`}
    </div>`;
}

function EventForm({ id, day, hour, open }) {
  const old = id && get(id);
  const [f, set] = useState(() => {
    // An all-day event gets times here too, so that switching "All day" on and off loses nothing.
    if (old) return { repeat: 'none', until: '', place: '', note: '', people: [], count: false, ...old, ...(old.allDay && { start: `${old.start}T09:00`, end: `${old.start}T10:00` }), last: old.allDay ? addDays(old.end, -1) : old.end.slice(0, 10) };
    const start = new Date();
    start.setHours(hour ?? start.getHours() + 1, 0, 0, 0);
    const from = `${day}T${localText(start).slice(11)}`;
    const end = localDate(from);
    end.setHours(end.getHours() + 1);
    return { title: '', allDay: false, start: from, end: localText(end), last: day, people: [], repeat: 'none', until: '', place: '', note: '', count: false };
  });
  const [missing, setMissing] = useState(false);
  const date = f.start.slice(0, 10);
  const from = f.start.slice(11);
  const to = f.end.slice(11);
  const change = (part) => set({ ...f, ...part });
  const moveStart = (start) => {
    const gap = localDate(f.end) - localDate(f.start);
    change({ start, end: localText(new Date(localDate(start).getTime() + gap)), last: addDays(start.slice(0, 10), Math.max(0, daysBetween(date, f.last))) });
  };
  const save = (event) => {
    event.preventDefault();
    if (!f.title.trim()) return setMissing(true);
    const { last, ...rest } = f;
    put('event', id || newId('event'), { ...rest, title: f.title.trim(), ...(f.allDay && { start: date, end: addDays(last < date ? date : last, 1) }) });
    open(null);
  };
  return html`
    <${Sheet} title=${id ? 'Change event' : 'New event'} onClose=${() => open(null)} actions=${html`<button class="btn soft" onClick=${() => open(null)}>Cancel</button><button class="btn" type="submit" form="event">Save event</button>`}>
      <form id="event" onSubmit=${save}>
        ${old && f.repeat !== 'none' && html`<p class="hint">This event repeats, so your changes apply to every one.</p>`}
        <${Field} label="What" hint=${missing && !f.title.trim() ? 'Give the event a name.' : ''}><input value=${f.title} maxlength="120" placeholder="Swim practice" onInput=${(e) => change({ title: e.target.value })} /><//>
        <${Where} value=${f.place} onChange=${(place) => change({ place })} />
        <${People} value=${f.people} onChange=${(p) => change({ people: p })} />
        <${Switch} on=${f.allDay} onChange=${(on) => change({ allDay: on })}>All day<//>
        <div class="row">
          <${Field} label=${f.allDay ? 'First day' : 'Day'}><input type="date" required value=${date} onInput=${(e) => e.target.value && moveStart(`${e.target.value}T${from}`)} /><//>
          ${f.allDay
            ? html`<${Field} label="Last day"><input type="date" required min=${date} value=${f.last} onInput=${(e) => e.target.value && change({ last: e.target.value })} /><//>`
            : html`<${Field} label="Starts"><input type="time" required value=${from} onInput=${(e) => e.target.value && moveStart(`${date}T${e.target.value}`)} /><//>
                <${Field} label="Ends"><input type="time" required value=${to} onInput=${(e) => e.target.value && change({ end: `${e.target.value < from ? addDays(date, 1) : date}T${e.target.value}` })} /><//>`}
        </div>
        ${!f.allDay && chinaHours() && html`<p class="hint">China: ${hoursOn(inChina, { start: localDate(f.start), end: localDate(f.end) }, { weekday: 'long' }, settings().hour24)}</p>`}
        <div class="row">
          <${Field} label="Repeats"><select value=${f.repeat} onChange=${(e) => change({ repeat: e.target.value })}>${REPEATS.map(([v, name]) => html`<option value=${v} selected=${v === f.repeat}>${name}</option>`)}</select><//>
          ${f.repeat !== 'none' && html`<${Field} label="Until (optional)"><input type="date" min=${date} value=${f.until} onInput=${(e) => change({ until: e.target.value })} /><//>`}
        </div>
        <${Field} label="Notes"><textarea rows="2" maxlength="2000" value=${f.note} onInput=${(e) => change({ note: e.target.value })}></textarea><//>
        <${Switch} on=${f.count} onChange=${(on) => change({ count: on })}>Count down to this on the calendar<//>
      </form>
    <//>`;
}
