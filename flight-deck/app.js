// Flight Deck: lesson card chain, spaced reviews (FSRS), cockpit panels, search.
// All manual text comes from data/ (built and checked by tools/build_content.py).
import Dexie from './vendor/dexie.mjs';
import { fsrs, generatorParameters, createEmptyCard, Rating } from './vendor/ts-fsrs.mjs';

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- storage ----------
const db = new Dexie('flightdeck');
db.version(1).stores({ cardStates: 'cardId,due', reviewLogs: '++id,cardId,at', lessonProgress: 'lessonId', settings: 'key' });
const F = fsrs(generatorParameters({ enable_fuzz: true }));
const getSetting = async (k, d) => (await db.settings.get(k))?.value ?? d;
const setSetting = (k, v) => db.settings.put({ key: k, value: v });

// ---------- data ----------
const D = { search: [], refs: null, lessons: [], panels: [], stories: [], items: new Map(), chapters: new Map() };
const j = p => fetch(p).then(r => { if (!r.ok) throw new Error(p); return r.json(); });
async function loadChapter(ch) {
  if (!D.chapters.has(ch)) D.chapters.set(ch, j(`data/items-ch${String(ch).padStart(2, '0')}.json`).then(arr => { arr.forEach(it => D.items.set(it.id, it)); return arr; }));
  return D.chapters.get(ch);
}
async function getItem(id) {
  if (!D.items.has(id)) { const ch = +id.split('.')[1]; await loadChapter(ch); }
  return D.items.get(id);
}
let V = 'max';
let Z = 100; // stacking order for sheets and runners
const VV = () => V.toUpperCase();
const other = v => v === 'max' ? 'ng' : 'max';

// ---------- small renderers ----------
const srcChip = s => `<span class="src">${esc(s.manual)} ${esc(s.ref)}${s.variant ? ' · ' + s.variant.toUpperCase() : ''}</span>`;
const quoteHTML = q => `<div class="quote">${q.someInstallations ? '<span class="si">SOME INSTALLATIONS</span>' : ''}${esc(q.text)}<br>${srcChip(q.src)}</div>`;
const dots = cs => (cs || []).map(c => `<span class="dot d-${c}" aria-hidden="true"></span>`).join('');
function firstCondition(it, v) { const x = it[v] || it[other(v)]; return x?.quotes?.[0]?.text || ''; }

// ---------- cards ----------
// Card ids are stable: type:itemId:variant or chk:lessonId:index
function cardsForLesson(lesson) {
  const ids = [];
  for (const t of lesson.ties) if (t.startsWith('item.')) { ids.push(`c2i:${t}:${V}`, `i2c:${t}:${V}`); }
  (lesson.check || []).forEach((_, i) => ids.push(`chk:${lesson.id}:${i}`));
  return ids;
}
async function addCards(ids) {
  let n = 0;
  for (const id of ids) {
    if ((id.startsWith('ia:') || id.startsWith('cl:')) && !D.refs.checklists?.[id.slice(3)]) continue;
    if (id.startsWith('c2i:') || id.startsWith('i2c:')) { const [, iid, v] = id.split(':'); const it = await getItem(iid); if (!it?.[v]) continue; }
    if (!(await db.cardStates.get(id))) { await db.cardStates.put({ cardId: id, ...createEmptyCard(new Date()) }); n++; }
  }
  return n;
}
async function buildPrompt(cardId) {
  if (cardId.startsWith('ia:') || cardId.startsWith('cl:')) { const c = D.refs.checklists?.[cardId.slice(3)]; if (!c) return null; return cardId.startsWith('ia:') ? { kind: 'recall', label: 'Immediate action items', q: c.title, answer: c.lines.filter(x => x.immediate && x.t !== 'end').map(lineHTML).join('') + srcChip({ manual: 'QRH', ref: c.ref, variant: c.variant }) } : { kind: 'drill', key: cardId.slice(3) }; }
  const [type, a, b] = cardId.split(':');
  if (type === 'chk') {
    const l = D.lessons.find(x => x.id === a); const c = l?.check?.[+b]; if (!c) return null;
    return { kind: 'mc', q: c.prompt, options: c.options, correct: c.correct, src: l.builtFrom?.[0], lesson: l.id };
  }
  const it = await getItem(a); if (!it || !it[b]) return null;
  if (type === 'c2i') {
    const pool = (await loadChapter(it.chapter)).filter(o => o.id !== it.id && o[b] && o.title !== it.title);
    const opts = shuffle([it, ...shuffle(pool).slice(0, 3)]);
    const q0 = it[b].quotes[0];
    return { kind: 'mc', label: 'Which light or indication is this?', q: `“${q0.text}”`, options: opts.map(o => o.title), correct: opts.indexOf(it), src: q0.src, itemId: it.id };
  }
  return { kind: 'recall', label: 'Recall every condition', q: it.title, item: it, v: b };
}
async function grade(cardId, rating) {
  const st = await db.cardStates.get(cardId); if (!st) return;
  const { card } = F.next(st, new Date(), rating);
  await db.cardStates.put({ cardId, ...card });
  await db.reviewLogs.add({ cardId, at: Date.now(), rating });
}
async function dueCards() {
  const now = new Date(); const all = await db.cardStates.where('due').belowOrEqual(now).toArray();
  return shuffle(all.filter(c => c.cardId.startsWith('chk:') || c.cardId.endsWith(':' + V) || c.cardId.startsWith(`ia:qrhc.${V}.`) || c.cardId.startsWith(`cl:qrhc.${V}.`)).map(c => c.cardId));
}
async function streak() {
  const logs = await db.reviewLogs.toArray(); const lp = await db.lessonProgress.toArray();
  const days = new Set([...logs.map(l => l.at), ...lp.filter(x => x.completedAt).map(x => x.completedAt)].map(t => new Date(t).toDateString()));
  let n = 0; const d = new Date(); if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1);
  while (days.has(d.toDateString())) { n++; d.setDate(d.getDate() - 1); }
  return n;
}


