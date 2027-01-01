import { html, useEffect, useLayoutEffect, useRef, useState } from './vendor/preact-htm.js';
import { otherClock, people, settings } from './store.js';
import { clock, say, textIn } from './time.js';
import { ANIMALS, animalOf } from './animals.js';

const COLORS = [
  { name: 'Red', rgb: '196 57 50', on: '#fff' },
  { name: 'Orange', rgb: '190 86 8', on: '#fff' },
  { name: 'Yellow', rgb: '222 170 0', on: '#13262b' },
  { name: 'Green', rgb: '52 132 58', on: '#fff' },
  { name: 'Teal', rgb: '0 125 122', on: '#fff' },
  { name: 'Blue', rgb: '30 108 196', on: '#fff' },
  { name: 'Indigo', rgb: '82 80 196', on: '#fff' },
  { name: 'Purple', rgb: '136 62 166', on: '#fff' },
  { name: 'Pink', rgb: '206 58 126', on: '#fff' },
  { name: 'Gray', rgb: '84 108 120', on: '#fff' },
];
export const freeColor = (family) => [5, 0, 3, 7, 1, 4, 8, 2, 6, 9].find((c) => !family.some((p) => p.color === c)) ?? 5;

export const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const isHomeScreen = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

export const tint = (color) => {
  const c = COLORS[color] ?? COLORS[9];
  return `--c:${c.rgb};--on:${c.on}`;
};
const colorOf = (ids) => {
  const who = people().find((p) => ids?.includes(p.id));
  return ids?.length > 1 || !who ? null : who.color;
};
export const tintFor = (ids) => {
  const color = colorOf(ids);
  return color === null ? '--c:var(--shared);--on:#fff' : tint(color);
};

