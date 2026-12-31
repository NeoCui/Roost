import { html, useRef, useState } from './vendor/preact-htm.js';
import { addPhotos, all, deletePhoto, get, movePhotos, newId, people, photos, put, remove, settings, starsOf, store, uploaded } from './store.js';
import { addDays, choreIsDue, fromKey, say, today, weekStart } from './time.js';
import { SLOTS } from './calendar.js';
import { Animal, Choice, Confirm, Field, Group, Icon, Oops, People, Sheet, Swatches, isHomeScreen, isIos, tint, useJob } from './ui.js';

const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);
const filtered = (picked) => people().filter((p) => !picked.size || picked.has(p.id));
const NeedPeople = ({ show }) => html`<p class="empty">Add your family first. <button class="btn soft small" onClick=${() => show('settings')}>Open settings</button></p>`;

const PARTS = [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening'], ['any', 'Any time']];
const IDEAS = [['🛏️', 'Make the bed'], ['🪥', 'Brush teeth'], ['🎒', 'Pack school bag'], ['📚', 'Homework'], ['🐶', 'Feed the pet'], ['🍽️', 'Set the table'], ['🧸', 'Tidy up toys'], ['🗑️', 'Take out the trash'], ['🧺', 'Put laundry away'], ['🪴', 'Water the plants']];
const WEEK = [0, 1, 2, 3, 4, 5, 6];
const dayName = (n, style) => say(new Date(2023, 0, 1 + n), { weekday: style });

export function Chores({ picked, open, guard, show }) {
  const [chosen, setDay] = useState(null);
  const day = chosen ?? today();
  const oldest = addDays(today(), -60); // earlier ticks only live on in each person's total
  const [editing, setEditing] = useState(false);
  const [sang, setSang] = useState('');
  const family = filtered(picked);
  const toggle = (chore, person, mine) => {
    const id = `done:${chore.id}:${day}:${person.id}`;
    if (get(id)) return remove('done', id);
    put('done', id, { person: person.id, date: day, stars: chore.stars || 0 });
    setSang(mine.every((c) => get(`done:${c.id}:${day}:${person.id}`)) ? person.id : '');
  };
  if (!people().length) return html`<${NeedPeople} show=${show} />`;
  return html`
    <div class="tools stack">
      <h1>${day === today() ? 'Today\u2019s chores' : say(day, { weekday: 'long', month: 'long', day: 'numeric' })}</h1>
      <div class="move">
        <button class="round" aria-label="Day before" disabled=${day <= oldest} onClick=${() => setDay(addDays(day, -1))}><${Icon} name="left" /></button>
        <button class="btn soft" onClick=${() => setDay(null)}>Today</button>
        <button class="round" aria-label="Day after" onClick=${() => setDay(addDays(day, 1))}><${Icon} name="right" /></button>
      </div>
      ${(editing || all('chore').length > 0) && html`<button class="btn soft" aria-pressed=${editing} onClick=${() => (editing ? setEditing(false) : guard(() => setEditing(true)))}>${editing ? 'Done editing' : 'Edit'}</button>`}
      <button class="btn" onClick=${() => guard(() => open(() => html`<${ChoreForm} open=${open} />`))}><${Icon} name="plus" />Chore</button>
    </div>
    <div class="scroll"><div class="lanes">
      ${family.map((p) => {
        const mine = all('chore').filter((c) => c.people?.includes(p.id) && choreIsDue(c, day)).sort(byOrder);
        const done = mine.filter((c) => get(`done:${c.id}:${day}:${p.id}`)).length;
        return html`
          <section class="lane" key=${p.id} style=${tint(p.color)}>
            <h3><${Animal} who=${p} size=${54} singing=${sang === p.id || (mine.length > 0 && done === mine.length)} />
              <span>${p.name}<small>${!mine.length ? 'No chores' : done === mine.length ? 'All done!' : `${done} of ${mine.length} done`}</small></span>
              <b class="stars"><${Icon} name="star" size=${20} />${starsOf(p.id)}</b></h3>
            <div class="track"><i style=${`width:${mine.length ? (done / mine.length) * 100 : 0}%`}></i></div>
            ${PARTS.map(([part, name]) => {
              const some = mine.filter((c) => (c.part || 'any') === part);
              return some.length > 0 && html`
                <h4>${name}</h4>
                ${some.map((c) => {
                  const ticked = !!get(`done:${c.id}:${day}:${p.id}`);
                  return html`
                    <button key=${c.id} class=${`chore ${ticked ? 'ticked' : ''}`} aria-pressed=${editing ? undefined : ticked} onClick=${() => (editing ? guard(() => open(() => html`<${ChoreForm} id=${c.id} open=${open} />`)) : toggle(c, p, mine))}>
                      <span class="emoji">${c.icon || '✨'}</span>
                      <span class="what">${c.title}${c.stars > 0 && html`<span class="worth" aria-label=${`${c.stars} ${c.stars === 1 ? 'star' : 'stars'}`}><${Icon} name="star" size=${15} />${c.stars}</span>`}</span>
                      <span class="box"><${Icon} name=${editing ? 'edit' : 'tick'} size=${20} /></span>
                    </button>`;
                })}`;
            })}
          </section>`;
      })}
    </div></div>`;
}

function ChoreForm({ id, open }) {
  const old = id && get(id);
  const [f, set] = useState(() => ({ title: '', icon: '', people: [], days: WEEK, date: '', part: 'any', stars: 1, since: today(), ...old }));
  const [tried, setTried] = useState(false);
  const change = (part) => set({ ...f, ...part });
  const kind = f.date ? 'once' : f.days.length === 7 ? 'daily' : 'days';
  const [repeat, setRepeat] = useState(kind);
  const close = () => open(null);
  const save = (e) => {
    e.preventDefault();
    setTried(true);
    const days = repeat === 'daily' ? WEEK : f.days;
    if (!f.title.trim() || !f.people.length || (repeat === 'days' && !days.length)) return;
    put('chore', id || newId('chore'), { ...f, title: f.title.trim(), days: repeat === 'once' ? [] : days, date: repeat === 'once' ? f.date || today() : '', order: old?.order ?? all('chore').length });
    close();
  };
  return html`
    <${Sheet} title=${id ? 'Change chore' : 'New chore'} onClose=${close} actions=${html`
      ${id && html`<button class="btn soft danger" onClick=${() => open(() => html`<${Confirm} title=${`Delete \u201c${old?.title}\u201d?`} onNo=${close} onYes=${() => { remove('chore', id); close(); }}>Stars already earned for it stay.<//>`)}><${Icon} name="bin" />Delete</button>`}
      <button class="btn soft" onClick=${close}>Cancel</button><button class="btn" type="submit" form="chore">Save chore</button>`}>
      <form id="chore" onSubmit=${save}>
        <div class="row">
          <${Field} label="Picture" slim><input class="emoji-input" value=${f.icon} maxlength="8" placeholder="✨" onInput=${(e) => change({ icon: e.target.value })} /><//>
          <${Field} label="Chore" hint=${tried && !f.title.trim() ? 'Give the chore a name.' : ''}><input value=${f.title} maxlength="80" placeholder="Feed the cat" onInput=${(e) => change({ title: e.target.value })} /><//>
        </div>
        ${!id && !f.title && html`<div class="chips ideas">${IDEAS.map(([icon, title]) => html`<button type="button" class="chip" onClick=${() => change({ icon, title })}>${icon} ${title}</button>`)}</div>`}
        <${People} value=${f.people} onChange=${(p) => change({ people: p })} label="Who does it" />
        ${tried && !f.people.length && html`<${Oops}>Pick at least one person.<//>`}
        <${Group} label="How often"><${Choice} label="How often" value=${repeat} onChange=${setRepeat} options=${[['daily', 'Every day'], ['days', 'Some days'], ['once', 'Once']]} /><//>
        ${repeat === 'days' && html`<div class="chips week-days" role="group" aria-label="Days">${WEEK.map((n) => html`<button type="button" class="chip" aria-label=${dayName(n, 'long')} aria-pressed=${f.days.includes(n)} onClick=${() => change({ days: f.days.includes(n) ? f.days.filter((d) => d !== n) : [...f.days, n] })}>${dayName(n, 'short')}</button>`)}</div>`}
        ${tried && repeat === 'days' && !f.days.length && html`<${Oops}>Pick at least one day.<//>`}
        ${repeat === 'once' && html`<${Field} label="Day"><input type="date" value=${f.date || today()} onInput=${(e) => change({ date: e.target.value })} /><//>`}
        <${Group} label="Part of the day"><${Choice} label="Part of the day" value=${f.part} onChange=${(part) => change({ part })} options=${PARTS} /><//>
        <${Group} label="Stars earned"><div class="count"><button type="button" class="round" aria-label="Fewer stars" onClick=${() => change({ stars: Math.max(0, f.stars - 1) })}>\u2212</button><b>${f.stars}</b><button type="button" class="round" aria-label="More stars" onClick=${() => change({ stars: Math.min(20, f.stars + 1) })}>+</button></div><//>
      </form>
    <//>`;
}

export function Stars({ picked, open, guard, show }) {
  const rewards = all('reward').slice().sort((a, b) => a.cost - b.cost);
  if (!people().length) return html`<${NeedPeople} show=${show} />`;
  return html`
    <div class="tools"><h1>Stars and rewards</h1><button class="btn" onClick=${() => guard(() => open(() => html`<${RewardForm} open=${open} />`))}><${Icon} name="plus" />Reward</button></div>
    <div class="scroll"><div class="lanes">
      ${filtered(picked).map((p) => {
        const stars = starsOf(p.id);
        const mine = rewards.filter((r) => !r.people?.length || r.people.includes(p.id));
        const used = all('spend').filter((s) => s.person === p.id).sort((a, b) => b.at - a.at).slice(0, 3);
        return html`
          <section class="lane" key=${p.id} style=${tint(p.color)}>
            <h3><${Animal} who=${p} size=${54} /><span>${p.name}</span></h3>
            <p class="total"><${Icon} name="star" size=${34} />${stars}</p>
            ${mine.map((r) => html`
              <div class="reward" key=${r.id}>
                <button class="plain" onClick=${() => guard(() => open(() => html`<${RewardForm} id=${r.id} open=${open} />`))}><span class="emoji">${r.icon || '🎁'}</span>${r.title}</button>
                <div class="track"><i style=${`width:${Math.min(100, Math.max(0, (stars / r.cost) * 100))}%`}></i></div>
                ${stars >= r.cost
                  ? html`<button class="btn yolk small" onClick=${() => guard(() => put('spend', newId('spend'), { person: p.id, title: r.title, icon: r.icon, cost: r.cost, date: today(), at: Date.now() }))}>Use ${r.cost} ${r.cost === 1 ? 'star' : 'stars'}</button>`
                  : html`<small>${r.cost - stars} more to go</small>`}
              </div>`)}
            ${!mine.length && html`<p class="quiet">Add a reward to save up for.</p>`}
            ${used.length > 0 && html`<h4>Enjoyed</h4>${used.map((s) => html`<p class="used" key=${s.id}><span>${s.icon || '🎁'} ${s.title}<small>${say(s.date, { month: 'short', day: 'numeric' })}</small></span><button class="link" onClick=${() => guard(() => remove('spend', s.id))}>Undo</button></p>`)}`}
          </section>`;
      })}
    </div></div>`;
}

function RewardForm({ id, open }) {
  const old = id && get(id);
  const [f, set] = useState(() => ({ title: '', icon: '', cost: 10, people: [], ...old }));
  const [tried, setTried] = useState(false);
  const close = () => open(null);
  const save = (e) => {
    e.preventDefault();
    setTried(true);
    const cost = Math.round(Number(f.cost));
    if (!f.title.trim() || !(cost >= 1)) return;
    put('reward', id || newId('reward'), { ...f, title: f.title.trim(), cost: Math.min(cost, 9999) });
    close();
  };
  return html`
    <${Sheet} title=${id ? 'Change reward' : 'New reward'} onClose=${close} actions=${html`
      ${id && html`<button class="btn soft danger" onClick=${() => open(() => html`<${Confirm} title=${`Delete \u201c${old?.title}\u201d?`} onNo=${close} onYes=${() => { remove('reward', id); close(); }}>It disappears from every screen.<//>`)}><${Icon} name="bin" />Delete</button>`}
      <button class="btn soft" onClick=${close}>Cancel</button><button class="btn" type="submit" form="reward">Save reward</button>`}>
      <form id="reward" onSubmit=${save}>
        <div class="row">
          <${Field} label="Picture" slim><input class="emoji-input" value=${f.icon} maxlength="8" placeholder="🎁" onInput=${(e) => set({ ...f, icon: e.target.value })} /><//>
          <${Field} label="Reward" hint=${tried && !f.title.trim() ? 'Give the reward a name.' : ''}><input value=${f.title} maxlength="80" placeholder="Pick the movie" onInput=${(e) => set({ ...f, title: e.target.value })} /><//>
          <${Field} label="Stars needed" hint=${tried && !(Number(f.cost) >= 1) ? 'At least 1.' : ''}><input type="number" inputmode="numeric" min="1" max="9999" value=${f.cost} onInput=${(e) => set({ ...f, cost: e.target.value })} /><//>
        </div>
        <${People} value=${f.people} onChange=${(p) => set({ ...f, people: p })} label="For (leave empty for everyone)" />
      </form>
    <//>`;
}

export function Meals({ open }) {
  const [chosen, setDay] = useState(null);
  const day = chosen ?? today();
  const first = weekStart(day, settings().firstDay);
  const days = Array.from({ length: 7 }, (_, i) => addDays(first, i));
  return html`
    <div class="tools">
      <h1>Meals</h1>
      <div class="move">
        <button class="round" aria-label="Week before" onClick=${() => setDay(addDays(day, -7))}><${Icon} name="left" /></button>
        <button class="btn soft" onClick=${() => setDay(null)}>This week</button>
        <button class="round" aria-label="Week after" onClick=${() => setDay(addDays(day, 7))}><${Icon} name="right" /></button>
      </div>
      <button class="btn" onClick=${() => open(() => html`<${Recipes} open=${open} />`)}>Recipes</button>
    </div>
    <div class="scroll"><div class="meals">
      <span class="slot"></span>${SLOTS.map(([slot, name]) => html`<span class="slot" key=${slot}>${name}</span>`)}
      ${days.map((k) => html`
        <section key=${k} class=${k === today() ? 'today' : ''}>
          <h3>${say(k, { weekday: 'short' })} <b>${fromKey(k).getDate()}</b></h3>
          ${SLOTS.map(([slot, name]) => {
            const meal = get(`meal:${k}:${slot}`);
            return html`<button key=${slot} class=${`meal ${meal ? '' : 'none'}`} aria-label=${`${name}, ${say(k, { weekday: 'long' })}: ${meal?.text || 'add'}`} onClick=${() => open(() => html`<${MealForm} day=${k} slot=${slot} name=${name} open=${open} />`)}><small>${name}</small>${meal ? meal.text : html`<${Icon} name="plus" size=${20} />`}</button>`;
          })}
        </section>`)}
    </div></div>`;
}

function MealForm({ day, slot, name, open }) {
  const id = `meal:${day}:${slot}`;
  const old = get(id);
  const [text, setText] = useState(old?.text ?? '');
  const [recipe, setRecipe] = useState(old?.recipe ?? null);
  const [added, setAdded] = useState(false);
  const chosen = recipe && get(recipe);
  const close = () => open(null);
  const save = (e) => {
    e.preventDefault();
    if (text.trim()) put('meal', id, { text: text.trim(), recipe, date: day });
    else if (old) remove('meal', id);
    close();
  };
  const list = all('list').find((l) => l.id === 'list-groceries') ?? all('list')[0];
  const shop = () => {
    for (const line of chosen.items.split('\n')) if (line.trim()) put('item', newId('item'), { list: list.id, text: line.trim(), done: false, at: Date.now() });
    setAdded(true);
  };
  const ideas = all('recipe').filter((r) => !text || r.name.toLowerCase().includes(text.toLowerCase())).slice(0, 12);
  return html`
    <${Sheet} title=${`${name}, ${say(day, { weekday: 'long' })}`} onClose=${close} actions=${html`
      ${old && html`<button class="btn soft danger" onClick=${() => { remove('meal', id); close(); }}><${Icon} name="bin" />Clear</button>`}
      <button class="btn soft" onClick=${close}>Cancel</button><button class="btn" type="submit" form="meal">Save meal</button>`}>
      <form id="meal" onSubmit=${save}>
        <${Field} label="What are you eating?"><input value=${text} maxlength="120" placeholder="Veggie tacos" onInput=${(e) => { setText(e.target.value); setRecipe(null); }} /><//>
        ${!chosen && ideas.length > 0 && html`<${Group} label="From your recipes"><div class="chips">${ideas.map((r) => html`<button type="button" class="chip" key=${r.id} onClick=${() => { setText(r.name); setRecipe(r.id); }}>${r.name}</button>`)}</div><//>`}
        ${chosen && html`
          <${RecipeText} recipe=${chosen} />
          ${list && chosen.items?.trim() && html`<button type="button" class="btn soft" disabled=${added} onClick=${shop}><${Icon} name=${added ? 'tick' : 'lists'} />${added ? 'Added to the list' : `Add ingredients to ${list.name}`}</button>`}`}
      </form>
    <//>`;
}

const RecipeText = ({ recipe }) => html`
  <div class="recipe">
    ${recipe.items?.trim() && html`<div><h4>Ingredients</h4><ul>${recipe.items.split('\n').filter((l) => l.trim()).map((l) => html`<li>${l}</li>`)}</ul></div>`}
    ${recipe.steps?.trim() && html`<div><h4>Method</h4><p class="note">${recipe.steps}</p></div>`}
  </div>`;

function Recipes({ open }) {
  const recipes = all('recipe').slice().sort((a, b) => a.name.localeCompare(b.name));
  const count = (r) => (r.items || '').split('\n').filter((l) => l.trim()).length;
  return html`
    <${Sheet} title="Recipes" onClose=${() => open(null)} actions=${html`<button class="btn" onClick=${() => open(() => html`<${RecipeForm} open=${open} />`)}><${Icon} name="plus" />Recipe</button>`}>
      ${!recipes.length && html`<p class="empty">Save the meals you make often. Then you can plan one with a tap and send its ingredients to your grocery list.</p>`}
      <ul class="rows">${recipes.map((r) => html`<li key=${r.id}><button onClick=${() => open(() => html`<${RecipeForm} id=${r.id} open=${open} />`)}>${r.name}<small>${count(r)} ${count(r) === 1 ? 'ingredient' : 'ingredients'}</small></button></li>`)}</ul>
    <//>`;
}

function RecipeForm({ id, open }) {
  const old = id && get(id);
  const [f, set] = useState(() => ({ name: '', items: '', steps: '', ...old }));
  const [tried, setTried] = useState(false);
  const back = () => open(() => html`<${Recipes} open=${open} />`);
  const save = (e) => {
    e.preventDefault();
    setTried(true);
    if (!f.name.trim()) return;
    put('recipe', id || newId('recipe'), { ...f, name: f.name.trim() });
    back();
  };
  return html`
    <${Sheet} title=${id ? 'Recipe' : 'New recipe'} onClose=${back} actions=${html`
      ${id && html`<button class="btn soft danger" onClick=${() => open(() => html`<${Confirm} title=${`Delete \u201c${old?.name}\u201d?`} onNo=${back} onYes=${() => { remove('recipe', id); back(); }}>Meals you planned with it stay.<//>`)}><${Icon} name="bin" />Delete</button>`}
      <button class="btn soft" onClick=${back}>Back</button><button class="btn" type="submit" form="recipe">Save recipe</button>`}>
      <form id="recipe" onSubmit=${save}>
        <${Field} label="Name" hint=${tried && !f.name.trim() ? 'Give the recipe a name.' : ''}><input value=${f.name} maxlength="100" onInput=${(e) => set({ ...f, name: e.target.value })} /><//>
        <${Field} label="Ingredients, one per line"><textarea rows="5" maxlength="4000" value=${f.items} onInput=${(e) => set({ ...f, items: e.target.value })}></textarea><//>
        <${Field} label="Method"><textarea rows="4" maxlength="8000" value=${f.steps} onInput=${(e) => set({ ...f, steps: e.target.value })}></textarea><//>
      </form>
    <//>`;
}

export function Lists({ open }) {
  const lists = all('list').slice().sort(byOrder);
  const [chosen, choose] = useState(null);
  const list = lists.find((l) => l.id === chosen) ?? lists[0];
  const [text, setText] = useState('');
  const items = list ? all('item').filter((i) => i.list === list.id).sort((a, b) => a.done - b.done || a.at - b.at) : [];
  const ticked = items.filter((i) => i.done);
  const add = (e) => {
    e.preventDefault();
    if (text.trim()) put('item', newId('item'), { list: list.id, text: text.trim(), done: false, at: Date.now() });
    setText('');
  };
  return html`
    <div class="tools">
      <div class="tabs" role="group" aria-label="Lists">${lists.map((l) => html`<button key=${l.id} style=${tint(l.color)} aria-pressed=${l.id === list?.id} onClick=${() => choose(l.id)}>${l.name}<b>${all('item').filter((i) => i.list === l.id && !i.done).length || ''}</b></button>`)}</div>
      ${list && html`<button class="btn soft" onClick=${() => open(() => html`<${ListForm} id=${list.id} open=${open} />`)}>Edit list</button>`}
      <button class="btn" onClick=${() => open(() => html`<${ListForm} open=${open} />`)}><${Icon} name="plus" />List</button>
    </div>
    ${!list ? html`<p class="empty">Make a list for groceries, packing or birthday wishes.</p>` : html`
      <form class="quick" onSubmit=${add} style=${tint(list.color)}><input value=${text} maxlength="160" enterkeyhint="done" aria-label=${`Add to ${list.name}`} placeholder=${`Add to ${list.name}`} onInput=${(e) => setText(e.target.value)} /><button class="btn" type="submit">Add</button></form>
      <div class="scroll"><div class="items" style=${tint(list.color)}>
        ${items.map((i) => html`<button key=${i.id} class=${`item ${i.done ? 'ticked' : ''}`} aria-pressed=${i.done} onClick=${() => put('item', i.id, { ...get(i.id), done: !i.done })}><span class="box"><${Icon} name="tick" size=${20} /></span>${i.text}</button>`)}
        ${!items.length && html`<p class="quiet">Nothing on this list.</p>`}
      </div>
      ${ticked.length > 0 && html`<button class="btn soft clear" onClick=${() => ticked.forEach((i) => remove('item', i.id))}>Clear ${ticked.length} ticked</button>`}</div>`}`;
}

function ListForm({ id, open }) {
  const old = id && get(id);
  const [f, set] = useState(() => ({ name: '', color: 5, ...old }));
  const [tried, setTried] = useState(false);
  const close = () => open(null);
  const save = (e) => {
    e.preventDefault();
    setTried(true);
    if (!f.name.trim()) return;
    put('list', id || newId('list'), { ...f, name: f.name.trim(), order: f.order ?? all('list').length });
    close();
  };
  const items = () => all('item').filter((i) => i.list === id);
  const drop = () => {
    for (const i of items()) remove('item', i.id);
    remove('list', id);
    close();
  };
  return html`
    <${Sheet} title=${id ? 'Edit list' : 'New list'} onClose=${close} actions=${html`
      ${id && html`<button class="btn soft danger" onClick=${() => open(() => html`<${Confirm} title=${`Delete \u201c${old?.name}\u201d?`} onNo=${close} onYes=${drop}>Everything on it goes too: ${items().length} ${items().length === 1 ? 'item' : 'items'}.<//>`)}><${Icon} name="bin" />Delete list</button>`}
      <button class="btn soft" onClick=${close}>Cancel</button><button class="btn" type="submit" form="list">Save list</button>`}>
      <form id="list" onSubmit=${save}>
        <${Field} label="Name" hint=${tried && !f.name.trim() ? 'Give the list a name.' : ''}><input value=${f.name} maxlength="40" onInput=${(e) => set({ ...f, name: e.target.value })} /><//>
        <${Group} label="Color"><${Swatches} value=${f.color} onChange=${(color) => set({ ...f, color })} /><//>
      </form>
    <//>`;
}

export function Photos({ open, guard, play }) {
  const shown = photos();
  const old = uploaded().length;
  // An iPad can always hold photos, even when it isn't set up as the wall screen.
  const here = store.device.wall || (isIos && Math.min(screen.width, screen.height) >= 700);
  // On an iPad, only the Home Screen app keeps its storage. Safari's is separate and gets cleared.
  const keeps = here && (!isIos || isHomeScreen);
  const input = useRef();
  const pick = (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    addPhotos(files);
  };
  const [these, them] = old === 1 ? ['This photo is', 'it'] : ['These photos are', 'them'];
  const tip = isIos && ' To pick many at once, slide your finger sideways across them, then down.';
  const note = !keeps && old > 0
    ? html`${these} still on your server. To take ${them} off it, open Roost ${here ? 'from its icon on the Home Screen' : 'on the iPad'}, tap <b>Photos</b>, then <b>Move ${them} to this device</b>.`
    : shown.length ? html`Photos you add stay on this device. Roost never uploads them.${keeps && tip}`
    : keeps ? html`Tap <b>+ Photos</b> to pick some from this device.${tip} They stay here: Roost never uploads them. When nobody is using the screen, they play full screen.`
    : html`Photos play on the iPad and never leave it. Tap <b>+ Photos</b> to see how to add some.`;
  return html`
    <div class="tools">
      <h1>Photos</h1>
      ${shown.length > 0 && html`<button class="btn soft" onClick=${play}><${Icon} name="play" />Play</button>`}
      <button class="btn" disabled=${!!store.photoStep} onClick=${() => (keeps ? input.current.click() : open(() => html`<${AddElsewhere} here=${here} open=${open} />`))}><${Icon} name="plus" />${store.photoStep || 'Photos'}</button>
      ${keeps && html`<input ref=${input} type="file" accept="image/*" multiple hidden onChange=${pick} />`}
    </div>
    ${store.photoProblem && html`<${Oops}>${store.photoProblem}<//>`}
    <div class="scroll">
      ${keeps && old > 0 && html`
        <section class="part">
          <h2>${old === 1 ? '1 photo is' : `${old} photos are`} still on your server</h2>
          <p>Older versions of Roost put them there. You can move them to this device, which deletes them from the server. They then play only here.</p>
          <button class="btn" disabled=${!!store.photoStep} onClick=${() => guard(movePhotos)}>Move ${them} to this device</button>
        </section>`}
      <p class=${shown.length ? 'hint' : 'empty'}>${note}</p>
      <div class="album">${shown.map((p) => html`<button key=${p.src} aria-label="Open photo" onClick=${() => open(() => html`<${Photo} photo=${p} open=${open} guard=${guard} />`)}><img loading="lazy" decoding="async" src=${`${p.src}?small`} alt="" /></button>`)}</div>
    </div>`;
}

/** Not every device can keep photos. This says where to add them instead. */
const AddElsewhere = ({ here, open }) => html`
  <${Sheet} title=${here ? 'Open Roost from the Home Screen' : 'Add photos on the iPad'} onClose=${() => open(null)} actions=${html`<button class="btn" onClick=${() => open(null)}>OK</button>`}>
    ${here ? html`
      <p>Safari can\u2019t keep photos for long, so you add them in the Home Screen app.</p>
      <ol class="steps">
        <li>Close Safari and tap the <b>Roost</b> icon on the Home Screen.</li>
        <li>Tap <b>Photos</b>, then <b>+ Photos</b>.</li>
      </ol>
      <p class="hint">No icon yet? Tap <b>Settings</b>, then <b>Put Roost on this Home Screen</b>.</p>` : html`
      <p>Your photos stay on the iPad and never go to your server, so you add them there.</p>
      <ol class="steps">
        <li>On the iPad, open Roost and tap <b>Photos</b>.</li>
        <li>Tap <b>+ Photos</b>, then <b>Photo Library</b>.</li>
        <li>Pick your photos and tap <b>Add</b>.</li>
      </ol>
      ${isIos && html`<p class="hint">Are they on this iPhone? Send them to the iPad with AirDrop first.</p>`}`}
  <//>`;

const Photo = ({ photo, open, guard }) => html`
  <${Sheet} wide title="Photo" onClose=${() => open(null)} actions=${html`<button class="btn soft danger" onClick=${() => guard(() => open(() => html`<${RemovePhoto} photo=${photo} open=${open} />`))}><${Icon} name="bin" />Remove photo</button>`}>
    <img class="full" src=${photo.src} alt="Family photo" />
  <//>`;

function RemovePhoto({ photo, open }) {
  const [job, run] = useJob();
  return html`
    <${Sheet} title="Remove this photo?" onClose=${() => open(null)} actions=${html`<button class="btn soft" onClick=${() => open(null)}>Keep it</button><button class="btn danger" disabled=${job.busy} onClick=${() => run(() => deletePhoto(photo), () => open(null))}>Remove</button>`}>
      <img class="small-photo" src=${`${photo.src}?small`} alt="" />
      <p>It disappears from Roost. The original in your photo library stays.</p>
      ${job.error && html`<${Oops}>${job.error}<//>`}
    <//>`;
}