// ---------- mind map ----------
const ICON = { why: '⚡', auto: '⚙︎', see: '👁', do: '✋', then: '⏭', caution: '⚠︎', ground: '🛞', test: '🧪', dispatch: '📋', related: '🔗' };
function stepHTML(s) {
  const body = (s.text ? `<span>${esc(s.text)}</span>` : '') + (s.control ? `<span class="ctl"><b>${esc(s.control)}</b><span>${esc(s.action)}</span></span>` : '') + (s.then ? `<span class="then">→ ${esc(s.then)}</span>` : '');
  return `<div class="qstep"><span class="sn">${esc(s.n)}</span><span>${body}</span></div>`;
}
function mindMap(st, it) {
  const br = st.branches.map((b, i) => {
    const kids = [];
    if (b.intro) kids.push(`<div class="leaf"><b>${esc(b.intro.text)}</b></div>`);
    (b.quotes || []).forEach(q => kids.push(`<div class="leaf">${esc(q.text)}<span class="lsrc">${srcChip(q.src)}</span></div>`));
    if (b.tiles?.length) kids.push(`<div class="leaf">MASTER CAUTION and the <b>${b.tiles.map(t => esc(D.refs.tiles.find(z => z.id === t)?.name || t)).join(', ')}</b> system annunciator<span class="lsrc">${srcChip({ manual: 'FCOM', ref: '15.20.2', variant: st.variant })}</span></div>`);
    if (b.qrh) { const q = D.refs.qrh.find(z => z.id === b.qrh); kids.push(`<div class="leaf"><b>QRH: ${esc(b.checklist || q?.titles?.[0] || '')}</b><span class="lsrc">${srcChip({ manual: 'QRH', ref: q?.ref || '', variant: st.variant })}</span></div>`); }
    const parsed = st.auto && b.qrh ? checklistsFor(b.qrh).filter(c => c.verified) : [];
    if (parsed.length) parsed.forEach(c => kids.push(checklistHTML(c)));
    else (b.steps || []).forEach(s => kids.push(stepHTML(s)));
    if (b.qrh) kids.push(`<button class="chip" data-qrh="${b.qrh}">Open failure map and drills</button>`);
    const pgs = b.pages || (b.qrh && D.refs.qrhPages?.[b.qrh]) || [];
    if (pgs.length) kids.push(`<details class="leaf"><summary style="cursor:pointer;font-weight:700">Full QRH checklist as printed (${pgs.length} page${pgs.length > 1 ? 's' : ''})</summary>${pgs.map(p => `<img class="page" loading="lazy" src="${p.img}" alt="QRH ${esc(p.ref)}">`).join('')}</details>`);
    if (b.steps?.length && !b.qrh) kids.push(`<span class="src">${esc(b.steps[0].src.manual)} ${esc(b.steps[0].src.ref)} · ${st.variant.toUpperCase()}</span>`);
    if (b.items?.length) kids.push(`<div class="chips">${b.items.filter(x => x !== it.id || b.key === 'see').map(x => `<button class="chip" data-item="${x}">${dots(D.items.get(x)?.colours)} ${esc(D.items.get(x)?.title || x)}</button>`).join('')}</div>`);
    const count = (b.quotes?.length || 0) + (b.steps?.length || 0) + (b.items?.length || 0);
    const open = ['why', 'do'].includes(b.key);
    return `<div class="mm-b b-${b.key}${open ? ' open' : ''}"><button aria-expanded="${open}"><span class="n">${ICON[b.key] || '•'}</span>${esc(b.title)}<span class="c">${count}</span><span class="chev">›</span></button><div class="mm-kids">${kids.join('')}</div></div>`;
  }).join('');
  const noWhy = st.auto && !st.branches.some(b => b.key === 'why');
  return `${st.auto ? '<p class="diffnote">Built from the FCOM system description, QRH and MEL text; every line is quoted and checked. QRH steps are shown as printed.</p>' : ''}${noWhy ? '<p class="diffnote">The system description adds no separate trigger lines for this item: its FCOM conditions below are the triggers.</p>' : ''}<div class="mm"><div class="mm-root">${dots(it.colours)} ${esc(it.title)}</div>${br}</div>`;
}

// ---------- item sheet ----------
async function openItem(id) {
  const it = await getItem(id); if (!it) return;
  const x = it[V], o = it[other(V)];
  const norm = a => (a || []).map(q => q.text.replace(/[.\s]+/g, ' ').trim()).join('|');
  const ties = D.refs.ties.filter(t => t.from === id && (!t.variant || t.variant === V));
  const tile = ties.filter(t => t.type === 'annunciator').map(t => D.refs.tiles.find(z => z.id === t.to)?.name).filter(Boolean);
  const qrh = ties.filter(t => t.type === 'qrh').map(t => D.refs.qrh.find(z => z.id === t.to)).filter(Boolean);
  const lessons = D.lessons.filter(l => l.ties.includes(id));
  const st = D.stories.find(z => z.item === id && z.variant === V) || D.stories.find(z => z.item === id);
  if (st) { const need = st.branches.flatMap(b => b.items || []); await Promise.all(need.map(getItem)); }
  const map = st ? `<h2>Mind map</h2>${st.variant !== V ? `<p class="diffnote">Mind map built from the ${st.variant.toUpperCase()} manuals.</p>` : ''}${mindMap(st, it)}` : `<div class="nomap">Mind map (why it lights, what the system does, QRH steps) not built yet for this item. Its FCOM conditions are below.</div>`;
  const sh = sheet(`<div class="ph"><h3>${dots(it.colours)} ${esc(it.title)}</h3><button class="icon" data-close aria-label="Close">✕</button></div>
  <p class="muted" style="margin:0 0 6px">${esc((x || o)?.location || '')}</p>
  ${map}
  <h2>FCOM conditions</h2>
  ${x ? x.quotes.map(quoteHTML).join('') : `<p class="diffnote">Not described under this name in the ${VV()} FCOM.</p>`}
  ${o ? (x && norm(o.quotes) === norm(x.quotes) ? `<p class="diffnote">${other(V).toUpperCase()} FCOM: same words.</p>` : `<p class="diffnote">${other(V).toUpperCase()} FCOM${x ? ' words differ' : ''}:</p>${o.quotes.map(quoteHTML).join('')}`) : `<p class="diffnote">Not described under this name in the ${other(V).toUpperCase()} FCOM.</p>`}
  <h2>How it ties together</h2>
  ${tile.length ? `<div class="card">Lights <b>MASTER CAUTION</b> and the <b>${tile.map(esc).join(', ')}</b> system annunciator ${srcChip({ manual: 'FCOM', ref: '15.20.2', variant: V })}</div>` : ''}
  ${qrh.length ? qrh.map(q => `<div class="card">QRH <b>${esc(q.titles.join(' / '))}</b> ${srcChip({ manual: 'QRH', ref: q.ref, variant: q.variant })}</div>`).join('') : `<div class="card muted">No checklist under this name in the ${VV()} QRH index.</div>`}
  ${lessons.length ? `<div class="chips">${lessons.map(l => `<button class="chip" data-lesson="${l.id}">Lesson ${l.id}: ${esc(l.title)}</button>`).join('')}</div>` : ''}`);
  sh.el.querySelectorAll('.mm-b>button').forEach(b => b.onclick = () => { const o = b.parentElement.classList.toggle('open'); b.setAttribute('aria-expanded', o); });
  sh.el.querySelectorAll('[data-qrh]').forEach(b => b.onclick = () => openFailure(b.dataset.qrh));
}
function sheet(html) {
  const s = document.createElement('div'); s.className = 'sheet'; s.style.zIndex = ++Z; s.innerHTML = `<div class="pane" role="dialog" aria-modal="true">${html}</div>`;
  const prev = document.activeElement;
  const close = () => { s.remove(); prev?.focus?.(); };
  s.addEventListener('click', e => { if (e.target === s || e.target.closest('[data-close]')) close(); const l = e.target.closest('[data-lesson]'); if (l) { close(); runLesson(l.dataset.lesson); } const i = e.target.closest('[data-item]'); if (i) openItem(i.dataset.item); });
  s.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  document.body.append(s); s.querySelector('button')?.focus();
  return { el: s, close };
}

