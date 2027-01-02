import { html, useEffect, useState } from './vendor/preact-htm.js';
import { all, devices, familyCode, findTowns, get, leave, newId, people, photos, put, refreshWeather, remove, replaceCode, saveCalendar, saveDevice, saveSettings, settings, showCode, store } from './store.js';
import { Animal, Animals, Choice, Confirm, Field, Group, Icon, Oops, People, PinPad, Sheet, Swatches, Switch, freeColor, isHomeScreen, isIos, lockHash, lockNow, tint, useJob } from './ui.js';
import { HomeSteps } from './welcome.js';
import { animalOf, freeAnimal } from './animals.js';
import { addDays, keyOf, say, today } from './time.js';

const Part = ({ title, children, note }) => html`<section class="part"><h2>${title}</h2>${note && html`<p class="hint">${note}</p>`}${children}</section>`;
const Link = ({ to, children }) => html`<a href=${to} target="_blank" rel="noopener">${children}</a>`;

export function Settings({ open }) {
  const s = settings();
  const d = store.device;
  const cals = all('cal');
  return html`
    <div class="tools"><h1>Settings</h1></div>
    <div class="scroll"><div class="settings"><div>
      <${Part} title="Family" note="Tap a name to change its animal or color.">
        <ul class="rows">${people().map((p) => html`<li key=${p.id}><button onClick=${() => open(() => html`<${PersonForm} id=${p.id} open=${open} />`)}><${Animal} who=${p} size=${42} />${p.name}<small>${p.kid ? 'Kid' : 'Grown-up'}</small></button></li>`)}</ul>
        <button class="btn soft" onClick=${() => open(() => html`<${PersonForm} open=${open} />`)}><${Icon} name="plus" />Person</button>
      <//>

      <${Part} title="Connected calendars" note="Events from Google, iCloud, Outlook and others show up here by themselves.">
        <ul class="rows">${cals.map((c) => {
          const feed = store.feeds[c.id];
          const who = c.person && get(c.person);
          return html`<li key=${c.id}><button onClick=${() => open(() => html`<${CalendarForm} id=${c.id} open=${open} />`)}><i class="dot" style=${who ? tint(who.color) : ''}></i>${c.name}<small class=${feed?.error ? 'bad' : ''}>${feed?.error || `${who ? who.name : 'Everyone'} \u00b7 ${c.from}`}</small></button></li>`;
        })}</ul>
        <button class="btn soft" onClick=${() => open(() => html`<${CalendarForm} open=${open} />`)}><${Icon} name="plus" />Calendar</button>
        <button class="btn soft" onClick=${() => open(() => html`<${ShareForm} open=${open} />`)}>See Roost events on your phone</button>
      <//>

      <${Part} title="Phones and tablets" note=${store.only ? 'Only the devices you chose can open this Roost.' : 'Everyone in the family can use the same Roost.'}>
        <button class="btn" onClick=${() => open(() => html`<${AddDevice} open=${open} />`)}><${Icon} name="phone" />Add a phone or tablet</button>
        <button class="btn soft" onClick=${() => open(() => html`<${Devices} open=${open} />`)}>Choose which devices can open Roost</button>
        ${isIos && !isHomeScreen && html`<button class="btn soft" onClick=${() => open(() => html`<${Sheet} title="Put Roost on this Home Screen" onClose=${() => open(null)}>${store.only && html`<p>The icon counts as a new device, so first turn off <b>Only let in the devices below</b> under <b>Choose which devices can open Roost</b>. Once the icon works, turn that on again.</p>`}<${HomeSteps} code=${familyCode()} /><//>`)}>Put Roost on this Home Screen</button>`}
        <button class="btn soft" onClick=${() => open(() => html`<${NewCode} open=${open} />`)}>Sign out every other device</button>
        <button class="btn soft danger" onClick=${() => open(() => html`<${Leave} open=${open} />`)}>Remove Roost from this device</button>
      <//>

      </div><div>
      <${Part} title="This screen">
        <${Switch} on=${d.wall} onChange=${(wall) => saveDevice({ wall })}>This is the family\u2019s wall screen<//>
        ${d.wall && html`
          <${Field} label="Play photos when nobody touches it for"><select onChange=${(e) => saveDevice({ slides: Number(e.target.value) })}>${[[0, 'Never play photos'], [2, '2 minutes'], [5, '5 minutes'], [15, '15 minutes'], [30, '30 minutes']].map(([v, t]) => html`<option value=${v} selected=${v === d.slides}>${t}</option>`)}</select><//>
          <${Switch} on=${d.night} onChange=${(night) => saveDevice({ night })}>Show a dim galaxy at night<//>
          ${d.night && html`<div class="row"><${Field} label="From"><input type="time" value=${s.nightFrom} onInput=${(e) => e.target.value && saveSettings({ nightFrom: e.target.value })} /><//><${Field} label="Until"><input type="time" value=${s.nightTo} onInput=${(e) => e.target.value && saveSettings({ nightTo: e.target.value })} /><//></div>`}`}
        <${Switch} on=${d.big} onChange=${(big) => saveDevice({ big })}>Larger text<//>
        <${Group} label="Colors"><${Choice} label="Colors" value=${d.theme} onChange=${(theme) => saveDevice({ theme })} options=${[['auto', 'Follow the sun'], ['light', 'Light'], ['dark', 'Dark']]} /><//>
      <//>

      <${Part} title="Calendar and weather">
        <${Group} label="Week starts on"><${Choice} label="Week starts on" value=${s.firstDay} onChange=${(firstDay) => saveSettings({ firstDay })} options=${[[0, 'Sunday'], [1, 'Monday']]} /><//>
        <${Group} label="Clock"><${Choice} label="Clock" value=${s.hour24} onChange=${(hour24) => saveSettings({ hour24 })} options=${[[false, '7:30 PM'], [true, '19:30']]} /><//>
        <${Group} label="Temperature"><${Choice} label="Temperature" value=${s.fahrenheit} onChange=${(fahrenheit) => { saveSettings({ fahrenheit }); refreshWeather(); }} options=${[[true, '\u00b0F'], [false, '\u00b0C']]} /><//>
        <button class="btn soft" onClick=${() => open(() => html`<${TownForm} open=${open} />`)}><${Icon} name="pin" />${s.place ? `Weather for ${s.place.name}` : 'Set your town for weather'}</button>
      <//>

      <${Part} title="US and China" note="Holidays show in the calendar and with your photos. China\u2019s time is at the top of the screen.">
        <${Switch} on=${s.usHolidays} onChange=${(usHolidays) => saveSettings({ usHolidays })}>US holidays<//>
        <${Switch} on=${s.chinaHolidays} onChange=${(chinaHolidays) => saveSettings({ chinaHolidays })}>China holidays<//>
        <${Switch} on=${s.chinaTime} onChange=${(chinaTime) => saveSettings({ chinaTime })}>China time<//>
      <//>

      <${Part} title="Parent lock" note="Keeps kids out of settings, rewards and chore changes. It\u2019s a child lock, not strong security.">
        ${s.lock
          ? html`<button class="btn soft" onClick=${() => { saveSettings({ lock: null }); }}>Turn off the lock</button>`
          : html`<button class="btn soft" onClick=${() => open(() => html`<${PinPad} title="Choose a 4-digit PIN" onClose=${() => open(null)} onPin=${async (pin) => { saveSettings({ lock: await lockHash(pin) }); lockNow(); open(null); return true; }} />`)}>Set a PIN</button>`}
      <//>
      </div>
      <p class="hint about"><${Link} to="https://open-meteo.com/">Weather data by Open-Meteo.com<//>. Places \u00a9 <${Link} to="https://www.openstreetmap.org/copyright">OpenStreetMap contributors<//>, found with <${Link} to="https://photon.komoot.io/">Photon<//>. ZIP codes from <${Link} to="https://www.geonames.org/">GeoNames<//>. Roost also uses Preact, htm, ical.js and qrcode-generator. Licenses are in the app\u2019s folder.</p>
    </div></div>`;
}

