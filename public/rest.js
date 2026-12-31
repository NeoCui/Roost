import { html, useEffect, useRef } from './vendor/preact-htm.js';
import { holidays } from './holidays.js';
import { photos, settings } from './store.js';
import { addDays, clock, daysBetween, say, today } from './time.js';
import { Flags, OtherClock } from './ui.js';

const SLIDE = 12000;

export const isNight = (now, { nightFrom, nightTo }) => {
  const t = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return nightFrom > nightTo ? t >= nightFrom || t < nightTo : t >= nightFrom && t < nightTo;
};

const Clock = ({ now, children }) => {
  const { time, half } = clock(now, settings().hour24);
  return html`<p class="big-clock"><b>${time}</b>${half && html`<small>${half}</small>`}<span>${say(now, { weekday: 'long', month: 'long', day: 'numeric' })}</span><${OtherClock} now=${now} />${children}</p>`;
};

/** For each country, today's holiday or else the next one. */
function Holidays() {
  const day = today();
  const list = holidays(day, addDays(day, 61), settings()).sort((a, b) => (a.first < b.first ? -1 : 1));
  // The unnamed days of a break only count once they're here.
  const next = ['us', 'china'].map((country) => list.find((h) => h.of.includes(country) && (!h.rest || h.first <= day)));
  return [...new Set(next)].filter(Boolean).map((h) => {
    const days = daysBetween(day, h.first);
    const when = days > 1 ? `in ${days} days` : days === 1 ? 'tomorrow' : h.last > day ? `to ${say(h.last, { weekday: 'long' })}` : '';
    return html`<span key=${h.title}><${Flags} of=${h.of} /> ${h.title} ${when}</span>`;
  });
}

export const Night = ({ now, onWake }) => html`<button class="rest night" aria-label="Wake the screen" onClick=${onWake}><${Clock} now=${now} /></button>`;

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Each photo fades in over the one before it. Only two are ever loaded, which keeps an old iPad comfortable. */
export function Slideshow({ now, onWake }) {
  const frame = useRef();
  useEffect(() => {
    let live = true;
    let timer;
    let queue = [];
    let last;
    const next = async () => {
      if (frame.current.children.length > 1) frame.current.firstChild.remove();
      if (!queue.length) queue = shuffle(photos().filter((p, i, every) => p.src !== last || every.length === 1));
      const photo = queue.pop();
      if (!photo) return onWake();
      const img = new Image();
      img.alt = '';
      img.decoding = 'sync';
      if (photo.w > photo.h === innerWidth > innerHeight) img.className = 'fill-screen';
      img.src = photo.src;
      const ok = await img.decode().then(() => true, () => false);
      if (!live) return;
      if (ok) {
        last = photo.src;
        frame.current.append(img);
      }
      timer = setTimeout(next, ok ? SLIDE : 2000);
    };
    next();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  return html`
    <button class="rest slides" aria-label="Back to the calendar" onClick=${onWake}>
      <span ref=${frame}></span>
      <${Clock} now=${now}><${Holidays} /><//>
    </button>`;
}