// ---------- runner (lesson chain and reviews share it) ----------
function runner() {
  const r = document.createElement('div'); r.className = 'runner'; r.style.zIndex = ++Z;
  r.innerHTML = `<div class="rtop"><button class="icon" data-x aria-label="Close">✕</button><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i style="width:0%"></i></div></div><div class="rbody"></div><div class="rfoot"></div>`;
  document.body.append(r);
  const api = {
    el: r, body: $('.rbody', r), foot: $('.rfoot', r),
    progress(p) { $('.bar i', r).style.width = Math.round(p * 100) + '%'; $('.bar', r).setAttribute('aria-valuenow', Math.round(p * 100)); },
    show(html, foot) { api.body.innerHTML = `<div class="step">${html}</div>`; api.foot.innerHTML = foot || ''; api.body.scrollTop = 0; api.body.querySelector('button,[tabindex]')?.focus?.({ preventScroll: true }); },
    close() { r.remove(); render(); }
  };
  $('[data-x]', r).onclick = () => api.close();
  r.addEventListener('click', e => { const i = e.target.closest('[data-item]'); if (i) openItem(i.dataset.item); });
  return api;
}
function mcStep(R, { label, q, options, correct, src }, onDone) {
  R.show(`${label ? `<div class="k">${esc(label)}</div>` : ''}<div class="q">${esc(q)}</div><div class="opts">${options.map((o, i) => `<button class="opt" data-i="${i}">${esc(o)}</button>`).join('')}</div><div id="fb"></div>`, `<button class="big" id="go" disabled>Check</button>`);
  let pick = null, answered = false;
  R.body.querySelectorAll('.opt').forEach(b => b.onclick = () => { if (answered) return; R.body.querySelectorAll('.opt').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); pick = +b.dataset.i; $('#go').disabled = false; });
  $('#go').onclick = () => {
    if (!answered) {
      answered = true; const ok = pick === correct;
      R.body.querySelector(`.opt[data-i="${correct}"]`).classList.add('ok'); if (!ok) R.body.querySelector(`.opt[data-i="${pick}"]`).classList.add('no');
      $('#fb').innerHTML = `<div class="fb ${ok ? 'ok' : 'no'}">${ok ? 'Correct.' : 'Not quite. The answer is highlighted.'}${src ? '<br>' + srcChip(src) : ''}</div>`;
      $('#go').textContent = 'Continue';
      R._ok = ok;
    } else onDone(R._ok);
  };
}

async function runLesson(id) {
  const l = D.lessons.find(x => x.id === id); if (!l) return;
  await Promise.all(l.ties.filter(t => t.startsWith('item.')).map(getItem));
  const R = runner();
  const steps = [];
  steps.push({ t: 'hook' });
  steps.push({ t: 'teach' });
  if (l.diff) steps.push({ t: 'diff' });
  if (l.ties.length) steps.push({ t: 'ties' });
  if (l.memoryAid) steps.push({ t: 'aid' });
  steps.push({ t: 'take' });
  const checks = (l.check || []).map((c, i) => ({ t: 'check', i }));
  let queue = [...steps, ...checks], done = 0, total = queue.length, score = 0, firstTry = new Set();
  const next = () => {
    R.progress(done / total);
    const s = queue.shift(); if (!s) return finish();
    const cont = (extra) => { done++; next(); };
    if (s.t === 'hook') return mcStep(R, { label: 'Before you start: your best guess', q: l.hook.question, options: l.hook.options, correct: l.hook.correct }, ok => { R._hook = ok; cont(); });
    if (s.t === 'teach') return R.show(`<div class="k">Lesson ${esc(l.id)}</div><h1>${esc(l.title)}</h1><p>${esc(l.teach.prose)}</p>${l.teach.quotes.map(quoteHTML).join('')}${V === 'ng' ? `<p class="diffnote">Quoted from the MAX FCOM. NG wording is shown on each item card.</p>` : ''}${l.teach.focus?.length ? `<div class="chips">${l.teach.focus.map(f => `<button class="chip" data-item="${f}">${dots(D.items.get(f)?.colours)} ${esc(D.items.get(f)?.title || f)}</button>`).join('')}</div>` : ''}`, `<button class="big" id="go">Continue</button>`), $('#go').onclick = cont;
    if (s.t === 'diff') return R.show(`<div class="k">NG and MAX</div><p>${esc(l.diff.note)}</p>${l.diff.quotes.map(quoteHTML).join('')}`, `<button class="big" id="go">Continue</button>`), $('#go').onclick = cont;
    if (s.t === 'ties') return R.show(`<div class="k">The tie</div><h1>Where this connects</h1><p class="muted">Tap any item to see its exact FCOM conditions, annunciator and QRH checklist.</p><div class="chips">${l.ties.map(t => `<button class="chip" data-item="${t}">${dots(D.items.get(t)?.colours)} ${esc(D.items.get(t)?.title || t)}</button>`).join('')}</div>`, `<button class="big" id="go">Continue</button>`), $('#go').onclick = cont;
    if (s.t === 'aid') return R.show(`<div class="k">Remember it</div><div class="aid"><div class="tag">MEMORY AID · NOT MANUAL TEXT</div><p style="font-size:19px;font-weight:700;margin:8px 0 0">${esc(l.memoryAid.text)}</p></div>`, `<button class="big" id="go">Continue</button>`), $('#go').onclick = cont;
    if (s.t === 'take') return R.show(`<div class="k">Takeaways</div>${l.takeaways.map(t => `<div class="card">✔︎ ${esc(t)}</div>`).join('')}`, `<button class="big" id="go">${checks.length ? 'Check yourself' : 'Finish'}</button>`), $('#go').onclick = cont;
    if (s.t === 'check') {
      const c = l.check[s.i];
      return mcStep(R, { label: 'Check', q: c.prompt, options: c.options, correct: c.correct, src: l.builtFrom?.[0] }, ok => {
        if (ok) { if (!firstTry.has(s.i)) score++; done++; next(); }
        else { firstTry.add(s.i); queue.unshift({ t: 'teach' }, s); total += 1; next(); }
      });
    }
  };
  async function finish() {
    R.progress(1);
    const added = await addCards(cardsForLesson(l));
    const prevP = await db.lessonProgress.get(l.id);
    await db.lessonProgress.put({ lessonId: l.id, startedAt: prevP?.startedAt || Date.now(), completedAt: Date.now(), pretestCorrect: !!R._hook, checkScore: checks.length ? score / checks.length : 1 });
    R.show(`<div class="celebrate"><div class="ring">🎯</div><h1>Lesson ${esc(l.id)} complete</h1><p class="muted">${checks.length ? `Checks right first time: ${score} of ${checks.length}. ` : ''}${added} new cards added to your reviews.</p></div>`, `<button class="big" id="go">Done</button>`);
    $('#go').onclick = () => R.close();
  }
  next();
}