function PersonFields({ value, onChange, tried }) {
  return html`
    <${Field} label="Name" hint=${tried && !value.name.trim() ? 'Enter a name.' : ''}><input value=${value.name} maxlength="24" autocomplete="off" onInput=${(e) => onChange({ ...value, name: e.target.value })} /><//>
    <${Group} label="Color"><${Swatches} value=${value.color} onChange=${(color) => onChange({ ...value, color })} /><//>
    <${Group} label="Animal"><${Animals} who=${value} onChange=${(animal) => onChange({ ...value, animal })} /><//>
    <${Group} label="Age"><${Choice} label="Age" value=${!!value.kid} onChange=${(kid) => onChange({ ...value, kid })} options=${[[false, 'Grown-up'], [true, 'Kid']]} /><//>`;
}

function PersonForm({ id, open }) {
  const old = id && get(id);
  const [f, set] = useState(() => (id ? { ...old, animal: animalOf(old) } : { name: '', color: freeColor(people()), animal: freeAnimal(people()), kid: false }));
  const [tried, setTried] = useState(false);
  const close = () => open(null);
  const save = (e) => {
    e.preventDefault();
    setTried(true);
    if (!f.name.trim()) return;
    put('person', id || newId('person'), { ...f, name: f.name.trim(), order: f.order ?? people().length });
    close();
  };
  const drop = () => {
    for (const kind of ['chore', 'reward']) for (const r of all(kind)) if (r.people?.length === 1 && r.people[0] === id) remove(kind, r.id);
    remove('person', id);
    close();
  };
  return html`
    <${Sheet} title=${id ? 'Edit person' : 'New person'} onClose=${close} actions=${html`
      ${id && html`<button class="btn soft danger" onClick=${() => open(() => html`<${Confirm} title=${`Remove ${old?.name}?`} yes="Remove" onNo=${close} onYes=${drop}>${old?.name}\u2019s stars, chores and rewards are gone for good. Events stay, under Everyone.<//>`)}><${Icon} name="bin" />Remove</button>`}
      <button class="btn soft" onClick=${close}>Cancel</button><button class="btn" type="submit" form="person">Save</button>`}>
      <form id="person" onSubmit=${save}><div class="preview"><${Animal} who=${f} size=${96} /></div><${PersonFields} value=${f} onChange=${set} tried=${tried} /></form>
    <//>`;
}

function CalendarForm({ id, open }) {
  const old = id && get(id);
  const [mine] = useState(() => id ?? newId('cal')); // the same for every try, so trying again can't add the calendar twice
  const [f, set] = useState(() => ({ name: old?.name ?? '', person: old?.person ?? null, url: '' }));
  const [job, run] = useJob();
  const close = () => open(null);
  const save = (e) => {
    e.preventDefault();
    run(() => saveCalendar({ id: mine, name: f.name.trim() || 'Calendar', person: f.person, url: f.url.trim() || undefined }), close);
  };
  return html`
    <${Sheet} title=${id ? 'Connected calendar' : 'Connect a calendar'} onClose=${close} actions=${html`
      ${id && html`<button class="btn soft danger" disabled=${job.busy} onClick=${() => open(() => html`<${Confirm} title=${`Remove \u201c${old?.name}\u201d?`} yes="Remove" onNo=${close} onYes=${() => { delete store.feeds[id]; remove('cal', id); close(); }}>Its events disappear from every screen. The calendar itself stays as it is.<//>`)}><${Icon} name="bin" />Remove</button>`}
      <button class="btn soft" onClick=${close}>Cancel</button><button class="btn" type="submit" form="cal" disabled=${job.busy}>${job.busy ? 'Checking\u2026' : 'Save'}</button>`}>
      <form id="cal" onSubmit=${save}>
        <${Field} label=${id ? 'New link (leave empty to keep the current one)' : 'Calendar link'} hint=${job.error}><input type="url" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck=${false} required=${!id} value=${f.url} placeholder="https://\u2026/basic.ics" onInput=${(e) => set({ ...f, url: e.target.value })} /><//>
        <${Field} label="Name"><input value=${f.name} maxlength="40" placeholder="School" onInput=${(e) => set({ ...f, name: e.target.value })} /><//>
        <${People} single label="Whose is it? (leave empty for everyone)" value=${f.person ? [f.person] : []} onChange=${([person]) => set({ ...f, person: person ?? null })} />
        <details><summary>Where do I find the link?</summary>
          <p><b>Google:</b> on a computer, open Google Calendar settings, pick the calendar, and copy <i>Secret address in iCal format</i>.</p>
          <p><b>iCloud:</b> in the Calendar app, tap Calendars, then the \u24d8 next to a calendar, turn on <i>Public Calendar</i>, and copy its link.</p>
          <p><b>Outlook.com:</b> open Settings, Calendar, Shared calendars, publish the calendar, and copy the <i>ICS</i> link.</p>
        </details>
      </form>
    <//>`;
}

function ShareForm({ open }) {
  const link = `${location.origin}/family/${store.share}.ics`;
  if (store.only) return html`<${Sheet} title="See Roost events on your phone" onClose=${() => open(null)}><p>This is off, because only the devices you chose can open this Roost. You can change that under <b>Choose which devices can open Roost</b>.</p><//>`;
  return html`
    <${Sheet} title="See Roost events on your phone" onClose=${() => open(null)}>
      <p>Events you add in Roost can also appear in your phone\u2019s own calendar app. Subscribe to this link there:</p>
      <input readonly value=${link} aria-label="Calendar link" onFocus=${(e) => e.target.select()} />
      <p><b>iPhone:</b> in the Calendar app, tap Calendars, Add Calendar, then Add Subscription Calendar.</p>
      <p><b>Google Calendar:</b> on a computer, click the + next to Other calendars, then From URL. Changes can take hours to show there.</p>
      <p class="hint">Anyone with this link can see those events, so only share it with family.</p>
    <//>`;
}

function Code({ text }) {
  const [path, setPath] = useState(null);
  useEffect(() => {
    let live = true;
    import('./vendor/qrcode.js').then(({ default: qrcode }) => {
      const qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      const n = qr.getModuleCount();
      let d = '';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
      if (live) setPath({ d, n });
    });
    return () => (live = false);
  }, [text]);
  return path && html`<svg class="qr" role="img" aria-label="Code to scan with a camera" viewBox=${`-3 -3 ${path.n + 6} ${path.n + 6}`} shape-rendering="crispEdges"><rect x="-3" y="-3" width="100%" height="100%" fill="#fff" /><path d=${path.d} fill="#13262b" /></svg>`;
}

/** The devices that are in, and a switch that turns away every other one. */
function Devices({ open, change }) {
  const [list, setList] = useState([]);
  const [job, run] = useJob();
  const ask = (part) => run(async () => setList(await devices(part)));
  useEffect(() => void ask(change), []);
  const used = (at) => {
    const day = keyOf(new Date(at));
    return day === today() ? 'Used today' : day === addDays(today(), -1) ? 'Used yesterday' : `Last used ${say(day, { month: 'long', day: 'numeric' })}`;
  };
  const back = (part) => open(() => html`<${Devices} open=${open} change=${part} />`);
  const confirm = (d, name) => open(() => html`<${Confirm} title=${`Remove ${name}?`} yes="Remove" onNo=${() => back()} onYes=${() => back({ remove: d.id })}>It\u2019s signed out and can\u2019t open this Roost again while only your devices are let in.<//>`);
  return html`
    <${Sheet} title="Which devices can open Roost?" onClose=${() => open(null)} actions=${html`<button class="btn" onClick=${() => open(null)}>Done</button>`}>
      ${list.length > 0 && html`
        <${Switch} on=${store.only} onChange=${(only) => ask({ only })}>Only let in the devices below<//>
        <p class="hint">${store.only ? 'Every other device is turned away, even with the family code. To add one, turn this off, add it, then turn this on again.' : 'Right now, any device with your family code can join. Turn this on to keep others out and to remove devices.'}</p>
        <ul class="rows">${list.map((d) => {
          const name = d.name || 'Unknown device';
          return html`<li key=${d.id} class="device"><${Icon} name=${/iPad|iPhone|Android/.test(name) ? 'phone' : 'globe'} /><span>${name}<small>${d.here ? 'This device' : used(d.at)}</small></span>${store.only && !d.here && html`<button class="btn soft danger small" aria-label=${`Remove ${name}`} onClick=${() => confirm(d, name)}>Remove</button>`}</li>`;
        })}</ul>`}
      ${job.error && html`<${Oops}>${job.error}<//>`}
    <//>`;
}

export function AddDevice({ open, first }) {
  const code = familyCode();
  if (store.only) return html`
    <${Sheet} title="Add a phone or tablet" onClose=${() => open(null)} actions=${html`<button class="btn soft" onClick=${() => open(null)}>Cancel</button><button class="btn" onClick=${() => open(() => html`<${Devices} open=${open} />`)}>Choose devices</button>`}>
      <p>Only the devices you chose can open this Roost. To add another one, first turn off <b>Only let in the devices below</b>. Once it\u2019s in, turn that on again.</p>
      <p>Your family code:</p>
      <p class="code">${showCode(code)}</p>
      <p class="hint">Write it down and keep it private. If all of your devices are ever lost, you need it to get back in.</p>
    <//>`;
  return html`
    <${Sheet} title=${first ? 'Now set up the iPad' : 'Add a phone or tablet'} onClose=${() => open(null)} actions=${html`<button class="btn" onClick=${() => open(null)}>Done</button>`}>
      <div class="add-device">
        <${Code} text=${`${location.origin}/#join=${code}`} />
        <ol>
          <li>Open the <b>Camera</b> on the other device and point it at this code.</li>
          <li>Tap the link that appears, then follow the steps on that screen.</li>
        </ol>
      </div>
      <p>No camera? Open <b class="address">${location.host}</b> and enter this family code:</p>
      <p class="code">${showCode(code)}</p>
      <p class="hint">Write the code down and keep it private. Anyone who has it can see and change your family\u2019s Roost. If every device loses it, nobody can get back in.</p>
    <//>`;
}

export function TownForm({ open }) {
  const [text, setText] = useState('');
  const [found, setFound] = useState([]);
  const [message, setMessage] = useState('');
  const typed = text.trim();
  useEffect(() => {
    let live = true;
    const show = (places, note = '') => {
      if (!live) return;
      setFound(places);
      setMessage(note);
    };
    if (typed.length < 2) return show([]);
    const digits = /^[\d-]+$/.test(typed);
    const none = digits ? 'No town has that ZIP code. Check the number, or type the town\u2019s name.' : 'No town matches that. Check the spelling, or try a larger town nearby.';
    const timer = setTimeout(() => findTowns(typed).then(
      (places) => show(places, places.length || typed.length < (digits ? 5 : 3) ? '' : none),
      (e) => show([], e.message),
    ), 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [typed]);
  const pick = (place) => {
    saveSettings({ place });
    refreshWeather();
    open(null);
  };
  return html`
    <${Sheet} high title="Your town" onClose=${() => open(null)}>
      <form onSubmit=${(e) => { e.preventDefault(); document.activeElement.blur(); }}><${Field} label="Town or ZIP code" hint=${message}><input value=${text} maxlength="80" autocomplete="off" autocorrect="off" spellcheck=${false} enterkeyhint="done" placeholder="Start typing, then pick your town" onInput=${(e) => setText(e.target.value)} /><//></form>
      <ul class="rows" aria-label="Matching towns">${found.map((p) => html`<li key=${`${p.lat} ${p.lon}`}><button onClick=${() => pick(p)}><${Icon} name="pin" />${p.name}<small>${p.area}</small></button></li>`)}</ul>
    <//>`;
}

function NewCode({ open }) {
  const [job, run] = useJob();
  return html`
    <${Sheet} title="Sign out every other device?" onClose=${() => open(null)} actions=${html`<button class="btn soft" onClick=${() => open(null)}>Cancel</button><button class="btn danger" disabled=${job.busy} onClick=${() => run(replaceCode, () => open(() => html`<${AddDevice} open=${open} />`))}>Sign them out</button>`}>
      <p>Use this if a phone was lost or someone else has your family code. Roost makes a new code, and every other device has to join again with it.</p>
      <p>Phones that show Roost events in their own calendar app need the new link too.</p>
      ${job.error && html`<${Oops}>${job.error}<//>`}
    <//>`;
}

const Leave = ({ open }) => html`
  <${Sheet} title="Remove Roost from this device?" onClose=${() => open(null)} actions=${html`<button class="btn soft" onClick=${() => open(null)}>Cancel</button><button class="btn danger" onClick=${leave}>Remove</button>`}>
    <p>Your family\u2019s calendar stays safe on your other devices. To come back, you\u2019ll need the family code: <b>${showCode(familyCode())}</b></p>
    ${store.only && html`<p>Only the devices you chose can open this Roost. If others are still in, one of them also has to let this one in again.</p>`}
    ${isIos && html`<p><b>Then delete the Roost icon from the Home Screen too.</b> It holds your family code, so a tap on it would open your calendar again.</p>`}
    ${photos().some((p) => p.src.startsWith('/album/')) && html`<p>This also deletes the photos Roost keeps on this device. The originals in your photo library stay.</p>`}
  <//>`;
