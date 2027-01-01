import { html, render, useEffect, useRef, useState } from './vendor/preact-htm.js';
import { get, openStore, people, photos, settings, store, watch } from './store.js';
import { clock, say, today } from './time.js';
import { Icon, OtherClock, PinPad, Sheet, Wire, checkPin, isHomeScreen, isIos, isLocked, lockNow, skyIcon } from './ui.js';
import { Calendar } from './calendar.js';
import { Chores, Groceries, Photos, Stars, ToDos } from './home.js';
import { Night, Slideshow, isNight } from './rest.js';
import { AddDevice, Settings, TownForm } from './settings.js';
import { Join, Start, Waiting } from './welcome.js';

const VIEWS = [
  ['calendar', 'Calendar', 'calendar', Calendar], ['chores', 'Chores', 'chores', Chores], ['todos', 'To-Dos', 'todos', ToDos], ['groceries', 'Groceries', 'groceries', Groceries],
  ['stars', 'Stars', 'star', Stars], ['photos', 'Photos', 'photos', Photos], ['settings', 'Settings', 'settings', Settings],
];
const QUIET = 'roost-quiet-start';

// iPads must not see the manifest: its start address would replace the one that carries the family code.
if (!isIos) document.head.append(Object.assign(document.createElement('link'), { rel: 'manifest', href: '/manifest.webmanifest' }));

let updated = false;
let touched = false;
for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => (touched = true), { capture: true, once: true });
if ('serviceWorker' in navigator) {
  const hadOne = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    updated = hadOne;
    // Nobody has used this page since it opened, so the new version can show right away.
    if (!updated || touched) return;
    if (document.querySelector('.rest')) sessionStorage.setItem(QUIET, '1');
    location.reload();
  });
  navigator.serviceWorker.register('/sw.js').then((reg) => {
    const check = () => reg.update().catch(() => {});
    check();
    setInterval(check, 3600000);
  }, () => {});
}

function useNow() {
  const [now, set] = useState(new Date());
  useEffect(() => {
    let timer;
    const tick = () => {
      set(new Date());
      clearTimeout(timer);
      timer = setTimeout(tick, 60040 - (Date.now() % 60000));
    };
    tick();
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return now;
}

/** What it's like outside right now. An older answer doesn't count. */
const weatherNow = () => (store.weather && Date.now() - store.weather.at < 7200000 ? store.weather : null);

function applyLook(now) {
  const { theme, big, wall } = store.device;
  const sky = weatherNow() ? weatherNow().day : now.getHours() >= 7 && now.getHours() < 19;
  const dark = theme === 'dark' || (theme === 'auto' && (wall ? !sky : matchMedia('(prefers-color-scheme: dark)').matches));
  document.documentElement.className = `${dark ? 'dark' : ''} ${big ? 'big' : ''} ${isIos && isHomeScreen ? 'installed' : ''}`;
}

function Header({ now, picked, setPicked, onTown }) {
  const { time, half } = clock(now, settings().hour24);
  const w = weatherNow();
  const d = w?.days?.[today()];
  const pick = (id) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next.size === people().length ? new Set() : next);
  };
  return html`
    <header class="head">
      <div class="clocks"><p class="time"><b>${time}</b><small>${half}</small></p><${OtherClock} now=${now} /></div>
      <p class="date"><b>${say(now, { weekday: 'long' })}</b>${say(now, { month: 'long', day: 'numeric' })}</p>
      ${w && html`<p class="weather"><${Icon} name=${skyIcon(w.code, w.day)} size=${34} /><b>${w.now}°</b>${d && html`<small>${d.hi}° / ${d.lo}°</small>`}</p>`}
      ${!w && !settings().place && html`<button class="btn soft small" onClick=${onTown}><${Icon} name="cloud" />Add weather</button>`}
      ${!w && settings().place && store.weatherFailed && store.online && html`<p class="offline calm" role="status"><${Icon} name="cloud" size=${20} />The weather isn\u2019t loading. Roost keeps trying.</p>`}
      ${!store.online && html`<p class="offline" role="status"><${Icon} name="offline" size=${20} />${store.waiting ? 'Offline. Your changes are kept and sent later.' : 'Offline'}</p>`}
      <${Wire} picked=${picked} onPick=${pick} />
    </header>`;
}