async function runReview() {
  const ids = (await dueCards()).slice(0, 20); if (!ids.length) return;
  const R = runner(); let i = 0, right = 0;
  const step = async () => {
    R.progress(i / ids.length);
    if (i >= ids.length) { R.show(`<div class="celebrate"><div class="ring">✅</div><h1>Reviews done</h1><p class="muted">${right} of ${ids.length} right.</p></div>`, `<button class="big" id="go">Done</button>`); $('#go').onclick = () => R.close(); return; }
    const id = ids[i]; const p = await buildPrompt(id); if (!p) { i++; return step(); }
    if (p.kind === 'mc') {
      mcStep(R, p, ok => {
        if (!ok) { grade(id, Rating.Again).then(() => { i++; step(); }); return; }
        right++;
        R.show(`<div class="k">How sure were you?</div><div class="q">${esc(p.options[p.correct])}</div>`, `<div class="grades"><button data-g="${Rating.Hard}">Guessed</button><button data-g="${Rating.Good}">Sure</button><button data-g="${Rating.Easy}">Instant</button></div>`);
        R.foot.querySelectorAll('[data-g]').forEach(b => b.onclick = () => grade(id, +b.dataset.g).then(() => { i++; step(); }));
      });
    } else {
      if (p.kind === 'drill') { i++; return step(); }
      R.show(`<div class="k">${esc(p.label)}</div><div class="q">${p.item ? dots(p.item.colours) : ''} ${esc(p.q)}</div><p class="muted">Say it out loud, then reveal.</p>`, `<button class="big" id="go">Show answer</button>`);
      $('#go').onclick = () => {
        R.show(`<div class="k">${esc(p.label)}</div><div class="q">${esc(p.q)}</div>${p.answer || p.item[p.v].quotes.map(quoteHTML).join('')}`, `<div class="grades four"><button data-g="${Rating.Again}">Missed</button><button data-g="${Rating.Hard}">Hard</button><button data-g="${Rating.Good}">Good</button><button data-g="${Rating.Easy}">Easy</button></div>`);
        R.foot.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { if (+b.dataset.g !== Rating.Again) right++; grade(id, +b.dataset.g).then(() => { i++; step(); }); });
      };
    }
  };
  step();
}