const PATHS = {
  calendar: 'M4 9h16M8 3v4m8-4v4M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm3 8h3m2 0h3m-8 3h3',
  chores: 'M5 6.5 6.5 8 9.5 5M5 12.5 6.5 14l3-3M5 18.5 6.5 20l3-3M13 6.5h7m-7 6h7m-7 6h7',
  star: 'm12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8Z',
  todos: 'M6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-11A2.5 2.5 0 0 1 6.5 4ZM8 12.4l2.8 2.8 5.2-5.8',
  groceries: 'M3 4.5h2.3l2.2 11h9.800l2.200-8H6M9 18.700a1 1 0 1 0 .001 0M16 18.700a1 1 0 1 0 .001 0',
  photos: 'M4 5.5h16v13H4Zm0 10 4.5-4.5 4 4 2.5-2.5 5 4.5M15.5 9.2h.01',
  settings: 'M4 7h9m5 0h2M4 12h2m5 0h9M4 17h9m5 0h2M15.500 5a2 2 0 1 0 .001 0M8.500 10a2 2 0 1 0 .001 0M15.500 15a2 2 0 1 0 .001 0',
  plus: 'M12 5v14M5 12h14',
  left: 'm14.500 5.500-6.500 6.500 6.500 6.500',
  right: 'm9.500 5.500 6.500 6.500-6.500 6.500',
  close: 'm6 6 12 12M18 6 6 18',
  more: 'M5.500 12h.01M12 12h.01M18.500 12h.01',
  addbox: 'M6.500 4h11A2.500 2.500 0 0 1 20 6.500v11a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 17.500v-11A2.500 2.500 0 0 1 6.500 4ZM12 8.500v7M8.500 12h7',
  tick: 'm5 12.500 4.500 4.500L19 7.500',
  bin: 'M5 7h14M10 7V4.500h4V7m-7 0 .8 12.500h8.400L17 7M10.500 11v5m3-5v5',
  recent: 'M12 8v4.500l3 2M4.500 12a7.500 7.500 0 1 0 2.600-5.700M4.500 4.500v3.500H8',
  globe: 'M12 3.500a8.500 8.500 0 1 0 .001 0ZM3.500 12h17M12 3.500c-5 4.500-5 12.500 0 17 5-4.500 5-12.500 0-17Z',
  pin: 'M12 21s-6.500-5.800-6.500-11a6.500 6.500 0 0 1 13 0c0 5.200-6.500 11-6.500 11Zm0-8.500a2.500 2.500 0 1 0-.001 0',
  repeat: 'M5 11V9.500A3.500 3.500 0 0 1 8.500 6H18m-3-3 3 3-3 3m4 4v1.500a3.500 3.500 0 0 1-3.500 3.500H6m3 3-3-3 3-3',
  offline: 'M4 4l16 16M8.500 8.200A7 7 0 0 0 5 14.500h.200A3.500 3.500 0 0 0 8 18h9.500M10.500 7.200a6 6 0 0 1 8 5.300 3 3 0 0 1 1.800 4.800',
  share: 'M12 14.500V3.500M8.500 6.500 12 3l3.500 3.500M8 10H5.500v10.500h13V10H16',
  phone: 'M7.500 3h9v18h-9ZM11 18h2',
  play: 'M8 5.500v13l10.500-6.500Z',
  edit: 'm5 19 1-4L16.500 4.500l3 3L9 18Z',
  sun: 'M12 8a4 4 0 1 0 .001 0M12 2.500v2M12 19.500v2M2.500 12h2m15 0h2M5.300 5.300l1.400 1.400m10.600 10.600 1.400 1.400m0-13.400-1.400 1.400M6.700 17.300l-1.400 1.400',
  moon: 'M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10Z',
  cloud: 'M7.500 18.500a4 4 0 0 1-.500-8 5.500 5.500 0 0 1 10.500 1.300 3.400 3.400 0 0 1-.500 6.700Z',
  rain: 'M7.500 14.500a3.700 3.700 0 0 1-.400-7.400 5.300 5.300 0 0 1 10.200 1.200 3.200 3.200 0 0 1-.300 6.200ZM8.500 17.500l-1 3m5-3-1 3m5-3-1 3',
  snow: 'M7.500 14.500a3.700 3.700 0 0 1-.400-7.400 5.300 5.300 0 0 1 10.200 1.200 3.200 3.200 0 0 1-.300 6.200ZM8 18h.01m3.990 0h.01m3.990 0h.01M10 21h.01m3.990 0h.01',
  storm: 'M7.500 14.500a3.700 3.700 0 0 1-.400-7.400 5.300 5.300 0 0 1 10.200 1.200 3.200 3.200 0 0 1-.300 6.200M12.500 11.500l-2.500 4h4l-2.500 4.500',
  fog: 'M5 9h14M3.500 13h17M6 17h12',
};
export const Icon = ({ name, size = 24 }) => html`<svg class="icon" width=${size} height=${size} viewBox="0 0 24 24" aria-hidden="true"><path d=${PATHS[name]} /></svg>`;

export const skyIcon = (code, day = true) => {
  if (code <= 1) return day ? 'sun' : 'moon';
  if (code <= 3) return 'cloud';
  if (code <= 48) return 'fog';
  if (code >= 95) return 'storm';
  return (code >= 71 && code <= 77) || code === 85 || code === 86 ? 'snow' : 'rain';
};

// Drawn here, because Windows has no flags among its emoji.
const FLAGS = {
  us: { name: 'US', art: () => html`<path fill="#fff" d="M0 0h30v20H0z" /><path fill="#c5283d" d="M0 0h30v2.900H0zM0 5.700h30v2.900H0zM0 11.400h30v2.900H0zM0 17.100h30V20H0z" /><path fill="#2a3b78" d="M0 0h14v11.400H0z" /><path stroke="#fff" stroke-width="1.800" stroke-linecap="round" d="M2.600 2.400h.01M7 2.400h.01M11.400 2.400h.01M4.800 5.700h.01M9.200 5.700h.01M2.600 9h.01M7 9h.01M11.400 9h.01" />` },
  china: { name: 'China', art: () => html`<path fill="#de2910" d="M0 0h30v20H0z" /><path fill="#ffde00" d="m6.200 2.400 2.350 7.240-6.150-4.480H10L3.850 9.640Z" /><path stroke="#ffde00" stroke-width="2" stroke-linecap="round" d="M12.400 2.600h.01M14.600 5h.01M14.600 8h.01M12.400 10.400h.01" />` },
};
export const Flags = ({ of }) => html`<span class="flags" role="img" aria-label=${of.map((c) => FLAGS[c].name).join(' and ')}>${of.map((c) => html`<svg key=${c} viewBox="0 0 30 20">${FLAGS[c].art()}</svg>`)}</span>`;

