import { html, useEffect, useRef } from './vendor/preact-htm.js';
import { photos, settings } from './store.js';
import { clock, say } from './time.js';
import { OtherClock } from './ui.js';

const SLIDE = 12000;

export const isNight = (now, { nightFrom, nightTo }) => {
  const t = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return nightFrom > nightTo ? t >= nightFrom || t < nightTo : t >= nightFrom && t < nightTo;
};

const Clock = ({ now }) => {
  const { time, half } = clock(now, settings().hour24);
  return html`<p class="big-clock"><b>${time}</b>${half && html`<small>${half}</small>`}<span>${say(now, { weekday: 'long', month: 'long', day: 'numeric' })}</span><${OtherClock} now=${now} /></p>`;
};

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
      <${Clock} now=${now} />
    </button>`;
}