// ---------- QRH checklists: failure maps and drills ----------
function checklistsFor(qid) {
  const q = D.refs.qrh.find(z => z.id === qid); if (!q) return [];
  return Object.entries(D.refs.checklists || {}).filter(([k, c]) => c.ref === q.ref && c.variant === q.variant).map(([k, c]) => ({ key: k, ...c }));
}
const isAct = x => ['item', 'text', 'goto'].includes(x.t);
const tidy = t => String(t ?? '').replace(/\s*(?:\.\s?){3,}\s*/g, ' … ');
const bul = t => esc(t).replace(/\s?•/g, '<br>•');
function lineHTML(x) {
  const ia = x.immediate ? ' style="border-left:3px solid var(--amb)"' : '';
  if (x.t === 'divider') return `<div class="k" style="margin:10px 0;border-top:2px dashed #6a4a0c;padding-top:6px;color:var(--amb)">End of immediate action items</div>`;
  if (x.t === 'end') return `<div class="muted" style="text-align:center;letter-spacing:.3em;margin:4px 0">■■■■</div>`;
  if (x.t === 'goto') return `<div class="qstep"${ia}><span class="sn">${x.step ?? ''}</span><span class="then">►► ${esc(x.text)}</span></div>`;
  if (x.t === 'item') return `<div class="qstep"${ia}><span class="sn">${x.step ?? ''}</span><span class="ctl"><b>${esc(x.control)}</b><span>${esc(tidy(x.action))}</span></span></div>`;
  return `<div class="qstep"${ia}><span class="sn">${x.step ?? ''}</span><span>${bul(x.text)}</span></div>`;
}
function checklistHTML(c, { pages = true } = {}) {
  const src = srcChip({ manual: 'QRH', ref: c.ref, variant: c.variant });
  const pg = (c.pdfPages || []).length ? '' : '';
  let h = `<div class="leaf"><b>${esc(c.title)}</b> ${src}</div>`;
  if (!c.verified) return h + `<p class="diffnote">This checklist could not be matched line by line, so it is shown only as printed.</p>`;
  if (c.condition) h += `<div class="qstep"><span class="sn">Cond</span><span>${bul(c.condition)}</span></div>`;
  else if (c.conditionOnPage) h += `<p class="diffnote">Condition: see the printed page below.</p>`;
  if (c.objective) h += `<div class="qstep"><span class="sn">Obj</span><span>${esc(c.objective)}</span></div>`;
  if (c.lines.some(x => x.immediate)) h += `<div class="k" style="color:var(--amb);margin-top:10px">Immediate action items (from memory)</div>`;
  return h + c.lines.map(lineHTML).join('');
}
function pagesHTML(qid) {
  const pgs = D.refs.qrhPages?.[qid] || [];
  return pgs.length ? `<details class="leaf"><summary style="cursor:pointer;font-weight:700">Checklist as printed (${pgs.length} page${pgs.length > 1 ? 's' : ''})</summary>${pgs.map(p => `<img class="page" loading="lazy" src="${p.img}" alt="QRH ${esc(p.ref)}">`).join('')}</details>` : '';
}
async function openFailure(qid, only) {
  const q = D.refs.qrh.find(z => z.id === qid); const cls = checklistsFor(qid).filter(c => !only || only.includes(c.key));
  const from = D.refs.ties.filter(t => t.to === qid).map(t => t.from);
  await Promise.all(from.map(getItem));
  const gotoRefs = [...new Set(cls.flatMap(c => c.lines.filter(x => x.t === 'goto').map(x => (x.text.match(/page (\d{1,2}\.\d{1,3})/) || [])[1]).filter(Boolean)))];
  const rel = gotoRefs.map(r => D.refs.qrh.find(z => z.variant === q.variant && z.ref === r)).filter(Boolean);
  const hasIA = cls.some(c => c.verified && c.lines.some(x => x.immediate));
  const sh = sheet(`<div class="ph"><h3>${esc(q.titles.join(' / '))}</h3><button class="icon" data-close aria-label="Close">✕</button></div>
  <div class="chips" style="margin-bottom:6px">${cls.filter(c => c.verified).map(c => `<button class="chip" data-drill="${c.key}">▶ Drill: next step</button>`).join('')}${hasIA ? `<button class="chip" data-ia="${cls.filter(c => c.lines.some(x => x.immediate)).map(c => c.key).join(',')}">🧠 Immediate actions</button>` : ''}</div>
  <div class="mm"><div class="mm-root">✋ ${esc(q.titles[0])}</div>
  ${from.length ? `<div class="mm-b b-see open"><button aria-expanded="true"><span class="n">👁</span>What you see<span class="c">${from.length}</span><span class="chev">›</span></button><div class="mm-kids"><p class="muted" style="font-size:14px;margin:6px 0">Lights and alerts that lead to this checklist. Each opens its mind map.</p><div class="chips">${from.map(f => `<button class="chip" data-item="${f}">${dots(D.items.get(f)?.colours)} ${esc(D.items.get(f)?.title || f)}</button>`).join('')}</div></div></div>` : ''}
  <div class="mm-b b-do open"><button aria-expanded="true"><span class="n">✋</span>What you do<span class="c">${cls.length}</span><span class="chev">›</span></button><div class="mm-kids">${cls.map(c => checklistHTML(c)).join('')}${pagesHTML(qid)}</div></div>
  ${rel.length ? `<div class="mm-b b-related open"><button aria-expanded="true"><span class="n">🔗</span>Checklists it leads to<span class="c">${rel.length}</span><span class="chev">›</span></button><div class="mm-kids"><div class="chips">${rel.map(r => `<button class="chip" data-qrh="${r.id}">QRH ${esc(r.ref)} · ${esc(r.titles[0])}</button>`).join('')}</div></div></div>` : ''}
  </div>`);
  sh.el.querySelectorAll('.mm-b>button').forEach(b => b.onclick = () => { const o = b.parentElement.classList.toggle('open'); b.setAttribute('aria-expanded', o); });
  sh.el.querySelectorAll('[data-qrh]').forEach(b => b.onclick = () => openFailure(b.dataset.qrh));
  sh.el.querySelectorAll('[data-drill]').forEach(b => b.onclick = () => runChecklistDrill(b.dataset.drill));
  sh.el.querySelectorAll('[data-ia]').forEach(b => b.onclick = () => runIADrill(b.dataset.ia.split(',')));
}
const lineText = x => x.t === 'item' ? `${x.control} … ${tidy(x.action)}` : x.t === 'goto' ? `►► ${x.text}` : x.text;
function runChecklistDrill(key) {
  const c = D.refs.checklists[key]; const acts = c.lines.filter(isAct);
  const R = runner(); let i = 1, right = 0;
  const step = () => {
    R.progress((i - 1) / (acts.length - 1));
    if (i >= acts.length) { const sc = right / Math.max(1, acts.length - 1); addCards([`cl:${key}`]).then(() => grade(`cl:${key}`, sc >= .9 ? Rating.Good : sc >= .7 ? Rating.Hard : Rating.Again)); R.show(`<div class="celebrate"><div class="ring">✋</div><h1>${esc(c.title)}</h1><p class="muted">${right} of ${acts.length - 1} steps right.</p></div>`, `<button class="big" id="go">Done</button>`); $('#go').onclick = () => R.close(); return; }
    const done = acts.slice(Math.max(0, i - 3), i).map(x => lineHTML(x)).join('');
    const pool = shuffle(acts.filter((x, k) => k !== i && lineText(x) !== lineText(acts[i]))).slice(0, 3);
    const opts = shuffle([acts[i], ...pool]);
    R.show('', '');
    mcStep(R, { label: `${c.title} · what comes next?`, q: '', options: opts.map(lineText), correct: opts.indexOf(acts[i]), src: { manual: 'QRH', ref: c.ref, variant: c.variant } }, ok => { if (ok) right++; i++; step(); });
    R.body.querySelector('.q').outerHTML = `<div style="margin:8px 0 14px">${done}</div>`;
  };
  step();
}
function runIADrill(keys) {
  const R = runner(); let i = 0;
  const step = () => {
    R.progress(i / keys.length);
    if (i >= keys.length) { R.show(`<div class="celebrate"><div class="ring">🧠</div><h1>Immediate actions done</h1><p class="muted">They are now in your spaced reviews.</p></div>`, `<button class="big" id="go">Done</button>`); $('#go').onclick = () => R.close(); return; }
    const key = keys[i], c = D.refs.checklists[key];
    R.show(`<div class="k">Immediate action items</div><div class="q">${esc(c.title)}</div>${c.condition ? `<div class="qstep"><span class="sn">Cond</span><span>${esc(c.condition)}</span></div>` : ''}<p class="muted">Say every immediate action item out loud, word for word, then reveal.</p>`, `<button class="big" id="go">Reveal</button>`);
    $('#go').onclick = () => {
      R.show(`<div class="k">Immediate action items</div><div class="q">${esc(c.title)}</div>${c.lines.filter(x => x.immediate && x.t !== 'end').map(lineHTML).join('')}${srcChip({ manual: 'QRH', ref: c.ref, variant: c.variant })}`, `<div class="grades four"><button data-g="${Rating.Again}">Missed</button><button data-g="${Rating.Hard}">Hard</button><button data-g="${Rating.Good}">Good</button><button data-g="${Rating.Easy}">Easy</button></div>`);
      R.foot.querySelectorAll('[data-g]').forEach(b => b.onclick = async () => { await addCards([`ia:${key}`]); await grade(`ia:${key}`, +b.dataset.g); i++; step(); });
    };
  };
  step();
}

// ---------- FSTD cycle prep ----------
function openQRH(qid) {
  const q = D.refs.qrh.find(z => z.id === qid); const pgs = D.refs.qrhPages?.[qid] || [];
  const from = D.refs.ties.filter(t => t.to === qid).map(t => t.from);
  sheet(`<div class="ph"><h3>${esc(q.titles.join(' / '))}</h3><button class="icon" data-close aria-label="Close">✕</button></div>
  ${srcChip({ manual: 'QRH', ref: q.ref, variant: q.variant })}
  ${from.length ? `<h2>Lights that lead here</h2><div class="chips">${from.map(f => `<button class="chip" data-item="${f}">${esc(D.items.get(f)?.title || f.split('.').slice(2).join(' '))}</button>`).join('')}</div>` : ''}
  <h2>Checklist as printed</h2>${pgs.length ? pgs.map(p => `<img class="page" loading="lazy" src="${p.img}" alt="QRH ${esc(p.ref)}">`).join('') : '<p class="muted">Page images not built yet for this checklist.</p>'}`);
}