/** The time on the second clock, such as "China 8:12 AM Wed". */
export function OtherClock({ now }) {
  const other = otherClock(now);
  if (!other) return null;
  const there = textIn(other.zone, now);
  const { time, half } = clock(there, settings().hour24);
  return html`<span class="second">${other.name} <b>${time} ${half}</b> ${say(there.slice(0, 10), { weekday: 'short' })}</span>`;
}

/** A family member's animal, on a spot in their color. "bare" leaves the spot out, as on the wire. */
export const Animal = ({ who, size, singing, bare }) => html`
  <span class=${`pet ${bare ? '' : 'spot'} ${who.kid ? 'kid' : ''} ${singing ? 'singing' : ''}`} style=${`${tint(who.color)};--s:${size / 16}rem`}>
    <img src=${`/animals/${animalOf(who)}.webp`} alt="" />
  </span>`;

export const Animals = ({ who, onChange }) => html`
  <div class="animals" role="group" aria-label="Animal" style=${tint(who.color)}>
    ${ANIMALS.map(([id, name]) => html`<button type="button" key=${id} aria-pressed=${id === animalOf(who)} onClick=${() => onChange(id)}><${Animal} bare who=${{ color: who.color, animal: id }} size=${56} />${name}</button>`)}
  </div>`;

export function Wire({ picked, onPick }) {
  const family = people();
  return html`
    <div class="wire" role="group" aria-label="Family">
      <svg class="line" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><path d="M0 2Q50 18 100 2" /></svg>
      ${family.map((p, i) => {
        const t = (i + 0.5) / family.length;
        const off = picked.size > 0 && !picked.has(p.id);
        return html`
          <button key=${p.id} class=${`perch ${off ? 'off' : ''}`} style=${`${tint(p.color)};--sag:${(32 * t * (1 - t)).toFixed(1)}px`} aria-pressed=${picked.has(p.id)} onClick=${() => onPick(p.id)}>
            <${Animal} bare who=${p} size=${46} />
            <span class="who">${p.name}</span>
          </button>`;
      })}
    </div>`;
}

export function Sheet({ title, onClose, children, actions, wide, high }) {
  const box = useRef();
  useLayoutEffect(() => {
    const before = document.activeElement;
    box.current.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    const stay = (e) => box.current.contains(e.target) || box.current.focus();
    document.addEventListener('keydown', onKey);
    document.addEventListener('focusin', stay);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('focusin', stay);
      window.scrollTo(0, 0);
      if (before?.isConnected) before.focus();
    };
  }, []);
  // People tap beside a form to put the keyboard away. That mustn't throw away what they typed.
  const beside = (e) => e.target === e.currentTarget && !box.current.querySelector('form') && onClose();
  return html`
    <div class=${`shade ${high ? 'high' : ''}`} onClick=${beside}>
      <section class=${`sheet ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label=${title} tabindex="-1" ref=${box}>
        <header><h2>${title}</h2><button class="round" aria-label="Close" onClick=${onClose}><${Icon} name="close" /></button></header>
        <div class="fill">${children}</div>
        ${actions && html`<footer>${actions}</footer>`}
      </section>
    </div>`;
}

/** Asks before something is gone for good. */
export const Confirm = ({ title, yes = 'Delete', onYes, onNo, children }) => html`
  <${Sheet} title=${title} onClose=${onNo} actions=${html`<button class="btn soft" onClick=${onNo}>Keep it</button><button class="btn danger" onClick=${onYes}>${yes}</button>`}><p>${children}</p><//>`;

