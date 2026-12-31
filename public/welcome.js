import { html, useEffect, useState } from './vendor/preact-htm.js';
import { join, start } from './store.js';
import { freeAnimal } from './animals.js';
import { Animal, Animals, Choice, Field, Group, Icon, Oops, Swatches, freeColor, isHomeScreen, isIos, tint, useJob } from './ui.js';

const Page = ({ title, children }) => html`<div class="page"><div class="paper"><h1>${title}</h1>${children}</div></div>`;

export const Waiting = ({ offline }) => html`
  <div class="page"><div class="waiting"><${Animal} bare who=${{ animal: 'bird' }} size=${112} />
    ${offline && html`<p role="status">Roost can\u2019t reach the internet. Check the Wi\u2011Fi. It keeps trying by itself.</p>`}</div></div>`;

const linkCode = () => location.hash.match(/^#join=([0-9A-Za-z-]+)/)?.[1] ?? '';

/** The steps for putting Roost on an iPad or iPhone Home Screen. The code travels in the address, so the new icon can join by itself. */
export function HomeSteps({ code }) {
  useEffect(() => {
    if (!code) return;
    history.replaceState(null, '', `/#join=${code}`);
    return () => history.replaceState(null, '', '/');
  }, []);
  return html`
    <ol class="steps">
      <li>Tap <b>Share</b> <${Icon} name="share" /> in Safari\u2019s toolbar.</li>
      <li>Scroll down and tap <b>Add to Home Screen</b> <${Icon} name="addbox" />, then <b>Add</b>.</li>
      <li>Close Safari and open <b>Roost</b> from the Home Screen.</li>
    </ol>`;
}

export function Start({ onDone }) {
  const [family, setFamily] = useState([]);
  const [f, set] = useState({ name: '', color: 5, animal: freeAnimal([]), kid: false });
  const [oops, setOops] = useState('');
  const [job, run] = useJob();
  const add = (e) => {
    e.preventDefault();
    if (!f.name.trim()) return setOops('Enter a name first.');
    const next = [...family, { ...f, name: f.name.trim() }];
    setOops('');
    setFamily(next);
    set({ name: '', color: freeColor(next), animal: freeAnimal(next), kid: f.kid });
  };
  const finish = () => {
    const all = f.name.trim() ? [...family, { ...f, name: f.name.trim() }] : family;
    if (!all.length) return setOops('Add at least one person.');
    run(async () => {
      await start(all);
      onDone();
    });
  };
  return html`
    <${Page} title="Who\u2019s in your family?">
      <p>Everyone gets a color and an animal. You can change them later.</p>
      <div class="wire big" aria-live="polite">
        <svg class="line" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><path d="M0 2Q50 18 100 2" /></svg>
        ${[...family, f].map((p, i, all) => {
          const t = (i + 0.5) / all.length;
          const last = i === family.length;
          return html`<button type="button" class=${`perch ${last ? 'next' : ''}`} style=${`${tint(p.color)};--sag:${(32 * t * (1 - t)).toFixed(1)}px`} disabled=${last} aria-label=${last ? 'New person' : `Remove ${p.name}`} onClick=${() => setFamily(family.filter((_, n) => n !== i))}>
            <${Animal} bare who=${p} size=${64} /><span class="who">${p.name || '\u00a0'}</span></button>`;
        })}
      </div>
      <form onSubmit=${add}>
        <${Field} label="Name" hint=${oops}><input value=${f.name} maxlength="24" autocomplete="off" onInput=${(e) => set({ ...f, name: e.target.value })} /><//>
        <${Group} label="Color"><${Swatches} value=${f.color} onChange=${(color) => set({ ...f, color })} /><//>
        <${Group} label="Animal"><${Animals} who=${f} onChange=${(animal) => set({ ...f, animal })} /><//>
        <${Group} label="Age"><${Choice} label="Age" value=${f.kid} onChange=${(kid) => set({ ...f, kid })} options=${[[false, 'Grown-up'], [true, 'Kid']]} /><//>
        <button class="btn soft" type="submit"><${Icon} name="plus" />Add another person</button>
      </form>
      ${family.length > 0 && html`<p class="hint">Tap someone on the wire to remove them.</p>`}
      ${job.error && html`<${Oops}>${job.error}<//>`}
      <button class="btn large" disabled=${job.busy} onClick=${finish}>${job.busy ? 'Setting up\u2026' : 'Start using Roost'}</button>
    <//>`;
}

export function Join() {
  const fromLink = linkCode();
  const [code, setCode] = useState('');
  const [here, setHere] = useState(!isIos || isHomeScreen);
  const [job, run] = useJob();
  const enter = (text) => run(async () => {
    await join(text);
    history.replaceState(null, '', '/');
  });
  useEffect(() => {
    if (here && fromLink) enter(fromLink);
  }, [here]);
  if (!here) {
    return html`
      <${Page} title="Put Roost on your Home Screen">
        <p>It then opens full screen, like any other app.</p>
        <${HomeSteps} code=${fromLink} />
        <button class="btn soft" onClick=${() => setHere(true)}>Use it in Safari instead</button>
      <//>`;
  }
  return html`
    <${Page} title="Join your family">
      <p>Enter the family code. On a device that already has Roost, it\u2019s under <b>Settings</b>, <b>Add a phone or tablet</b>.</p>
      <form onSubmit=${(e) => { e.preventDefault(); enter(code); }}>
        <${Field} label="Family code" hint=${job.error}><input class="code-input" value=${code} maxlength="16" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck=${false} placeholder="XXXX-XXXX-XXXX" onInput=${(e) => setCode(e.target.value)} /><//>
        <button class="btn large" disabled=${job.busy || code.replace(/[^0-9a-z]/gi, '').length < 12}>${job.busy ? 'Joining\u2026' : 'Join'}</button>
      </form>
    <//>`;
}