// ---------- combined failures: which checklist first ----------
function clColour(c) {
  const qid = `qrh.${c.variant}.${c.ref}`;
  const cols = D.refs.ties.filter(t => t.to === qid).flatMap(t => D.items.get(t.from)?.colours || []);
  return cols.includes('red') ? 'red' : cols.includes('amber') ? 'amber' : null;
}
function decide(a, b) {
  const ia = c => c.lines.some(x => x.immediate);
  const go = (x, y) => x.lines.some(l => l.t === 'goto' && new RegExp(`page ${y.ref.replace('.', '\\.')}\\b`).test(l.text));
  if (ia(a) !== ia(b)) return { first: ia(a) ? a : b, rule: 'memory', why: `${(ia(a) ? a : b).title} has immediate action items (steps before the dashed line); do them first.` };
  const ca = clColour(a), cb = clColour(b);
  if (ca && cb && ca !== cb) return { first: ca === 'red' ? a : b, rule: 'warning', why: `${(ca === 'red' ? a : b).title} comes from a red warning light; the other from an amber caution light.` };
  if (go(a, b)) return { first: a, rule: 'link', why: `${a.title} itself sends you to ${b.title} (QRH “Go to” line).` };
  if (go(b, a)) return { first: b, rule: 'link', why: `${b.title} itself sends you to ${a.title} (QRH “Go to” line).` };
  return null;
}
async function runCombined(cy) {
  const keys = cy.systems.map(sy => (sy.checklists || []).filter(k => D.refs.checklists[k]?.verified));
  await Promise.all(cy.systems.flatMap(s => s.items).map(getItem));
  const pairs = [];
  for (let t = 0; t < 400 && pairs.length < 8; t++) {
    const s1 = Math.floor(Math.random() * keys.length); let s2 = Math.floor(Math.random() * keys.length); if (s2 === s1) s2 = (s1 + 1) % keys.length;
    const a = D.refs.checklists[keys[s1][Math.floor(Math.random() * keys[s1].length)]], b = D.refs.checklists[keys[s2][Math.floor(Math.random() * keys[s2].length)]];
    if (!a || !b) continue; const d = decide(a, b); if (d && !pairs.some(p => p.a === a && p.b === b)) pairs.push({ a, b, d });
  }
  const R = runner(); let i = 0, right = 0;
  const rulesHTML = D.refs.rules.priority.map(q => `<div class="leaf">${esc(q.text)}<span class="lsrc">${srcChip(q.src)}</span></div>`).join('');
  const step = () => {
    R.progress(i / pairs.length);
    if (i >= pairs.length) { R.show(`<div class="celebrate"><div class="ring">⚖️</div><h1>${right} of ${pairs.length}</h1><p class="muted">Combined failures, ranked by the FCTM priority rules.</p></div>${rulesHTML}`, `<button class="big" id="go">Done</button>`); $('#go').onclick = () => R.close(); return; }
    const { a, b, d } = pairs[i]; const opts = shuffle([a, b]);
    R.show(`<div class="k">Combined failure · which checklist first?</div>${opts.map(c => `<div class="leaf"><b>${esc(c.title)}</b> ${srcChip({ manual: 'QRH', ref: c.ref, variant: c.variant })}${c.condition ? `<br><span class="muted">${bul(c.condition)}</span>` : ''}</div>`).join('')}<div class="opts" style="margin-top:12px">${opts.map((c, k) => `<button class="opt" data-k="${k}">${esc(c.title)} first</button>`).join('')}</div><div id="fb"></div>`, `<button class="big" id="go" disabled>Check</button>`);
    let pick = null, done = false;
    R.body.querySelectorAll('.opt').forEach(btn => btn.onclick = () => { if (done) return; R.body.querySelectorAll('.opt').forEach(x => x.classList.remove('sel')); btn.classList.add('sel'); pick = +btn.dataset.k; $('#go').disabled = false; });
    $('#go').onclick = () => {
      if (!done) {
        done = true; const ok = opts[pick] === d.first; if (ok) right++;
        R.body.querySelector(`.opt[data-k="${opts.indexOf(d.first)}"]`).classList.add('ok'); if (!ok) R.body.querySelector(`.opt[data-k="${pick}"]`).classList.add('no');
        const rule = d.rule === 'memory' ? D.refs.rules.priority[1] : d.rule === 'warning' ? D.refs.rules.priority[2] : null;
        $('#fb').innerHTML = `<div class="fb ${ok ? 'ok' : 'no'}">${esc(d.why)}</div>${rule ? `<div class="leaf">${esc(rule.text)}<span class="lsrc">${srcChip(rule.src)}</span></div>` : ''}${d.rule === 'warning' ? D.refs.rules.colours.map(q => `<div class="leaf">${esc(q.text)}<span class="lsrc">${srcChip(q.src)}</span></div>`).join('') : ''}`;
        $('#go').textContent = 'Continue';
      } else { i++; step(); }
    };
  };
  if (!pairs.length) { R.show('<p>No pairs could be ranked from the manuals for these systems.</p>', `<button class="big" id="go">Close</button>`); $('#go').onclick = () => R.close(); return; }
  step();
}