// A message can be outside the part of a form that shows, so it scrolls into view.
const reveal = (e) => e?.scrollIntoView({ block: 'nearest' });
export const Oops = ({ children }) => html`<p class="oops" role="alert" ref=${reveal}>${children}</p>`;
export const Field = ({ label, children, hint, slim }) => html`<label class=${`field ${slim ? 'slim' : ''}`}><span>${label}</span>${children}${hint && html`<small role="alert" ref=${reveal}>${hint}</small>`}</label>`;
export const Group = ({ label, children }) => html`<div class="field" role="group" aria-label=${label}><span>${label}</span>${children}</div>`;

export const Choice = ({ value, options, onChange, label }) => html`
  <div class="choice" role="group" aria-label=${label}>
    ${options.map(([v, text]) => html`<button type="button" key=${v} aria-pressed=${v === value} onClick=${() => onChange(v)}>${text}</button>`)}
  </div>`;

export const Switch = ({ on, onChange, children }) => html`
  <button type="button" class="switch" role="switch" aria-checked=${!!on} onClick=${() => onChange(!on)}><span>${children}</span><i></i></button>`;

export const People = ({ value, onChange, label = 'Who', single }) => html`
  <${Group} label=${label}>
    <div class="chips">
      ${people().map((p) => {
        const on = value.includes(p.id);
        const next = on ? value.filter((id) => id !== p.id) : single ? [p.id] : [...value, p.id];
        return html`<button type="button" key=${p.id} class="chip" style=${tint(p.color)} aria-pressed=${on} onClick=${() => onChange(next)}><${Animal} who=${p} size=${30} />${p.name}</button>`;
      })}
    </div>
  <//>`;

export const Swatches = ({ value, onChange }) => html`
  <div class="swatches" role="group" aria-label="Color">
    ${COLORS.map((c, i) => html`<button type="button" key=${c.name} style=${tint(i)} aria-label=${c.name} aria-pressed=${i === value} onClick=${() => onChange(i)}></button>`)}
  </div>`;

/** Runs a button's job and keeps its error message. What comes next is skipped when the form was closed meanwhile. */
export function useJob() {
  const [state, set] = useState({ busy: false, error: '' });
  const here = useRef(true);
  useEffect(() => () => (here.current = false), []);
  const run = async (job, next) => {
    set({ busy: true, error: '' });
    try {
      await job();
      set({ busy: false, error: '' });
      if (here.current) next?.();
    } catch (e) {
      set({ busy: false, error: e.message });
    }
  };
  return [state, run];
}

// ---- parent lock ----

const hash = async (pin) => {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`roost ${pin}`));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
};
let openUntil = 0;
export const lockHash = hash;
export const isLocked = () => !!settings().lock && Date.now() > openUntil;
export const lockNow = () => (openUntil = 0);

export function PinPad({ title, onClose, onPin }) {
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(false);
  const press = async (n) => {
    const next = `${pin}${n}`;
    setWrong(false);
    setPin(next);
    if (next.length < 4) return;
    if (!(await onPin(next))) {
      setWrong(true);
      setPin('');
    }
  };
  return html`
    <${Sheet} title=${title} onClose=${onClose}>
      <div class=${`pin ${wrong ? 'wrong' : ''}`}>
        <div class="dots" aria-label=${`${pin.length} of 4 numbers entered`}>${[0, 1, 2, 3].map((i) => html`<i class=${i < pin.length ? 'on' : ''}></i>`)}</div>
        <p role="status">${wrong ? 'That PIN didn\u2019t match. Try again.' : '\u00a0'}</p>
        <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => html`<button type="button" class=${n === 0 ? 'zero' : ''} onClick=${() => press(n)}>${n}</button>`)}</div>
      </div>
    <//>`;
}
export const checkPin = async (pin) => {
  const good = (await hash(pin)) === settings().lock;
  if (good) openUntil = Date.now() + 300000;
  return good;
};