function App() {
  const [, redraw] = useState(0);
  const now = useNow();
  const [view, setView] = useState('calendar');
  const [nav, setNav] = useState({ mode: store.device.mode ?? 'week', day: null });
  const [chosen, setPicked] = useState(new Set());
  const picked = new Set([...chosen].filter(get)); // without people who were removed
  const [sheet, setSheet] = useState(null);
  const [rest, setRest] = useState(null);
  const lastTouch = useRef(Date.now());

  useEffect(() => {
    const again = () => redraw((n) => n + 1);
    window.addEventListener('resize', again);
    return watch(again);
  }, []);
  useEffect(() => {
    const inUse = () => (lastTouch.current = Date.now());
    window.addEventListener('pointerdown', inUse, true);
    window.addEventListener('keydown', inUse, true);
    window.addEventListener('wheel', inUse, true); // not "scroll": the calendar scrolls by itself
    if (sessionStorage.getItem(QUIET)) {
      sessionStorage.removeItem(QUIET);
      lastTouch.current = 0;
    }
    const settle = () => {
      const { wall, night, slides, mode } = store.device;
      if (store.phase !== 'ready' || !wall) return;
      // Adding many photos takes a while, so the screen waits for it.
      if (store.photoStep) lastTouch.current = Date.now();
      const idle = (Date.now() - lastTouch.current) / 60000;
      const time = new Date();
      if (idle >= 3) {
        setSheet(null);
        setView('calendar');
        setPicked((old) => (old.size ? new Set() : old));
        setNav((old) => (old.day || old.mode !== (mode ?? 'week') ? { mode: mode ?? 'week', day: null } : old));
        lockNow();
      }
      const dark = night && isNight(time, settings());
      const play = slides && idle >= slides && photos().length;
      setRest((old) => (idle >= 1 && dark ? 'night' : play || old === 'photos' ? 'photos' : null));
      const nightly = time.getHours() === 3 && time.getMinutes() === 30 && performance.now() > 3600000;
      if (idle >= 5 && navigator.onLine && (updated || nightly)) {
        sessionStorage.setItem(QUIET, '1');
        location.reload();
      }
    };
    settle();
    const timer = setInterval(settle, 5000);
    const unwatch = watch(settle); // the album opens a moment after the page
    return () => {
      clearInterval(timer);
      unwatch();
    };
  }, []);
  applyLook(now);
  useEffect(() => setView('calendar'), [store.phase]);

  const open = (fn) => setSheet((old) => (fn ? { fn, n: (old?.n ?? 0) + 1 } : null));
  const guard = (fn) => {
    if (!isLocked()) return fn();
    open(() => html`<${PinPad} title="Ask a grown-up" onClose=${() => open(null)} onPin=${async (pin) => {
      if (!(await checkPin(pin))) return false;
      open(null);
      fn();
      return true;
    }} />`);
  };
  const show = (id) => {
    const go = () => {
      setSheet(null);
      setView(id);
      if (id === 'calendar') setNav({ mode: store.device.mode ?? 'week', day: null });
    };
    if (id === 'settings') guard(go);
    else go();
  };
  const wake = () => {
    lastTouch.current = Date.now();
    setRest(null);
  };

  if (store.phase === 'loading' || store.phase === 'offline') return html`<${Waiting} offline=${store.phase === 'offline'} />`;
  if (store.phase === 'start') return html`<${Start} onDone=${() => open(() => html`<${AddDevice} first open=${open} />`)} />`;
  if (store.phase === 'join') return html`<${Join} />`;

  const Screen = VIEWS.find(([id]) => id === view)[3];
  const extra = ['stars', 'photos', 'settings'];
  return html`
    <div class="app">
      <${Header} now=${now} picked=${picked} setPicked=${setPicked} onTown=${() => guard(() => open(() => html`<${TownForm} open=${open} />`))} />
      <main key=${view}><${Screen} nav=${nav} setNav=${setNav} picked=${picked} open=${open} guard=${guard} show=${show} play=${() => setRest('photos')} /></main>
      <nav aria-label="Main">
        ${VIEWS.map(([id, name, icon]) => html`<button key=${id} class=${extra.includes(id) ? 'extra' : ''} aria-current=${id === view ? 'page' : undefined} onClick=${() => show(id)}><${Icon} name=${icon} size=${28} />${name}</button>`)}
        <button class="more" aria-current=${extra.includes(view) ? 'page' : undefined} onClick=${() => open(() => html`<${Sheet} title="More" onClose=${() => open(null)}><ul class="rows">${VIEWS.filter(([id]) => extra.includes(id)).map(([id, name, icon]) => html`<li><button onClick=${() => show(id)}><${Icon} name=${icon} />${name}</button></li>`)}</ul><//>`)}><${Icon} name="more" size=${28} />More</button>
      </nav>
      ${sheet && html`<div key=${sheet.n}>${sheet.fn()}</div>`}
      ${rest === 'night' && html`<${Night} now=${now} onWake=${wake} />`}
      ${rest === 'photos' && html`<${Slideshow} now=${now} onWake=${wake} />`}
    </div>`;
}

render(html`<${App} />`, document.getElementById('app'));
openStore();