let QB = null;
async function runQB(key, title) {
  QB = QB || await j('data/qb.json'); const qs = shuffle(QB[key] || []).slice(0, 10); if (!qs.length) return;
  const R = runner(); let i = 0, right = 0;
  const step = () => {
    R.progress(i / qs.length);
    if (i >= qs.length) { R.show(`<div class="celebrate"><div class="ring">📝</div><h1>${right} of ${qs.length}</h1><p class="muted">${esc(title)} · Question Bank practice</p></div>`, `<button class="big" id="go">Done</button>`); $('#go').onclick = () => R.close(); return; }
    const q = qs[i];
    mcStep(R, { label: `Question Bank · ${q.src} · not checked against the FCOM`, q: q.t, options: q.o, correct: q.a }, ok => { if (ok) right++; i++; step(); });
  };
  step();
}
async function openCycle() {
  const cy = D.refs.cycles?.[0]; if (!cy) return;
  await Promise.all(cy.systems.flatMap(s => s.items).map(getItem));
  const s = sheet(`<div class="ph"><h3>${esc(cy.title)}: ${esc(cy.source)}</h3><button class="icon" data-close aria-label="Close">✕</button></div>
  <p class="muted" style="margin:0">Every failure to expect, as QRH checklists, and every light with its mind map. ${cy.variant.toUpperCase()}.</p>
  ${(() => { const ks = [...new Set(cy.systems.flatMap(sy => (sy.checklists || []).filter(k => { const c = D.refs.checklists[k]; return c.verified && c.lines.some(x => x.immediate); })))]; return ks.length ? `<button class="big" id="cyIA" data-ia="${ks.join(',')}" style="margin:12px 0 8px">🧠 Drill immediate action items (${ks.length} checklists)</button>` : ''; })()}
  <button class="ghost" id="cyCF" style="width:100%;margin-bottom:6px">⚖️ Combined failures: which checklist first?</button>
  ${cy.systems.map(sy => `<div class="mm-b b-do"><button aria-expanded="false"><span class="n">${esc(sy.ref.split(' ')[1])}</span>${esc(sy.title)}<span class="c">${(sy.checklists || sy.qrh).length} checklists · ${sy.items.length} maps</span><span class="chev">›</span></button><div class="mm-kids">
    <div class="k" style="margin-top:8px">Failures to expect (QRH)</div>
    ${(sy.checklists || []).map(k => { const c = D.refs.checklists[k]; return `<button class="row" data-qrh="qrh.${c.variant}.${c.ref}" data-only="${k}" style="width:100%;display:flex;gap:10px;text-align:left;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:6px 0"><span class="src" style="margin:0">QRH ${esc(c.ref)}</span><span><b>${esc(c.title)}</b>${c.lines.some(x => x.immediate) ? ' <span class="src" style="color:var(--amb)">IMMEDIATE ACTIONS</span>' : ''}</span></button>`; }).join('')}
    <button class="chip" data-qb="${sy.key}" data-qbt="${esc(sy.title)}" style="margin-top:10px">📝 Question Bank practice (10 questions)</button>
    <div class="k" style="margin-top:12px">Lights and indications (mind maps)</div>
    <div class="chips">${sy.items.map(id => `<button class="chip" data-item="${id}">${dots(D.items.get(id)?.colours)} ${esc(D.items.get(id)?.title || id)}</button>`).join('')}</div>
  </div></div>`).join('')}`);
  s.el.querySelectorAll('.mm-b>button').forEach(b => b.onclick = () => { const o = b.parentElement.classList.toggle('open'); b.setAttribute('aria-expanded', o); });
  s.el.querySelectorAll('[data-qrh]').forEach(b => b.onclick = () => openFailure(b.dataset.qrh, b.dataset.only ? [b.dataset.only] : null));
  s.el.querySelectorAll('[data-qb]').forEach(b => b.onclick = () => runQB(b.dataset.qb, b.dataset.qbt));
  $('#cyCF', s.el).onclick = () => runCombined(cy);
  const ia = $('#cyIA', s.el); if (ia) ia.onclick = () => runIADrill(ia.dataset.ia.split(','));
}

// ---------- screens ----------
let TAB = 'today';
async function render() {
  const v = $('#view');
  document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === TAB));
  $('#btnVar').textContent = VV();
  if (TAB === 'today') {
    const due = (await dueCards()).length, st = await streak();
    const lp = await db.lessonProgress.toArray(); const doneIds = new Set(lp.filter(x => x.completedAt).map(x => x.lessonId));
    const nextL = D.lessons.find(l => !doneIds.has(l.id));
    const cy = D.refs.cycles?.[0];
    v.innerHTML = `<div class="k">Today</div><h1>Keep the flight deck in your head</h1>
    ${cy ? `<button class="card" id="cyc" style="width:100%;text-align:left;border-color:#6a4a0c;background:#1b1508"><div class="k" style="color:var(--amb)">${esc(cy.title)} · ${esc(cy.source)}</div><b style="font-size:17px">${cy.systems.map(s => esc(s.title)).join(' · ')}</b><div class="muted" style="font-size:14px;margin-top:4px">${cy.systems.reduce((n, s) => n + (s.checklists || s.qrh).length, 0)} checklists · ${cy.systems.reduce((n, s) => n + s.items.length, 0)} mind maps. Tap to prepare.</div></button>` : ''}
    <div class="stats"><div class="stat"><b>${due}</b><span>reviews due</span></div><div class="stat"><b>${st}</b><span>day streak</span></div><div class="stat"><b>${doneIds.size}</b><span>lessons done</span></div></div>
    <div class="card"><div class="k">Reviews</div><p>${due ? `${Math.min(due, 20)} cards, mixed across systems.` : 'Nothing due. Finish a lesson to add cards.'}</p><button class="big" id="rev" ${due ? '' : 'disabled'}>Start reviews</button></div>
    ${nextL ? `<div class="card"><div class="k">Next lesson</div><h2 style="margin:6px 0">${esc(nextL.id)} · ${esc(nextL.title)}</h2><p class="muted">About 5 minutes.</p><button class="big" id="nl">Start lesson</button></div>` : `<div class="card"><p>All available lessons done. More modules arrive as they are built.</p></div>`}`;
    $('#cyc') && ($('#cyc').onclick = openCycle);
    $('#rev') && ($('#rev').onclick = runReview); $('#nl') && ($('#nl').onclick = () => runLesson(nextL.id));
  }
  if (TAB === 'learn') {
    const lp = await db.lessonProgress.toArray(); const doneIds = new Set(lp.filter(x => x.completedAt).map(x => x.lessonId));
    const mods = [...new Set(D.lessons.map(l => l.module))];
    v.innerHTML = `<div class="k">Learn</div><h1>Your path</h1>` + mods.map(m => {
      const ls = D.lessons.filter(l => l.module === m).sort((a, b) => a.order - b.order);
      let openFound = false;
      return `<div class="card mod"><div class="badge">${esc(m)}</div><div><b>Module ${esc(m)}: Pressurization</b><div class="muted" style="font-size:14px">${ls.filter(l => doneIds.has(l.id)).length} of ${ls.length} lessons</div></div></div>
      <div class="path">${ls.map(l => { const d = doneIds.has(l.id); const o = !d && !openFound; if (o) openFound = true; return `<button class="node ${d ? 'done' : o ? 'open' : ''}" data-l="${l.id}" ${d || o ? '' : 'aria-disabled="true"'} aria-label="Lesson ${l.id}: ${esc(l.title)}${d ? ', done' : o ? ', next' : ', locked'}">${d ? '✓' : esc(l.id)}</button><div class="nlab">${esc(l.title)}</div>`; }).join('')}</div>`;
    }).join('') + `<p class="muted">More modules arrive as they are built, in curriculum order.</p>`;
    v.querySelectorAll('.node').forEach(b => b.onclick = () => { if (b.getAttribute('aria-disabled') === 'true') return; runLesson(b.dataset.l); });
  }
  if (TAB === 'cockpit') {
    v.innerHTML = `<div class="k">Cockpit</div><h1>Panels</h1><div class="list">${D.panels.map(p => `<button class="row" data-p="${p.id}"><span style="font-size:22px">🎛️</span><span><b>${esc(p.title)}</b><br><span class="muted" style="font-size:14px">${esc(p.location)} · ${p.items.length} items</span></span></button>`).join('')}</div><p class="muted">More panels arrive with each module. Use search to open any of the 445 lights and indicators.</p>`;
    v.querySelectorAll('[data-p]').forEach(b => b.onclick = () => openPanel(b.dataset.p));
  }
  if (TAB === 'scen') {
    v.innerHTML = `<div class="k">Scenarios</div><h1>Scenarios</h1>
    <div class="card"><b>AC1 · Cabin altitude warning at cruise</b><p class="muted">Scroll film with the five-manual fan and drill. Being moved into the app next.</p></div>
    <div class="card"><b>Multiple failures: which checklist first</b><p class="muted">Combined failures ranked by the FCTM priority rules and QRH cross-references. In build.</p></div>
    <div class="card"><b>FSTD cycle prep</b><p class="muted">Pick this cycle's systems; get every failure, memory item and combination to prepare. In build.</p></div>`;
  }
}
async function openPanel(pid) {
  const p = D.panels.find(x => x.id === pid);
  await Promise.all(p.items.map(getItem));
  const s = sheet(`<div class="ph"><h3>${esc(p.title)}</h3><button class="icon" data-close aria-label="Close">✕</button></div>
  <p class="muted" style="margin:0">${esc(p.location)} · FCOM figures as printed (${p.variant.toUpperCase()})</p>
  <h2>Items</h2><div class="list">${p.items.map(id => { const it = D.items.get(id); return `<button class="row" data-item="${id}">${dots(it.colours)}<span><b>${esc(it.title)}</b><br><span class="muted" style="font-size:13px">${esc(firstCondition(it, V)).slice(0, 90)}…</span></span></button>`; }).join('')}</div>
  <h2>Lessons</h2><div class="chips">${p.lessons.map(l => `<button class="chip" data-lesson="${l}">${l} · ${esc(D.lessons.find(x => x.id === l)?.title)}</button>`).join('')}</div>
  <h2>FCOM pages</h2>${p.pages.map(pg => `<img class="page" loading="lazy" src="${pg.img}" alt="FCOM ${esc(pg.ref)}, ${esc(p.title)}">${srcChip({ manual: 'FCOM', ref: pg.ref, variant: p.variant })}`).join('')}`);
}
async function openSearch() {
  const s = sheet(`<div class="ph"><h3>Search</h3><button class="icon" data-close aria-label="Close">✕</button></div><input class="search" id="sq" placeholder="A light, indicator or QRH checklist" aria-label="Search"><div class="list" id="sr"></div>`);
  const inp = $('#sq', s.el); inp.focus();
  inp.oninput = () => {
    const q = inp.value.trim().toLowerCase(); if (q.length < 2) { $('#sr', s.el).innerHTML = ''; return; }
    const hits = D.search.filter(r => r[1].toLowerCase().includes(q)).slice(0, 40);
    $('#sr', s.el).innerHTML = hits.map(r => r[3] === 'QRH' ? `<div class="card" style="margin:8px 0"><b>${esc(r[1])}</b><br>${srcChip({ manual: 'QRH', ref: r[0].split('.').slice(2).join('.'), variant: r[4] })}</div>` : `<button class="row" data-item="${r[0]}"><span><b>${esc(r[1])}</b><br><span class="muted" style="font-size:13px">FCOM chapter ${r[2]} · module ${esc(r[3])} · ${[r[4] && 'MAX', r[5] && 'NG'].filter(Boolean).join(', ')}</span></span></button>`).join('') || '<p class="muted">No match.</p>';
  };
}
async function openSettings() {
  const s = sheet(`<div class="ph"><h3>Settings</h3><button class="icon" data-close aria-label="Close">✕</button></div>
  <div class="card"><b>Variant</b><p class="muted">Reviews and item cards follow the selected aircraft.</p><div class="chips"><button class="chip" data-v="max">MAX</button><button class="chip" data-v="ng">NG</button></div></div>
  <div class="card"><b>Backup</b><p class="muted">Progress is stored on this device only. Export a backup now and then.</p><div class="chips"><button class="chip" id="ex">Export</button><label class="chip" style="cursor:pointer">Import<input type="file" id="im" accept="application/json" hidden></label></div><p id="bk" class="muted"></p></div>`);
  s.el.querySelectorAll('[data-v]').forEach(b => b.onclick = async () => { V = b.dataset.v; await setSetting('variant', V); s.close(); render(); });
  $('#ex', s.el).onclick = async () => {
    const data = { schema: 1, exportedAt: new Date().toISOString(), cardStates: await db.cardStates.toArray(), reviewLogs: await db.reviewLogs.toArray(), lessonProgress: await db.lessonProgress.toArray(), settings: await db.settings.toArray() };
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })); a.download = `flight-deck-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  };
  $('#im', s.el).onchange = async e => {
    try {
      const d = JSON.parse(await e.target.files[0].text()); if (d.schema !== 1) throw new Error('Unknown backup format');
      await db.transaction('rw', db.cardStates, db.reviewLogs, db.lessonProgress, db.settings, async () => {
        for (const t of ['cardStates', 'reviewLogs', 'lessonProgress', 'settings']) { await db[t].clear(); await db[t].bulkPut((d[t] || []).map(r => ({ ...r, due: r.due ? new Date(r.due) : r.due, last_review: r.last_review ? new Date(r.last_review) : r.last_review }))); }
      });
      $('#bk', s.el).textContent = 'Backup restored.'; V = await getSetting('variant', 'max'); render();
    } catch (err) { $('#bk', s.el).textContent = 'Could not import: ' + err.message; }
  };
}

// ---------- boot ----------
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { TAB = b.dataset.tab; render(); window.scrollTo(0, 0); });
$('#btnVar').onclick = async () => { V = other(V); await setSetting('variant', V); render(); };
$('#btnSearch').onclick = openSearch;
$('#btnSet').onclick = openSettings;
(async () => {
  try {
    [D.search, D.refs, D.lessons, D.panels, D.stories] = await Promise.all([j('data/search.json'), j('data/refs.json'), j('data/lessons.json'), j('data/panels.json'), j('data/stories.json')]);
    V = await getSetting('variant', 'max');
    render();
  } catch (e) { $('#view').innerHTML = `<div class="card">Could not load Flight Deck data (${esc(e.message)}). Open the app once online.</div>`; }
})();
