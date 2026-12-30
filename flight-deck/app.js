// Flight Deck: a guided teaching app. Learn a bit, answer at once, move on.
// All manual text comes from data/ (built and checked by tools/build_content.py).
import Dexie from './vendor/dexie.mjs';
import { snd, muted, setMuted, volume, setVolume, startAlarm, stopAlarm, riser } from './sound.js';
import { initFocus, handleOverlayPopstate, getOfflinePackHTML, getMoodPickerHTML, getFocusPrefs, setMood, setMuteClicks, setKeepAlarms, setMasterVolume, downloadAllOffline, removeAllOffline, openOverlay, registerSettingsHost, getCreditsText, showToast, recordFocusAnswer } from './focus.js';
import { fsrs, generatorParameters, createEmptyCard, Rating } from './vendor/ts-fsrs.mjs';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = a => a[Math.floor(Math.random() * a.length)];
const tidy = t => String(t ?? '').replace(/\s*(?:\.\s?){3,}\s*/g, ' … ');
const bul = t => esc(t).replace(/\s?•/g, '<br>•');
const ICON = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true" style="fill:currentColor;stroke:none"><path d="M8 5v14l11-7z"/></svg>',
  book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h7v14H4zM13 5h7v14h-7z"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
  hand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 13V5a1.5 1.5 0 0 1 3 0v6M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V5a1.5 1.5 0 0 1 3 0v8c0 4-2 8-6 8s-6-3-7-6l-1-3a1.5 1.5 0 0 1 3-1l1 2"/></svg>',
  scale: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M5 7h14M7 7l-3 7h6zM17 7l-3 7h6z"/></svg>',
  flag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4h11l-2 4 2 4H5"/></svg>'
};
const UI_STATE = { lookupQ: '', melQ: '', melFlt: 'all', c5Flt: 'all', scroll: {} };

// ---------- animation (GSAP, off when Reduce Motion is on) ----------
const T = { snap: .12, detent: .16, fb: .22, screen: .28, cam: .6 }; // motion tokens (DESIGN.md)
const G = window.gsap; const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (G) G.registerPlugin(...['Draggable', 'Flip', 'DrawSVGPlugin'].map(n => window[n]).filter(Boolean));
const anim = fn => { if (G && !RM) { try { fn(G); } catch (e) { console.warn(e); } } };
if (G) G.config({ nullTargetWarn: false });
const FLIP = window.Flip, DRAG = window.Draggable;

// ---------- storage and scheduling ----------
const db = new Dexie('flightdeck');
db.version(1).stores({ cardStates: 'cardId,due', reviewLogs: '++id,cardId,at', lessonProgress: 'lessonId', settings: 'key' });
const F = fsrs(generatorParameters({ enable_fuzz: true }));
const getSetting = async (k, d) => (await db.settings.get(k))?.value ?? d;
const setSetting = (k, v) => db.settings.put({ key: k, value: v });

// ---------- data ----------
const D = { search: [], refs: null, lessons: [], stories: [], course: [], items: new Map(), ch: new Map(), qb: null };
const j = p => fetch(p).then(r => { if (!r.ok) throw new Error(p); return r.json(); });
function loadChapter(ch) {
  if (!D.ch.has(ch)) D.ch.set(ch, j(`data/items-ch${String(ch).padStart(2, '0')}.json`).then(a => { a.forEach(it => D.items.set(it.id, it)); return a; }));
  return D.ch.get(ch);
}
async function getItem(id) { if (!D.items.has(id)) await loadChapter(+id.split('.')[1]); return D.items.get(id); }
const getItems = ids => Promise.all(ids.map(getItem));
let V = 'max';
const CL = k => D.refs.checklists[k];
const qrhId = c => `qrh.${c.variant}.${c.ref}`;
const itemsFor = c => c.see || [];
const CY = () => D.refs.cycles.find(c => c.variant === V) || D.refs.cycles[0];
const uniqU = us => us.filter((u, i, a) => a.findIndex(x => x.id === u.id) === i);   // NN1 sits in every system
const COURSE = () => D.course.filter(c => c.variant === 'both');
// study filter: both types, or only the MAX or only the NG (Today, Learn, reviews)
let VF = 'both';
const vfOk = vs => VF === 'both' || !vs || vs.includes(VF);
const unitVs = u => u.kind === 'failure2' || u.kind === 'lesson2' ? ['max', 'ng'].filter(v => u[v]) : u.kind === 'topic' ? null : null;
const unitOk = u => {
  if (VF === 'both') return true;
  if (u.kind === 'failure2' || u.kind === 'lesson2') return !!u[VF];
  if (u.kind === 'topic') return (u.facts || []).some(id => vfOk(FACTS_V?.get(id)));
  return true;
};
let FACTS_V = null, FACTS_SYS = null;  // fact id -> variants, loaded with the facts
const vfSeg = () => `<div class="seg" role="group" aria-label="Study" style="max-width:220px;margin:0">${[['both', 'Both'], ['max', 'MAX'], ['ng', 'NG']].map(([v, t]) => `<button data-vf="${v}" aria-pressed="${v === VF}">${t}</button>`).join('')}</div>`;
// the aircraft a card belongs to, from its id; null = both
function cardV(id) {
  if (id.startsWith('fx:')) return FACTS_V?.get(id.slice(3)) || null;
  if (/\.max\.|:max(:|$)/.test(id)) return ['max'];
  if (/\.ng\.|:ng(:|$)/.test(id)) return ['ng'];
  const m = id.match(/^chk:([A-Z]+\d+)(n?):/); if (m) { const l = D.lessons.find(x => x.id === m[1] + m[2]); return l?.variants || null; }
  return null;
}
const ALLCY = () => D.refs.cycles;
async function withV(v, fn) { const s = V; V = v; try { return await fn(); } finally { V = s; } }
const varSeg = () => `<div class="seg" role="group" aria-label="Aircraft" style="max-width:160px;margin:0">${['max', 'ng'].map(v => `<button data-var="${v}" aria-pressed="${v === V}">${v.toUpperCase()}</button>`).join('')}</div>`;
const storyFor = id => D.stories.find(s => s.item === id && s.variant === V);  // MAX maps use MAX FCOM and MEL text, so they are not shown on the NG
const srcTag = s => `<span class="tag amb">${esc(s.manual)} ${esc(s.ref)}${s.variant ? ' · ' + s.variant.toUpperCase() : ''}</span>`;
const conds = it => ((it?.[V] || it?.max || it?.ng)?.quotes || []);
const lampColour = it => (it?.colours || []).find(c => ['red', 'amber', 'green', 'blue'].includes(c)) || 'amber';
const shortName = t => String(t).replace(/\s*\((?:red|amber|white|green|blue)\)/gi, '').replace(/\s+(Lights?|Alerts?|Indications?|Annunciations?)$/i, '').trim();
const lamp = (it, on = true) => `<div class="lamp ${lampColour(it)}${on ? ' on' : ''}">${esc(shortName(it.title).slice(0, 34))}</div>`;

// ---------- cards ----------
async function addCards(ids) {
  for (const id of ids) if (!(await db.cardStates.get(id))) await db.cardStates.put({ cardId: id, ...createEmptyCard(new Date()) });
}
// a right answer that took long, or a panel task done at the second try, is Hard: FSRS brings it back sooner
let LAST_MS = 0; const SLOW_MS = 20000;
async function grade(id, rating) {
  if (rating === Rating.Good && LAST_MS > SLOW_MS) rating = Rating.Hard;
  LAST_MS = 0;
  await addCards([id]);
  const st = await db.cardStates.get(id);
  const { card } = F.next(st, new Date(), rating);
  await db.cardStates.put({ cardId: id, ...card });
  await db.reviewLogs.add({ cardId: id, at: Date.now(), rating });
}
async function mastery(ids) {
  const st = (await db.cardStates.bulkGet(ids)).filter(Boolean);
  if (!st.length) return 'new';
  if (st.length === ids.length && st.every(s => s.state === 2 && s.stability >= 7)) return 'solid';
  return 'learning';
}
const failureCards = k => { const c = CL(k); return [`fg:${k}`, `cl:${k}`, ...(c.lines.some(x => x.immediate) ? [`ia:${k}`] : [])]; };
async function dueCards() {
  const all = await db.cardStates.where('due').belowOrEqual(new Date()).toArray();
  if (VF !== 'both') await factsData();
  const ok = all.filter(c => vfOk(cardV(c.cardId)));
  ok.sort((a, b) => (b.lapses - a.lapses) || ((b.state === 3) - (a.state === 3)) || (a.due - b.due));
  return ok.map(c => c.cardId);
}
async function streak() {
  const logs = await db.reviewLogs.toArray(); const lp = await db.lessonProgress.toArray();
  const days = new Set([...logs.map(l => l.at), ...lp.filter(x => x.completedAt).map(x => x.completedAt)].map(t => new Date(t).toDateString()));
  let n = 0; const d = new Date(); if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1);
  while (days.has(d.toDateString())) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
const doneSet = async () => new Set((await db.lessonProgress.toArray()).filter(x => x.completedAt).map(x => x.lessonId));
const markDone = id => db.lessonProgress.put({ lessonId: id, completedAt: Date.now() });

// ---------- navigation: full-screen pages that slide, one back button ----------
const stack = [];
function screen({ title = '', runner = false } = {}) {
  const prevFocus = document.activeElement;
  const el = document.createElement('div'); el.className = 'screen'; el.style.zIndex = 100 + stack.length;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', title || 'Study session');
  el.innerHTML = runner
    ? `<div class="shead"><button class="ibtn" data-back aria-label="Close">${ICON.x}</button><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i style="width:0%"></i></div></div><div class="sbody"></div><div class="foot"></div>`
    : `<div class="shead"><button class="ibtn" data-back aria-label="Back">${ICON.back}</button><h3>${esc(title)}</h3></div><div class="sbody"></div>`;
  document.body.append(el);
  const s = { el, body: $('.sbody', el), foot: $('.foot', el) };
  s.close = () => { const i = stack.indexOf(s); if (i < 0) return; stack.splice(i, 1); el.classList.add('out'); setTimeout(() => { el.remove(); if (prevFocus?.isConnected && prevFocus.focus) try { prevFocus.focus(); } catch {} }, 220); if (!stack.length) render(); };
  s.progress = p => { const b = $('.bar i', el); if (!b) return; const w = Math.round(Math.min(1, p) * 100) + '%'; if (G && !RM) G.to(b, { width: w, duration: T.screen, ease: 'power2.out' }); else b.style.width = w; };
  s.show = (html, foot = '', cls = '') => {
    s.body.innerHTML = `<div class="step wrap">${html}</div>`; if (s.foot) { s.foot.className = 'foot ' + cls; s.foot.innerHTML = `<div class="wrap">${foot}</div>`; } s.body.scrollTop = 0;
    anim(g => { const st = $('.step', s.body); g.from(st, { y: 16, opacity: 0, duration: T.screen, ease: 'power2.out' }); g.from(st.querySelectorAll(':scope > h1, :scope > .q, .celebrate .big'), { y: 12, opacity: 0, duration: T.screen, delay: .06, ease: 'power3.out' }); g.from(st.querySelectorAll('.opts .opt'), { y: 10, opacity: 0, duration: T.fb, stagger: .04, delay: .1 }); if (cls) g.from(s.foot.querySelector('.wrap'), { y: 18, opacity: 0, duration: T.fb }); });
  };
  $('[data-back]', el).onclick = () => history.back();
  el.addEventListener('click', e => {
    const i = e.target.closest('[data-item]'); if (i) openItem(i.dataset.item);
    const f = e.target.closest('[data-fail]'); if (f) openFailureRef(f.dataset.fail);
    const c3 = e.target.closest('[data-c3d-open]'); if (c3) openCockpit3D({ mode: c3.dataset.c3dMode || 'explore', zone: c3.dataset.c3dZone || null, diff: c3.dataset.c3dDiff || null, sys: c3.dataset.c3dSys || null, preset: c3.dataset.c3dPreset || (c3.dataset.c3dZone ? (V === 'ng' ? 'ng' : 'max') : 'compare') });
    const f3 = e.target.closest('[data-fuel3d]'); if (f3) openFuel3DSim(f3.dataset.fuel3d || null);
    const cv = e.target.closest('[data-c3d-vid]'); if (cv) openVideoById(cv.dataset.c3dVid);
  });
  stack.push(s); history.pushState({ fd: stack.length }, '');
  return s;
}
const closeS = S => { if (S.closing) return; S.closing = 1; history.back(); };
addEventListener('popstate', () => { if (handleOverlayPopstate()) return; stack[stack.length - 1]?.close(); });

// ---------- question and teach steps ----------
function ask(S, { label, q, html = '', options, correct, why = '', src, guess = false }, done) {
  options = options.map(o => typeof o === 'string' ? o : o?.text ?? String(o));
  S.show(`${guess ? '<div class="guess">Your best guess first. Being wrong now helps it stick.</div>' : ''}${label ? `<div class="k">${esc(label)}</div>` : ''}${q ? `<div class="q">${esc(q)}</div>` : ''}${html}<div class="opts">${options.map((o, i) => `<button class="opt" data-i="${i}">${esc(o)}</button>`).join('')}</div>`,
    `<button class="btn amb" data-go disabled>Check</button>`);
  let sel = null, answered = false; const t0 = Date.now();
  $$('.opt', S.body).forEach(b => b.onclick = () => { if (answered) return; $$('.opt', S.body).forEach(x => x.classList.remove('sel')); b.classList.add('sel'); sel = +b.dataset.i; $('[data-go]', S.foot).disabled = false; });
  $('[data-go]', S.foot).onclick = () => {
    if (answered) return; answered = true; const ok = sel === correct; LAST_MS = Date.now() - t0; recordFocusAnswer(ok);
    const okEl = $(`.opt[data-i="${correct}"]`, S.body); okEl.classList.add('ok'); const noEl = ok ? null : $(`.opt[data-i="${sel}"]`, S.body); if (noEl) noEl.classList.add('no');
    anim(g => { g.fromTo(okEl, { scale: 1 }, { scale: 1.025, duration: T.snap, yoyo: true, repeat: 1 }); });
    S.foot.className = 'foot ' + (ok ? 'ok' : 'no');
    S.foot.innerHTML = `<div class="wrap"><div class="fbh">${ok ? 'Correct' : guess ? 'Not this time' : 'Not quite'}</div>${!ok && !guess ? '<p>This one comes back at the end.</p>' : ''}${why ? `<p>${esc(why)}</p>` : ''}${src ? `<p>${srcTag(src)}</p>` : ''}<button class="btn ${ok ? 'grn' : 'red'}" data-go>Continue</button></div>`;
    anim(g => g.from(S.foot.querySelector('.wrap'), { y: 20, opacity: 0, duration: T.fb }));
    $('[data-go]', S.foot).onclick = () => done(ok);
  };
}
const askP = (S, o) => new Promise(r => ask(S, o, r));
function teach(S, html, btn = 'Got it') { return new Promise(r => { S.show(html, `<button class="btn amb" data-go>${btn}</button>`); $('[data-go]', S.foot).onclick = r; }); }
const srcBox = (label, quotes) => quotes.length ? `<details class="src"><summary>Source: ${esc(label)}</summary>${quotes.map(q => `<p>“${esc(q.text)}” ${srcTag(q.src)}</p>`).join('')}</details>` : '';
function lineHTML(x) {
  const n = `<span class="n">${x.step ?? ''}</span>`;
  if (x.t === 'divider') return `<div class="k" style="color:var(--amb);border-top:2px dashed #6a4a0c;padding-top:6px;margin:6px 0">End of immediate action items</div>`;
  if (x.t === 'end') return `<div class="muted" style="text-align:center;letter-spacing:.3em">■■■■</div>`;
  if (x.t === 'item') return `<div class="li${x.immediate ? ' ia' : ''}">${n}<span class="ctl"><b>${esc(x.control)}</b><span>${esc(tidy(x.action))}</span></span></div>`;
  if (x.t === 'goto') return `<div class="li">${n}<span class="then">►► ${esc(x.text)}</span></div>`;
  return `<div class="li${x.immediate ? ' ia' : ''}">${n}<span>${bul(x.text)}</span></div>`;
}
const lineText = x => x.t === 'item' ? `${x.control} … ${tidy(x.action)}` : x.t === 'goto' ? `►► ${x.text}` : x.text;
const isAct = x => ['item', 'text', 'goto'].includes(x.t);
// runs teach and question steps; a missed question repeats once at the end
async function runQueue(S, steps) {
  const q = steps.map(s => ({ ...s, tries: 0 })); let done = 0, total = q.length, firstRight = 0, asked = 0;
  while (q.length) {
    S.progress(done / total);
    const s = q.shift();
    if (s.teach) { await s.teach(); done++; continue; }
    const a = s.ask(); const ok = await askP(S, a);
    if (!a.guess && !s.tries) asked++;
    s.onAnswer?.(ok, s.tries);
    if (ok || a.guess) { if (ok && !a.guess && !s.tries) firstRight++; done++; }
    else if (s.tries < 1) { s.tries++; q.push(s); total++; } else done++;
  }
  return { firstRight, asked };
}

// ---------- live schematics: cause and effect, built only from quoted FCOM text ----------
const SCHEMS = {"press": {"title": "Pressurization control", "states": {"auto": {"btn": "Normal", "lamps": [["AUTO FAIL", "amber", 0], ["ALTN", "green", 0], ["MANUAL", "green", 0]], "act": ["c1", "ov", "cab"], "bad": [], "flows": ["f1", "fo"], "say": "One auto controller drives the outflow valve. The other waits as backup.", "q": {"text": "The AUTO system consists of two identical controllers, with one controller alternately sequenced as the primary operational controller for each new flight. The other automatic controller is immediately available as a backup.", "src": {"manual": "FCOM", "variant": "max", "ref": "2.40.4"}}}, "fail": {"btn": "Controller fails", "lamps": [["AUTO FAIL", "amber", 1], ["ALTN", "green", 1], ["MANUAL", "green", 0]], "act": ["c2", "ov", "cab"], "bad": ["c1"], "flows": ["f2", "fo"], "say": "The primary controller fails: AUTO FAIL lights and control moves to the backup on its own.", "q": {"text": "With illumination of the AUTO FAIL light, the pressure control automatically transfers to the other auto controller (ALTN mode).", "src": {"manual": "FCOM", "variant": "max", "ref": "2.40.6"}}}, "altn": {"btn": "Select ALTN", "lamps": [["AUTO FAIL", "amber", 0], ["ALTN", "green", 1], ["MANUAL", "green", 0]], "act": ["c2", "ov", "cab"], "bad": ["c1"], "flows": ["f2", "fo"], "say": "You select ALTN: AUTO FAIL goes out, ALTN stays on. One channel is left.", "q": {"text": "Moving the pressurization mode selector to the ALTN position extinguishes the AUTO FAIL light, however the ALTN light remains illuminated to indicate single channel operation.", "src": {"manual": "FCOM", "variant": "max", "ref": "2.40.6"}}}, "man": {"btn": "Select MAN", "lamps": [["AUTO FAIL", "amber", 0], ["ALTN", "green", 0], ["MANUAL", "green", 1]], "act": ["m", "ov", "cab"], "bad": [], "flows": ["fm", "fo"], "say": "MAN: you drive the valve yourself, through a separate DC motor on the DC standby system.", "q": {"text": "In MAN mode, a separate DC motor, powered by the DC standby system, drives the outflow valve at a faster rate than during AUTO or ALTN modes. In MAN mode, the outflow valve full range of motion takes up to 20 seconds.", "src": {"manual": "FCOM", "variant": "max", "ref": "2.40.7"}}}}, "boxes": {"c1": [6, 10, 130, 40, "Auto controller 1", ""], "c2": [6, 64, 130, 40, "Auto controller 2", ""], "m": [6, 118, 130, 40, "MAN: DC motor", "DC standby system"], "ov": [214, 64, 120, 40, "Outflow valve", ""], "cab": [214, 150, 120, 44, "Cabin pressure", ""]}, "paths": {"f1": "M136 30 C180 30 180 84 214 84", "f2": "M136 84 L214 84", "fm": "M136 138 C180 138 180 84 214 84", "fo": "M274 104 L274 150"}}, "fuel": {"title": "Fuel feed", "states": {"normal": {"btn": "Center tank has fuel", "lamps": [["L MAIN LOW PRESS", "amber", 0], ["CROSSFEED VALVE OPEN", "blue", 0], ["R MAIN LOW PRESS", "amber", 0]], "act": ["ct", "e1", "e2", "m1", "m2"], "bad": [], "flows": ["c1", "c2"], "say": "All pumps on, but the center pumps push harder, so center fuel goes to both engines first.", "q": {"text": "Center tank pumps produce higher pressure than main tank pumps.", "src": {"manual": "FCOM", "variant": "max", "ref": "12.20.2"}}}, "mains": {"btn": "Center tank empty", "lamps": [["L MAIN LOW PRESS", "amber", 0], ["CROSSFEED VALVE OPEN", "blue", 0], ["R MAIN LOW PRESS", "amber", 0]], "act": ["m1", "m2", "e1", "e2"], "bad": [], "flows": ["l1", "l2"], "say": "With the center tank near empty, each engine is fed from its own main tank.", "q": {"text": "The engines are normally then pressure fed from their respective main tanks.", "src": {"manual": "FCOM", "variant": "max", "ref": "12.20.1"}}}, "xfeed": {"btn": "Crossfeed open", "lamps": [["L MAIN LOW PRESS", "amber", 0], ["CROSSFEED VALVE OPEN", "blue", 1], ["R MAIN LOW PRESS", "amber", 1]], "act": ["m1", "e1", "e2", "xv"], "bad": ["m2"], "flows": ["l1", "x"], "say": "Main tank 1 pumps feed both engines through the open crossfeed valve. Keep it up and an imbalance builds.", "q": {"text": "Fuel pressure can be provided from a main tank with operating fuel pumps to both engines by opening the fuel crossfeed valve.", "src": {"manual": "FCOM", "variant": "max", "ref": "12.20.2"}}}, "suction": {"btn": "Main pumps low", "lamps": [["L MAIN LOW PRESS", "amber", 1], ["CROSSFEED VALVE OPEN", "blue", 0], ["R MAIN LOW PRESS", "amber", 1]], "act": ["e1", "e2"], "bad": ["m1", "m2"], "flows": ["s1", "s2"], "say": "Pump pressure low: each engine sucks fuel from its own main tank through a bypass line. At high altitude air in the line can cut fuel flow.", "q": {"text": "When main tank fuel pump pressure is low, each engine can draw fuel from its corresponding main tank through a suction feed line that bypasses the pumps.", "src": {"manual": "FCOM", "variant": "max", "ref": "12.20.2"}}}}, "boxes": {"m1": [6, 120, 96, 44, "Main tank 1", "2 AC pumps"], "ct": [122, 120, 96, 44, "Center tank", "2 AC pumps"], "m2": [238, 120, 96, 44, "Main tank 2", "2 AC pumps"], "e1": [6, 10, 96, 40, "Engine 1", ""], "e2": [238, 10, 96, 40, "Engine 2", ""], "xv": [136, 60, 68, 30, "Crossfeed", ""]}, "paths": {"c1": "M170 120 C170 80 54 90 54 50", "c2": "M170 120 C170 80 286 90 286 50", "l1": "M54 120 L54 50", "l2": "M286 120 L286 50", "x": "M54 75 L136 75 M204 75 L286 75 M286 75 L286 50", "s1": "M40 120 C30 90 30 70 40 50", "s2": "M300 120 C310 90 310 70 300 50"}}, "start": {"title": "Engine start", "states": {"grd": {"btn": "Start switch GRD", "lamps": [["START VALVE OPEN", "amber", 1], ["ENG VALVE CLOSED", "blue", 1]], "act": ["air", "sv", "st", "n2"], "bad": [], "flows": ["a", "b", "c"], "say": "GRD: battery power closes the engine bleed valve and opens the start valve. Bleed air turns the starter, which turns N2.", "q": {"text": "In the GRD position, the engine start switch uses battery power to close the engine bleed air valve and open the start valve to allow pressure to rotate the starter.", "src": {"manual": "FCOM", "variant": "max", "ref": "7.20.9"}}}, "idle": {"btn": "Start lever IDLE", "lamps": [["START VALVE OPEN", "amber", 1], ["ENG VALVE CLOSED", "blue", 0]], "act": ["air", "sv", "st", "n2", "fv", "ig"], "bad": [], "flows": ["a", "b", "c", "d", "e"], "say": "Start lever IDLE: after a short TCMA and EOS test, the spar and engine fuel valves open and the EEC supplies fuel and ignition.", "q": {"text": "Once the test is complete, the engine start sequence continues, the fuel valves on the wing spar and engine opens, and causes the EEC to supply fuel and ignition to the combustor where the fuel ignites.", "src": {"manual": "FCOM", "variant": "max", "ref": "7.20.9"}}}, "cutout": {"btn": "Starter cutout", "lamps": [["START VALVE OPEN", "amber", 0], ["ENG VALVE CLOSED", "blue", 0]], "act": ["n2", "fv", "ig"], "bad": [], "flows": ["d", "e"], "say": "About 63% N2: the start switch returns to OFF and the start valve closes. The engine runs on its own.", "q": {"text": "At starter cutout speed (approximately 63% N2), power is removed from the start switch holding solenoid.", "src": {"manual": "FCOM", "variant": "max", "ref": "7.20.9"}}}}, "boxes": {"air": [6, 10, 120, 44, "Bleed air", "APU, cart or other engine"], "sv": [6, 84, 120, 36, "Start valve", ""], "st": [6, 150, 120, 40, "Starter", ""], "n2": [150, 150, 90, 40, "N2 rotor", ""], "fv": [214, 10, 120, 44, "Spar and engine", "fuel valves"], "ig": [214, 84, 120, 36, "Fuel and ignition", ""]}, "paths": {"a": "M66 54 L66 84", "b": "M66 120 L66 150", "c": "M126 170 L150 170", "d": "M274 54 L274 84", "e": "M274 120 C274 150 250 170 240 170"}}, "bleed": {"title": "Bleed air", "states": {"normal": {"btn": "Normal", "lamps": [["BLEED 1", "amber", 0], ["DUAL BLEED", "amber", 0], ["BLEED 2", "amber", 0]], "act": ["e1", "e2", "v1", "v2"], "bad": [], "flows": ["a1", "a2"], "say": "Both engine bleeds ON, packs AUTO: the isolation valve stays closed and each side runs on its own engine.", "q": {"text": "With the isolation valve switch in AUTO, both engine BLEED air switches ON, and both air conditioning pack switches AUTO or HIGH, the isolation valve is closed.", "src": {"manual": "FCOM", "variant": "max", "ref": "2.20.2"}}}, "packoff": {"btn": "A pack or bleed OFF", "lamps": [["BLEED 1", "amber", 0], ["DUAL BLEED", "amber", 0], ["BLEED 2", "amber", 0]], "act": ["e1", "e2", "v1", "v2", "iso"], "bad": [], "flows": ["a1", "a2", "i"], "say": "Any engine bleed or pack switch OFF: the isolation valve opens and joins the two sides.", "q": {"text": "The isolation valve opens if either engine bleed air switch or air conditioning pack switch is positioned OFF.", "src": {"manual": "FCOM", "variant": "max", "ref": "2.20.2"}}}, "apu": {"btn": "APU bleed open", "lamps": [["BLEED 1", "amber", 0], ["DUAL BLEED", "amber", 1], ["BLEED 2", "amber", 0]], "act": ["apu", "e1", "v1", "iso"], "bad": [], "flows": ["p", "a1", "i"], "say": "APU bleed valve open with an engine bleed that could backpressure the APU: DUAL BLEED. Limit thrust to idle.", "q": {"text": "The DUAL BLEED light illuminates whenever the APU bleed air valve is open and the position of the engine BLEED air switches and isolation valve would permit possible backpressure of the APU.", "src": {"manual": "FCOM", "variant": "max", "ref": "2.20.3"}}}, "hot": {"btn": "Bleed overheat", "lamps": [["BLEED 1", "amber", 1], ["DUAL BLEED", "amber", 0], ["BLEED 2", "amber", 0]], "act": ["e2", "v2"], "bad": ["v1"], "flows": ["a2"], "say": "Bleed temperature or pressure past the limit: BLEED lights and that engine bleed valve closes on its own.", "q": {"text": "Bleed sensors illuminate the respective BLEED light when engine bleed air temperature or pressure exceeds a predetermined limit.", "src": {"manual": "FCOM", "variant": "max", "ref": "2.20.2"}}}}, "boxes": {"e1": [6, 10, 96, 40, "Engine 1", "4th / 10th stage"], "e2": [238, 10, 96, 40, "Engine 2", "4th / 10th stage"], "v1": [6, 84, 96, 36, "Bleed valve 1", ""], "v2": [238, 84, 96, 36, "Bleed valve 2", ""], "iso": [122, 150, 96, 40, "Isolation valve", ""], "apu": [122, 10, 96, 40, "APU", "bleed valve"]}, "paths": {"a1": "M54 50 L54 84 M54 120 L54 170 L122 170", "a2": "M286 50 L286 84 M286 120 L286 170 L218 170", "i": "M122 170 L218 170", "p": "M170 50 C170 100 120 120 100 170"}}, "start_ng": {"title": "Engine start", "states": {"grd": {"btn": "Start switch GRD", "lamps": [["START VALVE OPEN", "amber", 1], ["ENG VALVE CLOSED", "blue", 1]], "act": ["air", "sv", "st", "n2"], "bad": [], "flows": ["a", "b", "c"], "say": "GRD: battery power closes the engine bleed valve and opens the start valve. Bleed air turns the starter, which turns N2. START VALVE OPEN shows on the upper display.", "q": {"text": "In the GRD position, the engine start switch uses battery power to close the engine bleed air valve and open the start valve to allow pressure to rotate the starter.", "src": {"manual": "FCOM", "variant": "ng", "ref": "7.20.9"}}}, "idle": {"btn": "Start lever IDLE", "lamps": [["START VALVE OPEN", "amber", 1], ["ENG VALVE CLOSED", "blue", 0]], "act": ["air", "sv", "st", "n2", "fv", "ig"], "bad": [], "flows": ["a", "b", "c", "d", "e"], "say": "At 25% N2 or max motoring, start lever IDLE: the spar and engine fuel valves open and the EEC supplies fuel and ignition.", "q": {"text": "When the engine accelerates to the recommended value (25% N2 or max motoring), moving the engine start lever to the IDLE position opens the fuel valves on the wing spar and engine, and causes the EEC to supply fuel and ignition to the combustor where the fuel ignites.", "src": {"manual": "FCOM", "variant": "ng", "ref": "7.20.9"}}}, "cutout": {"btn": "Starter cutout", "lamps": [["START VALVE OPEN", "amber", 0], ["ENG VALVE CLOSED", "blue", 0]], "act": ["n2", "fv", "ig"], "bad": [], "flows": ["d", "e"], "say": "About 56% N2: the start switch returns to OFF, the bleed valve returns to its selected position and the start valve closes.", "q": {"text": "At starter cutout speed (approximately 56% N2), power is removed from the start switch holding solenoid.", "src": {"manual": "FCOM", "variant": "ng", "ref": "7.20.9"}}}}, "boxes": {"air": [6, 10, 120, 44, "Bleed air", "APU, cart or other engine"], "sv": [6, 84, 120, 36, "Start valve", ""], "st": [6, 150, 120, 40, "Starter", ""], "n2": [150, 150, 90, 40, "N2 rotor", ""], "fv": [214, 10, 120, 44, "Spar and engine", "fuel valves"], "ig": [214, 84, 120, 36, "Fuel and ignition", ""]}, "paths": {"a": "M66 54 L66 84", "b": "M66 120 L66 150", "c": "M126 170 L150 170", "d": "M274 54 L274 84", "e": "M274 120 C274 150 250 170 240 170"}}, "bleed_ng": {"title": "Bleed air", "states": {"normal": {"btn": "Normal", "lamps": [["BLEED TRIP OFF 1", "amber", 0], ["DUAL BLEED", "amber", 0], ["BLEED TRIP OFF 2", "amber", 0]], "act": ["e1", "e2", "v1", "v2"], "bad": [], "flows": ["a1", "a2"], "say": "Both engine bleeds ON, packs AUTO: the isolation valve stays closed and each side runs on its own engine.", "q": {"text": "With the isolation valve switch in AUTO, both engine BLEED air switches ON, and both air conditioning pack switches AUTO or HIGH, the isolation valve is closed.", "src": {"manual": "FCOM", "variant": "ng", "ref": "2.20.2"}}}, "packoff": {"btn": "A pack or bleed OFF", "lamps": [["BLEED TRIP OFF 1", "amber", 0], ["DUAL BLEED", "amber", 0], ["BLEED TRIP OFF 2", "amber", 0]], "act": ["e1", "e2", "v1", "v2", "iso"], "bad": [], "flows": ["a1", "a2", "i"], "say": "Any engine bleed or pack switch OFF: the isolation valve opens and joins the two sides.", "q": {"text": "The isolation valve opens if either engine BLEED air switch or air conditioning pack switch is positioned OFF.", "src": {"manual": "FCOM", "variant": "ng", "ref": "2.20.2"}}}, "apu": {"btn": "APU bleed open", "lamps": [["BLEED TRIP OFF 1", "amber", 0], ["DUAL BLEED", "amber", 1], ["BLEED TRIP OFF 2", "amber", 0]], "act": ["apu", "e1", "v1", "iso"], "bad": [], "flows": ["p", "a1", "i"], "say": "APU bleed valve open with an engine bleed that could backpressure the APU: DUAL BLEED. Limit thrust to idle.", "q": {"text": "The DUAL BLEED light illuminates whenever the APU bleed air valve is open and the position of the engine BLEED air switches and isolation valve would permit possible backpressure of the APU.", "src": {"manual": "FCOM", "variant": "ng", "ref": "2.20.2"}}}, "hot": {"btn": "Bleed overheat", "lamps": [["BLEED TRIP OFF 1", "amber", 1], ["DUAL BLEED", "amber", 0], ["BLEED TRIP OFF 2", "amber", 0]], "act": ["e2", "v2"], "bad": ["v1"], "flows": ["a2"], "say": "Bleed temperature or pressure past the limit: BLEED TRIP OFF lights and that engine bleed valve closes on its own.", "q": {"text": "Bleed trip sensors illuminate the respective BLEED TRIP OFF light when engine bleed air temperature or pressure exceeds a predetermined limit.", "src": {"manual": "FCOM", "variant": "ng", "ref": "2.20.1"}}}}, "boxes": {"e1": [6, 10, 96, 40, "Engine 1", "5th / 9th stage"], "e2": [238, 10, 96, 40, "Engine 2", "5th / 9th stage"], "v1": [6, 84, 96, 36, "Bleed valve 1", ""], "v2": [238, 84, 96, 36, "Bleed valve 2", ""], "iso": [122, 150, 96, 40, "Isolation valve", ""], "apu": [122, 10, 96, 40, "APU", "bleed valve"]}, "paths": {"a1": "M54 50 L54 84 M54 120 L54 170 L122 170", "a2": "M286 50 L286 84 M286 120 L286 170 L218 170", "i": "M122 170 L218 170", "p": "M170 50 C170 100 120 120 100 170"}}};
// controls you operate; each position maps to a state whose words are quoted from the FCOM
const CTL = {
  press: { init: { mode: 'AUTO', fail: 0 }, controls: [{ k: 'mode', label: 'Pressurization mode selector', pos: ['AUTO', 'ALTN', 'MAN'], kind: 'rotary' }], inject: [{ k: 'fail', on: 'Fail the primary controller', off: 'Restore the controller' }],
    resolve: (c, sc, v) => c.mode === 'MAN' ? ['man', c.fail ? { bad: ['c1'] } : null] : c.mode === 'ALTN' ? (c.fail ? ['altn'] : ['altn', { bad: [], lamps: [['AUTO FAIL', 'amber', 0], ['ALTN', 'green', 1], ['MANUAL', 'green', 0]], say: 'ALTN selected: the other auto controller runs the outflow valve.', q: ALTN_Q(v) }]) : c.fail ? ['fail'] : ['auto'],
    walk: [{ mode: 'AUTO', fail: 0 }, { mode: 'AUTO', fail: 1 }, { mode: 'ALTN', fail: 1 }, { mode: 'MAN', fail: 1 }] },
  start: { init: { sw: 'OFF', lever: 'CUTOFF', n2: 0 }, controls: [{ k: 'sw', label: 'Engine start switch', pos: ['OFF', 'GRD'], kind: 'toggle' }, { k: 'lever', label: 'Engine start lever', pos: ['CUTOFF', 'IDLE'], kind: 'toggle' }],
    resolve: c => c.sw === 'GRD' ? [c.lever === 'IDLE' ? 'idle' : 'grd'] : c.lever === 'IDLE' && c.n2 >= 50 ? ['cutout'] : ['grd', { act: [], bad: [], flows: [], lamps: [['START VALVE OPEN', 'amber', 0], ['ENG VALVE CLOSED', 'blue', 0]], say: 'Start switch OFF, start lever CUTOFF. Turn the start switch to GRD.', q: null }],
    walk: [{ sw: 'OFF', lever: 'CUTOFF', n2: 0 }, { sw: 'GRD', lever: 'CUTOFF', n2: 0 }, { sw: 'GRD', lever: 'IDLE', n2: 25 }] },
  bleed: { init: { pack: 'AUTO' }, controls: [{ k: 'pack', label: 'L PACK switch', pos: ['AUTO', 'OFF'], kind: 'toggle' }], situations: ['apu', 'hot'],
    resolve: c => [c.pack === 'OFF' ? 'packoff' : 'normal'], walk: [{ pack: 'AUTO' }, { pack: 'OFF' }, { sit: 'apu' }, { sit: 'hot' }] },
  fuel: { init: { sit: 'normal' }, situations: ['normal', 'mains', 'xfeed', 'suction'], walk: [{ sit: 'normal' }, { sit: 'mains' }, { sit: 'xfeed' }, { sit: 'suction' }] }
};
const ALTN_Q = v => D.items.get('item.2.alternate-altn-light')?.[v]?.quotes?.[0] || null;
const cutN2 = v => v === 'ng' ? 56 : 63;   // starter cutout, FCOM 7.20 (MAX about 63%, NG about 56%)
function schemFor(id, v, c) {
  const sc = SCHEMS[v === 'ng' && SCHEMS[id + '_ng'] ? id + '_ng' : id]; const cf = CTL[id] || {};
  let key, ov = null;
  if (c.sit || !cf.resolve) key = c.sit || Object.keys(sc.states)[0]; else [key, ov] = cf.resolve(c, sc, v);
  return { sc, key, s: { ...sc.states[key], ...(ov || {}) } };
}
function ctlWidget(w, c) {
  const i = Math.max(0, w.pos.indexOf(c[w.k]));
  if (w.kind === 'rotary') return `<div class="ctl rot" data-c="${w.k}"><div class="dial" style="transform:rotate(${(i - 1) * 50}deg)"><i></i></div><div class="rlabs">${w.pos.map((p, k) => `<button data-set="${w.k}:${p}" aria-pressed="${k === i}">${p}</button>`).join('')}</div><div class="cap">${esc(w.label)}</div></div>`;
  return `<div class="ctl tog" data-c="${w.k}"><button class="lab" data-set="${w.k}:${w.pos[1]}" aria-pressed="${i === 1}">${w.pos[1]}</button><div class="trk"><div class="knob" style="transform:translateY(${i === 1 ? 0 : 34}px)"></div></div><button class="lab" data-set="${w.k}:${w.pos[0]}" aria-pressed="${i === 0}">${w.pos[0]}</button><div class="cap">${esc(w.label)}</div></div>`;
}
function schematic(id, state, v = V, ctl = null) {
  const cf = CTL[id] || {}; const c = ctl || { ...(cf.init || {}), ...(state ? { sit: state } : {}) };
  const sc0 = SCHEMS[v === 'ng' && SCHEMS[id + '_ng'] ? id + '_ng' : id]; if (!sc0) return '';
  const { sc, s } = schemFor(id, v, c);
  const box = (k, b) => `<rect class="box ${s.bad.includes(k) ? 'bad' : s.act.includes(k) ? 'act' : ''}" data-k="${k}" x="${b[0]}" y="${b[1]}" width="${b[2]}" height="${b[3]}" rx="10"/><text x="${b[0] + b[2] / 2}" y="${b[1] + b[3] / 2 + (b[5] ? -2 : 4)}" text-anchor="middle">${esc(b[4])}</text>${b[5] ? `<text class="sub" x="${b[0] + b[2] / 2}" y="${b[1] + b[3] / 2 + 12}" text-anchor="middle">${esc(b[5])}</text>` : ''}`;
  const sits = cf.situations || [];
  return `<div class="schem" data-schem="${id}" data-v="${v}" data-ctl='${esc(JSON.stringify(c))}'>
  ${p3HTML(id, v)}${p3HideLamps(id, v, sc) ? '' : `<div class="annun" style="margin:0 0 8px">${s.lamps.map(l => `<div class="lamp ${l[1]}${l[2] ? ' on' : ''}" data-l="${esc(l[0])}" style="min-width:84px">${esc(l[0])}</div>`).join('')}</div>`}
  <svg viewBox="0 0 340 200" role="img" aria-label="${esc(sc.title)}">${Object.entries(sc.paths).map(([k, d]) => `<path class="flow ${s.flows.includes(k) ? 'act' : ''}" data-k="${k}" d="${d}"/>`).join('')}${Object.entries(sc.boxes).map(([k, b]) => box(k, b)).join('')}</svg>
  ${id === 'start' ? `<div class="n2g"><span class="muted">N2</span> <b data-n2>${Math.round(c.n2 || 0)}</b>% <span class="muted" style="font-size:12px">(moving gauge is an illustration; 25% and ${cutN2(v)}% are the FCOM values)</span></div>` : ''}
  <p class="say">${esc(s.say)}</p><p class="hint" data-hint></p>
  ${!p3On(id, v) && ((cf.controls || []).length || (cf.inject || []).length) ? `<div class="ctls">${(cf.controls || []).map(w => ctlWidget(w, c)).join('')}${(cf.inject || []).map(x => `<button class="chip inj" data-inj="${x.k}">${esc(c[x.k] ? x.off : x.on)}</button>`).join('')}</div>` : ''}
  ${sits.length ? `<div class="k" style="margin-top:6px">${cf.controls ? 'Or a situation' : 'Situation'}</div><div class="pills" style="margin:6px 0">${sits.map(k => `<button class="chip" data-sit="${k}" aria-pressed="${c.sit === k}" style="${c.sit === k ? 'border-color:var(--ink);color:var(--ink);box-shadow:inset 0 0 0 1px var(--ink)' : ''}">${esc(sc.states[k].btn)}</button>`).join('')}</div>` : ''}
  <button class="chip walk" data-walk>▶ Walk me through</button>
  ${s.q ? srcBox(`${s.q.src.manual} ${s.q.src.ref} · ${s.q.src.variant.toUpperCase()}`, [s.q]) : ''}</div>`;
}
const ctlOf = el => JSON.parse(el.dataset.ctl);
function schemGo(el, c, opts = {}) {
  const id = el.dataset.schem, v = el.dataset.v; const old = schemFor(id, v, ctlOf(el)).s;
  const t = document.createElement('div'); t.innerHTML = schematic(id, null, v, c); const nu = t.firstElementChild;
  const prevC = ctlOf(el); const oldPw = el.querySelector('.p3wrap'); el.replaceWith(nu);
  const npw = nu.querySelector('.p3wrap'); if (oldPw && npw) npw.replaceWith(oldPw);
  initSchem(nu, opts.walking); p3Sync(nu, c, prevC, opts.walking);
  const now = schemFor(id, v, c).s;
  anim(g => {
    now.flows.filter(k => !old.flows.includes(k)).forEach(k => { const pth = nu.querySelector(`path[data-k="${k}"]`); if (!pth) return; const cl = pth.cloneNode(); cl.setAttribute('class', 'flowpulse'); pth.after(cl); g.fromTo(cl, { drawSVG: '0%' }, { drawSVG: '100%', duration: T.cam, ease: 'power1.inOut', onComplete: () => g.to(cl, { opacity: 0, duration: T.screen, onComplete: () => cl.remove() }) }); });
    now.lamps.forEach(l => { const was = old.lamps.find(x => x[0] === l[0]); if (l[2] && !(was && was[2])) { const el2 = nu.querySelector(`.lamp[data-l="${CSS.escape(l[0])}"]`); if (el2) g.fromTo(el2, { scale: .9, opacity: .3 }, { scale: 1, opacity: 1, duration: T.fb, ease: 'back.out(3)' }); } });
    [...now.act, ...now.bad].filter(k => !old.act.includes(k) && !old.bad.includes(k)).forEach(k => { const r = nu.querySelector(`rect[data-k="${k}"]`); if (r) g.from(r, { opacity: .2, duration: T.screen }); });
    g.from(nu.querySelector('.say'), { opacity: 0, y: 6, duration: T.screen });
  });
  // engine start: N2 rises, then the start switch returns to OFF at cutout
  if (id === 'start') {
    const n2el = () => nu.querySelector('[data-n2]'); const tween = (to, dur, then) => { const o = { n: c.n2 || 0 }; if (!G || RM) { c.n2 = to; nu.dataset.ctl = JSON.stringify(c); if (n2el()) n2el().textContent = to; then && then(); return; } G.to(o, { n: to, duration: dur, ease: 'power1.inOut', onUpdate: () => { c.n2 = o.n; nu.dataset.ctl = JSON.stringify(c); if (n2el()) n2el().textContent = Math.round(o.n); }, onComplete: then }); };
    if (c.sw === 'GRD' && c.lever === 'CUTOFF' && (c.n2 || 0) < 25) tween(25, 1.6, () => hint(nu, 'N2 at 25%: you can move the start lever to IDLE.'));
    if (c.sw === 'GRD' && c.lever === 'IDLE') tween(cutN2(v), 2.4, () => { if (!nu.isConnected) return; const c2 = { ...c, sw: 'OFF', n2: cutN2(v) }; const nx = nu._next; const btxt = nu.querySelector('[data-walk]')?.textContent; const n3 = schemGo(nu, c2, opts); if (nx) { n3._next = nx; const b = n3.querySelector('[data-walk]'); if (b) { b.dataset.walk = 'next'; b.textContent = btxt; } } });
  }
  return nu;
}
const hint = (el, t) => { p3HintMark(el, t); const h = el.querySelector('[data-hint]'); if (h) { h.textContent = t; anim(g => g.fromTo(h, { opacity: 0 }, { opacity: 1, duration: T.screen })); } };
function setCtl(el, k, val) {
  const id = el.dataset.schem; const c = { ...ctlOf(el) }; delete c.sit;
  if (id === 'start') {
    if (k === 'lever' && val === 'IDLE' && (c.sw !== 'GRD' || (c.n2 || 0) < 25)) return hint(el, c.sw !== 'GRD' ? 'Turn the start switch to GRD first.' : 'Wait for 25% N2 or max motoring.');
    if (k === 'sw' && val === 'OFF' && c.lever === 'IDLE' && (c.n2 || 0) < cutN2(el.dataset.v)) return hint(el, 'The start switch returns to OFF by itself at starter cutout.');
    if (k === 'sw' && val === 'GRD' && c.lever === 'IDLE') return hint(el, 'Move the start lever to CUTOFF first.');
    if (k === 'lever' && val === 'CUTOFF') c.n2 = c.sw === 'GRD' ? Math.min(c.n2 || 0, 25) : 0;
    if (k === 'sw' && val === 'OFF') c.n2 = 0;
  }
  c[k] = val; return schemGo(el, c);
}
function initSchem(el, walking = false) {
  if (el.dataset.init) return; el.dataset.init = 1;
  const pw = el.querySelector('.p3wrap'); if (pw && !pw._p) p3Mount(pw);
  el.addEventListener('click', e => {
    const t = e.target.closest('[data-set],[data-inj],[data-sit],[data-walk]'); if (!t) return; e.stopPropagation();
    if (t.dataset.walk === 'next') return el._next && el._next(el);
    if (t.dataset.walk !== undefined) return walkSchem(el);
    if (t.dataset.set) { const [k, val] = t.dataset.set.split(':'); return setCtl(el, k, val); }
    if (t.dataset.inj) { const c = { ...ctlOf(el) }; delete c.sit; c[t.dataset.inj] = c[t.dataset.inj] ? 0 : 1; return schemGo(el, c); }
    if (t.dataset.sit) { const c = { ...(CTL[el.dataset.schem]?.init || {}), ...ctlOf(el), sit: t.dataset.sit }; return schemGo(el, c); }
  });
  if (!DRAG || !G) return;
  const cf = CTL[el.dataset.schem] || {};
  $$('.ctl.tog', el).forEach(w => { const def = cf.controls.find(x => x.k === w.dataset.c); const knob = $('.knob', w);
    G.set(knob, { y: ctlOf(el)[def.k] === def.pos[1] ? 0 : 34, clearProps: 'transform' }); G.set(knob, { y: ctlOf(el)[def.k] === def.pos[1] ? 0 : 34 });
    DRAG.create(knob, { type: 'y', bounds: { minY: 0, maxY: 34 }, onRelease() { const val = this.y < 17 ? def.pos[1] : def.pos[0]; if (val === ctlOf(el)[def.k]) G.to(knob, { y: val === def.pos[1] ? 0 : 34, duration: T.detent }); else if (!setCtl(el, def.k, val)) G.to(knob, { y: ctlOf(el)[def.k] === def.pos[1] ? 0 : 34, duration: T.fb }); } }); });
  $$('.ctl.rot', el).forEach(w => { const def = cf.controls.find(x => x.k === w.dataset.c); const dial = $('.dial', w); const i0 = def.pos.indexOf(ctlOf(el)[def.k]);
    G.set(dial, { rotation: (i0 - 1) * 50 });
    DRAG.create(dial, { type: 'rotation', bounds: { minRotation: -50, maxRotation: 50 }, onRelease() { const i = Math.round(this.rotation / 50) + 1; G.to(dial, { rotation: (i - 1) * 50, duration: T.detent }); if (def.pos[i] !== ctlOf(el)[def.k]) setCtl(el, def.k, def.pos[i]); } }); });
}
function walkSchem(el) {
  const id = el.dataset.schem; const steps = CTL[id]?.walk || []; let i = 0;
  const stepTo = from => {
    if (!from.isConnected) return; if (i >= steps.length) i = 0;
    const c = { ...(CTL[id].init || {}), ...steps[i] }; if (!steps[i].sit) delete c.sit;
    const cur = schemGo(from, c, { walking: true }); i++;
    cur._next = stepTo;
    const btn = cur.querySelector('[data-walk]'); if (btn) { btn.dataset.walk = 'next'; btn.textContent = i < steps.length ? `▶ Next stage (${i} of ${steps.length})` : '↺ Walk me through again'; }
  };
  stepTo(el);
}
new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) (n.matches?.('.schem') ? [n] : [...n.querySelectorAll?.('.schem') || []]).forEach(x => initSchem(x)); }).observe(document.body, { childList: true, subtree: true });

// ---------- 3D panels: aircraft panel artwork, switches and knobs that move, lights from FCOM logic (systems.js) ----------
// each panel has MAX artwork (from the vector MAX poster) and NG artwork; the MAX bleed panel has its own logic (BLEED light, no RAM DOOR)
const P3_MAX_ART = new Set(['fuel', 'press', 'start', 'bleed', 'fire']);
const p3On = (id, v) => ['fuel', 'press', 'start', 'bleed', 'fire', 'probe'].includes(id);
// the fire panel uses the MAX drawing for both types (its switches move); the others use each type's own artwork
const p3Art = (id, v) => id === 'fire' ? 'fire_max' : id === 'probe' ? 'probe_max' : v === 'max' && P3_MAX_ART.has(id) ? id + '_max' : id;
const p3Note = (id, v) => id === 'fire' && v === 'ng' ? '<p class="p3note">Panel artwork is from the 737 MAX. The NG fire panel has the same switches and lights.</p>' : id === 'probe' ? `<p class="p3note">${v === 'ng' ? 'Panel artwork is from the 737 MAX. The NG FCOM shows the same probe heat panel. ' : ''}The TAT TEST switch is not on all airplanes (FCOM 3.10.3).</p>` : '';
const p3Sys = (SYSTEMS, id, v) => (v === 'max' && SYSTEMS[id + '_max']) || SYSTEMS[id];
const P3_LEGENDS = { press: ['AUTO FAIL', 'ALTN', 'MANUAL', 'OFF SCHED DESCENT'], fuel: ['ENG VALVE CLOSED', 'SPAR VALVE CLOSED', 'FILTER BYPASS', 'VALVE OPEN', 'LOW PRESSURE'], bleed: ['DUAL BLEED', 'RAM DOOR FULL OPEN', 'PACK', 'WING-BODY OVERHEAT', 'BLEED TRIP OFF'], start: [] };
const p3HideLamps = (id, v, sc) => p3On(id, v) && Object.values(sc.states).every(st => st.lamps.every(l => P3_LEGENDS[id].includes(l[0])));
const p3HTML = (id, v) => p3On(id, v) ? `<div class="p3wrap" data-p3="${id}" data-p3v="${v}"><div class="p3"><div class="p3load">LOADING PANEL</div></div><div class="p3msg" aria-live="polite"></div><div class="p3c"></div>${p3Note(id, v)}</div>` : '';
let P3LIB = null;
const p3Lib = () => P3LIB || (P3LIB = Promise.all([import('./panel3d.js'), import('./systems.js'), fetch('assets/panels/panels.json').then(r => r.json())]));
// normal configuration for each panel when a lesson opens it
const P3_INIT = { fuel: { toggles: { ctrL: 'down', ctrR: 'down', m1a: 'down', m1f: 'down', m2f: 'down', m2a: 'down' } },
  bleed: { toggles: { recirc: 'down', lpack: 'mid', rpack: 'mid', iso: 'mid', bleed1: 'down', bleed2: 'down', apu: 'up' } }, press: {}, start: {} };
const P3_COND = { fuel: { lever1: 'IDLE', lever2: 'IDLE' }, bleed: { phase: 'cruise' } };
const P3_NAMES = { pha: 'PROBE HEAT A switch', phb: 'PROBE HEAT B switch', tat: 'TAT TEST switch', fire1: 'Engine 1 fire switch', fire2: 'Engine 2 fire switch', fireapu: 'APU fire switch', det1: 'OVHT DET (engine 1)', det2: 'OVHT DET (engine 2)', test: 'Fire TEST switch', ext: 'EXT TEST switch', recircL: 'L RECIRC FAN', recircR: 'R RECIRC FAN', ctrL: 'CTR L pump', ctrR: 'CTR R pump', m1a: 'No. 1 AFT pump', m1f: 'No. 1 FWD pump', m2f: 'No. 2 FWD pump', m2a: 'No. 2 AFT pump', xfeed: 'Crossfeed selector', lpack: 'L PACK', rpack: 'R PACK', iso: 'Isolation valve', bleed1: 'Engine 1 BLEED', bleed2: 'Engine 2 BLEED', apu: 'APU BLEED', gasper: 'Gasper fan', recirc: 'Recirc fan', reset: 'TRIP RESET', ovht: 'OVHT TEST', mode: 'Pressurization mode selector', valve: 'Outflow valve switch', start1: 'Engine 1 start switch', start2: 'Engine 2 start switch', ign: 'Ignition select' };
const P3_LIGHTS = { capt: 'CAPT PITOT', lelev: 'L ELEV PITOT', lalpha: 'L ALPHA VANE', temp: 'TEMP PROBE', fo: 'F/O PITOT', relev: 'R ELEV PITOT', ralpha: 'R ALPHA VANE', aux: 'AUX PITOT', ovht1: 'ENG 1 OVERHEAT', ovht2: 'ENG 2 OVERHEAT', wheel: 'WHEEL WELL', fault: 'FAULT', apudet: 'APU DET INOP', apubot: 'APU BOTTLE DISCHARGED', bot1: 'L BOTTLE DISCHARGED', bot2: 'R BOTTLE DISCHARGED', extL: 'EXT TEST L', extR: 'EXT TEST R', extA: 'EXT TEST APU', eng1: 'ENG VALVE CLOSED (1)', eng2: 'ENG VALVE CLOSED (2)', spar1: 'SPAR VALVE CLOSED (1)', spar2: 'SPAR VALVE CLOSED (2)', xvalve: 'Crossfeed VALVE OPEN', fb1: 'FILTER BYPASS (1)', fb2: 'FILTER BYPASS (2)', ctrl: 'CTR L LOW PRESSURE', ctrr: 'CTR R LOW PRESSURE', m1a: 'No. 1 AFT LOW PRESSURE', m1f: 'No. 1 FWD LOW PRESSURE', m2f: 'No. 2 FWD LOW PRESSURE', m2a: 'No. 2 AFT LOW PRESSURE', dual: 'DUAL BLEED', ram1: 'RAM DOOR FULL OPEN (L)', ram2: 'RAM DOOR FULL OPEN (R)', pack1: 'PACK (L)', pack2: 'PACK (R)', wbo1: 'WING-BODY OVERHEAT (L)', wbo2: 'WING-BODY OVERHEAT (R)', bleed1: 'BLEED TRIP OFF (1)', bleed2: 'BLEED TRIP OFF (2)', autofail: 'AUTO FAIL', offsched: 'OFF SCHED DESCENT', altn: 'ALTN', manual: 'MANUAL' };
function p3FromCtl(id, c, cur = {}) {
  if (id === 'press') return { knobs: { mode: c.mode || 'AUTO' } };
  if (id === 'start') { const k = cur.knobs?.start1; return { knobs: { start1: c.sw === 'GRD' ? 'GRD' : k === 'GRD' || !k ? 'OFF' : k } }; }
  if (id === 'bleed') { const t = cur.toggles?.lpack; return c.pack === 'OFF' ? { toggles: { lpack: 'up' } } : { toggles: { lpack: t === 'down' ? 'down' : 'mid' } }; }
  if (id === 'fuel' && c.sit) return { knobs: { xfeed: c.sit === 'xfeed' ? 'OPEN' : 'CLOSED' } };
  return {};
}
function p3CondFromCtl(id, c, cur = {}) {
  if (id === 'press') return { ctl: c.fail ? (cur.ctl === 'two' ? 'two' : 'one') : 'ok' };
  if (id === 'start') return { lever1: c.lever || 'CUTOFF' };
  return {};
}
const p3Say = (pw, t) => { const m = pw.querySelector('.p3msg'); if (m) m.textContent = t; };
async function p3Mount(pw) {
  pw._p = 'loading';
  let lib; try { lib = await p3Lib(); } catch (e) { pw.querySelector('.p3').innerHTML = '<div class="p3load">PANEL NOT AVAILABLE OFFLINE YET</div>'; pw._p = null; P3LIB = null; return; }
  const [{ mountPanel3D }, { SYSTEMS, condDefaults, condsHTML }, spec] = lib;
  if (!pw.isConnected) { pw._p = null; return; }
  const id = pw.dataset.p3, pv = pw.dataset.p3v || V, sys = p3Sys(SYSTEMS, id, pv), sch = pw.closest('.schem'); const c0 = sch ? ctlOf(sch) : {};
  const conds = { ...condDefaults(sys), ...(P3_COND[id] || {}) }; Object.assign(conds, p3CondFromCtl(id, c0, conds));
  const init = JSON.parse(JSON.stringify(P3_INIT[id] || {})); const fc = p3FromCtl(id, c0, init);
  for (const g of ['toggles', 'knobs']) if (fc[g]) init[g] = { ...(init[g] || {}), ...fc[g] };
  const box = pw.querySelector('.p3'); box.innerHTML = '';
  const p = mountPanel3D(box, spec, p3Art(id, pv), { base: 'assets/panels/', system: sys, conds, state: init, onChange: e => p3Change(pw, e) });
  pw._p = p; pw._c = conds;
  const cc = pw.querySelector('.p3c'); cc.innerHTML = sys.conds.length ? `<div class="k" style="margin:10px 0 0">Conditions</div>${condsHTML(p3Art(id, pv), sys, conds)}` : '';
  cc.addEventListener('change', e => { const i = e.target.closest('[data-c]'); if (i) p3Cond(pw, i.dataset.c, i.type === 'checkbox' ? i.checked : i.value, i); });
  p3Guide(pw, c0);
}
// fire switch messages, in the FCOM's words where it has them (FCOM 8.10, 8.20)
function p3HandleMsg(e) {
  const n = P3_NAMES[e.id] || e.id, eng = e.id !== 'fireapu';
  if (e.locked) return `${n}: locked. In – normal position, mechanically locked if no fire signal. ${eng ? 'It unlocks when the switch or the ENG OVERHEAT light comes on, or with the lock override.' : 'It unlocks when the switch comes on, or with the lock override.'}`;
  if (e.discharged) return `${n}: ${e.id === 'fireapu' ? 'APU' : e.discharged} BOTTLE DISCHARGED light on.`;
  if (e.pos === 'up') return eng ? `${n}: up. Arms one discharge squib on each engine fire extinguisher, closes fuel, hydraulic shutoff and engine bleed air valves. Turn it left or right to discharge a bottle.` : `${n}: up. Arms the APU bottle squib, closes the fuel shutoff valve, APU bleed air valve and APU inlet door. Turn it to discharge.`;
  if (e.pos === 'L' || e.pos === 'R') return eng ? `${n}: turned ${e.pos === 'L' ? 'left' : 'right'}. Discharges the ${e.pos} bottle into the engine.` : `${n}: turned. Discharges the APU fire bottle.`;
  if (e.pos === 'in') return `${n}: in.`;
  return n;
}
function p3Change(pw, e) {
  const p = pw._p, id = pw.dataset.p3, sch = pw.closest('.schem');
  if (e.kind === 'light') { p3Say(pw, e.system ? `${P3_LIGHTS[e.id] || e.id}: this light follows the system. Change a switch or a condition.` : ''); return; }
  if (e.kind === 'handle') { p3Say(pw, p3HandleMsg(e)); return; }
  p3Say(pw, `${e.kind === 'button' ? e.label : `${P3_NAMES[e.id] || e.id}: ${e.label}`}${e.held ? ' (held)' : e.released ? ' (released)' : ''}`);
  if (id === 'probe' && p && p !== 'loading' && p.state.toggles.pha !== p.state.toggles.phb && p.condsNow().eng !== 'run') p3Say(pw, 'Engines shut down, one switch ON and one AUTO: the FCOM and AFM do not say which probes each system heats. The lights keep their last state.');
  if (!sch || !p || p === 'loading') return;
  const c = ctlOf(sch);
  if (id === 'press' && e.kind === 'knob' && e.id === 'mode' && c.mode !== e.pos) setCtl(sch, 'mode', e.pos);
  if (id === 'start' && e.kind === 'knob' && e.id === 'start1') {
    const want = e.pos === 'GRD' ? 'GRD' : 'OFF';
    if (want !== c.sw && !setCtl(sch, 'sw', want)) p.set({ knobs: { start1: c.sw === 'GRD' ? 'GRD' : 'OFF' } });
  }
  if (id === 'bleed' && e.kind === 'toggle' && e.id === 'lpack') { const want = e.pos === 'up' ? 'OFF' : 'AUTO'; if (want !== c.pack) setCtl(sch, 'pack', want); }
}
function p3Cond(pw, k, val, inp) {
  const p = pw._p, id = pw.dataset.p3, sch = pw.closest('.schem'); if (!p || p === 'loading') return;
  if (sch && id === 'start' && k === 'lever1') { if (!setCtl(sch, 'lever', val)) { inp.value = pw._c.lever1; return; } }
  if (sch && id === 'press' && k === 'ctl') { const c = ctlOf(sch); const f = val === 'ok' ? 0 : 1; if (f !== (c.fail || 0)) { pw._c.ctl = val; p.setConds({ ctl: val }); const c2 = { ...c, fail: f }; delete c2.sit; schemGo(sch, c2); return; } }
  pw._c[k] = val; p.setConds({ [k]: val });
}
// the part each schematic control moves; '@' is a condition in the conditions box
const P3_PART = { start: { sw: 'start1', lever: '@lever1' }, press: { mode: 'mode', fail: '@ctl' }, bleed: { pack: 'lpack' }, fuel: { sit: 'xfeed' } };
function p3Mark(pw, part) {
  const p = pw._p; if (!p || p === 'loading') return;
  pw.querySelectorAll('.p3c .next').forEach(x => x.classList.remove('next'));
  if (part && part[0] === '@') { p.mark(null); pw.querySelector(`.p3c [data-c="${part.slice(1)}"]`)?.closest('label')?.classList.add('next'); }
  else p.mark(part || null);
}
// magenta marker on the next thing to do (start sequence)
function p3Guide(pw, c) {
  const id = pw.dataset.p3;
  if (id === 'start') { if (c.lever !== 'IDLE' && c.sw !== 'GRD') return p3Mark(pw, 'start1'); if (c.sw === 'GRD' && c.lever !== 'IDLE' && (c.n2 || 0) >= 25) return p3Mark(pw, '@lever1'); }
  p3Mark(pw, null);
}
function p3HintMark(el, t) {
  const pw = el.querySelector('.p3wrap'); if (!pw) return;
  if (/start switch/i.test(t) && !/by itself/i.test(t)) p3Mark(pw, 'start1'); else if (/start lever/i.test(t)) p3Mark(pw, '@lever1');
}
function p3Sync(nu, c, prev = {}, walking = false) {
  const pw = nu.querySelector('.p3wrap'); const p = pw?._p; if (!p || p === 'loading') return;
  if (walking) { const ch = Object.keys(P3_PART[pw.dataset.p3] || {}).find(k => (c[k] || '') !== (prev[k] || '')); const part = ch && P3_PART[pw.dataset.p3][ch];
    if (part && part[0] !== '@' && !RM) { p.focus(part); clearTimeout(pw._ft); pw._ft = setTimeout(() => p.focus(null), 1800); } if (part) { p3Mark(pw, part); setTimeout(() => p3Guide(pw, ctlOf(pw.closest('.schem') || nu)), 1800); } }
  else setTimeout(() => p3Guide(pw, c), 0);
  const id = pw.dataset.p3; const was = p.state.knobs?.start1; p.set(p3FromCtl(id, c, p.state));
  if (id === 'start' && was === 'GRD' && p.state.knobs.start1 === 'OFF') p3Say(pw, 'Engine 1 start switch: OFF. It returns by itself at starter cutout.');
  const cd = p3CondFromCtl(id, c, pw._c); Object.assign(pw._c, cd); p.setConds(cd);
  for (const [k, v] of Object.entries(cd)) { const i = pw.querySelector(`[data-c="${k}"]`); if (i) i.value = v; }
}
new MutationObserver(ms => { for (const m of ms) for (const n of m.removedNodes) if (n.nodeType === 1) (n.matches?.('.p3wrap') ? [n] : [...n.querySelectorAll?.('.p3wrap') || []]).forEach(pw => setTimeout(() => { if (!pw.isConnected && pw._p && pw._p !== 'loading') { pw._p.destroy(); pw._p = null; } }, 0)); }).observe(document.documentElement, { childList: true, subtree: true });

// schematic per checklist title; on the NG only those whose every quote is also in the NG FCOM
const SCHEM_FOR_TITLE = { 'AUTO FAIL or Unscheduled Pressurization Change': 'press', 'CABIN ALTITUDE WARNING or Rapid Depressurization': 'press', 'FUEL PUMP LOW PRESSURE': 'fuel', 'CONFIG': 'fuel', 'IMBAL': 'fuel', 'START VALVE OPEN': 'start', 'Aborted Engine Start': 'start', 'BLEED': 'bleed', 'BLEED TRIP OFF': 'bleed', 'DUAL BLEED': 'bleed', 'WING-BODY OVERHEAT': 'bleed' };
const SCHEM_NG = new Set(['press', 'fuel', 'start', 'bleed']);
const schOk = id => id && (V === 'max' || SCHEM_NG.has(id)) ? id : null;

// ---------- unit runners ----------
function finishUnit(S, id, title, summary, cards) {
  return (async () => {
    await addCards(cards); await markDone(id); S.progress(1);
    S.show(`<div class="celebrate"><div class="big">Done</div><h1>${esc(title)}</h1><p class="soft">${summary}</p><p class="muted">${cards.length ? `${cards.length} cards are now in your reviews. Mistakes come back first.` : ''}</p></div>`, `<button class="btn amb" data-go>Continue</button>`);
    await new Promise(r => { $('[data-go]', S.foot).onclick = r; }); closeS(S);
  })();
}

async function runLesson(id, u = null) {
  const l = D.lessons.find(x => x.id === id); if (!l) return;
  await getItems(l.ties.filter(t => t.startsWith('item.')));
  const c3d = await c3dData().catch(() => null);
  const c3Zone = c3dZoneForLesson(l.id, c3d);
  const c3Vids = c3dVideosForLesson(l.id, c3d);
  const S = screen({ runner: true }); const steps = [];
  steps.push({ ask: () => ({ guess: true, label: `Lesson ${l.id} · ${l.title}`, q: l.hook.question, options: l.hook.options, correct: l.hook.correct }) });
  steps.push({ teach: () => teach(S, `<div class="k">Lesson ${esc(l.id)}</div><h1>${esc(l.title)}</h1><p style="font-size:16px">${esc(l.teach.prose)}</p>${(l.variants || []).length === 2 ? '<p class="muted"><span class="tag both">MAX = NG</span> Every quote in this lesson is word for word the same in the MAX and NG FCOMs.</p>' : ''}${c3dLaunchHTML(c3Zone, c3Vids, l.id)}${schOk(l.schematic) ? `<h2>See it happen</h2>${schematic(l.schematic)}` : ''}${srcBox((l.builtFrom || []).map(b => `${b.manual} ${b.ref}`).join(', '), l.teach.quotes)}`) });
  l.teach.quotes.forEach((q, i) => steps.push({ teach: () => teach(S, `<div class="k">Lesson ${esc(l.id)} · in the manual's words · ${i + 1} of ${l.teach.quotes.length}</div><div class="card" style="font-size:20px;line-height:1.45">“${esc(q.text)}”<p style="margin:10px 0 0">${srcTag(q.src)}</p></div>`) }));
  if (l.memoryAid) steps.push({ teach: () => teach(S, `<div class="k">Remember it</div><div class="aid"><div class="tagline">MEMORY AID · NOT MANUAL TEXT</div><p style="font-size:20px;font-weight:700;margin:8px 0 0">${esc(l.memoryAid.text)}</p></div>`) });
  steps.push({ teach: () => teach(S, `<div class="k">Takeaways</div><div class="list">${l.takeaways.map(t => `<div class="li"><span class="n">✓</span><span>${esc(t)}</span></div>`).join('')}</div>${l.ties.length ? `<p class="muted" style="margin-top:12px">On the panel:</p>${l.ties.map(t => `<button class="chip" data-item="${t}">${esc(shortName(D.items.get(t)?.title || t))}</button>`).join('')}` : ''}`) });
  (l.check || []).forEach((c, i) => steps.push({ ask: () => ({ label: 'Check', q: c.prompt, options: c.options, correct: c.correct, src: l.builtFrom?.[0] }), onAnswer: (ok, t) => { if (!t) grade(`chk:${l.id}:${i}`, ok ? Rating.Good : Rating.Again); } }));
  steps.push(...await lessonExtras(S, u, l.title, (l.variants || []).length === 1 ? l.variants[0] : null));
  const r = await runQueue(S, steps); await recapStep(S, LESSON_MISSES).teach(); LESSON_MISSES = [];
  const items = l.ties.filter(t => t.startsWith('item.') && D.items.get(t)?.[V]);
  await finishUnit(S, l.id, l.title, r.asked ? `Right first time: ${r.firstRight} of ${r.asked}.` : '', [...items.flatMap(t => [`c2i:${t}:${V}`, `i2c:${t}:${V}`]), ...(l.check || []).map((_, i) => `chk:${l.id}:${i}`)]);
}

function whichLight(it, pool, v, label = 'Which light is this?') {
  const me = trigOf(it, v) || { text: it[v].quotes[0].text, src: it[v].quotes[0].src };
  const cand = pool.filter(o => isLight(o) && o.id !== it.id && o[v] && o.title !== it.title);
  const others = shuffle(cand).slice(0, 2); const opts = shuffle([it, ...others]);
  return { label: label + (v === 'ng' ? ' · NG' : ' · MAX'), q: `Comes on when: “${me.text}”`, options: opts.map(o => o.title), correct: opts.indexOf(it), src: me.src };
}
async function runLights(unit) {
  const items = (await getItems(unit.items)).filter(it => it?.max || it?.ng);
  if (!items.length) return;
  const pool = await lightPool(items[0], items[0].max ? 'max' : 'ng'); pool.push(...items);
  const guesses = new Map(); for (const it of items) guesses.set(it.id, await guessAsk(it, it.max ? 'max' : 'ng'));
  const S = screen({ runner: true }); const steps = []; const cards = [];
  for (const it of items) {
    const vs = ['max', 'ng'].filter(v => it[v]); const v0 = vs[0];
    const g = guesses.get(it.id); if (g) steps.push({ ask: () => g });
    const why = vs.map(v => D.stories.find(x => x.item === it.id && x.variant === v)?.branches.find(b => b.key === 'why')?.quotes || []);
    steps.push({ teach: () => teach(S, `<div class="k">${esc(((it[v0].location) || '').toLowerCase())}</div><div class="annun">${lamp(it)}</div><h1>${esc(it.title)}</h1>${lightConds(it)}
      ${why.some(w => w.length) ? `<p class="muted" style="margin-top:12px">Why, from the system description:</p>${vs.map((v, i) => why[i].length ? `<div class="list">${why[i].slice(0, 3).map(q => `<div class="li"><span class="n">⚡</span><span>${esc(q.text)} ${srcTag(q.src)}</span></div>`).join('')}</div>` : '').join('')}` : ''}`) });
    const d = difItem(it);
    d.slice(0, 1).forEach((x, i) => steps.push({ ask: () => ({ label: 'MAX or NG?', q: 'Which aircraft does this wording belong to?', html: `<div class="annun">${lamp(it)}</div><div class="card">“${esc(x.text)}”</div>`, options: ['MAX', 'NG', 'Both'], correct: ['MAX', 'NG', 'Both'].indexOf(x.ans), why: x.why }), onAnswer: (ok, t) => { if (!t) grade(`dif:it:${it.id}:${i}`, ok ? Rating.Good : Rating.Again); } }));
    if (d.length) cards.push(`dif:it:${it.id}:0`);
    vs.forEach(v => cards.push(`c2i:${it.id}:${v}`, `i2c:${it.id}:${v}`));
  }
  for (const it of shuffle(items)) { const v = it.max ? 'max' : 'ng'; steps.push({ ask: () => whichLight(it, pool, v), onAnswer: (ok, t) => { if (!t) grade(`c2i:${it.id}:${v}`, ok ? Rating.Good : Rating.Again); } }); }
  const r = await runQueue(S, steps);
  await finishUnit(S, unit.id, unit.title, `Right first time: ${r.firstRight} of ${r.asked}.`, cards);
}


// ---------- manual facts: every sentence of the manuals for the cycle systems, taught with its unit (tools/make_fact_cards.py) ----------
let FACTS = null;
const factsData = async () => FACTS || (FACTS = fetch('data/facts.json').then(r => r.json()).then(a => { FACTS_V = new Map(a.map(f => [f.id, f.variants])); FACTS_SYS = new Map(a.map(f => [f.id, f.sys])); return new Map(a.map(f => [f.id, f])); }));
const FMT_LABEL = { value: 'Numbers and limits', logic: 'Switches, lights and valves', order: 'Steps in order', mel: 'Dispatch with an item inoperative', desc: 'How it works' };
// a fact step: multiple choice (complete the sentence, fill the gap, dispatch conditions) or put the steps in order
function factStep(f, label) {
  const lab = `${label} · ${FMT_LABEL[f.fmt] || f.section}${f.variants.length === 1 ? ` · ${f.variants[0].toUpperCase()} only` : ''}${f.eff ? ` · ${f.eff}` : ''}`;
  const effH = f.eff ? `<div class="eff-row"><span class="eff-tag">TAIL: ${esc(f.eff)}</span></div>` : '';
  const noteT = f.note ? ` Note: ${f.note}` : '';
  if (f.kind === 'order') return { teach: async S => { const ok = await orderTask(S, { label: lab, q: f.prompt, lines: f.items, src: f.srcs[0] }); await grade(`fx:${f.id}`, ok ? Rating.Good : Rating.Again); return ok; }, order: true };
  if (f.kind === 'cloze') {
    const t = f.text, [a, b] = f.blank; const opts = shuffle([f.answer, ...f.distractors]);
    return { ask: () => ({ label: lab, q: 'Fill the gap', html: `${effH}<div class="card" style="font-size:18px;line-height:1.5">${esc(t.slice(0, a))}<span class="gap">______</span>${esc(t.slice(b))}</div>`,
      options: opts, correct: opts.indexOf(f.answer), why: t + noteT, src: f.srcs[0] }), onAnswer: (ok, tr) => { if (!tr) grade(`fx:${f.id}`, ok ? Rating.Good : Rating.Again); } };
  }
  const opts = shuffle([f.answer, ...f.distractors]);
  return { ask: () => ({ label: lab, q: f.prompt, options: opts, correct: opts.indexOf(f.answer), html: effH, why: f.quotes.map(q => q.text).join(' ') + noteT, src: f.srcs[0] }), onAnswer: (ok, tr) => { if (!tr) grade(`fx:${f.id}`, ok ? Rating.Good : Rating.Again); } };
}
// runQueue takes {teach} and {ask}; an order step becomes a teach step bound to the screen
const qStep = (S, st) => st.order ? { teach: () => st.teach(S) } : st;
// the priority facts a unit teaches at its end: numbers and limits first, then switch and valve logic, steps in order, MEL; manual order inside each
const PRIO_N = 6;
async function unitFacts(u) { const F = await factsData(); return (u.facts || []).map(id => F.get(id)).filter(f => f && vfOk(f.variants)); }
const prioFacts = (fs, n = PRIO_N) => fs.map((f, i) => [f, i]).sort((x, y) => (y[0].prio - x[0].prio) || (x[1] - y[1])).slice(0, n).sort((x, y) => x[1] - y[1]).map(x => x[0]);
async function knownSet() { return new Set(await db.cardStates.toCollection().primaryKeys()); }
async function runFacts(unit) {
  const fs = await unitFacts(unit); if (!fs.length) return;
  const S = screen({ runner: true });
  await runQueue(S, fs.map(f => qStep(S, factStep(f, unit.title))));
  await finishUnit(S, unit.id, unit.title, `${fs.length} facts.`, []);
}
// QRH maneuvers and flight patterns: taught in the app's own layout before the questions (no page pictures)
let MT = null; const mtData = async () => MT || (MT = await j('data/man_teach.json'));
const mtBlock = b => b.k === 'table' ? `<div class="mt-tab"><div class="mt-h">${esc(b.who[0])}</div><div class="mt-h">${esc(b.who[1])}</div>${b.cols[0].filter(i => i.span).map(i => `<div class="mt-span">${esc(i.t)}</div>`).join('')}${b.cols[0].some(i => !i.span) || b.cols[1].length ? `<div class="mt-col">${b.cols[0].filter(i => !i.span).map(i => `<div class="${i.phase ? 'mt-ph' : 'mt-it'}">${esc(i.t)}</div>`).join('')}</div><div class="mt-col">${b.cols[1].map(i => `<div class="mt-it">${esc(i.t)}</div>`).join('')}</div>` : ''}</div>`
  : b.k === 'list' ? `${b.lead ? `<p>${esc(b.lead)}</p>` : ''}<ul class="mt-ul">${b.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`
  : b.k === 'warn' ? `<div class="mt-warn">${esc(b.t)}</div>` : b.k === 'note' ? `<div class="mt-note">${esc(b.t)}</div>` : b.k === 'h2' ? `<h2>${esc(b.t)}</h2>` : `<p>${esc(b.t)}</p>`;
const mtPattern = p => `<div class="k">${esc(p.name)} · QRH ${esc(p.ref)}</div><div class="tl">${p.callouts.map(([t, it]) => `<div class="tl-pt"><b>${esc(t)}</b>${it.length ? `<ul class="mt-ul">${it.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}</div>`).join('')}</div>${p.notes.map(n => `<div class="mt-note">${esc(n)}</div>`).join('')}`;
async function manTeach(S, u) {
  const base = u.id.replace(/-\d+$/, ''); if (!/^(MN|MP-)/.test(base) || (u.id !== base && !u.id.endsWith('-1'))) return [];
  const D_ = await mtData(); const vs = VF === 'both' ? ['max', 'ng'] : [VF]; const got = vs.filter(v => D_[v]?.[base]);
  if (!got.length) return [];
  const same = got.length === 2 && JSON.stringify(D_.max[base]) === JSON.stringify(D_.ng[base]); const show = same ? [got[0]] : got;
  const steps = [];
  for (const v of show) {
    const tag = got.length === 2 ? (same ? TAGS.both || '' : TAGS[v]) + ' ' : '';
    const data = D_[v][base];
    if (base.startsWith('MP-')) for (const p of data) steps.push({ teach: () => teach(S, `${tag}<h1>${esc(p.name)}</h1><p class="soft">The points along the flight path, in order, and what the pattern shows at each.</p>${mtPattern(p)}`, 'Got it') });
    else for (const sec of data) if (sec.blocks.length) steps.push({ teach: () => teach(S, `<div class="k">${tag}QRH ${esc(sec.ref)}</div><h1>${esc(u.title.replace(/^QRH maneuvers?: /, '').replace(/ \(\d+ of \d+\)$/, ''))}</h1>${sec.sub ? `<h2>${esc(sec.sub)}</h2>` : ''}${sec.blocks.map(mtBlock).join('')}`, 'Got it') });
  }
  return steps;
}
// ---------- flow inside a unit: teach a section, then check it, easy to hard; recap the misses at the end ----------
const ROLE_RANK = { list: 0, pt: 0, pf: 1, pm: 2, sent: 3, path: 4 };
const factRank = f => f.role ? ROLE_RANK[f.role] ?? 3 : f.kind === 'order' ? 4 : { logic: 1, desc: 1, value: 2, mel: 3 }[f.fmt] ?? 2;
const factLine = f => (f.quotes || []).map(q => q.text).filter((t, i, a) => a.indexOf(t) === i).join(' ') || f.text || '';
const secTitle = f => f.part != null ? f.part : (f.section || '').replace(/^Training manual: /, 'FCTM: ');
// order a section: easy to hard, story order kept inside a rank; look-alike list cards spread through the section, the first one first
function orderSection(fs) {
  const sorted = fs.map((f, i) => [f, i]).sort((a, b) => factRank(a[0]) - factRank(b[0]) || a[1] - b[1]).map(x => x[0]);
  const lists = sorted.filter(f => f.role === 'list'), rest = sorted.filter(f => f.role !== 'list');
  if (lists.length < 3 || !rest.length) return sorted;
  const out = [lists.shift()]; const gap = (rest.length + 1) / (lists.length + 1); let k = 0;
  rest.forEach((f, i) => { out.push(f); while (lists.length && (i + 1) >= gap * (k + 1)) { out.push(lists.shift()); k++; } });
  return out.concat(lists);
}
// sections: maneuvers by QRH part, patterns by version, other facts by manual sub-heading in runs of up to 6
function sectionize(fs) {
  const secs = [];
  for (const f of fs) {
    const key = f.part != null ? 'p:' + f.part : 's:' + f.section + '|' + (f.srcs[0]?.ref || '').split('.').slice(0, 2).join('.');
    const same = f.part != null ? secs.find(x => x.key === key) : secs[secs.length - 1];   // QRH parts: one section each; manual sub-headings: runs of up to 6
    if (same && same.key === key && (f.part != null || same.fs.length < 6)) same.fs.push(f); else secs.push({ key, title: secTitle(f), fs: [f] });
  }
  return secs.map(x => ({ ...x, fs: orderSection(x.fs) }));
}
async function secTeachHTML(u, sec) {
  const base = (u?.id || '').replace(/-\d+$/, '');
  if (/^(MN|MP-)/.test(base)) {
    const D_ = await mtData(); const vs = VF === 'both' ? ['max', 'ng'] : [VF];
    const blocks = vs.map(v => [v, D_[v]?.[base]]).filter(x => x[1]).map(([v, data]) => [v, base.startsWith('MP-') ? data.filter(p => p.name === sec.title).map(mtPattern).join('') : data.filter(x => x.sub === sec.title).map(x => x.blocks.map(mtBlock).join('')).join('')]).filter(x => x[1]);
    const same = blocks.length === 2 && blocks[0][1] === blocks[1][1];
    if (blocks.length) return (same ? [blocks[0]] : blocks).map(([v, h]) => `${blocks.length === 2 && !same ? TAGS[v] : ''}${h}`).join('');
  }
  return `<div class="list">${sec.fs.filter((f, i, a) => a.findIndex(x => factLine(x) === factLine(f)) === i).map(f => `<div class="li"><span class="n">·</span><span>${esc(factLine(f))} ${f.srcs[0] ? srcTag(f.srcs[0]) : ''}${f.eff ? ` <span class="eff-tag">${esc(f.eff)}</span>` : ''}${f.note ? `<span class="fnote">${esc(f.note)}</span>` : ''}</span></div>`).join('')}</div>`;
}
async function flowSteps(S, u, fs, label, misses) {
  const secs = sectionize(fs); const steps = [];
  for (const [i, sec] of secs.entries()) {
    const part = `Part ${i + 1} of ${secs.length}${sec.title ? ': ' + sec.title : ''}`;
    const html = await secTeachHTML(u, sec);
    steps.push({ teach: () => teach(S, `<div class="k">${esc(label)} · ${esc(part)}</div>${sec.title ? `<h1>${esc(sec.title)}</h1>` : ''}${html}`, 'Check it') });
    for (const f of sec.fs) {
      const st = factStep(f, `${label} · Part ${i + 1} of ${secs.length}`);
      if (st.order) steps.push({ teach: async () => { const ok = await st.teach(S); if (!ok) misses.push(f); return ok; } });
      else steps.push({ ...st, onAnswer: (ok, tr) => { st.onAnswer?.(ok, tr); if (!tr && !ok) misses.push(f); } });
    }
  }
  return steps;
}
const recapStep = (S, misses) => ({ teach: () => misses.length ? teach(S, `<div class="k">Recap</div><h1>To look at again</h1><p class="soft">You missed these first time. Each comes back first in your reviews.</p><div class="list">${misses.filter((f, i, a) => a.indexOf(f) === i).map(f => `<div class="li nol"><span class="n">✗</span><span>${esc(factLine(f))} ${f.srcs[0] ? srcTag(f.srcs[0]) : ''}</span></div>`).join('')}</div>`, 'Continue') : Promise.resolve() });
// a topic unit: what it covers, then its priority facts; the rest arrive day by day in Today
async function runTopic(u) {
  const fs = await unitFacts(u); if (!fs.length) return;
  const known = await knownSet(); const first = fs.filter(f => !known.has(`fx:${f.id}`));
  const srcs = [...new Set(fs.flatMap(f => f.srcs.map(x => x.manual)))].join(', ');
  const by = Object.entries(fs.reduce((m, f) => (m[f.fmt] = (m[f.fmt] || 0) + 1, m), {}));
  const S = screen({ runner: true }); const steps = [];
  steps.push({ teach: () => teach(S, `<div class="k">From the manuals · ${esc(srcs)}</div><h1>${esc(u.title)}</h1><p style="font-size:16px">${fs.length} facts, each in the manual's own words, in manual order.${first.length < fs.length ? ` You have ${fs.length - first.length} already; ${first.length} to go.` : ''} If you stop, the unit starts again where you left it.</p><div class="list">${by.map(([k, n]) => `<div class="li"><span class="n">${n}</span><span>${esc(FMT_LABEL[k] || k)}</span></div>`).join('')}</div>`, 'Start') });
  const misses = [];
  steps.push(...await flowSteps(S, u, first, u.title.replace(/ \(\d+ of \d+\)$/, ''), misses));
  const r = await runQueue(S, steps); await recapStep(S, misses).teach();
  await finishUnit(S, u.id, u.title, `Right first time: ${r.firstRight} of ${r.asked}. Every fact in this unit is now in your spaced reviews.`, []);
}
// more facts from one unit, on demand (Learn) or as the daily drip (Today)
async function runMoreFacts(fs, title) {
  if (!fs.length) return;
  const S = screen({ runner: true });
  const r = await runQueue(S, fs.map(f => qStep(S, factStep(f, title))));
  S.progress(1); S.show(`<div class="celebrate"><div class="big">${r.firstRight}/${r.asked + fs.filter(f => f.kind === 'order').length}</div><h1>${esc(title)}</h1><p class="muted">Each fact is now in your spaced reviews.</p></div>`, `<button class="btn amb" data-go>Continue</button>`);
  await new Promise(res => { $('[data-go]', S.foot).onclick = res; }); closeS(S);
  await bumpFactDay(fs.length);
}
// facts of finished units that are not yet in the reviews, focus system first, in course order and priority
async function pendingFacts(done, focus) {
  const known = await knownSet(); const F = await factsData();
  const order = [COURSE().find(c => c.key === focus), ...COURSE().filter(c => c.key !== focus)].filter(Boolean);
  const out = [];
  for (const c of order) for (const p of c.parts) for (const u of p.units) {
    if (!done.has(u.id) || !(u.facts || []).length) continue;
    if (!unitOk(u)) continue;
    const fs = u.facts.map(id => F.get(id)).filter(f => f && vfOk(f.variants) && !known.has(`fx:${f.id}`));
    out.push(...prioFacts(fs, fs.length).map(f => ({ f, u })));
  }
  return out;
}
const allFactIds = () => [...new Set(COURSE().flatMap(c => c.parts.flatMap(p => p.units.flatMap(u => u.facts || []))))].filter(id => vfOk(FACTS_V?.get(id)));
const today0 = () => new Date().toDateString();
async function factDay() { const d = await getSetting('factDay', null); return d && d.d === today0() ? d.n : 0; }
async function bumpFactDay(n) { await setSetting('factDay', { d: today0(), n: (await factDay()) + n }); }
// new facts a day: 10, or more when the sim date needs it
async function factQuota() {
  const sd = await getSetting('simDate', null); const known = await knownSet();
  const left = allFactIds().filter(id => !known.has(`fx:${id}`)).length;
  if (!sd) return Math.min(10, left);
  const days = Math.max(1, Math.round((new Date(sd.date + 'T00:00').getTime() - new Date(today0()).getTime()) / 864e5));
  return Math.min(left, Math.max(10, Math.ceil(left / days)));
}

// ---------- panel explorer (Look up): any panel, every switch, the conditions box open ----------
function openPanel(id) {
  const S = screen({ title: { fuel: 'Fuel panel', bleed: 'Bleed air panel', press: 'Pressurization panel', start: 'Engine start panel', fire: 'Fire protection panel', probe: 'Probe heat panel' }[id] + ` · ${V.toUpperCase()}` });
  S.show(`<p class="soft" style="margin:0 0 10px">Set any switch. Change a condition below the panel. The lights follow the FCOM logic for the ${V.toUpperCase()}.</p>${p3HTML(id, V)}`);
  const pw = $('.p3wrap', S.body); p3Mount(pw);
}

// ---------- 3D NG/MAX cockpit navigator, diff pins, Find-It FSRS quiz & briefing videos ----------
let C3D = null, C3D_LIB = null;
const c3dData = async () => C3D || (C3D = j('data/cockpit3d_data.json'));
const c3dMountLib = () => C3D_LIB || (C3D_LIB = import('./cockpit3d.js'));
const c3dIsFocus = () => document.documentElement.dataset.focus === 'on';
function c3dZoneForLesson(lid, data) {
  const base = String(lid || '').replace(/n$/, '');
  return (data?.zones || []).find(z => (z.lessons || []).includes(base)) || null;
}
function c3dZoneForFailure(c, u, data) {
  const title = `${c?.title || ''} ${u?.title || ''}`;
  if (/FIRE|APU DET|OVERHEAT/i.test(title) && !/WING|WINDOW|PACK|BLEED|DUCT/i.test(title)) return data?.zones?.find(z => z.id === 'fire') || null;
  if (/PRESS|CABIN ALT|OUTFLOW|AUTO FAIL/i.test(title)) return data?.zones?.find(z => z.id === 'press') || null;
  if (/BLEED|PACK|DUCT|ISOLATION|RAM/i.test(title)) return data?.zones?.find(z => z.id === 'bleed') || null;
  if (/FUEL|CROSSFEED|SPAR|FILTER/i.test(title)) return data?.zones?.find(z => z.id === 'fuel') || null;
  if (/PROBE|PITOT|STATIC|ALPHA|TAT|WINDOW HEAT/i.test(title)) return data?.zones?.find(z => z.id === 'probe') || null;
  if (/START|IGNIT|ENGINE FAIL|REVERSER|ABNORM.*START/i.test(title)) return data?.zones?.find(z => z.id === 'start') || null;
  if (/GEAR/i.test(title)) return data?.zones?.find(z => z.id === 'gear') || null;
  if (/ISFD|STANDBY/i.test(title)) return data?.zones?.find(z => z.id === 'standby') || null;
  return null;
}
function c3dVideosForLesson(lid, data) {
  const base = String(lid || '').replace(/n$/, '');
  return (data?.videos || []).filter(v => (v.lessons || []).includes(lid) || (v.lessons || []).includes(base));
}
function c3dVideoCardHTML(v) {
  return `<button type="button" class="c3d-vidcard" data-c3d-vid="${esc(v.id)}"><div class="c3d-vidthumb"><img src="${esc(v.poster)}" alt="${esc(v.title)}" loading="lazy"><span class="c3d-vidplay">▶ ${esc(v.duration)}</span></div><div><b style="font-size:15px">${esc(v.title)}</b><div class="muted" style="font-size:13px;margin-top:3px">${esc(v.sub)}</div></div></button>`;
}
function c3dLaunchHTML(zone, videos = [], lessonId = null) {
  const btns = [];
  const base = String(lessonId || '').replace(/n$/, '');
  if (/^F[1-8]$/.test(base)) btns.push(`<button type="button" class="btn amb" data-fuel3d="${esc(base)}" style="min-height:40px;font-size:13px;padding:0 12px">Open Fuel 3D Sim · ${esc(base)}</button>`);
  if (zone) btns.push(`<button type="button" class="chip" data-c3d-open="1" data-c3d-zone="${esc(zone.id)}" data-c3d-sys="${esc(zone.sys)}">See ${esc(zone.short)} in 3D Cockpit</button>`);
  for (const v of videos) btns.push(`<button type="button" class="chip" data-c3d-vid="${esc(v.id)}">▶ ${esc(v.title)} (${esc(v.duration)})</button>`);
  return btns.length ? `<div class="c3d-launch">${btns.join('')}</div>` : '';
}
async function openVideoById(id) {
  const data = await c3dData();
  const v = (data.videos || []).find(x => x.id === id);
  if (!v) return;
  const S = screen({ title: v.title });
  S.show(`<video class="c3d-video" src="${esc(v.src)}" poster="${esc(v.poster)}" controls playsinline preload="metadata"${v.loop ? ' loop' : ''}></video>
    <p class="soft" style="margin:10px 0 4px"><b>${esc(v.title)}</b> · <span class="mono">${esc(v.duration)}</span></p>
    <p class="muted" style="margin:0;font-size:14px">${esc(v.sub)}</p>`);
  const origClose = S.close;
  S.close = () => { const ve = $('video', S.body); if (ve) { ve.pause(); ve.removeAttribute('src'); } origClose(); };
}
async function c3dZoneStates(data) {
  const done = await doneSet();
  await factsData();
  PTMAP = await ptData();
  const weakBy = {};
  for (const w of await weakCards()) { const k = cardSys(w.cardId); if (k) weakBy[k] = (weakBy[k] || 0) + 1; }
  const out = {};
  for (const z of data.zones || []) {
    const ls = z.lessons || [];
    if (weakBy[z.sys]) out[z.id] = 'amb';
    else if (ls.length && ls.every(id => done.has(id))) out[z.id] = 'grn';
    else if (ls.some(id => done.has(id))) out[z.id] = 'mid';
    else out[z.id] = 'dim';
  }
  return out;
}
async function mountCockpitUI(host, { mode = 'explore', preset = 'compare', zone = null, diff = null, sys = null, onOpenPanel = null, onOpenLesson = null } = {}) {
  const data = await c3dData();
  const states = await c3dZoneStates(data);
  let curMode = mode, curNight = c3dIsFocus() ? true : true, curDof = true;
  const prompts = (data.findPrompts || []).filter(p => !sys || sys === 'general' || p.sys === sys);
  let findIdx = 0, findQueue = shuffle(prompts.length ? prompts : data.findPrompts), findLocked = false;
  let ctrl = null;

  host.innerHTML = `<div class="c3d-bar">
      <div class="c3d-seg" role="group" aria-label="Cockpit mode">
        <button type="button" data-c3m="explore" aria-pressed="${curMode === 'explore'}">Explore</button>
        <button type="button" data-c3m="diffs" aria-pressed="${curMode === 'diffs'}">NG ↔ MAX</button>
        <button type="button" data-c3m="find" aria-pressed="${curMode === 'find'}">Find It</button>
      </div>
      <div class="pills" style="margin:0">
        <button type="button" class="chip" data-c3p="compare">Compare</button>
        <button type="button" class="chip" data-c3p="ng">NG</button>
        <button type="button" class="chip" data-c3p="max">MAX</button>
        <button type="button" class="chip" data-c3p="ovh">Overhead</button>
        <button type="button" class="chip" data-c3p="mip">MIP</button>
        <button type="button" class="chip" data-c3p="ped">Pedestal</button>
      </div>
    </div>
    <div id="c3d-find-box"></div>
    <div class="c3d-stage" id="c3d-stage"><div class="p3load">LOADING 3D COCKPIT…</div></div>
    <div class="c3d-bar">
      <button type="button" class="chip" data-c3-night aria-pressed="${curNight}">${curNight ? 'Night Sim' : 'Day Hangar'}</button>
      <button type="button" class="chip" data-c3-dof aria-pressed="${curDof}">${curDof ? 'DoF On' : 'DoF Off'}</button>
      <span class="c3d-stats" id="c3d-stats"></span>
    </div>
    <div id="c3d-info"></div>`;

  const stage = $('#c3d-stage', host), info = $('#c3d-info', host), findBox = $('#c3d-find-box', host), statsEl = $('#c3d-stats', host);
  const cleanup = () => { if (ctrl) { ctrl.dispose(); ctrl = null; } };

  const showZoneCard = (z, fam) => {
    const stLbl = { dim: 'Not started', mid: 'In progress', amb: 'Weak spots', grn: 'Solid' }[states[z.id] || 'dim'];
    const stTag = { dim: 'm-new', mid: 'm-learning', amb: 'm-learning', grn: 'm-solid' }[states[z.id] || 'dim'];
    const vids = (data.videos || []).filter(v => (v.lessons || []).some(lid => (z.lessons || []).includes(lid)));
    info.innerHTML = `<div class="c3d-info">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span class="k">${esc((fam || 'max').toUpperCase())} · ${esc(z.deck.toUpperCase())}</span><span class="tag ${stTag}">${stLbl}</span></div>
      <h2 style="margin:4px 0 6px">${esc(z.label)}</h2>
      <p class="soft" style="margin:0 0 10px;font-size:14px">${esc(z.summary)}</p>
      <div class="pills">
        ${z.id === 'fuel' ? `<button type="button" class="btn amb" data-c3-fuel3d style="min-height:42px;font-size:13px">Open Fuel 3D Cutaway Sim</button>` : ''}
        ${z.panelId ? `<button type="button" class="${z.id === 'fuel' ? 'chip' : 'btn amb'}" data-c3-panel="${esc(z.panelId)}" style="min-height:42px;font-size:13px">${z.id === 'fuel' ? 'Classic 2D/3D Fuel panel' : `Open interactive ${esc(z.short)} panel`}</button>` : ''}
        ${(z.lessons || []).slice(0, 3).map(lid => `<button type="button" class="chip" data-c3-les="${esc(lid)}">Lesson ${esc(lid)}</button>`).join('')}
        ${vids.map(v => `<button type="button" class="chip" data-c3d-vid="${esc(v.id)}">▶ ${esc(v.title)}</button>`).join('')}
      </div>
    </div>`;
    const f3b = $('[data-c3-fuel3d]', info);
    if (f3b) f3b.onclick = () => { cleanup(); openFuel3DSim('F1'); };
    const pb = $('[data-c3-panel]', info);
    if (pb) pb.onclick = () => { cleanup(); if (onOpenPanel) onOpenPanel(pb.dataset.c3Panel); else openPanel(pb.dataset.c3Panel); };
    $$('[data-c3-les]', info).forEach(b => b.onclick = () => { cleanup(); if (onOpenLesson) onOpenLesson(b.dataset.c3Les); else runLesson(b.dataset.c3Les); });
  };

  const showDiffCard = d => {
    info.innerHTML = `<div class="c3d-info">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span class="k">NG ↔ MAX · ${esc(d.ref)}</span>${d.lesson ? `<button type="button" class="chip" data-c3-les="${esc(d.lesson)}">Open ${esc(d.lesson)}</button>` : ''}</div>
      <h2 style="margin:4px 0 4px">${esc(d.title)}</h2>
      <div class="c3d-diff">
        <div class="c3d-diff-col">${TAGS.max}<p style="margin:6px 0 0">${esc(d.max)}</p></div>
        <div class="c3d-diff-col">${TAGS.ng}<p style="margin:6px 0 0">${esc(d.ng)}</p></div>
      </div>
    </div>`;
    const lb = $('[data-c3-les]', info);
    if (lb) lb.onclick = () => { cleanup(); if (onOpenLesson) onOpenLesson(lb.dataset.c3Les); else runLesson(lb.dataset.c3Les); };
  };

  const showDiffList = () => {
    info.innerHTML = `<div class="c3d-info"><span class="k">Tap a numbered pin on either bay — or pick below</span>
      <div class="pills" style="margin-top:8px">${(data.diffs || []).map((d, i) => `<button type="button" class="chip" data-c3-dl="${esc(d.id)}">${i + 1}. ${esc(d.title)}</button>`).join('')}</div></div>`;
    $$('[data-c3-dl]', info).forEach(b => b.onclick = () => { const d = data.diffs.find(x => x.id === b.dataset.c3Dl); if (d) { ctrl?.focusDiff(d.id); showDiffCard(d); } });
  };

  const paintFind = () => {
    if (curMode !== 'find') { findBox.innerHTML = ''; return; }
    const p = findQueue[findIdx % findQueue.length];
    findLocked = false;
    findBox.innerHTML = `<div class="c3d-find-prompt"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span class="k" style="color:var(--ambink)">Find It in 3D · ${findIdx + 1}/${findQueue.length}</span><span class="mono muted" style="font-size:11px">${esc(p.ref)}</span></div><p style="margin:6px 0 4px;font-size:15px;font-weight:600">${esc(p.prompt)}</p><button type="button" class="chip" data-c3-hint style="margin-top:4px">Hint</button><span class="muted" id="c3-hint-txt" style="font-size:13px;margin-left:8px"></span></div>`;
    $('[data-c3-hint]', findBox).onclick = () => { const ht = $('#c3-hint-txt', findBox); if (ht) ht.textContent = p.hint; };
    info.innerHTML = `<p class="muted" style="font-size:13px;margin:4px 0">Orbit to Overhead, MIP, or Pedestal and tap the exact control/panel zone. Every answer feeds FSRS <b>Today</b> reviews and <b>Weak spots</b>.</p>`;
  };

  const handleFindPick = async (pickedId) => {
    if (findLocked) return;
    findLocked = true;
    const p = findQueue[findIdx % findQueue.length];
    const ok = pickedId === p.zone;
    await grade(`c3d:${p.id}`, ok ? Rating.Good : Rating.Again);
    recordFocusAnswer(ok);
    ctrl?.flashFindResult(p.zone, ok ? null : pickedId, 1600);
    const zRight = data.zones.find(z => z.id === p.zone);
    const zPick = data.zones.find(z => z.id === pickedId);
    info.innerHTML = `<div class="c3d-info" style="border-color:${ok ? 'var(--grn)' : 'var(--red)'}">
      <div class="fbh" style="color:${ok ? 'var(--grn)' : 'var(--red)'}">${ok ? 'Correct' : `Not quite — that was ${esc(zPick?.short || pickedId)}`}</div>
      <p style="margin:6px 0 10px;font-size:14px">${esc(zRight?.label || p.zone)}: ${esc(zRight?.summary || '')} <span class="muted">(${esc(p.ref)})</span></p>
      <button type="button" class="btn ${ok ? 'grn' : 'amb'}" data-c3-next style="min-height:42px;font-size:13px">${findIdx + 1 < findQueue.length ? 'Next prompt' : 'Restart Find It'}</button>
    </div>`;
    $('[data-c3-next]', info).onclick = () => {
      findIdx = (findIdx + 1) % findQueue.length;
      if (findIdx === 0) findQueue = shuffle(findQueue);
      paintFind();
      ctrl?.setPreset('compare');
    };
  };

  const { mountCockpit3D } = await c3dMountLib();
  ctrl = await mountCockpit3D(stage, data, {
    base: 'assets/cockpit3d/',
    night: curNight,
    dof: curDof,
    mode: curMode,
    initialPreset: preset,
    initialZone: zone,
    initialDiff: diff,
    zoneStates: states,
    onSelectZone: showZoneCard,
    onSelectDiff: showDiffCard,
    onPickFind: handleFindPick,
    onStats: s => { if (statsEl) statsEl.textContent = s; }
  });
  if (statsEl && ctrl && !ctrl.webgl) statsEl.textContent = ctrl.getStats();

  if (curMode === 'find') paintFind();
  else if (curMode === 'diffs') { if (diff) { const d = data.diffs.find(x => x.id === diff); if (d) showDiffCard(d); } else showDiffList(); }
  else if (zone) { const z = data.zones.find(x => x.id === zone); if (z) showZoneCard(z, preset === 'ng' ? 'ng' : 'max'); }
  else info.innerHTML = `<div class="c3d-info"><span class="k">How to use</span><p class="muted" style="margin:4px 0 0;font-size:14px">Tap any highlighted cockpit zone to inspect it and jump straight into the working interactive panel simulator, lesson, or video. Drag to orbit · scroll to zoom. Border glow mirrors your mastery (dim / white / amber weak spots / green solid).</p></div>`;

  $$('[data-c3m]', host).forEach(b => b.onclick = () => {
    curMode = b.dataset.c3m;
    $$('[data-c3m]', host).forEach(x => x.setAttribute('aria-pressed', x === b));
    ctrl?.setMode(curMode);
    if (curMode === 'find') { paintFind(); ctrl?.setPreset('compare'); }
    else if (curMode === 'diffs') { findBox.innerHTML = ''; showDiffList(); }
    else { findBox.innerHTML = ''; info.innerHTML = `<p class="muted" style="font-size:13px;margin:4px 0">Tap any zone on Overhead, MIP, or Pedestal.</p>`; }
  });
  $$('[data-c3p]', host).forEach(b => b.onclick = () => ctrl?.setPreset(b.dataset.c3p));
  const nb = $('[data-c3-night]', host);
  nb.onclick = () => { curNight = !curNight; nb.setAttribute('aria-pressed', curNight); nb.textContent = curNight ? 'Night Sim' : 'Day Hangar'; ctrl?.setNight(curNight); };
  const dbBtn = $('[data-c3-dof]', host);
  dbBtn.onclick = () => { curDof = !curDof; dbBtn.setAttribute('aria-pressed', curDof); dbBtn.textContent = curDof ? 'DoF On' : 'DoF Off'; ctrl?.setDof(curDof); };
  return cleanup;
}
async function openCockpit3D(opts = {}) {
  const S = screen({ title: opts.mode === 'find' ? 'Find It · 3D Cockpit' : opts.mode === 'diffs' ? 'NG ↔ MAX · 3D Cockpit' : '3D Cockpit' });
  const host = document.createElement('div');
  host.className = 'wrap';
  S.body.innerHTML = '';
  S.body.appendChild(host);
  const cleanup = await mountCockpitUI(host, opts);
  const origClose = S.close;
  S.close = () => { cleanup?.(); origClose(); };
}
async function openFuel3DSim(initialBeat = null) {
  const S = screen({ title: 'Fuel 3D Simulator · NG & MAX' });
  const wrap = document.createElement('div');
  wrap.className = 'wrap';
  S.body.innerHTML = '';
  S.body.appendChild(wrap);
  const { mountFuel3D, FUEL_BEATS } = await import('./fuel3d.js');
  wrap.innerHTML = `<div class="c3d-bar" style="margin-top:2px">
      <div class="pills" style="margin:0">${FUEL_BEATS.map(b => `<button type="button" class="chip" data-fb="${b.id}">${esc(b.label)}</button>`).join('')}</div>
    </div>
    <div id="f3-beat-card" class="c3d-info" style="margin:4px 0 6px;padding:10px 12px"></div>
    <div class="c3d-stage" id="f3-stage" style="aspect-ratio:16/10;min-height:280px"><div class="p3load">LOADING FUEL 3D SIM…</div></div>
    <div class="c3d-bar">
      <div class="c3d-seg" role="group" aria-label="Camera view">
        <button type="button" data-f3p="both" aria-pressed="true">Both</button>
        <button type="button" data-f3p="panel" aria-pressed="false">Panel</button>
        <button type="button" data-f3p="tanks" aria-pressed="false">Tanks</button>
        <button type="button" data-f3p="valves" aria-pressed="false">Valves</button>
      </div>
      <button type="button" class="chip" data-f3-pan title="Smoothly pan between P5 Panel and Fuel System cutaway">⇄ Pan</button>
      <button type="button" class="chip" data-f3-autopan aria-pressed="false" title="Automatically pan back and forth">Auto-Pan</button>
      <div class="c3d-seg" role="group" aria-label="Aircraft">
        <button type="button" data-f3v="max" aria-pressed="${V === 'max'}">MAX</button>
        <button type="button" data-f3v="ng" aria-pressed="${V === 'ng'}">NG</button>
      </div>
      <button type="button" class="chip" data-f3-refuel>Refuel</button>
    </div>
    <div class="c3d-info" id="f3-hud">
      <div class="k">Overhead Panel Controls (or tap switches directly in 3D)</div>
      <div class="pills" style="margin-top:6px" id="f3-pumps"></div>
      <div class="pills" style="margin-top:8px" id="f3-levers"></div>
    </div>
    <div class="c3d-info" style="margin-top:8px">
      <div class="k">Faults &amp; Flight Conditions</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-top:8px">
        <label style="font-size:13px">Pump failure<br><select id="f3-pf" class="din" style="width:100%;margin-top:4px"><option value="none">None</option><option value="m1a">No. 1 AFT</option><option value="m1f">No. 1 FWD</option><option value="ctrl">CTR L</option><option value="ctrr">CTR R</option><option value="m2f">No. 2 FWD</option><option value="m2a">No. 2 AFT</option></select></label>
        <label style="font-size:13px">Burn speed (<b id="f3-rv">15×</b>)<br><input id="f3-rate" type="range" min="0" max="60" step="5" value="15" style="width:100%;margin-top:6px"></label>
        <label style="font-size:13px">Altitude (<b id="f3-av">28,000 ft</b>)<br><input id="f3-alt" type="range" min="0" max="41000" step="1000" value="28000" style="width:100%;margin-top:6px"></label>
        <label style="font-size:13px">Fuel temp (<b id="f3-tv">-18°C</b>)<br><input id="f3-temp" type="range" min="-45" max="40" step="1" value="-18" style="width:100%;margin-top:6px"></label>
      </div>
      <div class="pills" style="margin-top:10px">
        <button type="button" class="chip" data-f3-chk="filter1">Filter 1 Bypass</button>
        <button type="button" class="chip" data-f3-chk="filter2">Filter 2 Bypass</button>
        <button type="button" class="chip" data-f3-chk="xstick">Crossfeed Stuck</button>
      </div>
      <div id="f3-readout" class="mono muted" style="font-size:12px;margin-top:10px"></div>
    </div>`;

  let ctrl = null;
  const paintUI = sn => {
    const bc = $('#f3-beat-card', wrap);
    const beat = FUEL_BEATS.find(b => b.id === sn.activeBeat);
    bc.innerHTML = beat
      ? `<div style="display:flex;justify-content:space-between;align-items:center"><span class="k" style="color:var(--ambink)">${esc(beat.id)} · GUIDED SCENARIO</span><span class="mono muted" style="font-size:11px">${sn.variant.toUpperCase()} · ${sn.cap.total.toLocaleString()} kg CAP</span></div><b style="display:block;margin:2px 0 4px;font-size:15px">${esc(beat.title)}</b><p class="muted" style="margin:0;font-size:13px;line-height:1.45">${esc(beat.note)}</p>`
      : `<div style="display:flex;justify-content:space-between;align-items:center"><span class="k">FREE SIMULATOR</span><span class="mono muted" style="font-size:11px">${sn.variant.toUpperCase()} · ${sn.cap.total.toLocaleString()} kg CAP</span></div><p class="muted" style="margin:4px 0 0;font-size:13px">Tap any toggle switch, the Crossfeed knob, Start Levers, or Fire Switches directly in 3D. Drag to orbit · Shift/right-drag to pan · scroll to zoom.</p>`;
    $$('[data-fb]', wrap).forEach(b => b.setAttribute('aria-pressed', b.dataset.fb === sn.activeBeat));
    $$('[data-f3v]', wrap).forEach(b => b.setAttribute('aria-pressed', b.dataset.f3v === sn.variant));
    const pumpsEl = $('#f3-pumps', wrap);
    pumpsEl.innerHTML = [['ctrL','CTR L'],['ctrR','CTR R'],['m1a','1 AFT'],['m1f','1 FWD'],['m2f','2 FWD'],['m2a','2 AFT']].map(([id, lbl]) => {
      const on = sn.toggles[id] === 'down';
      return `<button type="button" class="chip" data-f3-pump="${id}" aria-pressed="${on}">${lbl}: ${on ? 'ON' : 'OFF'}</button>`;
    }).join('') + `<button type="button" class="chip" data-f3-xf aria-pressed="${sn.knobs.xfeed === 'OPEN'}">XFEED: ${sn.knobs.xfeed}</button>`;
    const levEl = $('#f3-levers', wrap);
    levEl.innerHTML = `<button type="button" class="chip" data-f3-lev="1" aria-pressed="${sn.conds.lever1 === 'IDLE'}">L1: ${sn.conds.lever1}</button>
      <button type="button" class="chip" data-f3-lev="2" aria-pressed="${sn.conds.lever2 === 'IDLE'}">L2: ${sn.conds.lever2}</button>
      <button type="button" class="chip" data-f3-fire="1" aria-pressed="${sn.conds.fire1 === 'up'}" style="${sn.conds.fire1 === 'up' ? 'border-color:var(--red);color:var(--red)' : ''}">FIRE 1: ${sn.conds.fire1 === 'up' ? 'PULLED' : 'IN'}</button>
      <button type="button" class="chip" data-f3-fire="2" aria-pressed="${sn.conds.fire2 === 'up'}" style="${sn.conds.fire2 === 'up' ? 'border-color:var(--red);color:var(--red)' : ''}">FIRE 2: ${sn.conds.fire2 === 'up' ? 'PULLED' : 'IN'}</button>`;
    $$('[data-f3-pump]', pumpsEl).forEach(b => b.onclick = () => ctrl.togglePump(b.dataset.f3Pump));
    $('[data-f3-xf]', pumpsEl).onclick = () => ctrl.toggleCrossfeed();
    $$('[data-f3-lev]', levEl).forEach(b => b.onclick = () => { const k = `lever${b.dataset.f3Lev}`; ctrl.setCond(k, sn.conds[k] === 'IDLE' ? 'CUTOFF' : 'IDLE'); });
    $$('[data-f3-fire]', levEl).forEach(b => b.onclick = () => { const k = `fire${b.dataset.f3Fire}`; ctrl.setCond(k, sn.conds[k] === 'in' ? 'up' : 'in'); });
    $('#f3-pf', wrap).value = sn.conds.pumpfail;
    $$('[data-f3-chk]', wrap).forEach(b => b.setAttribute('aria-pressed', !!sn.conds[b.dataset.f3Chk]));
    $('#f3-rv', wrap).textContent = `${sn.rate}×`; $('#f3-rate', wrap).value = sn.rate;
    $('#f3-av', wrap).textContent = `${sn.altFt.toLocaleString()} ft`; $('#f3-alt', wrap).value = sn.altFt;
    $('#f3-tv', wrap).textContent = `${sn.tempC}°C`; $('#f3-temp', wrap).value = sn.tempC;
    $('#f3-readout', wrap).textContent = `MAIN 1: ${sn.kg.m1.toLocaleString()} kg · CTR: ${sn.kg.ctr.toLocaleString()} kg · MAIN 2: ${sn.kg.m2.toLocaleString()} kg · IMBAL: ${sn.imbal.toLocaleString()} kg${sn.imbalWarn ? ' [>453 LIMIT]' : ''}`;
    if (ctrl) {
      const cp = ctrl.getPreset?.();
      if (cp) $$('[data-f3p]', wrap).forEach(x => x.setAttribute('aria-pressed', x.dataset.f3p === cp));
      const apBtn = $('[data-f3-autopan]', wrap);
      if (apBtn) apBtn.setAttribute('aria-pressed', !!ctrl.getAutoPan?.());
    }
  };

  ctrl = mountFuel3D($('#f3-stage', wrap), { initialBeat: initialBeat || 'F1', initialVariant: V === 'ng' ? 'ng' : 'max', onUpdate: paintUI });
  $$('[data-fb]', wrap).forEach(b => b.onclick = () => ctrl.applyBeat(b.dataset.fb));
  $$('[data-f3p]', wrap).forEach(b => b.onclick = () => {
    ctrl.setPreset(b.dataset.f3p);
    $$('[data-f3p]', wrap).forEach(x => x.setAttribute('aria-pressed', x === b));
    $('[data-f3-autopan]', wrap)?.setAttribute('aria-pressed', 'false');
  });
  $('[data-f3-pan]', wrap).onclick = () => {
    const next = ctrl.togglePan?.() || 'panel';
    $$('[data-f3p]', wrap).forEach(x => x.setAttribute('aria-pressed', x.dataset.f3p === next));
    $('[data-f3-autopan]', wrap)?.setAttribute('aria-pressed', 'false');
  };
  $('[data-f3-autopan]', wrap).onclick = e => {
    const on = ctrl.setAutoPan?.(!ctrl.getAutoPan?.()) || false;
    e.currentTarget.setAttribute('aria-pressed', on);
  };
  $$('[data-f3v]', wrap).forEach(b => b.onclick = () => ctrl.setVariant(b.dataset.f3v));
  $('[data-f3-refuel]', wrap).onclick = () => ctrl.refuel();
  $('#f3-pf', wrap).onchange = e => ctrl.setCond('pumpfail', e.target.value);
  $('#f3-rate', wrap).oninput = e => ctrl.setRate(e.target.value);
  $('#f3-alt', wrap).oninput = e => ctrl.setAlt(e.target.value);
  $('#f3-temp', wrap).oninput = e => ctrl.setTemp(e.target.value);
  $$('[data-f3-chk]', wrap).forEach(b => b.onclick = () => { const k = b.dataset.f3Chk; ctrl.setCond(k, !ctrl.snapshot().conds[k]); });

  const origClose = S.close;
  S.close = () => { ctrl?.dispose(); origClose(); };
}
async function c3dFindStep(S, p, label = 'Review · Find It in 3D') {
  const data = await c3dData();
  return new Promise(async done => {
    let ctrl = null, answered = false;
    S.show(`<div class="k">${esc(label)} · ${esc(p.ref)}</div><div class="q">${esc(p.prompt)}</div><div class="c3d-stage" id="c3d-rv-stage"><div class="p3load">LOADING 3D COCKPIT…</div></div><div id="c3d-rv-fb"></div>`, `<button class="btn ghost" data-hint>Hint</button>`);
    $('[data-hint]', S.foot).onclick = () => { const fb = $('#c3d-rv-fb', S.body); if (fb && !answered) fb.innerHTML = `<p class="muted" style="font-size:13px">${esc(p.hint)}</p>`; };
    const { mountCockpit3D } = await c3dMountLib();
    ctrl = await mountCockpit3D($('#c3d-rv-stage', S.body), data, {
      base: 'assets/cockpit3d/', night: true, dof: true, mode: 'find', initialPreset: 'compare',
      onPickFind: pickedId => {
        if (answered) return; answered = true;
        const ok = pickedId === p.zone;
        ctrl?.flashFindResult(p.zone, ok ? null : pickedId, 1800);
        const zRight = data.zones.find(z => z.id === p.zone);
        S.foot.className = 'foot ' + (ok ? 'ok' : 'no');
        S.foot.innerHTML = `<div class="wrap"><div class="fbh">${ok ? 'Correct' : 'Not quite'}</div><p>${esc(zRight?.label || p.zone)}: ${esc(zRight?.summary || '')}</p><button class="btn ${ok ? 'grn' : 'red'}" data-go>Continue</button></div>`;
        $('[data-go]', S.foot).onclick = () => { ctrl?.dispose(); done(ok); };
      }
    });
  });
}
// ---------- panel tasks: set the real panel so a condition is true; the panel lights follow FCOM logic (systems.js) ----------
let PT = null;
const ptData = async () => PT || (PT = j('data/panel_tasks.json').then(a => new Map(a.map(t => [t.id, t]))));
function ptMet(t, p) {
  const st = p.state, L = p.lightsNow();
  for (const g of ['toggles', 'knobs', 'fh']) for (const [k, ok] of Object.entries(t.goal[g] || {})) if (!ok.includes(st[g][k])) return false;
  for (const [k, v] of Object.entries(t.goal.lights || {})) if ((L[k] || 0) !== v) return false;
  for (const [k, [lo, hi]] of Object.entries(t.goal.needles || {})) { const v = st.needles?.[k] ?? -1; if (v < lo || v > hi) return false; }
  return true;
}
function panelTask(S, t, label) {
  return new Promise(async done => {
    const tv = t.variants.includes(V) ? V : t.variants[0]; const qs = t.quotes.filter(q => q.src.variant === tv);
    S.show(`<div class="k">${esc(label)}</div><div class="q">${esc(t.task)}</div><p class="soft" style="margin:6px 0 10px">${esc(t.situation)}</p><div class="p3wrap" data-p3t="${t.panel}"><div class="p3"><div class="p3load">LOADING PANEL</div></div><div class="p3msg" aria-live="polite"></div>${p3Note(t.panel, tv)}</div><div data-fb></div>`, `<button class="btn amb" data-go>Check</button>`);
    const pw = $('.p3wrap', S.body); let p = null, tries = 0;
    try {
      const [{ mountPanel3D }, { SYSTEMS, condDefaults }, spec] = await p3Lib(); const sys = p3Sys(SYSTEMS, t.panel, tv);
      const box = $('.p3', pw); box.innerHTML = '';
      p = mountPanel3D(box, spec, p3Art(t.panel, tv), { base: 'assets/panels/', system: sys, conds: { ...condDefaults(sys), ...t.conds }, state: JSON.parse(JSON.stringify(t.start)), onChange: e => p3Say(pw, e.kind === 'light' ? (e.system ? `${P3_LIGHTS[e.id] || e.id}: this light follows the system.` : '') : `${e.kind === 'button' ? e.label : `${P3_NAMES[e.id] || e.id}: ${e.label}`}`) });
      pw._p = p;
      if (t.condsAfter) p.setConds(t.condsAfter);  // a fault that has cleared but left its light latched
    } catch (e) { $('.p3', pw).innerHTML = '<div class="p3load">PANEL NOT AVAILABLE OFFLINE YET</div>'; }
    const finish = ok => {
      S.foot.className = 'foot ' + (ok ? 'ok' : 'no');
      S.foot.innerHTML = `<div class="wrap"><div class="fbh">${ok ? 'Correct' : 'Here is the answer'}</div><p>${esc(t.done)}</p>${qs.map(q => `<p>“${esc(q.text)}” ${srcTag(q.src)}</p>`).join('')}<button class="btn" data-go>Continue</button></div>`;
      $('[data-go]', S.foot).onclick = () => done(ok ? (tries === 0 ? true : 'hard') : false);
    };
    $('[data-go]', S.foot).onclick = () => {
      if (!p) return finish(false);
      if (ptMet(t, p)) return finish(true);
      tries++;
      if (tries >= 2) return finish(false);
      $('[data-fb]', S.body).innerHTML = '<div class="card" style="border-color:var(--red)"><b>Not yet.</b> Look at the lights, then try again.</div>';
    };
  });
}
const withVStep = (v, st) => ({ teach: () => withV(v, st.teach) });
const ptRating = ok => ok === 'hard' ? Rating.Hard : ok ? Rating.Good : Rating.Again;
const ptStep = (S, t, label) => ({ teach: async () => { const ok = await panelTask(S, t, label); await grade(`pt:${t.id}`, ptRating(ok)); return ok === true; } });
// a lesson's panel tasks and its priority facts, after its own checks
let LESSON_MISSES = [];
async function lessonExtras(S, u, label, v = null) {
  const steps = []; const T_ = await ptData();
  for (const id of u?.tasks || []) { const t = T_.get(id); if (t && (!v || t.variants.includes(v))) steps.push(ptStep(S, t, `On the panel${t.variants.length === 1 ? ' · ' + t.variants[0].toUpperCase() : ''}`)); }
  const fs = (await unitFacts(u || {})).filter(f => !v || f.variants.includes(v)); const known = await knownSet();
  const misses = [], todo = fs.filter(f => !known.has(`fx:${f.id}`));
  LESSON_MISSES = misses;
  if (todo.length) steps.push(...await flowSteps(S, u, todo, `From the manuals · ${label}`, misses));
  return steps;
}
const sysOf = key => ALLCY().flatMap(c => c.systems).find(s => (s.checklists || []).includes(key) && (s.checklists || []).every(k => CL(k).variant === CL(key).variant));
const iaLines = c => c.lines.filter(x => x.immediate && x.t !== 'end' && x.t !== 'divider');
// challenge and response: the QRH control is read out, you give its action
const CR_SWAP = { ON: 'OFF', OFF: 'ON', OPEN: 'CLOSE', CLOSE: 'OPEN', CLOSED: 'OPEN', AUTO: 'OFF', MAN: 'AUTO', ALTN: 'AUTO', UP: 'DOWN', DOWN: 'UP', Open: 'Close', Close: 'Open', On: 'Off', Off: 'On', ARM: 'OFF', ARMED: 'OFF', HIGH: 'AUTO', LOW: 'HIGH', FLT: 'GRD', GRD: 'FLT', CONT: 'OFF', IDLE: 'CUTOFF', CUTOFF: 'IDLE' };
const crSwap = a => a.replace(/\b[A-Za-z]+\b/g, w => CR_SWAP[w] || w);
const crKey = t => norm(String(t).replace(/\([^)]*\)/g, ''));
let CR_ACTS = null;
const crActs = () => CR_ACTS || (CR_ACTS = Object.values(D.refs.checklists).flatMap(c => c.lines).filter(l => l.t === 'item' && l.action).reduce((m, l) => { const k = crKey(l.control); (m[k] = m[k] || new Set()).add(tidy(l.action)); return m; }, {}));
function crOpts(c, x) {
  const ans = tidy(x.action), seen = new Set([norm(ans)]), out = [];
  const add = a => { a = tidy(a || ''); if (!a || /_{2,}/.test(a) || seen.has(norm(a))) return; seen.add(norm(a)); out.push(a); };
  shuffle([...(crActs()[crKey(x.control)] || [])]).forEach(add); add(crSwap(ans));
  if (out.length < 2) shuffle(c.lines.filter(l => l.t === 'item' && l !== x).map(l => l.action)).forEach(add);
  return out.length >= 2 ? shuffle([ans, ...out.slice(0, 2)]) : null;
}
const crIdx = c => c.lines.filter(isAct).map((x, i) => [x, i]).filter(([x]) => x.t === 'item' && x.action && !/_{2,}/.test(x.action) && crOpts(c, x)).map(([, i]) => i);
function nextStepAsk(c, i, label) {
  const acts = c.lines.filter(isAct), x = acts[i], opts = crOpts(c, x) || [tidy(x.action)];
  return { label, q: 'Challenge and response: what is the response?', html: `<div class="list">${acts.slice(Math.max(0, i - 2), i).map(lineHTML).join('')}<div class="li nextstep"><span class="n">▶</span><span><b>${esc(x.control)}</b> . . . . . ?</span></div></div>`, options: opts, correct: opts.indexOf(tidy(x.action)), src: { manual: 'QRH', ref: c.ref, variant: c.variant } };
}
async function runFailure(key, other = null, u = null) {
  const c = CL(key); const sy = sysOf(key);
  const lights = (await getItems(itemsFor(c))).filter(Boolean);
  const S = screen({ runner: true }); const steps = [];
  const others = (sy?.checklists || []).filter(k => k !== key && CL(k).condition).map(CL);
  const lead = lights.find(it => storyFor(it.id)?.branches.some(b => b.key === 'why'));
  const why = lead ? storyFor(lead.id).branches.find(b => b.key === 'why') : null;
  const lampRow = lights.length ? `<div class="annun">${lights.slice(0, 4).map(it => lamp(it)).join('')}</div>` : '';
  const src = { manual: 'QRH', ref: c.ref, variant: c.variant };
  if (c.condition && others.length >= 2) {
    const oc = [...new Set(shuffle(others).map(o => o.condition))].filter(t => norm(t) !== norm(c.condition)); const opts = shuffle([c.condition, ...oc.slice(0, 2)]);
    steps.push({ ask: () => ({ guess: true, label: `QRH ${c.ref}`, q: lights.length ? 'These come on. What has happened?' : `${c.title}: what has happened?`, html: lampRow, options: opts, correct: opts.indexOf(c.condition) }), onAnswer: ok => grade(`fg:${key}`, ok ? Rating.Good : Rating.Again) });
  }
  const sch = c.variant === V && schOk(SCHEM_FOR_TITLE[c.title]);
  const c3f = c3dZoneForFailure(c, u, await c3dData().catch(() => null));
  steps.push({ teach: () => teach(S, `<div class="k">${u ? typeTag(u) : `QRH ${esc(c.ref)}`} · what it is</div><h1>${esc(c.title)}</h1>${lampRow}${c.condition ? `<p style="font-size:16px"><b>When:</b> ${bul(c.condition)}</p>` : ''}${c.objective ? `<p style="font-size:16px"><b>Goal:</b> ${esc(c.objective)}</p>` : ''}${c3dLaunchHTML(c3f)}${srcTag(src)}${sch ? `<h2>See it happen</h2>${schematic(sch)}` : ''}`) });
  if (why) {
    steps.push({ teach: () => teach(S, `<div class="k">Why ${esc(shortName(lead.title))} comes on</div>${why.intro ? `<p style="font-size:16px">${esc(why.intro.text)}</p>` : ''}<div class="list">${why.quotes.slice(0, 8).map(q => `<div class="li"><span class="n">⚡</span><span>${esc(q.text)}</span></div>`).join('')}</div>${srcTag(why.quotes[0].src)}`) });
    const lp = await lightPool(lead, V);
    const otherWhy = [...new Set(lp.flatMap(o => D.stories.find(x => x.item === o.id && x.variant === V)?.branches.find(b => b.key === 'why')?.quotes || []).map(q => q.text))].filter(t => !why.quotes.some(q => q.text === t));
    const right = pick(why.quotes.filter(q => !q.text.startsWith('*') && q.text.length > 25));
    if (right && otherWhy.length >= 2) {
      const opts = shuffle([right.text, ...pickLike(right.text, otherWhy)]);
      steps.push({ ask: () => ({ label: 'Check', q: `Which of these is a reason ${shortName(lead.title)} comes on?`, options: opts, correct: opts.indexOf(right.text), src: right.src }) });
    }
  }
  const ia = iaLines(c);
  if (ia.length) steps.push({ teach: () => teach(S, `<div class="k" style="color:var(--ambink)">Immediate action items · learn these by heart</div><h1>${esc(c.title)}</h1><div class="list">${ia.map(lineHTML).join('')}</div>${srcTag(src)}`) });
  const acts = c.lines.filter(isAct);
  for (const i of crIdx(c).slice(0, 10)) steps.push({ ask: () => nextStepAsk(c, i, `QRH ${c.ref} · challenge and response`), onAnswer: (ok, t) => { if (!t) grade(`cl:${key}`, ok ? Rating.Good : Rating.Again); } });
  if (other) { steps.push({ teach: () => teach(S, compareHTML(c, CL(other))) }); difFail(c, CL(other)).slice(0, 3).forEach((d, i) => steps.push({ ask: () => ({ label: 'MAX or NG?', q: 'Which checklist has this line?', html: `<div class="card">${esc(d.text)}</div>`, options: ['MAX', 'NG', 'Both'], correct: ['MAX', 'NG', 'Both'].indexOf(d.ans), why: d.why }), onAnswer: (ok, t) => { if (!t) grade(`dif:f:${key}|${other}:${i}`, ok ? Rating.Good : Rating.Again); } })); }
  else steps.push({ teach: () => teach(S, `<div class="k">The whole checklist ${u ? typeTag(u) : ''}</div><h1>${esc(c.title)}</h1><div class="list">${c.lines.map(lineHTML).join('')}</div>${srcTag(src)}`) });
  const gd = lead ? storyFor(lead.id).branches.filter(b => ['ground', 'dispatch'].includes(b.key)) : [];
  if (gd.length) steps.push({ teach: () => teach(S, `<div class="k">On the ground and dispatch</div>${gd.map(b => `<h2>${esc(b.title)}</h2><div class="list">${(b.quotes || []).map(q => `<div class="li"><span class="n">•</span><span>${esc(q.text)} ${srcTag(q.src)}</span></div>`).join('')}</div>`).join('')}`) });
  if (ia.length > 1) steps.push({ teach: () => iaDrill(S, key, 'From memory') });
  { const T_ = await ptData(); for (const id of u?.tasks || []) { const t = T_.get(id); if (t && t.variants.includes(c.variant)) steps.push(withVStep(c.variant, ptStep(S, t, `On the panel · QRH ${c.ref}`))); } }
  const r = await runQueue(S, steps);
  await finishUnit(S, key, c.title, r.asked ? `Right first time: ${r.firstRight} of ${r.asked}.` : '', [...failureCards(key), ...(other ? [...failureCards(other), ...difFail(c, CL(other)).slice(0, 3).map((_, i) => `dif:f:${key}|${other}:${i}`)] : []), ...lights.filter(it => it[V]).map(it => `c2i:${it.id}:${V}`)]);
}

// combined failures: only pairs the manuals settle
function clColour(c) { const cols = itemsFor(c).flatMap(id => D.items.get(id)?.colours || []); return cols.includes('red') ? 'red' : cols.includes('amber') ? 'amber' : null; }
function decide(a, b) {
  const ia = c => c.lines.some(x => x.immediate);
  const go = (x, y) => x.lines.some(l => l.t === 'goto' && new RegExp(`page ${y.ref.replace('.', '\\.')}\\b`).test(l.text));
  if (ia(a) !== ia(b)) return { first: ia(a) ? a : b, rule: 1, why: `${(ia(a) ? a : b).title} has immediate action items, so it comes first.` };
  const ca = clColour(a), cb = clColour(b);
  if (ca && cb && ca !== cb) return { first: ca === 'red' ? a : b, rule: 2, why: `${(ca === 'red' ? a : b).title} comes from a red warning; the other from an amber caution.` };
  if (go(a, b)) return { first: a, rule: 0, why: `${a.title} itself sends you to ${b.title}.` };
  if (go(b, a)) return { first: b, rule: 0, why: `${b.title} itself sends you to ${a.title}.` };
  return null;
}
async function runCombined(sysKey, uid) {
  const sysAll = ALLCY().flatMap(c => c.systems);
  for (const s of sysAll) for (const k of s.checklists || []) await getItems(itemsFor(CL(k)));
  const all = sysAll.flatMap(s => s.checklists || []).filter(k => CL(k).verified);
  const mine = sysKey === 'all' ? all : sysAll.filter(s => s.key === sysKey).flatMap(s => s.checklists || []).filter(k => CL(k).verified);
  const pairs = [];
  for (let t = 0; t < 800 && pairs.length < 8; t++) { const a = CL(pick(mine)), b = CL(pick(all)); if (a === b || a.variant !== b.variant) continue; const d = decide(a, b); if (d && !pairs.some(p => (p.a === a && p.b === b) || (p.a === b && p.b === a))) pairs.push({ a, b, d }); }
  const S = screen({ runner: true }); const R = D.refs.rules.priority;
  if (!pairs.length) { S.show('<p>No pairs in this system can be ranked from the manuals alone.</p>', `<button class="btn ghost" data-go>Close</button>`); $('[data-go]', S.foot).onclick = () => closeS(S); return; }
  const steps = [{ teach: () => teach(S, `<div class="k">How to rank two failures</div><h1>The FCTM order</h1><div class="list">${R.slice(0, 4).map(q => `<div class="li"><span class="n">•</span><span>${esc(q.text)}</span></div>`).join('')}</div>${srcTag(R[0].src)}`, 'Start') }];
  pairs.forEach(({ a, b, d }) => { const opts = shuffle([a, b]); steps.push({ ask: () => ({ label: 'Two failures at once · which checklist first?', html: `<span class="tag ${opts[0].variant}">${opts[0].variant.toUpperCase()}</span>` + opts.map(c => `<div class="card"><b>${esc(c.title)}</b> ${srcTag({ manual: 'QRH', ref: c.ref, variant: c.variant })}${c.condition ? `<p class="soft" style="margin:6px 0 0">${bul(c.condition)}</p>` : ''}</div>`).join(''), options: opts.map(c => `${c.title} first`), correct: opts.indexOf(d.first), why: d.why + (d.rule ? ` FCTM: “${R[d.rule].text}”` : ''), src: d.rule ? R[d.rule].src : { manual: 'QRH', ref: d.first.ref, variant: d.first.variant } }) }); });
  const r = await runQueue(S, steps);
  await finishUnit(S, uid || `combined-${sysKey}`, 'Combined failures', `Right first time: ${r.firstRight} of ${r.asked}.`, []);
}

async function runReady(sysKey, uid) {
  const sys = ALLCY().flatMap(c => c.systems).filter(s => s.key === sysKey); const sy = sys[0];
  const keys = sys.flatMap(s => s.checklists || []).filter(k => CL(k).verified);
  const items = (await getItems([...new Set(sys.flatMap(s => s.items))])).filter(it => it?.max || it?.ng);
  const S = screen({ runner: true }); const res = new Map(); const steps = [];
  for (const k of shuffle(keys).slice(0, 6)) {
    const c = CL(k); const ix = crIdx(c); if (!ix.length) continue;
    const i = pick(ix);
    steps.push({ ask: () => nextStepAsk(c, i, `${c.title} · ${c.variant.toUpperCase()} · challenge and response`), onAnswer: (ok, t) => { if (!t) { res.set(c.title, ok); grade(`cl:${k}`, ok ? Rating.Good : Rating.Again); } } });
  }
  for (const it of shuffle(items).slice(0, 4)) { const v = it.max ? 'max' : 'ng'; const pool = await lightPool(it, v); steps.push({ ask: () => whichLight(it, pool, v), onAnswer: (ok, t) => { if (!t) { res.set(it.title, ok); grade(`c2i:${it.id}:${v}`, ok ? Rating.Good : Rating.Again); } } }); }
  await runQueue(S, shuffle(steps));
  const weak = [...res].filter(([, ok]) => !ok).map(([t]) => t);
  await markDone(uid || `ready-${sysKey}`); S.progress(1);
  S.show(`<div class="celebrate"><div class="big">${res.size - weak.length}/${res.size}</div><h1>Ready check · ${esc(sy.title)}</h1></div>${weak.length ? `<h2>Still weak</h2><div class="list">${weak.map(t => `<div class="li"><span class="n">!</span><span>${esc(t)}</span></div>`).join('')}</div><p class="muted" style="margin-top:8px">These come back first in your next sessions.</p>` : '<p class="soft">Nothing weak in this set.</p>'}`, `<button class="btn amb" data-go>Done</button>`);
  $('[data-go]', S.foot).onclick = () => closeS(S);
}

// reviews: mistakes first; a missed card repeats once in the session
// a light: which condition turns it on (wrong answers: the conditions of other lights in the same system)
function i2cAsk(it, pool, v) {
  const me = trigOf(it, v); const mine = me?.text; const others = [...new Set(pool.map(o => trigOf(o, v)?.text).filter(t => t && norm(t) !== norm(mine)))];
  if (!mine || others.length < 2) return null;
  const opts = shuffle([mine, ...pickLike(mine, others)]);
  return { ask: () => ({ label: 'Review · when does it come on?', q: shortName(it.title), html: `<div class="annun">${lamp(it)}</div>`, options: opts, correct: opts.indexOf(mine), why: it[v].quotes.map(q => q.text).join(' '), src: it[v].quotes[0]?.src }) };
}
const actText = l => l.text || [l.control, l.action].filter(Boolean).join(' . . . ');
// a one-line immediate action (wrong answers: immediate actions of other checklists)
function iaOneAsk(key, label) {
  const c = CL(key); const mine = iaLines(c).map(actText).join(' '); if (!mine) return null;
  const others = Object.keys(D.refs.checklists).filter(k => k !== key && CL(k).variant === c.variant).map(k => iaLines(CL(k)).map(actText).join(' ')).filter(t => t && t !== mine);
  if (others.length < 2) return null; const opts = shuffle([mine, ...pickLike(mine, [...new Set(others)])]);
  return { ask: () => ({ label, q: `${c.title}: what is the immediate action?`, options: opts, correct: opts.indexOf(mine), src: { manual: 'QRH', ref: c.ref, variant: c.variant } }) };
}
async function buildReview(id) {
  const [type, ...rest] = id.split(':');
  if (type === 'chk') { const [lid, i] = rest; const l = D.lessons.find(x => x.id === lid); const c = l?.check?.[+i]; return c && { ask: () => ({ label: `Review · lesson ${lid}`, q: c.prompt, options: c.options, correct: c.correct, src: l.builtFrom?.[0] }) }; }
  if (type === 'c2i' || type === 'i2c') {
    const [iid, v] = rest; const it = await getItem(iid); if (!it?.[v]) return null;
    const pool = await lightPool(it, v);
    if (type === 'i2c') return i2cAsk(it, pool, v); return { ask: () => whichLight(it, pool, v, 'Review · which light is this?') };
  }
  if (type === 'dif') return buildDif(rest);
  if (type === 'fx') { const f = (await factsData()).get(rest[0]); if (!f) return null; const st = factStep(f, 'Review');
    return st.order ? { run: S => st.teach(S) } : { ask: st.ask }; }
  if (type === 'c5t') { const t = (await c5Data()).typed.find(x => x.id === rest.join(':')); return t && { run: S => c5TypedStep(S, t, 'Review · typed recall') }; }
  if (type === 'c5d') { const d = (await c5Data()).tableDrills.find(x => x.id === rest.join(':')); return d && { run: S => c5TableStep(S, d, 'Review · table drill') }; }
  if (type === 'land') { const k = rest.join(':'); if (!CL(k)) return null; await getItems(itemsFor(CL(k))); return { ask: () => landAsk(k, 'Review · land now?') }; }
  if (type === 'ph') { const x = (await phData()).get(rest[0]); return x && { ask: () => phAsk(x, 'Review · when to act') }; }
  if (type === 'pt') { const t = (await ptData()).get(rest[0]); if (!t) return null; return { run: async S => { const ok = await panelTask(S, t, 'Review · on the panel'); await grade(id, ptRating(ok)); return ok === true; } }; }
  if (type === 'c3d') { const p = (await c3dData()).findPrompts.find(x => x.id === rest.join(':')); if (!p) return null; return { run: async S => { const ok = await c3dFindStep(S, p, 'Review · Find It in 3D'); await grade(id, ok ? Rating.Good : Rating.Again); return ok; } }; }
  const key = rest.join(':'); const c = CL(key); if (!c) return null;
  if (type === 'ia') return iaLines(c).length > 1 ? { order: key } : iaOneAsk(key, 'Review · immediate action items');
  if (type === 'fg') { const others = [...new Set((sysOf(key)?.checklists || []).filter(k => k !== key && CL(k).condition).map(k => CL(k).condition))].filter(t => norm(t) !== norm(c.condition || '')); if (!c.condition || others.length < 2) return null; const opts = shuffle([c.condition, ...shuffle(others).slice(0, 2)]); return { ask: () => ({ label: 'Review · what has happened?', q: c.title, options: opts, correct: opts.indexOf(c.condition), src: { manual: 'QRH', ref: c.ref, variant: c.variant } }) }; }
  if (type === 'cl') { const ix = crIdx(c); if (!ix.length) return null; const i = pick(ix); return { ask: () => nextStepAsk(c, i, `Review · ${c.title} · challenge and response`) }; }
  return null;
}
async function runReview(n, then, only) {
  if (only) { await factsData(); await ptData(); }
  const ids = (await dueCards()).filter(id => !only || cardSys(id) === only).slice(0, n);
  const S = screen({ runner: true }); let right = 0, total = 0; const steps = [];
  for (const id of ids) {
    const b = await buildReview(id); if (!b) continue;
    if (b.order) steps.push({ teach: async () => { total++; if (await iaDrill(S, b.order, 'Review · memory items')) right++; } });
    else if (b.run) steps.push({ teach: async () => { total++; if (await b.run(S)) right++; } });
    else steps.push({ ...b, onAnswer: (ok, t) => { if (!t) { total++; if (ok) right++; grade(id, ok ? Rating.Good : Rating.Again); } } });
  }
  if (steps.length && ids.some(i => i.startsWith('ia:')) && Math.random() < 0.25) { const cl = []; const cs = await coldSteps(S, cl); steps.unshift(...cs.slice(0, 2), { teach: async () => { await cs[2].teach(); total++; if (cl.every(x => x[2])) right++; } }); }
  if (!steps.length) { closeS(S); if (then) setTimeout(then, 260); return; }
  await runQueue(S, steps); S.progress(1);
  S.show(`<div class="celebrate"><div class="big">${right}/${total}</div><h1>Reviews done</h1><p class="muted">Missed cards come back sooner.</p></div>`, `<button class="btn amb" data-go>${then ? 'Next: new unit' : 'Done'}</button>`);
  $('[data-go]', S.foot).onclick = () => { history.back(); if (then) setTimeout(then, 260); };
}
async function runIA(keys) {
  const S = screen({ runner: true }); let right = 0;
  await runQueue(S, shuffle(keys).map(k => ({ teach: async () => { if (iaLines(CL(k)).length > 1) { if (await iaDrill(S, k)) right++; } else { const a = iaOneAsk(k, `Immediate action items · ${CL(k).variant.toUpperCase()}`); if (a) { const ok = await askP(S, a.ask()); grade(`ia:${k}`, ok ? Rating.Good : Rating.Again); if (ok) right++; } } } })));
  S.progress(1); S.show(`<div class="celebrate"><div class="big">${right}/${keys.length}</div><h1>Immediate action items</h1><p class="muted">Each one is now in your spaced reviews.</p></div>`, `<button class="btn amb" data-go>Done</button>`); $('[data-go]', S.foot).onclick = () => closeS(S);
}
async function runQB(key) {
  D.qb = D.qb || await j('data/qb.json'); const qs = shuffle(D.qb[key] || []).slice(0, 10); if (!qs.length) return;
  const S = screen({ runner: true });
  const r = await runQueue(S, qs.map(q => ({ ask: () => ({ label: `Question Bank · ${q.src} · not checked against the FCOM`, q: q.t, options: q.o, correct: q.a }) })));
  S.progress(1); S.show(`<div class="celebrate"><div class="big">${r.firstRight}/${r.asked}</div><h1>Question Bank practice</h1></div>`, `<button class="btn amb" data-go>Done</button>`); $('[data-go]', S.foot).onclick = () => closeS(S);
}

// ---------- reference screens (Look up) ----------
async function openItem(id) {
  const it = await getItem(id); if (!it) return;
  const st = storyFor(id); const x = it[V] || it.max || it.ng;
  const S = screen({ title: shortName(it.title) });
  const qrh = D.refs.ties.filter(t => t.from === id && t.type === 'qrh' && (!t.variant || t.variant === V)).map(t => t.to);
  const fails = Object.entries(D.refs.checklists).filter(([, c]) => c.variant === V && c.verified && qrh.includes(qrhId(c))).map(([k]) => k);
  const br = k => st?.branches.find(b => b.key === k);
  const sec = (k, icon) => br(k)?.quotes?.length ? `<h2>${esc(br(k).title)}</h2><div class="list">${br(k).quotes.map(q => `<div class="li"><span class="n">${icon}</span><span>${esc(q.text)} ${srcTag(q.src)}</span></div>`).join('')}</div>` : '';
  S.body.innerHTML = `<div class="wrap"><div class="annun">${lamp(it)}</div><h1>${esc(it.title)}</h1><p class="muted">${esc((x.location || '').toLowerCase())}</p>
  <h2>When it comes on</h2><div class="list">${x.quotes.map(q => `<div class="li"><span class="n">•</span><span>${esc(q.text)}</span></div>`).join('')}</div>${srcTag(x.quotes[0].src)}
  ${sec('why', '⚡')}${sec('auto', '⚙')}
  ${fails.length ? `<h2>What you do</h2>${fails.map(k => `<button class="row" data-fail="${k}"><span class="tag amb">QRH ${esc(CL(k).ref)}</span><b>${esc(CL(k).title)}</b><span class="chev">›</span></button>`).join('')}` : ''}
  ${sec('ground', '•')}${sec('test', '•')}${sec('dispatch', '•')}</div>`;
}
async function openFailureRef(key) {
  const c = CL(key); const lights = (await getItems(itemsFor(c))).filter(Boolean); const pgs = D.refs.qrhPages?.[qrhId(c)] || [];
  const S = screen({ title: `QRH ${c.ref}` });
  S.body.innerHTML = `<div class="wrap"><h1>${esc(c.title)}</h1>${lights.length ? `<div class="annun">${lights.map(it => `<button data-item="${it.id}" aria-label="${esc(it.title)}" style="padding:0">${lamp(it)}</button>`).join('')}</div>` : ''}
  ${c.condition ? `<p><b>Condition:</b> ${bul(c.condition)}</p>` : ''}${c.objective ? `<p><b>Objective:</b> ${esc(c.objective)}</p>` : ''}
  <div class="list">${c.lines.map(lineHTML).join('')}</div>${srcTag({ manual: 'QRH', ref: c.ref, variant: c.variant })}
  <button class="btn amb" data-learn style="margin:16px 0">Learn this failure</button>
  ${pgs.length ? `<details class="src"><summary>Checklist as printed (${pgs.length} page${pgs.length > 1 ? 's' : ''})</summary>${pgs.map(p => `<img class="page" loading="lazy" src="${p.img}" alt="QRH ${esc(p.ref)}">`).join('')}</details>` : ''}</div>`;
  $('[data-learn]', S.body).onclick = () => runFailure(key);
}

// ---------- light questions: other lights of the same system, trigger condition only ----------
const isLight = o => o && ['light', 'alert'].includes(o.kind);
function trig(t) {
  let x = norm(t).replace(/^(Illuminated|Displayed)\s*(\([^)]*\))?\s*[–-]\s*/, '').replace(/^•\s*steady\s*[–-]?\s*/, '');
  x = x.split(/\s•\s*blinking\b|\s?Note:|\s\(see Note\)/)[0].replace(/[\s•;,]+$/, '').replace(/\.$/, '');
  return x;
}
function trigOf(it, v) { const qs = it?.[v]?.quotes || []; const q = qs.find(q => /^(Illuminated|Displayed)/.test(q.text)) || (qs[0] && !/^Extinguished/.test(qs[0].text) ? qs[0] : null); return q ? { text: trig(q.text), src: q.src } : null; }
const sysLights = id => { const c = COURSE().find(c => c.parts.some(p => p.units.some(u => u.kind === 'lights' && u.items.includes(id)))); return c ? [...new Set(c.parts.flatMap(p => p.units).filter(u => u.kind === 'lights').flatMap(u => u.items))] : []; };
async function lightPool(it, v) {
  let ids = sysLights(it.id);
  if (ids.length < 4) ids = [...ids, ...(await loadChapter(it.chapter)).filter(isLight).map(o => o.id)];
  const os = (await getItems([...new Set(ids)])).filter(o => isLight(o) && o.id !== it.id && o[v] && o.title !== it.title);
  return os;
}
function pickLike(ans, cands, n = 2) { const L = ans.length; return shuffle(cands.slice().sort((a, b) => Math.abs(a.length - L) - Math.abs(b.length - L)).slice(0, n + 2)).slice(0, n); }
async function guessAsk(it, v) {
  const me = trigOf(it, v); if (!me || me.text.length < 8) return null;
  const others = [...new Set((await lightPool(it, v)).map(o => trigOf(o, v)?.text).filter(t => t && t.length >= 8 && norm(t) !== norm(me.text)))];
  if (others.length < 2) return null;
  const opts = shuffle([me.text, ...pickLike(me.text, others)]);
  return { guess: true, label: `Guess first${it.max && it.ng ? '' : it.max ? ' · MAX' : ' · NG'}`, q: 'What turns this on?', html: `<div class="annun">${lamp(it)}</div>`, options: opts, correct: opts.indexOf(me.text), src: me.src };
}

// ---------- MAX and NG together: shared once, differences highlighted ----------
const condsV = (it, v) => it?.[v]?.quotes || [];
const tokens = t => String(t).match(/\S+/g) || [];
function lcs(a, b, eq = (x, y) => x === y) {
  const n = a.length, m = b.length, T = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i][j] = eq(a[i], b[j]) ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
  const ops = []; let i = 0, j = 0;
  while (i < n && j < m) { if (eq(a[i], b[j])) { ops.push(['=', a[i], b[j]]); i++; j++; } else if (T[i + 1][j] >= T[i][j + 1]) ops.push(['-', a[i++]]); else ops.push(['+', b[j++]]); }
  while (i < n) ops.push(['-', a[i++]]); while (j < m) ops.push(['+', b[j++]]);
  return ops;
}
function wdiff(a, b) {
  const ops = lcs(tokens(a), tokens(b)); let A = [], B = [];
  for (const [o, x] of ops) { if (o === '=') { A.push(esc(x)); B.push(esc(x)); } else if (o === '-') A.push(`<mark class="dmax">${esc(x)}</mark>`); else B.push(`<mark class="dng">${esc(x)}</mark>`); }
  return [A.join(' '), B.join(' ')];
}
const jac = (a, b) => { const A = new Set(tokens(a.toLowerCase())), B = new Set(tokens(b.toLowerCase())); let n = 0; A.forEach(x => B.has(x) && n++); return n / (A.size + B.size - n || 1); };
// align two quote lists: same text once, near matches paired, the rest single
function alignQuotes(qa, qb) {
  const usedB = new Set(), out = [];
  for (const q of qa) { const k = qb.findIndex((x, i) => !usedB.has(i) && norm(x.text) === norm(q.text)); if (k >= 0) { usedB.add(k); out.push({ both: q, other: qb[k] }); } else out.push({ max: q }); }
  for (const o of out) if (o.max) { let best = -1, bs = 0.45; qb.forEach((x, i) => { if (!usedB.has(i)) { const sc = jac(o.max.text, x.text); if (sc > bs) { bs = sc; best = i; } } }); if (best >= 0) { usedB.add(best); o.ng = qb[best]; } }
  qb.forEach((x, i) => { if (!usedB.has(i)) out.push({ ng: x }); });
  return out;
}
const norm = t => String(t || '').replace(/\s+/g, ' ').trim();
const TAGS = { max: '<span class="tag max">MAX</span>', ng: '<span class="tag ng">NG</span>', both: '<span class="tag both">MAX = NG</span>' };
function pairHTML(o) {
  if (o.both) return `<div class="card">${TAGS.both}<p style="margin:6px 0">“${esc(o.both.text)}”</p>${srcTag(o.both.src)} ${srcTag(o.other.src)}</div>`;
  if (o.max && o.ng) { const [a, b] = wdiff(o.max.text, o.ng.text); return `<div class="card diff">${TAGS.max}<p style="margin:6px 0">“${a}”</p>${srcTag(o.max.src)}<hr>${TAGS.ng}<p style="margin:6px 0">“${b}”</p>${srcTag(o.ng.src)}</div>`; }
  const q = o.max || o.ng, v = o.max ? 'max' : 'ng';
  return `<div class="card diff">${TAGS[v]} <span class="muted">${v === 'max' ? 'not in the NG FCOM' : 'not in the MAX FCOM'}</span><p style="margin:6px 0">“${esc(q.text)}”</p>${srcTag(q.src)}</div>`;
}
const pairDifs = al => al.filter(o => !o.both).flatMap(o => o.max && o.ng ? [{ text: o.ng.text, ans: 'NG', why: `MAX: “${o.max.text}”` }] : [{ text: (o.max || o.ng).text, ans: o.max ? 'MAX' : 'NG', why: o.max ? 'Only the MAX FCOM says this.' : 'Only the NG FCOM says this.' }]);
function lightConds(it) {
  const a = condsV(it, 'max'), b = condsV(it, 'ng'), li = (qs, f = q => esc(q.text)) => `<div class="list">${qs.map(q => `<div class="li"><span class="n">•</span><span>${f(q)}${q.someInstallations ? ' <span class="tag">SOME INSTALLATIONS</span>' : ''}</span></div>`).join('')}</div>`;
  if (a.length && !b.length) return `${TAGS.max} <span class="muted">MAX only</span>${li(a)}${srcTag(a[0].src)}`;
  if (b.length && !a.length) return `${TAGS.ng} <span class="muted">NG only</span>${li(b)}${srcTag(b[0].src)}`;
  const ja = a.map(q => q.text).join(' '), jb = b.map(q => q.text).join(' ');
  if (norm(ja) === norm(jb)) return `${TAGS.both}${li(a)}${srcTag(a[0].src)} ${srcTag(b[0].src)}`;
  const [x, y] = wdiff(ja, jb);
  return `<div class="card diff">${TAGS.max}<p style="margin:6px 0">${x}</p>${srcTag(a[0].src)}<hr>${TAGS.ng}<p style="margin:6px 0">${y}</p>${srcTag(b[0].src)}</div>`;
}
function difItem(it) {
  const a = condsV(it, 'max'), b = condsV(it, 'ng');
  if (!a.length || !b.length) return [{ text: (a[0] || b[0]).text, ans: a.length ? 'MAX' : 'NG', why: a.length ? 'This light is in the MAX FCOM only.' : 'This light is in the NG FCOM only.' }];
  return pairDifs(alignQuotes(a, b));
}
const typeTag = u => u.max && u.ng ? `<span class="tag max">MAX ${esc(u.refs.max)}</span> <span class="tag ng">NG ${esc(u.refs.ng)}</span>` : u.max ? `<span class="tag max">MAX only · ${esc(u.refs.max)}</span>` : `<span class="tag ng">NG only · ${esc(u.refs.ng)}</span>`;
// checklists, line by line
const clLines = c => [...(c.condition ? [{ t: 'cond', text: 'Condition: ' + c.condition }] : []), ...c.lines.filter(x => x.t !== 'end')];
const lineKey = x => x.t === 'divider' ? '----' : norm(x.t === 'cond' ? x.text : lineText(x));
function compareHTML(a, b) {
  const ops = lcs(clLines(a), clLines(b), (x, y) => lineKey(x) === lineKey(y));
  const same = ops.every(o => o[0] === '=');
  const row = (x, cls = '') => x.t === 'cond' ? `<div class="li ${cls}"><span class="n"></span><span>${bul(x.text)}</span></div>` : lineHTML(x).replace(/^<div class="(li|k|muted)/, m => m + (cls ? ' ' + cls : ''));
  const body = []; for (let i = 0; i < ops.length; i++) {
    const o = ops[i];
    if (o[0] === '=') { body.push(row(o[1])); continue; }
    const mx = [], ng = []; while (i < ops.length && ops[i][0] !== '=') { (ops[i][0] === '-' ? mx : ng).push(ops[i][1]); i++; } i--;
    mx.forEach((x, k) => { const y = ng[k]; if (y && x.t !== 'divider' && y.t !== 'divider') { const [p, q] = wdiff(lineKey(x), lineKey(y)); body.push(`<div class="li dmaxl"><span class="n">${TAGS.max}</span><span>${p}</span></div><div class="li dngl"><span class="n">${TAGS.ng}</span><span>${q}</span></div>`); } else body.push(`<div class="li dmaxl"><span class="n">${TAGS.max}</span><span>${esc(lineKey(x))}</span></div>`); });
    ng.slice(mx.length).forEach(y => body.push(`<div class="li dngl"><span class="n">${TAGS.ng}</span><span>${esc(lineKey(y))}</span></div>`));
    mx.forEach((x, k) => { if (ng[k] && (x.t === 'divider' || ng[k].t === 'divider')) body.push(`<div class="li dngl"><span class="n">${TAGS.ng}</span><span>${esc(lineKey(ng[k]))}</span></div>`); });
  }
  return `<div class="k">MAX and NG side by side</div><h1>${esc(a.title)}</h1><p>${srcTag({ manual: 'QRH', ref: a.ref, variant: 'max' })} ${srcTag({ manual: 'QRH', ref: b.ref, variant: 'ng' })}</p>
    ${same ? `<p>${TAGS.both} Every line is the same on both.</p>` : '<p class="soft">Shared lines show once. <mark class="dmax">MAX</mark> and <mark class="dng">NG</mark> words that differ are highlighted.</p>'}<div class="list">${body.join('')}</div>`;
}
function difFail(a, b) {
  const ops = lcs(clLines(a), clLines(b), (x, y) => lineKey(x) === lineKey(y)), out = [];
  for (const o of ops) if (o[0] !== '=' && o[1].t !== 'divider' && o[1].t !== 'cond') out.push({ text: lineKey(o[1]), ans: o[0] === '-' ? 'MAX' : 'NG', why: o[0] === '-' ? `This line is in the MAX checklist (QRH ${a.ref}), not the NG one.` : `This line is in the NG checklist (QRH ${b.ref}), not the MAX one.` });
  return out.filter((x, i, A) => A.findIndex(y => y.text === x.text) === i);
}
async function runFailure2(u) {
  if (VF !== 'both' && u[VF]) return withV(VF, () => runFailure(u[VF], null, u));
  const key = u.max || u.ng, other = u.max && u.ng ? u.ng : null;
  await withV(CL(key).variant, () => runFailure(key, other, u));
}
async function runLesson2(u) {
  if (VF !== 'both' && u[VF] && u.max !== u.ng) return withV(VF, () => runLesson(u[VF], u));
  if (!u.ng || !u.max || u.max === u.ng) return withV(u.max ? 'max' : 'ng', () => runLesson(u.max || u.ng, u));
  const A = D.lessons.find(x => x.id === u.max), B = D.lessons.find(x => x.id === u.ng);
  await getItems([...A.ties, ...B.ties].filter(t => t.startsWith('item.')));
  const S = screen({ runner: true }); const steps = []; const al = alignQuotes(A.teach.quotes, B.teach.quotes); const difs = pairDifs(al);
  steps.push({ ask: () => ({ guess: true, label: `Lesson ${A.id} · MAX and NG`, q: A.hook.question, options: A.hook.options, correct: A.hook.correct }) });
  const [pa, pb] = wdiff(A.teach.prose, B.teach.prose);
  const c3d2 = await c3dData().catch(() => null);
  const c3z2 = c3dZoneForLesson(A.id, c3d2);
  const c3v2 = c3dVideosForLesson(A.id, c3d2);
  steps.push({ teach: () => teach(S, `<div class="k">Lesson ${esc(A.id)} · MAX and NG</div><h1>${esc(A.title)}</h1>${B.title !== A.title ? `<p class="soft" style="margin:-4px 0 10px">${TAGS.ng} ${esc(B.title)}</p>` : ''}${c3dLaunchHTML(c3z2, c3v2, A.id)}<div class="card diff">${TAGS.max}<p style="font-size:16px;margin:6px 0">${pa}</p><hr>${TAGS.ng}<p style="font-size:16px;margin:6px 0">${pb}</p></div><p class="soft">Highlighted words are where the two FCOMs differ.</p>${A.schematic && schOk(A.schematic) ? `<h2>See it happen · MAX</h2>${schematic(A.schematic, null, 'max')}` : ''}${B.schematic ? `<h2>See it happen · NG</h2>${schematic(B.schematic, null, 'ng')}` : ''}`) });
  al.forEach((o, i) => steps.push({ teach: () => teach(S, `<div class="k">In the manuals' words · ${i + 1} of ${al.length}</div>${pairHTML(o)}`) }));
  if (difs.length) steps.push({ teach: () => teach(S, `<div class="k">What differs</div><h1>${difs.length} difference${difs.length > 1 ? 's' : ''}</h1>${al.filter(o => !o.both).map(pairHTML).join('')}`) });
  const aids = [...new Set([A.memoryAid?.text, B.memoryAid?.text].filter(Boolean))];
  if (aids.length) steps.push({ teach: () => teach(S, `<div class="k">Remember it</div><div class="aid"><div class="tagline">MEMORY AID · NOT MANUAL TEXT</div>${aids.map((t, i) => `<p style="font-size:20px;font-weight:700;margin:8px 0 0">${aids.length > 1 ? (i ? TAGS.ng : TAGS.max) + ' ' : ''}${esc(t)}</p>`).join('')}</div>`) });
  const tk = [...new Set([...A.takeaways, ...B.takeaways])];
  steps.push({ teach: () => teach(S, `<div class="k">Takeaways</div><div class="list">${tk.map(t => `<div class="li"><span class="n">✓</span><span>${esc(t)}</span></div>`).join('')}</div>`) });
  const checks = []; const seen = new Set();
  for (const [L, v] of [[A, 'max'], [B, 'ng']]) (L.check || []).forEach((c, i) => {
    const twin = (v === 'max' ? B : A).check?.find(x => x.prompt === c.prompt);
    const same = twin && twin.options[twin.correct] === c.options[c.correct];
    if (same && seen.has(c.prompt)) return; seen.add(c.prompt);
    checks.push({ id: `chk:${L.id}:${i}`, prompt: same ? c.prompt : `${v.toUpperCase()}: ${c.prompt}`, c, src: L.builtFrom?.[0] });
  });
  checks.forEach(k => steps.push({ ask: () => ({ label: 'Check', q: k.prompt, options: k.c.options, correct: k.c.correct, src: k.src }), onAnswer: (ok, t) => { if (!t) grade(k.id, ok ? Rating.Good : Rating.Again); } }));
  difs.slice(0, 4).forEach((d, i) => steps.push({ ask: () => ({ label: 'MAX or NG?', q: 'Which FCOM says this?', html: `<div class="card">“${esc(d.text)}”</div>`, options: ['MAX', 'NG', 'Both'], correct: ['MAX', 'NG', 'Both'].indexOf(d.ans), why: d.why }), onAnswer: (ok, t) => { if (!t) grade(`dif:l:${u.id}:${i}`, ok ? Rating.Good : Rating.Again); } }));
  steps.push(...await lessonExtras(S, u, A.title));
  const r = await runQueue(S, steps); await recapStep(S, LESSON_MISSES).teach(); LESSON_MISSES = [];
  const its = [...new Set([...A.ties, ...B.ties])].filter(t => t.startsWith('item.'));
  await finishUnit(S, u.id, A.title, r.asked ? `Right first time: ${r.firstRight} of ${r.asked}.` : '', [...checks.map(k => k.id), ...difs.slice(0, 4).map((_, i) => `dif:l:${u.id}:${i}`), ...its.flatMap(t => ['max', 'ng'].filter(v => D.items.get(t)?.[v]).map(v => `c2i:${t}:${v}`))]);
}
async function buildDif(rest) {
  const [kind, ...r] = rest; const ask = d => d && { ask: () => ({ label: 'Review · MAX or NG?', q: kind === 'f' ? 'Which checklist has this line?' : 'Which aircraft does this wording belong to?', html: `<div class="card">“${esc(d.text)}”</div>`, options: ['MAX', 'NG', 'Both'], correct: ['MAX', 'NG', 'Both'].indexOf(d.ans), why: d.why }) };
  if (kind === 'l') { const u = COURSE().flatMap(c => c.parts.flatMap(p => p.units)).find(x => x.kind === 'lesson2' && x.id === r[0]); if (!u) return null; const A = D.lessons.find(x => x.id === u.max), B = D.lessons.find(x => x.id === u.ng); return ask(pairDifs(alignQuotes(A.teach.quotes, B.teach.quotes))[+r[1]]); }
  if (kind === 'it') { const it = await getItem(r[0]); return it && ask(difItem(it)[+r[1]]); }
  if (kind === 'f') { const [a, b] = r[0].split('|'); return CL(a) && CL(b) ? ask(difFail(CL(a), CL(b))[+r[1]]) : null; }
  return null;
}

// ---------- failures to expect: how each failure shows up, and the first move ----------
const GROUP_TXT = {
  memory: 'Immediate action items first, from memory. Then the PF calls for the checklist.',
  alert: 'A light or alert names the failure. The PF calls for the checklist when the flight path is under control.',
  notice: 'No light in the app links to these. Learn the condition so you recognise it.',
  sent: 'Another checklist sends you here. Know which ones.'
};
const firstMove = u => u.ia ? `From memory: ${u.first}` : `Call for the ${u.title} checklist`;
const condShort = t => { const x = String(t || '').replace(/\s+/g, ' '); return x.length > 96 ? x.slice(0, 94) + '…' : x; };
function failSub(u) {
  if (u.kind === 'failure2') return `${typeTag(u)}${u.same ? ' <span class="tag both">same</span>' : ''} ${failSub({ ...u, kind: 'failure' })}`;
  const land = u.land ? ' <span class="tag">nearest suitable airport</span>' : '';
  if (u.group === 'memory') return `<span class="tag amb">memory items</span> ${esc(u.seeT.length ? u.seeT.map(shortName).join(', ') : condShort(u.when))}${land}`;
  if (u.group === 'alert') return `You see: ${esc(u.seeT.map(shortName).join(', '))}${land}`;
  if (u.group === 'sent') return `From: ${esc(u.sentFrom.slice(0, 3).join(', '))}${land}`;
  return `${esc(condShort(u.when))}${land}`;
}
async function runBrief(unit) {
  const cs = COURSE().find(c => c.key === unit.sys); const groups = cs.parts.filter(p => p.group);
  const fu = groups.flatMap(p => p.units); const by = Object.fromEntries(fu.map(u => [u.id, u]));
  await getItems([...new Set(fu.flatMap(u => u.see))]);
  const lampsOf = u => u.see.map(id => D.items.get(id)).filter(Boolean);
  const nnc = (D.refs.rules.nnc || []).filter(q => q.src.variant === 'max');
  const S = screen({ runner: true }); const steps = [];
  steps.push({ teach: () => teach(S, `<div class="k">Failures to expect · MAX and NG</div><h1>${esc(cs.title)}</h1>
    <p style="font-size:16px">The instructor can give you any of these ${fu.length} failures. How a failure shows up tells you your first move.</p>
    <div class="list">${groups.map(p => `<div class="li"><span class="n">${p.units.length}</span><span><b>${esc(p.title)}</b><br><span class="muted">${esc(GROUP_TXT[p.group])}</span></span></div>`).join('')}</div>
    ${nnc.length ? `<details class="src" open><summary>QRH checklist instructions</summary>${nnc.map(q => `<p>“${esc(q.text)}”</p>`).join('')}<p>${srcTag(nnc[0].src)}</p></details>` : ''}`, 'Show me') });
  for (const p of groups) steps.push({ teach: () => teach(S, `<div class="k">${esc(p.title)} · ${p.units.length}</div><p class="soft">${esc(GROUP_TXT[p.group])}</p>
    ${p.units.map(u => `<div class="card"><button class="row" data-fail="${esc(u.id)}" style="margin:0 0 6px"><b>${esc(u.title)}</b><span>${u.kind === 'failure2' ? typeTag(u) : `<span class="tag amb">QRH ${esc(u.ref)}</span>`}</span></button>
      ${u.see.length ? `<div class="annun">${lampsOf(u).map(it => lamp(it)).join('')}</div>` : u.when ? `<p class="soft" style="margin:4px 0">${bul(u.when)}</p>` : ''}
      ${u.group === 'sent' ? `<p style="margin:6px 0 0"><b>Sent here by:</b> ${esc(u.sentFrom.join(', '))}</p>` : `<p style="margin:6px 0 0"><b>First move:</b> ${esc(firstMove(u))}</p>`}
      ${u.land ? '<p class="muted" style="margin:4px 0 0">The checklist has a land at the nearest suitable airport step.</p>' : ''}</div>`).join('')}`) });
  // scenarios: from what you see, name the failure, then pick the first move
  const pool = fu.filter(u => u.group !== 'sent');
  const usable = pool.filter(u => u.see.length || (u.when && !u.when.toUpperCase().includes(u.title.toUpperCase())));
  for (const u of shuffle(usable).slice(0, 8)) {
    const others = shuffle(pool.filter(o => o.id !== u.id && baseTitle(o.title) !== baseTitle(u.title))).filter((o, i, a) => a.findIndex(x => baseTitle(x.title) === baseTitle(o.title)) === i);
    if (others.length < 2) continue;
    const t = shuffle([u.title, ...others.slice(0, 2).map(o => o.title)]);
    const scene = u.see.length ? `<div class="annun">${lampsOf(u).map(it => lamp(it)).join('')}</div>` : `<div class="card">${bul(u.when)}</div>`;
    steps.push({ ask: () => ({ label: 'Scenario · in the sim', q: u.see.length ? 'This comes on. What has failed?' : 'You notice this. What has failed?', html: scene, options: t, correct: t.indexOf(u.title), src: { manual: 'QRH', ref: u.ref, variant: CL(u.id).variant } }), onAnswer: (ok, tr) => { if (!tr) grade(`fg:${u.id}`, ok ? Rating.Good : Rating.Again); } });
    const fm = [...new Set(others.map(firstMove))].filter(x => x !== firstMove(u));
    const mix = others.filter(o => o.ia !== u.ia).map(firstMove).slice(0, 1).concat(fm).filter((x, i, a) => a.indexOf(x) === i).slice(0, 2);
    const o2 = shuffle([firstMove(u), ...mix]);
    steps.push({ ask: () => ({ label: `Scenario · ${u.title}`, q: 'What is your first move?', html: scene, options: o2, correct: o2.indexOf(firstMove(u)), why: GROUP_TXT[u.group], src: u.ia ? { manual: 'QRH', ref: u.ref, variant: CL(u.id).variant } : nnc[2]?.src }) });
  }
  const r = await runQueue(S, steps);
  await finishUnit(S, unit.id, unit.title, r.asked ? `Right first time: ${r.firstRight} of ${r.asked}.` : '', usable.map(u => `fg:${u.id}`));
}

// ---------- ordering drills: memory items and checklist build ----------
function orderTask(S, { label, q, html = '', lines, src }) {
  return new Promise(done => {
    let order = shuffle(lines.map((t, i) => ({ t, i })));
    if (lines.length > 1 && order.every((x, k) => x.t === lines[k])) order.push(order.shift());
    const row = x => `<div class="orow" data-t="${esc(x.t)}"><span class="grip" aria-hidden="true">⋮⋮</span><span class="n"></span><span class="ot">${esc(x.t)}</span><span class="ud"><button data-up aria-label="Move up">▲</button><button data-dn aria-label="Move down">▼</button></span></div>`;
    S.show(`<div class="k">${esc(label)}</div><div class="q">${esc(q)}</div>${html}<p class="muted">Drag each line by its handle into order, or use the arrows.</p><div class="olist">${order.map(row).join('')}</div>`, `<button class="btn amb" data-go>Check</button>`);
    const box = $('.olist', S.body); const rows = () => $$('.orow', box);
    const renum = () => rows().forEach((r, k) => { $('.n', r).textContent = k + 1; });
    renum();
    const flipMove = fn => { const st = FLIP && !RM ? FLIP.getState(rows()) : null; fn(); renum(); if (st) FLIP.from(st, { duration: T.fb, ease: 'power2.out' }); };
    rows().forEach(r => {
      $('[data-up]', r).onclick = () => { const p = r.previousElementSibling; if (p) flipMove(() => box.insertBefore(r, p)); };
      $('[data-dn]', r).onclick = () => { const n = r.nextElementSibling; if (n) flipMove(() => box.insertBefore(n, r)); };
      if (DRAG && G) DRAG.create(r, {
        type: 'y', trigger: $('.grip', r), zIndexBoost: true, cursor: 'grab',
        onPress() { r.classList.add('drag'); },
        onDrag() {
          const me = r.getBoundingClientRect(), cy = (me.top + me.bottom) / 2;
          const p = r.previousElementSibling, n = r.nextElementSibling; let other = null, before = true;
          if (p) { const b = p.getBoundingClientRect(); if (cy < b.top + b.height / 2) other = p; }
          if (!other && n) { const b = n.getBoundingClientRect(); if (cy > b.top + b.height / 2) { other = n; before = false; } }
          if (!other) return;
          const top0 = r.getBoundingClientRect().top; const st = FLIP && !RM ? FLIP.getState(other) : null;
          before ? box.insertBefore(r, other) : box.insertBefore(other, r);
          const top1 = r.getBoundingClientRect().top; G.set(r, { y: '+=' + (top0 - top1) }); this.update();
          if (st) FLIP.from(st, { duration: T.fb, ease: 'power1.out' }); renum();
        },
        onRelease() { r.classList.remove('drag'); G.to(r, { y: 0, duration: RM ? 0 : T.fb, ease: 'power2.out' }); }
      });
    });
    $('[data-go]', S.foot).onclick = () => {
      const got = rows().map(r => r.dataset.t); const ok = got.every((t, k) => t === lines[k]);
      rows().forEach((r, k) => { r.classList.add(got[k] === lines[k] ? 'okr' : 'nor'); $('.ud', r).remove(); DRAG?.get(r)?.kill(); });
      const settle = () => {
        flipMove(() => { const m = new Map(rows().map(r => [r, r.dataset.t])); const used = new Set(); lines.forEach(t => { const r = [...m.keys()].find(x => !used.has(x) && m.get(x) === t); used.add(r); box.append(r); }); });
        rows().forEach((r, k) => { const was = got.indexOf(r.dataset.t); r.classList.toggle('okr', was === k); r.classList.toggle('nor', was !== k); if (was !== k) $('.ot', r).insertAdjacentHTML('beforeend', `<br><span class="muted">You had it at ${was + 1}</span>`); });
      };
      setTimeout(settle, RM ? 0 : 450);
      S.foot.className = 'foot ' + (ok ? 'ok' : 'no');
      S.foot.innerHTML = `<div class="wrap"><div class="fbh">${ok ? 'Correct order' : 'Not in order: here is the right order'}</div>${src ? `<p>${srcTag(src)}</p>` : ''}<button class="btn ${ok ? 'grn' : 'red'}" data-go>Continue</button></div>`;
      anim(g => g.from(S.foot.querySelector('.wrap'), { y: 20, opacity: 0, duration: T.fb }));
      $('[data-go]', S.foot).onclick = () => done(ok);
    };
  });
}

const iaOrder = c => iaLines(c).map(lineText);
async function iaDrill(S, k, label = 'Immediate action items') {
  const c = CL(k); const ok = await orderTask(S, { label: `${label} · ${c.variant.toUpperCase()}`, q: c.title, lines: iaOrder(c), src: { manual: 'QRH', ref: c.ref, variant: c.variant } });
  await grade(`ia:${k}`, ok ? Rating.Good : Rating.Again); return ok;
}
function clChunks(c, size = 6) { const acts = c.lines.filter(isAct).map(lineText); const out = []; for (let i = 0; i < acts.length; i += size) out.push({ from: i, lines: acts.slice(i, i + size) }); return out.filter(x => x.lines.length > 1 && new Set(x.lines).size === x.lines.length); }
async function runBuild(keys) {
  const S = screen({ runner: true }); let right = 0, total = 0; const steps = [];
  for (const k of keys) { const c = CL(k); const full = clChunks(c); const ch = full.length > 3 ? [full[0], ...shuffle(full.slice(1)).slice(0, 2)].sort((x, y) => x.from - y.from) : full; let allOk = true;
    ch.forEach((x, n) => steps.push({ teach: async () => { const ok = await orderTask(S, { label: `Checklist build · ${c.variant.toUpperCase()} · part ${full.indexOf(x) + 1} of ${full.length}`, q: c.title, html: x.from ? `<p class="muted">Starts after: ${esc(c.lines.filter(isAct).map(lineText)[x.from - 1])}</p>` : '', lines: x.lines, src: { manual: 'QRH', ref: c.ref, variant: c.variant } }); total++; if (ok) right++; else allOk = false; if (n === ch.length - 1) await grade(`cl:${k}`, allOk ? Rating.Good : Rating.Again); } })); }
  await runQueue(S, steps); S.progress(1);
  S.show(`<div class="celebrate"><div class="big">${right}/${total}</div><h1>Checklist build</h1><p class="muted">Parts in the right order.</p></div>`, `<button class="btn amb" data-go>Done</button>`); $('[data-go]', S.foot).onclick = () => closeS(S);
}

// ---------- sim session: failures arrive, you act, then a debrief ----------

// ---------- master caution entry (FCOM Warning Systems: system annunciators and related amber lights) ----------
const SIXPACK = [['FLT CONT', 'ELEC'], ['IRS', 'APU'], ['FUEL', 'OVHT/DET'], ['ANTI-ICE', 'ENG'], ['HYD', 'OVERHEAD'], ['DOORS', 'AIR COND']];
const ANN_LIGHTS = {
  ng: { 'FUEL': ['LOW PRESSURE', 'FILTER BYPASS'], 'OVHT/DET': ['ENG 1 OVERHEAT', 'ENG 2 OVERHEAT', 'APU DET INOP'], 'ANTI-ICE': ['WINDOW OVERHEAT', 'PROBE HEAT', 'COWL ANTI-ICE'], 'ENG': ['REVERSER', 'EEC ALTN MODE', 'ENGINE CONTROL'], 'AIR COND': ['DUAL BLEED', 'WING-BODY OVERHEAT', 'BLEED TRIP OFF', 'AUTO FAIL', 'OFF SCHED DESCENT', 'ZONE TEMP', 'PACK'] },
  max: { 'FUEL': ['LOW PRESSURE', 'FILTER BYPASS'], 'OVHT/DET': ['ENG 1 OVERHEAT', 'ENG 2 OVERHEAT', 'APU DET INOP'], 'ANTI-ICE': ['WINDOW OVERHEAT', 'PROBE HEAT', 'ENG ANTI-ICE', 'COWL ANTI-ICE', 'COWL VALVE', 'WING L/R VALVE'], 'ENG': ['REVERSER LIMITED', 'EEC ALTN MODE', 'ENGINE CONTROL', 'REVERSER COMMAND', 'REVERSER AIR/GND'], 'AIR COND': ['ZONE TEMP', 'DUAL BLEED', 'PACK', 'WING-BODY OVERHEAT', 'BLEED', 'AUTO FAIL', 'OFF SCHED DESCENT'] } };
const SYS_ANN = { fuel: ['FUEL'], press: ['AIR COND'], engine: ['ENG', 'OVHT/DET'], pitot: ['ANTI-ICE'] };
const normL = t => shortName(t).toUpperCase().replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
function annFor(c, v, sysKey) {
  const names = (c.see || []).map(id => D.items.get(id)).filter(Boolean).map(it => normL(it.title));
  // fuel pump LOW PRESSURE: MASTER CAUTION needs one center light for 10 s or two lights in one main tank (FCOM 12.10); a single main light shows only on recall. The checklist covers all cases, so no master caution entry.
  if (sysKey === 'fuel' && names.some(n => n.includes('LOW PRESSURE'))) return null;
  for (const a of SYS_ANN[sysKey] || []) for (const L of ANN_LIGHTS[v][a] || []) if (names.some(n => n === L || n.endsWith(' ' + L) || n.startsWith(L + ' '))) return a;
  return null;
}
const sixHTML = lit => `<div class="six">${[0, 1].map(side => `<div class="sixp">${SIXPACK.slice(side * 3, side * 3 + 3).flat().map(n => `<div class="lamp amber${n === lit ? ' on' : ''}">${n}</div>`).join('')}</div>`).join('')}</div>`;
function mcEntry(S, ann) {
  return new Promise(r => {
    S.show(`<div class="mc-stage"><div class="k">A caution comes on</div>
      <button class="lamp amber on mcbtn" data-mc>MASTER<br>CAUTION</button>${sixHTML(ann)}
      <p class="soft" style="margin-top:12px">Read the system annunciator. Then push MASTER CAUTION to reset it.</p></div>`, '');
    S.body.closest('.screen')?.classList.add('mc-dim');
    $('[data-mc]', S.body).onclick = e => { const b = e.currentTarget; b.classList.remove('on'); $$('.six .lamp', S.body).forEach(l => l.classList.remove('on'));
      S.body.closest('.screen')?.classList.remove('mc-dim'); setTimeout(r, 450); };
  });
}
async function runSim(sysKey) {
  const v = Math.random() < 0.5 ? 'max' : 'ng'; const cy = ALLCY().find(c => c.variant === v);
  const keys = cy.systems.filter(s => sysKey === 'all' || s.key === sysKey).flatMap(s => s.checklists || []).filter(k => CL(k).verified && CL(k).condition);
  const pool = keys.filter(k => CL(k).see?.length || CL(k).lines.some(x => x.immediate));
  if (pool.length < 3) return;
  for (const k of keys) await getItems(itemsFor(CL(k)));
  const a = CL(pick(pool)); let b = null, d = null;
  for (const k of shuffle(cy.systems.flatMap(s => s.checklists || []).filter(k => CL(k).verified && CL(k).condition))) { const c = CL(k); if (c === a || c.title === a.title) continue; const r = decide(a, c); if (r) { b = c; d = r; break; } }
  const S = screen({ runner: true }); const log = []; const t0 = Date.now(); const steps = []; const sm = { tfa: null, wrong: 0, ref: {} };
  const scene = sceneOf; const qt = new Map(); for (const c of [a, b].filter(Boolean)) qt.set(c, shuffle(await qrhTasks(c, v))[0]);
  const fm = c => c.lines.some(x => x.immediate) ? `From memory: ${lineText(iaLines(c)[0])}` : `Call for the ${c.title} checklist`;
  const sysOfC = c => cy.systems.find(sy => (sy.checklists || []).some(k => CL(k) === c))?.key;
  const event = (c, n) => {
    sm.ref[n] = `QRH ${c.ref}`; const al = /FIRE/i.test(c.title) && (c.see || []).some(id => /FIRE/i.test(D.items.get(id)?.title || '')) ? 'bell' : /CABIN ALTITUDE WARNING/i.test(c.title) ? 'horn' : null;
    if (al) steps.push({ teach: () => new Promise(res => { const t1 = Date.now(); startAlarm(al);
      const right = al === 'bell' ? 'FIRE WARN' : 'ALT HORN CUTOUT'; const opts = shuffle(['FIRE WARN', 'MASTER CAUTION', 'ALT HORN CUTOUT']);
      S.show(`<div class="k">Sim · ${v.toUpperCase()} · failure ${n}</div><p class="q">${al === 'bell' ? 'The fire warning bell sounds.' : 'An intermittent horn sounds.'} Silence it.</p>${scene(c)}<div class="annun">${opts.map(o => `<button class="lamp ${o === 'FIRE WARN' ? 'red' + (al === 'bell' ? ' on' : '') : 'amber' + (o === 'MASTER CAUTION' ? '' : '')}" data-cut="${o}">${o}</button>`).join('')}</div><p class="muted" data-cmsg>${muted() ? 'Sound is off in Settings.' : ''}</p>`, '');
      $$('[data-cut]', S.body).forEach(b => b.onclick = () => { snd('button'); if (b.dataset.cut !== right) { sm.wrong++; $('[data-cmsg]', S.body).textContent = `${b.dataset.cut} does not silence it.`; return; }
        stopAlarm(); if (sm.tfa == null) sm.tfa = Date.now() - t1; log.push([`Failure ${n}: silence the ${al === 'bell' ? 'fire warning bell' : 'cabin altitude warning horn'}`, al === 'bell' ? 'Master FIRE WARN light (or the BELL CUTOUT switch)' : 'ALT HORN CUTOUT switch', true]); res(); }); }) });
    const ann = annFor(c, v, sysOfC(c)); if (ann) steps.push({ teach: () => mcEntry(S, ann) });
    const others = shuffle(keys.map(CL).filter(o => baseTitle(o.title) !== baseTitle(c.title) && o.condition)).filter((o, i, a) => a.findIndex(x => baseTitle(x.title) === baseTitle(o.title)) === i);
    const t = shuffle([c.title, ...others.slice(0, 2).map(o => o.title)]);
    let tq = 0; steps.push({ ask: () => (tq = Date.now(), { label: `Sim · ${v.toUpperCase()} · failure ${n}`, q: 'What has failed?', html: scene(c), options: t, correct: t.indexOf(c.title), src: { manual: 'QRH', ref: c.ref, variant: v } }), onAnswer: (ok, tr) => { if (!tr) { if (sm.tfa == null) sm.tfa = Date.now() - tq; log.push([`Failure ${n}: name it`, c.title, ok]); grade(`fg:${keyOf(c)}`, ok ? Rating.Good : Rating.Again); } } });
    const o2 = shuffle([...new Set([fm(c), ...others.map(fm)])].filter(x => x !== fm(c)).slice(0, 2).concat(fm(c)));
    steps.push({ ask: () => ({ label: `Sim · ${c.title}`, q: 'Your first move?', html: scene(c), options: o2, correct: o2.indexOf(fm(c)) }), onAnswer: (ok, tr) => { if (!tr) log.push([`Failure ${n}: first move`, fm(c), ok]); } });
    const pt = qt.get(c); if (pt) steps.push({ teach: async () => { const tp = Date.now(); const ok = await withV(v, () => panelTask(S, pt, `Sim · ${c.title} · on the panel`)); if (ok !== true) sm.wrong++; await grade(`pt:${pt.id}`, ptRating(ok)); log.push([`Failure ${n}: on the panel`, `${pt.task} · ${await pbMark(`pt:${pt.id}`, Date.now() - tp, ok === true)}`, ok === true]); } });
    if (c.lines.some(x => x.immediate) && iaOrder(c).length > 1) steps.push({ teach: async () => { const tm = Date.now(); const ok = await iaDrill(S, keyOf(c), 'Sim · memory items'); log.push([`Failure ${n}: memory items`, `${c.title} · ${await pbMark(`ia:${keyOf(c)}`, Date.now() - tm, !!ok)}`, ok]); } });
    const acts = c.lines.filter(isAct); const start = c.lines.findIndex(x => !x.immediate && isAct(x));
    const from = Math.max(1, acts.indexOf(c.lines[start]));
    steps.push({ ask: () => landAsk(keyOf(c), `Sim · ${c.title} · landing`), onAnswer: (ok, tr) => { if (!tr) { log.push([`Failure ${n}: land now?`, c.lines.some(x => LAND.test(x.text || '')) ? 'QRH: plan to land at the nearest suitable airport' : 'QRH: no landing line', ok]); grade(`land:${keyOf(c)}`, ok ? Rating.Good : Rating.Again); } } });
    for (const i of crIdx(c).filter(i => i >= from).slice(0, 3)) steps.push({ ask: () => nextStepAsk(c, i, `Sim · ${c.title} · read and do`), onAnswer: (ok, tr) => { if (!tr) { log.push([`Failure ${n}: checklist step`, lineText(acts[i]), ok]); grade(`cl:${keyOf(c)}`, ok ? Rating.Good : Rating.Again); } } });
  };
  steps.push({ teach: () => teach(S, `<div class="k">Sim session · ${v.toUpperCase()}</div><h1>${sysKey === 'all' ? 'All cycle systems' : esc(cy.systems.find(s => s.key === sysKey).title)}</h1><p style="font-size:16px">Failures will come in one at a time. Name each one, make your first move, do the memory items if there are any, then run the checklist. A second failure may come in while you work.</p><p class="muted">Aircraft for this session: ${v.toUpperCase()}. The clock starts now.</p>`, 'Start') });
  { const px = pick([...(await phData()).values()]); steps.push({ ask: () => phAsk(px, 'Sim · when to act'), onAnswer: (ok, tr) => { if (!tr) { log.push(['When to act', px.q, ok]); grade(`ph:${px.id}`, ok ? Rating.Good : Rating.Again); } } }); }
  event(a, 1);
  if (b) {
    steps.push({ ask: () => { const o = shuffle([a, b]); return { label: 'Sim · second failure', q: 'This also comes on. Which checklist comes first?', html: scene(b) + o.map(c => `<div class="card"><b>${esc(c.title)}</b> ${srcTag({ manual: 'QRH', ref: c.ref, variant: v })}</div>`).join(''), options: o.map(c => `${c.title} first`), correct: o.indexOf(d.first), why: d.why + (d.rule ? ` FCTM: “${D.refs.rules.priority[d.rule].text}”` : ''), src: d.rule ? D.refs.rules.priority[d.rule].src : undefined }; }, onAnswer: (ok, tr) => { if (!tr) log.push(['Priority of the two failures', `${d.first.title} first`, ok]); } });
    event(b, 2);
  }
  await runQueue(S, steps); stopAlarm();
  const secs = Math.round((Date.now() - t0) / 1000); const okN = log.filter(x => x[2]).length; S.progress(1);
  const sim = await getSetting('simLog', []); sim.push({ at: Date.now(), v, sys: sysKey, ok: okN, n: log.length, secs }); await setSetting('simLog', sim.slice(-50));
  stopAlarm(); const fails = [a, b].filter(Boolean); const miss = log.filter(x => !x[2]); const sat = !miss.length && !sm.wrong;
  const row = (k, x) => `<div class="srow"><span>${k}</span><b>${x}</b></div>`;
  S.show(`<div class="slip"><div class="sh">CHECKRIDE DEBRIEF</div>${row('AIRCRAFT', `737 ${v.toUpperCase()}`)}${fails.map((c, i) => row(`FAILURE ${i + 1}`, esc(c.title))).join('')}${row('TIME TO FIRST ACTION', sm.tfa == null ? '---' : `${(sm.tfa / 1000).toFixed(1)} S`)}${row('WRONG SWITCH TOUCHES', sm.wrong)}${row('ITEMS RIGHT', `${okN}/${log.length}`)}${row('SESSION', `${Math.floor(secs / 60)} MIN ${secs % 60} S`)}
    <div class="sg ${sat ? 'ok' : 'no'}">${sat ? 'SATISFACTORY' : 'DEBRIEF REQUIRED'}</div>
    ${miss.length ? `<div class="sh2">MISSED</div>${miss.map(([w, x]) => { const n = (w.match(/^Failure (\d)/) || [])[1]; return `<div class="sm">${esc(w)}<br><b>${esc(x)}</b>${n ? ` · ${sm.ref[n]}` : ''}</div>`; }).join('')}` : ''}</div>
    <div class="list">${log.map(([w, x, ok]) => `<div class="li ${ok ? 'okl' : 'nol'}"><span class="n">${ok ? '✓' : '✗'}</span><span><b>${esc(w)}</b><br>${esc(x)}</span></div>`).join('')}</div>
    <div class="hw-copy"><button data-copy><span>Copy the debrief</span></button><b>COPY</b></div>
    <p class="muted" style="margin-top:8px">Missed items come back first in your reviews.</p>`, `<div class="grid2"><button class="btn ghost" data-again>Another</button><button class="btn amb" data-go>Done</button></div>`);
  { const cb = $('[data-copy]', S.body); if (cb) cb.onclick = async () => { const txt = ['CHECKRIDE DEBRIEF', `AIRCRAFT: 737 ${v.toUpperCase()}`, ...fails.map((c, k) => `FAILURE ${k + 1}: ${c.title}`), `TIME TO FIRST ACTION: ${sm.tfa == null ? '---' : (sm.tfa / 1000).toFixed(1) + ' S'}`, `WRONG SWITCH TOUCHES: ${sm.wrong}`, `ITEMS RIGHT: ${okN}/${log.length}`, `GRADE: ${sat ? 'SATISFACTORY' : 'DEBRIEF REQUIRED'}`, ...miss.map(([w, x]) => `MISSED: ${w}: ${x}`)].join('\n'); try { await navigator.clipboard.writeText(txt); } catch (e) {} snd('button'); cb.parentElement.classList.add('done'); cb.querySelector('span').textContent = 'Copied'; }; }
  $('[data-go]', S.foot).onclick = () => closeS(S);
  $('[data-again]', S.foot).onclick = () => { closeS(S); setTimeout(() => runSim(sysKey), 300); };
}
const keyOf = c => Object.keys(D.refs.checklists).find(k => D.refs.checklists[k] === c);

// ---------- Group 4: examiner training ----------
const sceneOf = c => { const ls = (c.see || []).map(id => D.items.get(id)).filter(Boolean); return ls.length ? `<div class="annun">${ls.map(it => lamp(it)).join('')}</div>` : `<div class="card"><span class="muted">You notice:</span><br>${bul(c.condition)}</div>`; };
const baseTitle = t => String(t || '').replace(/\s*\(QRH [\d.]+ version\)$/, '');
const qrhTasks = async (c, v) => [...(await ptData()).values()].filter(t => (t.qrh === baseTitle(c.title) || (t.qrhs || []).includes(baseTitle(c.title))) && t.variants.includes(v));
// landing: only what the QRH text says
const LAND = /plan to land at the nearest suitable airport/i;
const landKeys = () => [...new Set(ALLCY().flatMap(c => c.systems).flatMap(s => s.checklists || []))].filter(k => CL(k)?.verified);
function landAsk(k, label) {
  const c = CL(k); const i = c.lines.findIndex(x => LAND.test(x.text || ''));
  const yes = 'Yes. It has the line: Plan to land at the nearest suitable airport.', no = 'No. It has no line that tells you to land at the nearest suitable airport.';
  let why = 'No line in this checklist says to plan to land at the nearest suitable airport. You must still land at the nearest suitable airport if fire or smoke continues, only one AC power source remains, only one hydraulic system remains, or another situation has a significant adverse effect on safety (QRH CI.2.6). If none of these apply, decide if continued flight to destination may compromise safety (FCTM 8.2).';
  if (i >= 0) { const lead = c.lines.slice(0, i).reverse().find(x => /^if\b/i.test(x.text || '') || x.t === 'goto'); why = `Step ${c.lines[i].step ?? ''}: “${c.lines[i].text}”${lead ? ` It comes after: “${lineText(lead)}”` : ''}`; }
  return { label, q: `${c.title}: does the checklist tell you to plan to land at the nearest suitable airport?`, html: sceneOf(c), options: Math.random() < .5 ? [yes, no] : [no, yes], get correct() { return this.options.indexOf(i >= 0 ? yes : no); }, why, src: { manual: 'QRH', ref: c.ref, variant: c.variant } };
}
async function runLand() {
  const ks = shuffle(landKeys()); const y = ks.filter(k => CL(k).lines.some(x => LAND.test(x.text || ''))), n = ks.filter(k => !y.includes(k));
  const set = shuffle([...y.slice(0, 4), ...n.slice(0, 4)]); for (const k of set) await getItems(itemsFor(CL(k)));
  const S = screen({ runner: true });
  const r = await runQueue(S, set.map(k => ({ ask: () => landAsk(k, `Land now? · ${CL(k).variant.toUpperCase()}`), onAnswer: (ok, t) => { if (!t) grade(`land:${k}`, ok ? Rating.Good : Rating.Again); } })));
  S.progress(1); S.show(`<div class="celebrate"><div class="big">${r.firstRight}/${r.asked}</div><h1>Land now?</h1><p class="muted">Only the QRH text decides the answer. Your company and the situation can add more.</p></div>`, `<button class="btn amb" data-go>Done</button>`); $('[data-go]', S.foot).onclick = () => closeS(S);
}
// phase of flight: when to act, and when to land (FCTM, QRH Checklist Instructions)
let PH = null; const phData = async () => PH || (PH = j('data/phase.json').then(a => new Map(a.map(x => [x.id, x]))));
const phAsk = (x, label) => { const o = shuffle(x.options.slice()); return { label: `${label} · ${x.phase}`, q: x.q, html: `<div class="card">${esc(x.situation)}</div>`, options: o, correct: o.indexOf(x.options[x.correct]), why: x.quotes.filter((q, i, a) => a.findIndex(y => y.text === q.text) === i).map(q => `“${q.text}” (${q.src.manual} ${q.src.ref})`).join(' ') + (x.note ? ' ' + x.note : ''), src: x.quotes[0].src }; };
async function runPhase() {
  const xs = shuffle([...(await phData()).values()]).slice(0, 8); const S = screen({ runner: true });
  const r = await runQueue(S, xs.map(x => ({ ask: () => phAsk(x, 'When to act'), onAnswer: (ok, t) => { if (!t) grade(`ph:${x.id}`, ok ? Rating.Good : Rating.Again); } })));
  S.progress(1); S.show(`<div class="celebrate"><div class="big">${r.firstRight}/${r.asked}</div><h1>When to act</h1><p class="muted">From the FCTM and the QRH Checklist Instructions.</p></div>`, `<button class="btn amb" data-go>Done</button>`); $('[data-go]', S.foot).onclick = () => closeS(S);
}
// memory item cold call: no warning, no title, the clock runs
const coldKeys = () => landKeys().filter(k => iaLines(CL(k)).length && (CL(k).see?.length || CL(k).condition));
async function coldSteps(S, log) {
  const all = coldKeys(); if (!all.length) return []; const k = pick(all), c = CL(k), v = c.variant; await getItems(itemsFor(c)); let t0 = 0, ck = null;
  const others = shuffle(all.filter(o => CL(o).variant === v && baseTitle(CL(o).title) !== baseTitle(c.title))).map(o => CL(o).title).filter((t, i, a) => a.indexOf(t) === i).slice(0, 2);
  const opts = shuffle([c.title, ...others]);
  return [
    { teach: () => teach(S, `<div class="k">Cold call · ${v.toUpperCase()}</div><h1>Memory items, now</h1><p style="font-size:16px">A failure comes with no warning. Name it, then do the memory items. The clock starts when you push Go. One wrong step flags the run: only clean runs set a personal best.</p>`, 'Go').then(() => { t0 = Date.now(); ck = chrono(S); }) },
    { ask: () => ({ label: `Cold call · ${v.toUpperCase()}`, q: 'What has failed?', html: sceneOf(c), options: opts, correct: opts.indexOf(c.title), src: { manual: 'QRH', ref: c.ref, variant: v } }), onAnswer: (ok, t) => { if (!t) log.push(['Cold call: name it', c.title, ok]); } },
    { teach: async () => { let ok; if (iaLines(c).length > 1) ok = await iaDrill(S, k, 'Cold call · memory items'); else { const a = iaOneAsk(k, 'Cold call · memory items'); ok = a ? await askP(S, a.ask()) : true; grade(`ia:${k}`, ok ? Rating.Good : Rating.Again); } const clean = !!ok && log.every(x => x[2]); const ms = ck ? ck.stop(!clean) : Date.now() - t0; log.push([`Cold call: memory items · ${await pbMark(`cold:${baseTitle(c.title)}:${v}`, ms, clean)}`, c.title, ok]); setTimeout(() => ck?.remove(), 1600); } },
  ];
}
async function runCold() {
  const S = screen({ runner: true }); const log = []; await runQueue(S, await coldSteps(S, log)); S.progress(1);
  S.show(`<div class="celebrate"><div class="big">${log.filter(x => x[2]).length}/${log.length}</div><h1>Cold call</h1></div><div class="list">${log.map(([w, x, ok]) => `<div class="li ${ok ? 'okl' : 'nol'}"><span class="n">${ok ? '✓' : '✗'}</span><span><b>${esc(w)}</b><br>${esc(x)}</span></div>`).join('')}</div>`, `<div class="grid2"><button class="btn ghost" data-again>Another</button><button class="btn amb" data-go>Done</button></div>`);
  $('[data-go]', S.foot).onclick = () => closeS(S); $('[data-again]', S.foot).onclick = () => { closeS(S); setTimeout(runCold, 300); };
}
// trace the cascade: cause, light, MASTER CAUTION annunciator, QRH checklist
async function cascadeSteps(S, k, log) {
  const c = CL(k), v = c.variant; await getItems(itemsFor(c)); const it = (c.see || []).map(id => D.items.get(id)).find(i => i && trigOf(i, v)); if (!it) return [];
  const tr = trigOf(it, v); const pool = (await lightPool(it, v)).map(o => shortName(o.title)).filter(t => t !== shortName(it.title)); if (pool.length < 2) return [];
  const sys = ALLCY().flatMap(cy => cy.systems).find(s => (s.checklists || []).includes(k))?.key; const ann = annFor(c, v, sys);
  const chain = [`<span class="tag">CAUSE</span> ${esc(tr.text)}`]; const box = () => `<div class="card"><div class="list">${chain.map((x, i) => `<div class="li"><span class="n">${i + 1}</span><span>${x}</span></div>`).join('')}</div></div>`;
  const lo = shuffle([shortName(it.title), ...pickLike(shortName(it.title), [...new Set(pool)])]);
  const steps = [{ ask: () => ({ label: `Trace the cascade · ${v.toUpperCase()}`, q: 'This happens. Which light comes on?', html: box(), options: lo, correct: lo.indexOf(shortName(it.title)), src: tr.src }), onAnswer: (ok, t) => { if (!t) { log.push(['Light', shortName(it.title), ok]); chain.push(`<span class="tag">LIGHT</span> ${lamp(it)}`); } } }];
  if (ann) { const ao = shuffle([ann, ...shuffle(SIXPACK.flat().filter(a => a !== ann)).slice(0, 2)]);
    steps.push({ ask: () => ({ label: `Trace the cascade · ${v.toUpperCase()}`, q: 'MASTER CAUTION comes on. Which system annunciator comes on with it?', html: box(), options: ao, correct: ao.indexOf(ann), why: `${shortName(it.title)} is one of the lights that the ${ann} annunciator covers (FCOM Warning Systems).` }), onAnswer: (ok, t) => { if (!t) { log.push(['Annunciator', ann, ok]); chain.push(`<span class="tag">MASTER CAUTION</span> ${esc(ann)}`); } } }); }
  const oth = shuffle(Object.values(D.refs.checklists).filter(o => o.variant === v && o.verified && !(o.see || []).includes(it.id) && baseTitle(o.title) !== baseTitle(c.title))).map(o => o.title).filter((t, i, a) => a.indexOf(t) === i);
  const qo = shuffle([c.title, ...pickLike(c.title, oth)]);
  steps.push({ ask: () => ({ label: `Trace the cascade · ${v.toUpperCase()}`, q: 'Which QRH checklist do you do?', html: box(), options: qo, correct: qo.indexOf(c.title), src: { manual: 'QRH', ref: c.ref, variant: v } }), onAnswer: (ok, t) => { if (!t) { log.push(['Checklist', c.title, ok]); grade(`fg:${k}`, ok ? Rating.Good : Rating.Again); } } });
  return steps;
}
async function runCascade() {
  const ks = shuffle(landKeys().filter(k => CL(k).see?.length)); const S = screen({ runner: true }); const log = []; const steps = [];
  const used = new Set(); for (const k of ks) { if (steps.length >= 9) break; const bt = baseTitle(CL(k).title); if (used.has(bt)) continue; const st = await cascadeSteps(S, k, log); if (st.length) { used.add(bt); steps.push(...st); } }
  await runQueue(S, steps); S.progress(1);
  S.show(`<div class="celebrate"><div class="big">${log.filter(x => x[2]).length}/${log.length}</div><h1>Trace the cascade</h1><p class="muted">Cause, light, annunciator, checklist.</p></div><div class="list">${log.map(([w, x, ok]) => `<div class="li ${ok ? 'okl' : 'nol'}"><span class="n">${ok ? '✓' : '✗'}</span><span><b>${esc(w)}</b><br>${esc(x)}</span></div>`).join('')}</div>`, `<button class="btn amb" data-go>Done</button>`); $('[data-go]', S.foot).onclick = () => closeS(S);
}
// MAX and NG differences, in one place
async function openDiffs() {
  const S = screen({ title: 'MAX and NG differences' }); const rows = [];
  for (const sy of COURSE()) {
    const out = [];
    for (const u of sy.parts.flatMap(p => p.units)) {
      if (u.kind === 'failure2') {
        if (!u.max || !u.ng) { out.push([`${u.max ? 'MAX' : 'NG'} only`, u.title, `f1:${u.max || u.ng}`]); continue; }
        const n = difFail(CL(u.max), CL(u.ng)).length; if (n) out.push([`${n} line${n > 1 ? 's' : ''}`, `QRH: ${u.title}`, `f:${u.max}|${u.ng}`]);
      } else if (u.kind === 'lesson2') {
        if (!u.max || !u.ng || u.max === u.ng) { if (!u.max || !u.ng) out.push([`${u.max ? 'MAX' : 'NG'} only`, u.title, `l1:${u.max || u.ng}`]); continue; }
        const A = D.lessons.find(x => x.id === u.max), B = D.lessons.find(x => x.id === u.ng); const n = A && B ? pairDifs(alignQuotes(A.teach.quotes, B.teach.quotes)).length : 0;
        if (n) out.push([`${n} point${n > 1 ? 's' : ''}`, u.title, `l:${u.max}|${u.ng}`]);
      } else if (u.kind === 'lights') {
        await getItems(u.items || []);
        for (const id of u.items || []) { const it = D.items.get(id); if (!it) continue; const d = difItem(it).length; if (!it.max || !it.ng || (condsV(it, 'max').length && condsV(it, 'ng').length && d)) out.push([!condsV(it, 'max').length ? 'NG only' : !condsV(it, 'ng').length ? 'MAX only' : `${d} point${d > 1 ? 's' : ''}`, shortName(it.title), `i:${id}`]); }
      }
    }
    const uniq = out.filter((x, i, a) => a.findIndex(y => y[2] === x[2]) === i);
    if (uniq.length) rows.push(`<h2>${esc(sy.title)}</h2>${uniq.map(([n, t, k]) => `<button class="row" data-d="${esc(k)}"><span class="tag">${esc(n)}</span><span>${esc(t)}</span><span class="chev">›</span></button>`).join('')}`);
  }
  S.show(`<p class="soft" style="margin:0 0 10px">Every place in your cycle where the MAX and NG manuals differ: lessons, lights and QRH checklists. Open one to see the two side by side.</p>${rows.join('') || '<p class="muted">No differences found.</p>'}`);
  S.body.onclick = async e => { const b = e.target.closest('[data-d]'); if (!b) return; const [kind, r] = [b.dataset.d.slice(0, b.dataset.d.indexOf(':')), b.dataset.d.slice(b.dataset.d.indexOf(':') + 1)];
    const S2 = screen({ title: b.querySelector('span:nth-child(2)').textContent });
    if (kind === 'f') { const [a, c] = r.split('|'); S2.show(compareHTML(CL(a), CL(c))); }
    else if (kind === 'f1') { const c = CL(r); S2.show(`<p>${TAGS[c.variant]} This checklist is in the ${c.variant.toUpperCase()} QRH only. ${srcTag({ manual: 'QRH', ref: c.ref, variant: c.variant })}</p><div class="list">${c.lines.filter(x => x.t !== 'end').map(lineHTML).join('')}</div>`); }
    else if (kind === 'l') { const [a, c] = r.split('|'); const A = D.lessons.find(x => x.id === a), B = D.lessons.find(x => x.id === c); S2.show(alignQuotes(A.teach.quotes, B.teach.quotes).filter(o => !o.both).map(pairHTML).join('')); }
    else if (kind === 'l1') { const L = D.lessons.find(x => x.id === r); S2.show(`<p class="soft">This lesson is for one type only.</p>${(L?.teach?.quotes || []).map(q => `<div class="card">“${esc(q.text)}” ${srcTag(q.src)}</div>`).join('')}`); }
    else if (kind === 'i') { const it = D.items.get(r); S2.show(`<h1>${esc(shortName(it.title))}</h1>${lightConds(it)}`); }
  };
}

// ---------- Cycle 5 KNO oral-prep deck ----------
let C5 = null, MEL = null;
const c5Data = async () => C5 || (C5 = await j('data/cycle5_kno.json'));
const melData = async () => MEL || (MEL = await j('data/mel.json'));
const SYS_LABEL = { engine: 'Engine', pitot: 'Pitot / Static', fuel: 'Fuel', press: 'Press / AC', general: 'General' };
const c5Norm = s => (s || '').toLowerCase()
  .replace(/(\d),(\d)/g, '$1$2')
  .replace(/(\d)\s+(\d{3})\b/g, '$1$2')
  .replace(/\s*°\s*/g, '')
  .replace(/\s+(?:to)\s+/g, '-')
  .replace(/[–—]/g, '-')
  .replace(/\s*-\s*/g, '-')
  .replace(/(\d)\s+f$/g, '$1f')
  .replace(/([<>])\s+/g, '$1')
  .replace(/\bkts\b/g, 'kt')
  .replace(/\bmins\b/g, 'min')
  .replace(/\bsecs\b/g, 'sec')
  .replace(/\s+/g, ' ')
  .trim();
const c5TableHTML = t => t ? `<div class="c5-tbl-wrap"><table class="c5-tbl"><thead><tr>${t.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${t.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';

function c5TypedStep(S, t, label) {
  return new Promise(res => {
    const isNum = !/[–—]|to/i.test(t.answer || '') && (t.accept || []).some(a => /^\d+(\.\d+)?$/.test(String(a).replace(/,/g, '').trim()));
    S.show(`<div class="k">${esc(label)} · ${esc(SYS_LABEL[t.sys] || t.sys)}</div>
      <div class="q">${esc(t.q)}</div>
      <input class="search" id="c5-in" type="text" ${isNum ? 'inputmode="decimal"' : ''} autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${isNum ? 'Type the number (units optional)...' : 'Type the exact value...'}" aria-label="Typed answer" aria-describedby="c5-err c5-hint">
      <div id="c5-err" class="fm-err" role="alert" style="display:none;margin-top:8px;color:var(--redink);font-size:13px;font-weight:700"></div>
      <p id="c5-hint" class="muted" style="font-size:13px;margin-top:8px">Include or omit units: numbers, ranges, and commas are normalized.</p>`,
      `<button class="btn amb" data-chk>Check</button>`);
    const inp = $('#c5-in', S.body);
    const errEl = $('#c5-err', S.body);
    setTimeout(() => inp?.focus(), 120);
    inp.oninput = () => {
      if (inp.getAttribute('aria-invalid') === 'true') {
        inp.removeAttribute('aria-invalid');
        inp.style.borderColor = '';
        errEl.style.display = 'none';
        errEl.textContent = '';
      }
    };
    const submit = async () => {
      const raw = inp.value.trim();
      if (!raw) {
        inp.setAttribute('aria-invalid', 'true');
        inp.style.borderColor = 'var(--red)';
        errEl.textContent = 'Enter a value before checking.';
        errEl.style.display = 'block';
        inp.focus();
        return;
      }
      const val = c5Norm(raw);
      const ok = val.length > 0 && (t.accept || []).some(a => c5Norm(a) === val);
      recordFocusAnswer(ok);
      snd(ok ? 'right' : 'wrong');
      await grade(`c5t:${t.id}`, ok ? Rating.Good : Rating.Again);
      S.foot.className = `foot ${ok ? 'ok' : 'no'}`;
      S.show(`<div class="k">${esc(label)} · ${esc(SYS_LABEL[t.sys] || t.sys)}</div>
        <div class="q">${esc(t.q)}</div>
        <div class="card" style="border-color:${ok ? 'var(--grn)' : 'var(--red)'}"><span class="muted" style="font-size:12px">Your answer</span><br><b>${esc(raw)}</b></div>
        <div class="card"><span class="muted" style="font-size:12px">Manual answer</span><br><b style="font-size:20px">${esc(t.answer)}</b>${t.ref ? `<br><span class="muted" style="font-size:12px">${esc(t.ref)}</span>` : ''}</div>`,
        `<div class="fbh">${ok ? 'Exact match' : 'Not quite: coming back soon'}</div><button class="btn ${ok ? 'grn' : 'red'}" data-nx>Continue</button>`);
      $('[data-nx]', S.foot).onclick = () => { S.foot.className = 'foot'; res(ok); };
    };
    $('[data-chk]', S.foot).onclick = submit;
    inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } };
  });
}

function c5TableStep(S, d, label) {
  return new Promise(res => {
    let qText = '', html = '', opts = [], correct = 0, why = '';
    if (d.kind === 'max_ng') {
      const pickMax = Math.random() < 0.5;
      const shown = pickMax ? d.max : d.ng;
      const ans = pickMax ? 'MAX (LEAP-1B)' : 'NG (CFM56-7)';
      opts = ['MAX (LEAP-1B)', 'NG (CFM56-7)'];
      correct = opts.indexOf(ans);
      qText = `${d.feature}: which engine matches this spec?`;
      html = `<div class="du" style="margin:0 0 14px;text-align:left;display:block;padding:10px 12px"><i style="display:block;margin-bottom:4px">SPEC</i><b style="font-size:18px;white-space:normal">${esc(shown)}</b></div>`;
      why = `MAX (LEAP-1B): ${d.max}  |  NG (CFM56-7): ${d.ng}`;
    } else {
      const ans = d.answer;
      const uniqD = [...new Set((d.distractors || []).filter(x => x.trim() !== ans.trim()))];
      opts = shuffle([ans, ...shuffle(uniqD).slice(0, 3)]);
      correct = opts.indexOf(ans);
      qText = `PI-QRH Phase ${d.phase}: pick the exact Config & Thrust`;
      why = `${d.phase} -> ${d.answer}`;
    }
    S.show(`<div class="k">${esc(label)} · ${esc(d.table)}</div>
      <div class="q">${esc(qText)}</div>${html}
      <div class="opts">${opts.map((o, i) => `<button class="opt" data-oi="${i}">${esc(o)}</button>`).join('')}</div>`, '');
    S.body.querySelectorAll('[data-oi]').forEach(b => b.onclick = async () => {
      const i = +b.dataset.oi, ok = i === correct;
      recordFocusAnswer(ok);
      S.body.querySelectorAll('[data-oi]').forEach((x, k) => {
        x.disabled = true;
        if (k === correct) x.classList.add('ok');
        else if (k === i && !ok) x.classList.add('no');
      });
      snd(ok ? 'right' : 'wrong');
      await grade(`c5d:${d.id}`, ok ? Rating.Good : Rating.Again);
      S.foot.className = `foot ${ok ? 'ok' : 'no'}`;
      S.foot.innerHTML = `<div class="wrap"><div class="fbh">${ok ? 'Correct' : 'Check the comparison'}</div><p>${esc(why)}</p><button class="btn ${ok ? 'grn' : 'red'}" data-nx>Continue</button></div>`;
      $('[data-nx]', S.foot).onclick = () => { S.foot.className = 'foot'; res(ok); };
    });
  });
}

async function runC5Typed(sys = 'all') {
  const data = await c5Data();
  const ts = shuffle((data.typed || []).filter(t => sys === 'all' || t.sys === sys));
  if (!ts.length) return;
  const S = screen({ runner: true }); let ok = 0;
  const steps = ts.map(t => ({ teach: async () => { if (await c5TypedStep(S, t, 'Cycle 5 Typed Recall')) ok++; } }));
  await runQueue(S, steps); S.progress(1);
  S.show(`<div class="celebrate"><div class="big">${ok}/${ts.length}</div><h1>Typed recall done</h1><p class="soft">Numbers &amp; limits are now scheduled in your Today reviews.</p></div>`, `<button class="btn amb" data-go>Done</button>`);
  $('[data-go]', S.foot).onclick = () => { closeS(S); render(); };
}

async function runC5Tables(which = 'all') {
  const data = await c5Data();
  const ds = shuffle((data.tableDrills || []).filter(d => which === 'all' || d.table === which));
  if (!ds.length) return;
  const S = screen({ runner: true }); let ok = 0;
  const steps = ds.map(d => ({ teach: async () => { if (await c5TableStep(S, d, 'Cycle 5 Table Drill')) ok++; } }));
  await runQueue(S, steps); S.progress(1);
  S.show(`<div class="celebrate"><div class="big">${ok}/${ds.length}</div><h1>Table drill done</h1><p class="soft">A.1 &amp; B.8 comparisons are scheduled in FSRS.</p></div>`, `<button class="btn amb" data-go>Done</button>`);
  $('[data-go]', S.foot).onclick = () => { closeS(S); render(); };
}

async function openCycle5() {
  const S = screen({ title: 'Cycle 5 KNO Oral Prep' });
  const data = await c5Data();
  let status = { ...(await getSetting('c5Status', {})) };
  let flt = UI_STATE.c5Flt || 'all';

  const draw = () => {
    const qs = data.questions || [];
    const okN = qs.filter(q => status[q.id] === 'ok').length;
    const revN = qs.filter(q => status[q.id] === 'rev').length;
    const list = qs.filter(q => {
      if (flt === 'all') return true;
      if (flt === 'rev') return status[q.id] === 'rev';
      if (flt === 'gap') return !!q.gap;
      return q.sys === flt;
    });
    const mels = (data.meta?.brieferMels || []).map(m => `<span class="tag amb">${esc(m)}</span>`).join('');
    const crm = (data.crm || []).map(c => `<div class="mel-box" style="margin:6px 0"><b>${esc(c.title)}</b> <span class="muted" style="font-size:12px">· ${esc(c.ref || '')}</span><ul class="mt-ul" style="margin:4px 0 0">${(c.steps || []).map(st => `<li>${esc(st)}</li>`).join('')}</ul></div>`).join('');
    const chips = [['all', `All (${qs.length})`], ['engine', 'Engine'], ['pitot', 'Pitot/Static'], ['fuel', 'Fuel'], ['press', 'Press/AC'], ['rev', `Review (${revN})`], ['gap', 'Gaps']]
      .map(([k, t]) => `<button class="chip" data-c5f="${k}" aria-pressed="${flt === k}">${esc(t)}</button>`).join('');
    const cards = list.map(q => {
      const st = status[q.id] || '';
      const tbl = q.table ? `<div class="c5-tbl-wrap"><table class="c5-tbl"><thead><tr>${q.table.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${q.table.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
      return `<details class="c5-card" data-c5id="${esc(q.id)}"><summary><div class="c5-head"><span class="tag amb">${esc(q.id)}</span><span class="tag">${esc(SYS_LABEL[q.sys] || q.sys)}</span>${st === 'ok' ? '<span class="tag grn">GOT IT</span>' : st === 'rev' ? '<span class="tag red">REVIEW</span>' : ''}${q.eff ? `<span class="eff-tag">${esc(q.eff)}</span>` : ''}${q.gap ? '<span class="tag red">GAP</span>' : ''}</div><div class="c5-q">${esc(q.q)}</div></summary><div class="c5-body">${q.answer ? `<p>${esc(q.answer).replace(/\n/g, '<br>')}</p>` : ''}${tbl}${q.quote ? `<div class="c5-quote">“${esc(q.quote)}”</div>` : ''}${q.ref ? `<p class="muted" style="font-size:12px">Ref: ${esc(q.ref)}</p>` : ''}<div class="c5-actions"><button class="chip ok" data-c5st="${esc(q.id)}:ok" aria-pressed="${st === 'ok'}">Got it</button><button class="chip rev" data-c5st="${esc(q.id)}:rev" aria-pressed="${st === 'rev'}">Review again</button></div></div></details>`;
    }).join('');
    S.show(`<p class="soft" style="margin:0 0 6px">${esc(data.meta?.source || '')}${data.meta?.sector ? ` · ${esc(data.meta.sector)}` : ''}</p>
      <div class="c5-meta"><span class="tag grn">${okN}/${qs.length} got it</span><span class="tag m-learning">${revN} review</span>${mels}</div>
      <details class="src"><summary>CRM frameworks (FORDEC · NITS · PA)</summary>${crm}</details>
      <div class="pills" style="margin:8px 0">${chips}</div>
      ${cards || `<p class="muted">No questions match this filter.</p><div class="fm-sugg-row"><button class="chip" data-c5f="all">Show all (${qs.length})</button></div>`}`);
  };
  draw();
  S.body.onclick = async e => {
    const f = e.target.closest('[data-c5f]');
    if (f) { flt = f.dataset.c5f; UI_STATE.c5Flt = flt; draw(); return; }
    const sb = e.target.closest('[data-c5st]');
    if (sb) {
      e.preventDefault();
      const [id, val] = sb.dataset.c5st.split(':');
      if (status[id] === val) delete status[id]; else status[id] = val;
      await setSetting('c5Status', status);
      draw();
      const det = S.body.querySelector(`details[data-c5id="${CSS.escape(id)}"]`);
      if (det) det.open = true;
    }
  };
}

// ---------- MEL / CDL quick reference (NG vs MAX) ----------
async function openMelRef() {
  const S = screen({ title: 'MEL / CDL Quick Reference' });
  const data = await melData();
  let flt = UI_STATE.melFlt || 'all', qstr = UI_STATE.melQ || '', melDeb = null;

  const renderList = () => {
    const tk = qstr.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const items = (data.items || []).filter(m => {
      if (flt === 'cycle5' && !m.cycle5) return false;
      if (flt === 'disc' && !m.disc) return false;
      if (!['all', 'cycle5', 'disc'].includes(flt) && m.sys !== flt) return false;
      if (tk.length) {
        const hay = `${m.ata} ${m.title} ${m.ngRef} ${m.maxRef} ${m.summary} ${m.disc || ''}`.toLowerCase();
        if (!tk.every(w => hay.includes(w))) return false;
      }
      return true;
    });
    const host = S.body.querySelector('#mel-list');
    if (!host) return;
    host.innerHTML = items.map(m => `<div class="mel-card">
      <div class="c5-head"><span class="tag amb">ATA ${esc(m.ata)}</span><span class="tag">${esc(SYS_LABEL[m.sys] || m.sys)}</span>${m.cycle5 ? '<span class="tag grn">CYCLE 5</span>' : ''}${m.disc ? '<span class="tag red">DISCREPANCY</span>' : ''}</div>
      <div class="c5-q" style="margin-top:6px">${esc(m.title)}</div>
      <div class="mel-grid"><div class="mel-box"><i>NG REF</i><b>${esc(m.ngRef || '—')}</b></div><div class="mel-box"><i>MAX REF</i><b>${esc(m.maxRef || '—')}</b></div></div>
      <div class="mel-meta"><span class="tag">Cat ${esc(m.cat || '—')}</span><span class="tag">Inst ${esc(m.inst)} / Req ${esc(m.req)}</span><span class="tag">Proc ${esc(m.proc || 'NIL')}</span></div>
      <p style="font-size:14px;color:var(--soft);margin:0">${esc(m.summary || '')}</p>
      ${m.disc ? `<div class="mel-disc"><b>Note:</b> ${esc(m.disc)}</div>` : ''}
      ${(m.ngQuote || m.maxQuote) ? `<details class="src" style="margin:8px 0 0"><summary>Verbatim manual text</summary>${m.ngQuote ? `<p><b>NG:</b> “${esc(m.ngQuote)}”</p>` : ''}${m.maxQuote ? `<p><b>MAX:</b> “${esc(m.maxQuote)}”</p>` : ''}</details>` : ''}
    </div>`).join('') || `<p class="muted" style="margin-bottom:8px">No matching MEL/CDL items. Try:</p><div class="fm-sugg-row">${['TO/GA', 'bleed', 'crossfeed', '22-17'].map(x => `<button class="chip" data-mel-sugg="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
  };

  const chips = [['all', 'All'], ['cycle5', 'Cycle 5'], ['disc', 'Discrepancies'], ['engine', 'Engine'], ['pitot', 'Pitot/Static'], ['fuel', 'Fuel'], ['press', 'Press/AC'], ['general', 'General']]
    .map(([k, t]) => `<button class="chip" data-melf="${k}" aria-pressed="${flt === k}">${esc(t)}</button>`).join('');
  S.show(`<p class="soft" style="margin:0 0 8px"><b>NG:</b> ${esc(data.meta?.ng || '')}<br><b>MAX:</b> ${esc(data.meta?.max || '')}</p>
    <input class="search" id="mel-q" type="search" value="${esc(qstr)}" placeholder="Search ATA, item, or ref (e.g. 22-17, TO/GA, bleed)" aria-label="Search MEL/CDL">
    <div class="pills" style="margin:8px 0">${chips}</div>
    <div id="mel-list"></div>`);
  renderList();
  S.body.querySelector('#mel-q').oninput = e => {
    qstr = e.target.value;
    UI_STATE.melQ = qstr;
    clearTimeout(melDeb);
    melDeb = setTimeout(renderList, 120);
  };
  S.body.onclick = e => {
    const sg = e.target.closest('[data-mel-sugg]');
    if (sg) {
      qstr = sg.dataset.melSugg;
      UI_STATE.melQ = qstr;
      flt = 'all';
      UI_STATE.melFlt = 'all';
      const inp = S.body.querySelector('#mel-q');
      if (inp) inp.value = qstr;
      S.body.querySelectorAll('[data-melf]').forEach(b => b.setAttribute('aria-pressed', b.dataset.melf === flt));
      renderList();
      return;
    }
    const f = e.target.closest('[data-melf]');
    if (!f) return;
    flt = f.dataset.melf;
    UI_STATE.melFlt = flt;
    S.body.querySelectorAll('[data-melf]').forEach(b => b.setAttribute('aria-pressed', b.dataset.melf === flt));
    renderList();
  };
}

// ---------- weak spots ----------
async function cardName(id) {
  const [type, ...rest] = id.split(':');
  if (type === 'c2i' || type === 'i2c') { const it = await getItem(rest[0]); return it && [`${shortName(it.title)}`, `Light · ${rest[1].toUpperCase()}`]; }
  if (['ia', 'cl', 'fg'].includes(type)) { const c = CL(rest.join(':')); return c && [c.title, `${{ ia: 'Memory items', cl: 'Checklist steps', fg: 'Recognising it' }[type]} · ${c.variant.toUpperCase()} QRH ${c.ref}`]; }
  if (type === 'chk') { const l = D.lessons.find(x => x.id === rest[0]); return l && [l.check?.[+rest[1]]?.prompt || l.title, `Lesson ${l.id}`]; }
  if (type === 'fx') { const f = (await factsData()).get(rest[0]); return f && [(f.kind === 'cloze' ? f.text : f.prompt).slice(0, 90), `${f.section} · ${f.srcs.map(x => x.manual + ' ' + x.ref).join(', ')}`]; }
  if (type === 'c5t') { const t = (await c5Data()).typed.find(x => x.id === rest.join(':')); return t && [t.q.slice(0, 90), `Cycle 5 Typed Recall · ${t.ref || ''}`]; }
  if (type === 'c5d') { const d = (await c5Data()).tableDrills.find(x => x.id === rest.join(':')); return d && [d.kind === 'max_ng' ? `A.1: ${d.feature}` : `B.8: ${d.phase}`, `Cycle 5 Table Drill · ${d.table}`]; }
  if (type === 'pt') { const t = (await ptData()).get(rest[0]); return t && [t.task, 'On the panel']; }
  if (type === 'c3d') { const p = (await c3dData()).findPrompts.find(x => x.id === rest.join(':')); return p && [p.prompt.slice(0, 90), `Find It · 3D Cockpit · ${p.ref}`]; }
  if (type === 'dif') { const b = await buildDif(rest); return b && [b.ask().html.replace(/<[^>]+>/g, '').slice(0, 90), 'MAX or NG difference']; }
  return null;
}
async function weakCards() {
  const miss = new Map(); for (const l of await db.reviewLogs.toArray()) if (l.rating === Rating.Again) miss.set(l.cardId, (miss.get(l.cardId) || 0) + 1);
  return (await db.cardStates.bulkGet([...miss.keys()])).filter(c => c && !(c.state === 2 && c.stability >= 7)).map(c => ({ ...c, lapses: miss.get(c.cardId) })).sort((a, b) => (b.lapses - a.lapses) || (a.stability - b.stability));
}
async function openWeak() {
  const ws = await weakCards(); const S = screen({ title: 'Weak spots' });
  const rows = []; for (const c of ws.slice(0, 60)) { const n = await cardName(c.cardId); if (n) rows.push({ id: c.cardId, n, l: c.lapses }); }
  const dif = rows.filter(r => r.id.startsWith('dif:')).length;
  S.body.innerHTML = `<div class="wrap"><h1>${rows.length ? `${rows.length} weak spots` : 'No weak spots yet'}</h1><p class="soft">Cards you have missed, most missed first.${dif ? ` ${dif} are MAX or NG mix-ups.` : ''}</p>
    ${rows.length ? `<button class="btn amb" data-drill style="margin:8px 0 14px">Drill these now</button>` : ''}
    ${rows.map(r => `<div class="row" style="cursor:default"><span class="tag ${r.l > 2 ? 'm-new' : 'm-learning'}">${r.l}×</span><span><b>${esc(r.n[0])}</b><br><span class="muted" style="font-size:14px">${esc(r.n[1])}</span></span></div>`).join('')}</div>`;
  const d = $('[data-drill]', S.body); if (d) d.onclick = () => runCards(rows.map(r => r.id).slice(0, 25), 'Weak spots');
}
async function runCards(ids, title) {
  const S = screen({ runner: true }); let right = 0, total = 0; const steps = [];
  for (const id of ids) { const b = await buildReview(id); if (!b) continue;
    if (b.order) steps.push({ teach: async () => { total++; if (await iaDrill(S, b.order, 'Review · memory items')) right++; } });
    else if (b.run) steps.push({ teach: async () => { total++; if (await b.run(S)) right++; } });
    else steps.push({ ...b, onAnswer: (ok, t) => { if (!t) { total++; if (ok) right++; grade(id, ok ? Rating.Good : Rating.Again); } } }); }
  await runQueue(S, steps); S.progress(1);
  S.show(`<div class="celebrate"><div class="big">${right}/${total}</div><h1>${esc(title)}</h1></div>`, `<button class="btn amb" data-go>Done</button>`); $('[data-go]', S.foot).onclick = () => closeS(S);
}

// ---------- backup and restore ----------
async function exportProgress() {
  const data = { app: 'flightdeck', version: 1, exportedAt: new Date().toISOString(), tables: {} };
  for (const t of ['cardStates', 'reviewLogs', 'lessonProgress', 'settings']) data.tables[t] = await db[t].toArray();
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const name = `flight-deck-progress-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); } catch (e) { if (e.name === 'AbortError') return false; } }
  else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); }
  await setSetting('lastBackup', Date.now()); showToast('Backup saved'); return true;
}
async function importProgress(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== 'flightdeck' || !data.tables) throw new Error('This is not a Flight Deck backup file.');
  const dates = o => { for (const k of ['due', 'last_review']) if (o[k]) o[k] = new Date(o[k]); return o; };
  await db.transaction('rw', db.cardStates, db.reviewLogs, db.lessonProgress, db.settings, async () => {
    for (const t of ['cardStates', 'reviewLogs', 'lessonProgress', 'settings']) { await db[t].clear(); await db[t].bulkPut((data.tables[t] || []).map(t === 'cardStates' ? dates : x => x)); }
  });
  return data.exportedAt;
}
function openBackup() {
  const S = screen({ title: 'Back up your progress' });
  (async () => {
    const lb = await getSetting('lastBackup', 0); const n = await db.cardStates.count(); const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : false;
    S.body.innerHTML = `<div class="wrap"><h1>Your progress</h1><p class="soft">${n} cards and your finished units are stored only on this device. Clearing browser data or changing phones removes them.</p>
      <p class="muted">Last backup: ${lb ? new Date(lb).toLocaleString('en-GB') : 'never'}${persisted ? ' · this browser keeps the data protected' : ''}</p>
      <div data-slot style="margin:12px 0">${hwSlotHTML('SAVE')}</div>
      <p class="muted">On iPhone, choose Save to Files or send it to your Drive.</p>
      <div style="margin-top:18px">${hwGuardHTML('RESTORE', 'Lift the guard, then push RESTORE and choose the backup file.')}<input type="file" accept="application/json,.json" data-imp hidden></div>
      <p class="muted">Restoring replaces the progress on this device with the file's.</p><div data-msg></div></div>`;
    const sl = $('[data-slot]', S.body); $('.hw-slot-key', sl).onclick = () => hwSlot(sl, exportProgress);
    hwGuard($('[data-guard]', S.body), () => $('[data-imp]', S.body).click());
    $('[data-imp]', S.body).onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const at = await importProgress(f); $('[data-msg]', S.body).innerHTML = `<div class="card">Restored the backup from ${esc(new Date(at).toLocaleString('en-GB'))}.</div>`; } catch (err) { $('[data-msg]', S.body).innerHTML = `<div class="card">${esc(err.message)}</div>`; } };
  })();
}

// ---------- hardware controls (Braun-style, flight deck colours only) ----------
// guarded switch: first tap lifts the red guard, second tap acts; the guard closes again after 4 s
function hwGuard(el, onFire) {
  const cover = $('.hw-cover', el), btn = $('.hw-red', el); let t = 0;
  cover.onclick = () => { snd('guard'); el.classList.add('open'); btn.disabled = false; clearTimeout(t); t = setTimeout(() => { el.classList.remove('open'); btn.disabled = true; }, 4000); };
  btn.onclick = () => { snd('button'); clearTimeout(t); el.classList.remove('open'); btn.disabled = true; onFire(); };
}
const hwGuardHTML = (label, note) => `<div class="hw-guard" data-guard><div class="hw-well"><button class="hw-red" disabled>${esc(label)}</button><button class="hw-cover" aria-label="Lift the guard"><span>GUARD</span></button></div><p class="muted" style="font-size:13px;margin:6px 0 0">${esc(note)}</p></div>`;
// rotary knob with detents and a readout
function hwKnob(el, vals, cur, fmt, onChange) {
  let i = Math.max(0, vals.indexOf(cur)); const dial = $('.hw-dial', el), du = $('.hw-du b', el);
  const ang = k => -135 + 270 * (vals.length > 1 ? k / (vals.length - 1) : 0);
  const set = (k, quiet) => { k = Math.max(0, Math.min(vals.length - 1, k)); if (k === i && !quiet) return; i = k; dial.style.transform = `rotate(${ang(i)}deg)`; du.textContent = fmt(vals[i]); $$('.hw-tick', el).forEach((t, n) => t.classList.toggle('on', n === i)); if (!quiet) { snd('knob'); onChange(vals[i]); } };
  $('[data-dn]', el).onclick = () => set(i - 1); $('[data-up]', el).onclick = () => set(i + 1);
  let sx = null, si = 0; dial.onpointerdown = e => { sx = e.clientX; si = i; dial.setPointerCapture(e.pointerId); };
  dial.onpointermove = e => { if (sx != null) set(si + Math.round((e.clientX - sx) / 28)); }; dial.onpointerup = () => { sx = null; };
  set(i, true);
}
const hwKnobHTML = (vals) => `<div class="hw-knob"><div class="hw-dialwrap">${vals.map((_, n) => `<i class="hw-tick" style="transform:rotate(${-135 + 270 * n / Math.max(1, vals.length - 1)}deg)"></i>`).join('')}<div class="hw-dial" role="slider" aria-label="Session length"><i></i></div></div><div><div class="hw-du"><b></b></div><div class="hw-steps"><button data-dn aria-label="Less">−</button><button data-up aria-label="More">+</button></div></div></div>`;
// rocker: OFF / ON
const hwRockerHTML = (on, label) => `<button class="hw-rocker" aria-pressed="${on}" aria-label="${esc(label)}"><span class="off">OFF</span><span class="on">ON</span><i></i></button>`;
// precision slider with an LED scale and readout
function hwSlider(el, v, onChange) {
  const tr = $('.hw-track', el), th = $('.hw-thumb', el), du = $('.hw-sl-du', el), leds = $$('.hw-led', el);
  const show = x => { th.style.left = x + '%'; th.style.setProperty('--x', x / 100); du.textContent = String(Math.round(x)).padStart(3, ' ') + '%'; leds.forEach((l, n) => l.classList.toggle('on', n / (leds.length - 1) * 100 <= x)); };
  const at = e => { const r = tr.getBoundingClientRect(); return Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100)); };
  let drag = false, last = v;
  tr.onpointerdown = e => { drag = true; tr.setPointerCapture(e.pointerId); last = at(e); show(last); onChange(last, false); };
  tr.onpointermove = e => { if (drag) { last = at(e); show(last); onChange(last, false); } };
  tr.onpointerup = () => { drag = false; onChange(last, true); };
  show(v);
}
const hwSliderHTML = () => `<div class="hw-slider"><div class="hw-leds">${Array.from({ length: 21 }, () => '<i class="hw-led"></i>').join('')}</div><div class="hw-track" role="slider" aria-label="Volume"><i class="hw-fill"></i><b class="hw-thumb"></b></div><div class="hw-scale"><span>0</span><span>50</span><span>100</span></div><div class="hw-sl-du"></div></div>`;
// hold to confirm: the needle climbs while you hold, with a rising tone; let go and it falls back
function hwHold(el, ms, onDone) {
  const nd = $('.hw-ndl', el), lab = $('.hw-hold b', el), sub = $('.hw-hold span', el), du = $('.hw-gdu', el), st = $('.hw-hstat', el);
  let t0 = 0, raf = 0, done = false, sr = null;
  const draw = p => { nd.style.transform = `rotate(${-90 + 180 * p}deg)`; du.textContent = String(Math.round(p * 100)).padStart(3, ' '); el.classList.toggle('red', p >= .8); };
  const tick = () => { const p = Math.min(1, (Date.now() - t0) / ms); draw(p); sr && sr.set(p);
    if (p >= 1) { done = true; sr && sr.stop(true); el.classList.remove('holding'); el.classList.add('fired'); lab.textContent = 'PROGRESS RESET'; sub.textContent = 'DONE'; st.textContent = 'Every card, review and finished unit is cleared.'; onDone(); return; }
    raf = requestAnimationFrame(tick); };
  const start = e => { if (done) return; e.preventDefault(); el.classList.remove('falling'); t0 = Date.now(); el.classList.add('holding'); sub.textContent = 'KEEP HOLDING'; st.textContent = ''; sr = riser(ms); raf = requestAnimationFrame(tick); };
  const stop = () => { if (done || !el.classList.contains('holding')) return; cancelAnimationFrame(raf); sr && sr.stop(false); sr = null; el.classList.remove('holding'); el.classList.add('falling'); draw(0); sub.textContent = 'HOLD 3 S'; st.textContent = 'Released early. Nothing was reset.'; };
  const b = $('.hw-hold', el); b.onpointerdown = start; b.onpointerup = stop; b.onpointerleave = stop; b.onpointercancel = stop; b.oncontextmenu = e => e.preventDefault();
  draw(0);
}
const hwHoldHTML = (label) => `<div class="hw-holdwrap"><div class="hw-holdrow"><button class="hw-hold"><b>${esc(label)}</b><span>HOLD 3 S</span></button><div class="hw-gauge"><svg viewBox="0 0 120 74" aria-hidden="true"><path d="M12 62 A48 48 0 0 1 108 62" fill="none" stroke="#14181B" stroke-width="1" opacity=".35"/><path class="hw-gred" d="M98.8 33.8 A48 48 0 0 1 108 62" fill="none" stroke="#D8322A" stroke-width="5"/><g stroke="#14181B"><line x1="12.0" y1="62.0" x2="19.0" y2="62.0" stroke-width="1.6"/><line x1="14.3" y1="47.2" x2="18.2" y2="48.4" stroke-width="1"/><line x1="21.2" y1="33.8" x2="24.4" y2="36.1" stroke-width="1"/><line x1="31.8" y1="23.2" x2="34.1" y2="26.4" stroke-width="1"/><line x1="45.2" y1="16.3" x2="46.4" y2="20.2" stroke-width="1"/><line x1="60.0" y1="14.0" x2="60.0" y2="21.0" stroke-width="1.6"/><line x1="74.8" y1="16.3" x2="73.6" y2="20.2" stroke-width="1"/><line x1="88.2" y1="23.2" x2="85.9" y2="26.4" stroke-width="1"/><line x1="98.8" y1="33.8" x2="95.6" y2="36.1" stroke-width="1"/><line x1="105.7" y1="47.2" x2="101.8" y2="48.4" stroke-width="1"/><line x1="108.0" y1="62.0" x2="101.0" y2="62.0" stroke-width="1.6"/></g><text x="12" y="72" font-size="7" text-anchor="middle">0</text><text x="60" y="9" font-size="7" text-anchor="middle">50</text><text x="108" y="72" font-size="7" text-anchor="middle">100</text><g class="hw-ndl"><line x1="60" y1="68" x2="60" y2="19" stroke="#D8322A" stroke-width="1.8" stroke-linecap="round"/></g><circle cx="60" cy="62" r="4.5" fill="#14181B"/><circle cx="60" cy="62" r="1.5" fill="#8C8F91"/></svg><div class="hw-gdu">  0</div></div></div><p class="hw-hstat soft" aria-live="polite"></p></div>`;
// slot load: LEDs fill while it works, then STORED
async function hwSlot(el, work) {
  const leds = $$('.hw-sled', el), st = $('.hw-slot-st', el), btn = $('.hw-slot-key', el); el.classList.add('busy'); btn.disabled = true; st.textContent = 'SAVING';
  let k = 0; const id = setInterval(() => { if (k < leds.length - 1) leds[k++].classList.add('amb'); }, 90);
  const ok = await work(); clearInterval(id);
  leds.forEach(l => { l.classList.remove('amb'); l.classList.toggle('grn', !!ok); }); st.textContent = ok ? 'STORED' : 'NOT SAVED'; el.classList.remove('busy'); btn.disabled = false; snd('button');
}
const hwSlotHTML = (key) => `<div class="hw-slot"><button class="hw-slot-key">↑ ${esc(key)}</button><div class="hw-slot-du"><span class="hw-slot-st">READY</span><div>${Array.from({ length: 12 }, () => '<i class="hw-sled"></i>').join('')}</div></div></div>`;
// ---------- glare shield: system annunciators show due cards ----------
const CH_SYS = { '2': 'press', '3': 'pitot', '7': 'engine', '8': 'fire', '10': 'pitot', '12': 'fuel' };
const PANEL_SYS = { fuel: 'fuel', bleed: 'press', press: 'press', start: 'engine', fire: 'fire', probe: 'pitot' };
const SYS_LAMP = { fuel: 'FUEL', press: 'AIR COND', engine: 'ENG', fire: 'OVHT/DET', pitot: 'ANTI-ICE' };
let PTMAP = null;
function cardSys(id) {
  const [type, ...rest] = id.split(':'); const r = rest.join(':');
  if (type === 'fx') { const x = FACTS_SYS?.get(r); return x || null; }
  if (type === 'c5t') return C5?.typed?.find(x => x.id === r)?.sys || null;
  if (type === 'c5d') return C5?.tableDrills?.find(x => x.id === r)?.sys || null;
  if (type === 'chk') return D.lessons.find(x => x.id === rest[0])?.system || null;
  if (type === 'pt') { const t = PTMAP?.get(rest[0]); return t ? PANEL_SYS[t.panel] || null : null; }
  if (type === 'c3d') { const p = C3D?.findPrompts?.find(x => x.id === r); return p?.sys === 'general' ? null : (p?.sys || null); }
  if (type === 'ph') return null;
  const m = r.match(/item\.(\d+)\./); if (m) return CH_SYS[String(+m[1])] || null;
  const c = CL(r); if (!c) return null;
  if (/FIRE|APU DET/i.test(c.title) && !/SMOKE/i.test(c.title)) return 'fire';
  return ALLCY().flatMap(x => x.systems).find(sy => (sy.checklists || []).includes(r))?.key || null;
}
let GS_CANCEL = false;
function wireGlare(root, bySys, budget) {
  const six = $('[data-six]', root), mc = $('[data-mc]', root), du = $('[data-dustat]', root);
  const show = all => { const any = Object.values(bySys).some(n => n);
    $$('.lamp', six).forEach(l => l.classList.toggle('on', all || (!!l.dataset.ann && !GS_CANCEL && !!bySys[l.dataset.ann])));
    mc.classList.toggle('on', !all && !GS_CANCEL && any); du.textContent = any ? (GS_CANCEL ? 'CAUTIONS CANCELLED · HOLD PANEL TO RECALL' : 'PUSH A LIGHT TO CLEAR IT') : 'NO CARDS DUE'; };
  show(false);
  mc.onclick = () => { snd('button'); GS_CANCEL = true; show(false); };
  let t0 = 0, hit = null;
  for (const el of [six, mc, $('.du', root)]) el && el.addEventListener('contextmenu', e => e.preventDefault());
  six.onpointerdown = e => { e.preventDefault(); t0 = Date.now(); hit = e.target.closest('[data-ann]'); snd('button'); show(true); six.setPointerCapture?.(e.pointerId); };
  const up = () => { if (!t0) return; const dt = Date.now() - t0; t0 = 0; GS_CANCEL = false; show(false);
    const a = hit?.dataset.ann; const sy = Object.keys(SYS_LAMP).find(k => SYS_LAMP[k] === a && bySys[k]);
    if (dt < 350 && a && bySys[a]) runReview(budget, null, a); };
  six.onpointerup = up; six.onpointercancel = () => { t0 = 0; show(false); };
}
const glareHTML = bySys => { const lit = Object.fromEntries(Object.entries(SYS_LAMP).map(([k, a]) => [a, k]));
  return `<div class="gs"><button class="mcw" data-mc aria-label="Master caution, push to reset"><span>MASTER</span><span>CAUTION</span><i>PUSH TO RESET</i></button>
  <div class="six" data-six aria-label="System annunciator panel. Push a lit light to review it. Push and hold to recall.">${[0, 1].map(side => `<div class="sixp">${SIXPACK.slice(side * 3, side * 3 + 3).flat().map(n => `<div class="lamp amber"${lit[n] ? ` data-ann="${lit[n]}"` : ''}>${n}</div>`).join('')}</div>`).join('')}</div></div>`; };
async function openUtil() {
  const S = screen({ title: 'Settings' }); const done = await doneSet(); const pc = await pace(done); const mins = await getSetting('mins', 12); const lb = await getSetting('lastBackup', 0);
  const fp = getFocusPrefs();
  S.body.innerHTML = `<div class="fm-set-h">Focus &amp; Audio</div>
    <div class="card"><span class="k">Offline ambient audio pack</span><div id="fm-pack-host" style="margin-top:10px;display:flex;flex-direction:column;gap:10px">${getOfflinePackHTML()}</div></div>
    <div class="card"><span class="k">Focus lighting profile</span><div id="fm-mood-host" style="margin-top:10px">${getMoodPickerHTML()}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:14px;padding-top:12px;border-top:1px solid var(--line)"><span class="k">Mute clicks in Focus</span>${hwRockerHTML(fp.muteClicks, 'Mute clicks in Focus')}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:12px"><span class="k">Keep sim alarms</span>${hwRockerHTML(fp.keepAlarms, 'Keep sim alarms')}</div>
      <div style="margin-top:12px"><div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:4px"><span class="k">Ambient volume</span><span id="fm-amb-val" class="fm-acp-val">${String(fp.master).padStart(3, ' ')}%</span></div><input class="fm-range" id="fm-amb-in" type="range" min="0" max="100" value="${fp.master}" aria-label="Ambient master volume"></div></div>
    <div class="fm-set-h">Study Schedule</div>
    <div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span class="k">Sim date</span><input type="date" data-simdate value="${pc ? pc.date : ''}" class="din"></div><p class="muted" style="margin:6px 0 0">Today paces the units to finish by this date.</p></div>
    <div class="card"><span class="k">Session length</span><div data-knob style="margin-top:8px">${hwKnobHTML([5, 12, 20])}</div></div>
    <div class="fm-set-h">Sound &amp; Alerts</div>
    <div class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span class="k">Switch sounds and aural warnings</span>${hwRockerHTML(!muted(), 'Sound')}</div><div data-vol style="margin-top:12px">${hwSliderHTML()}</div></div>
    <div class="fm-set-h">Data &amp; Backup</div>
    <button class="row" data-backup><span class="tag">SAVE</span><span><b>Back up or restore your progress</b><br><span class="muted" style="font-size:14px">${lb ? `Last backup ${new Date(lb).toLocaleDateString('en-GB')}` : 'Never backed up'}</span></span><span class="chev">›</span></button>
    <div class="card"><span class="k">Start again</span><p class="soft" style="margin:6px 0 10px">Removes every card, review and finished unit on this device. Settings stay.</p><div data-hold>${hwHoldHTML('RESET PROGRESS')}</div></div>
    <details class="src"><summary>Ambient sound credits (CC0 / PD / CC BY)</summary><p style="margin:6px 0 0;font-size:12px;line-height:1.45">${esc(getCreditsText())}</p></details>
    <a class="row" href="../index.html"><span class="tag">QB</span><b>Question Bank</b><span class="chev">›</span></a>`;
  const paintPack = () => {
    const h = $('#fm-pack-host', S.body);
    if (!h) { registerSettingsHost(null); return; }
    h.innerHTML = getOfflinePackHTML();
    const dl = $('[data-fm-dl]', h); if (dl) dl.onclick = () => downloadAllOffline();
    const rm = $('[data-fm-rm]', h); if (rm) rm.onclick = () => removeAllOffline();
    const op = $('[data-fm-open-acp]', h); if (op) op.onclick = () => openOverlay('drawer');
    const mh = $('#fm-mood-host', S.body);
    if (mh) {
      mh.innerHTML = getMoodPickerHTML();
      $$('[data-fm-mood]', mh).forEach(b => b.onclick = () => setMood(b.dataset.fmMood));
    }
  };
  paintPack();
  registerSettingsHost(paintPack);
  const origClose = S.close; S.close = () => { registerSettingsHost(null); origClose(); };
  const rockers = $$('.hw-rocker', S.body);
  const rkMuteClicks = rockers[0], rkKeepAlarms = rockers[1], rk = rockers[2];
  if (rkMuteClicks) rkMuteClicks.onclick = () => { const on = rkMuteClicks.getAttribute('aria-pressed') !== 'true'; rkMuteClicks.setAttribute('aria-pressed', on); setMuteClicks(on); };
  if (rkKeepAlarms) rkKeepAlarms.onclick = () => { const on = rkKeepAlarms.getAttribute('aria-pressed') !== 'true'; rkKeepAlarms.setAttribute('aria-pressed', on); setKeepAlarms(on); };
  const ambIn = $('#fm-amb-in', S.body);
  if (ambIn) ambIn.oninput = e => { const v = +e.target.value; setMasterVolume(v); const av = $('#fm-amb-val', S.body); if (av) av.textContent = `${String(v).padStart(3, ' ')}%`; };
  hwKnob($('[data-knob]', S.body), [5, 12, 20], mins, m => `${String(m).padStart(2, '0')} MIN`, async m => { await setSetting('mins', m); render(); });
  rk.onclick = () => { const on = rk.getAttribute('aria-pressed') !== 'true'; rk.setAttribute('aria-pressed', on); setMuted(!on); if (on) snd('toggle'); };
  hwSlider($('[data-vol]', S.body), volume(), (v, end) => { setVolume(v); if (end) { setMuted(false); rk.setAttribute('aria-pressed', true); snd('knob'); } });
  hwHold($('.hw-holdwrap', S.body), 3000, async () => { for (const t of ['cardStates', 'reviewLogs', 'lessonProgress']) await db[t].clear(); render(); });
  $('[data-backup]', S.body).onclick = openBackup;
  $('[data-simdate]', S.body).onchange = async e => { const v = e.target.value; if (!v) await db.settings.delete('simDate'); else { const units = uniqU(COURSE().flatMap(c => c.parts.flatMap(p => p.units))); await setSetting('simDate', { date: v, startDay: new Date(new Date().toDateString()).getTime(), startDone: units.filter(u => done.has(u.id)).length }); } render(); };
}
// personal best (hot seat): only clean runs count
async function pbMark(key, ms, clean) {
  const pb = await getSetting('pb', {}); const old = pb[key]; const s1 = x => (x / 1000).toFixed(1);
  if (!clean) return `ET ${s1(ms)} s · FLAG${old ? ` · PB ${s1(old)} s` : ''}`;
  if (!old || ms < old) { pb[key] = ms; await setSetting('pb', pb); return `ET ${s1(ms)} s · NEW PB${old ? ` (was ${s1(old)} s)` : ''}`; }
  return `ET ${s1(ms)} s · PB ${s1(old)} s`;
}
function chrono(S) { const el = document.createElement('div'); el.className = 'chrono'; el.innerHTML = '<i>ET</i><b>00:00.0</b>'; S.body.before(el); const t0 = Date.now();
  const id = setInterval(() => { const ms = Date.now() - t0; el.querySelector('b').textContent = `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${Math.floor(ms / 100) % 10}`; }, 100);
  return { stop(flag) { clearInterval(id); if (flag) el.classList.add('flag'); return Date.now() - t0; }, remove() { clearInterval(id); el.remove(); } }; }
document.addEventListener('pointerdown', e => { if (e.target.closest('.p3') && window.DeviceOrientationEvent?.requestPermission && !document.body.dataset.gyro) { document.body.dataset.gyro = '1'; DeviceOrientationEvent.requestPermission().catch(() => {}); } }, true);
// ---------- pace to the sim date ----------
async function pace(done) {
  const sd = await getSetting('simDate', null); if (!sd) return null;
  const units = uniqU(COURSE().flatMap(c => c.parts.flatMap(p => p.units))).filter(unitOk); const total = units.length; const did = units.filter(u => done.has(u.id)).length;
  const day = 864e5, today = new Date(new Date().toDateString()).getTime(), end = new Date(sd.date + 'T00:00').getTime();
  const daysLeft = Math.max(0, Math.round((end - today) / day)); const left = total - did;
  const perDay = daysLeft ? Math.ceil(left / daysLeft) : left;
  const span = Math.max(1, Math.round((end - sd.startDay) / day)); const gone = Math.min(span, Math.max(0, Math.round((today - sd.startDay) / day)));
  const expected = Math.floor(sd.startDone + (total - sd.startDone) * gone / span); const behind = Math.max(0, expected - did);
  const known = await knownSet(); const fa = allFactIds(); const fKnown = fa.filter(id => known.has(`fx:${id}`)).length;
  return { date: sd.date, daysLeft, left, perDay, behind, total, did, fKnown, fTotal: fa.length, fDay: await factQuota() };
}
const nextUnits = (focus, done, n) => { const order = [COURSE().find(c => c.key === focus), ...COURSE().filter(c => c.key !== focus)].filter(Boolean); return order.flatMap(c => c.parts.flatMap(p => p.units)).filter(u => !done.has(u.id) && unitOk(u)).slice(0, n); };
async function runChain(units) { for (const u of units) { await runUnit(u); await new Promise(r => setTimeout(r, 320)); } }

// ---------- tabs ----------
let TAB = 'today';
const unitIcon = u => ({ topic: ICON.book, lesson2: ICON.book, failure2: ICON.hand, lesson: ICON.book, lights: ICON.bolt, failure: ICON.hand, brief: ICON.flag, combined: ICON.scale, ready: ICON.flag, facts: ICON.book }[u.kind]);
const runUnit = u => u.kind === 'topic' ? runTopic(u) : u.kind === 'facts' ? runFacts(u) : u.kind === 'lesson2' ? runLesson2(u) : u.kind === 'failure2' ? runFailure2(u) : u.kind === 'lesson' ? runLesson(u.id, u) : u.kind === 'lights' ? runLights(u) : u.kind === 'failure' ? runFailure(u.id) : u.kind === 'brief' ? runBrief(u) : u.kind === 'combined' ? runCombined(u.sys, u.id) : runReady(u.sys, u.id);
const nextUnit = (key, done) => COURSE().find(x => x.key === key).parts.flatMap(p => p.units).find(u => !done.has(u.id)) || null;
let C3D_TAB_CLEANUP = null;
async function render() {
  if (C3D_TAB_CLEANUP) { try { C3D_TAB_CLEANUP(); } catch {} C3D_TAB_CLEANUP = null; }
  const root = $('#root');
  $$('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === TAB));
  const done = await doneSet(); const cy = CY();
  const focus = await getSetting('focus', 'press'); const mins = await getSetting('mins', 12);
  root.onclick = null;
  if (TAB === 'today') {
    const due = (await dueCards()).length, st = await streak();
    const fc = COURSE().find(c => c.key === focus) || COURSE()[0]; const pc = await pace(done); const nNew = pc ? Math.max(1, Math.min(6, pc.perDay)) : 1; const nus = nextUnits(fc.key, done, nNew); const nu = nus[0]; const budget = Math.round(mins * 2.5);
    const pf = await pendingFacts(done, focus); const nF = 0; const dripF = pf.slice(0, nF).map(x => x.f); // facts are taught in full inside their unit
    const lb = await getSetting('lastBackup', 0); const stale = (await db.cardStates.count()) > 0 && Date.now() - lb > 7 * 864e5;
    const FT = await factsData(); const knownT = await knownSet();
    // tile progress: finished units count in full, a started unit counts by the share of its facts already learnt
    const tiles = COURSE().map(c => { const us = uniqU(c.parts.flatMap(p => p.units).filter(unitOk)); let d = 0, part = 0, credit = 0;
      for (const u of us) { if (done.has(u.id)) { d++; credit++; continue; } const fs = (u.facts || []).map(id => FT.get(id)).filter(f => f && vfOk(f.variants)); const k = fs.filter(f => knownT.has(`fx:${f.id}`)).length; if (k) { part++; credit += k / fs.length; } }
      const pct = us.length ? credit / us.length * 100 : 0;
      const st_ = [c.key === 'general' ? 'grid-column:1/-1' : '', c.key === fc.key ? 'border-color:var(--ink);box-shadow:inset 0 0 0 1px var(--ink)' : ''].filter(Boolean).join(';');
      return `<button class="tile" data-focus="${c.key}" aria-pressed="${c.key === fc.key}"${st_ ? ` style="${st_}"` : ''}><b>${esc(c.title)}</b><div class="prog"><i style="width:${pct > 0 ? Math.max(2, pct).toFixed(1) : 0}%"></i></div><span class="muted" style="font-size:12px">${d} of ${us.length} units done${part ? ` · ${part} started` : ''} · ${Math.round(pct)}%</span></button>`; }).join('');
    PTMAP = await ptData(); await factsData(); const dueIds = await dueCards(); const bySys = {}; for (const id of dueIds) { const k = cardSys(id); if (k) bySys[k] = (bySys[k] || 0) + 1; }
    const allU = uniqU(COURSE().flatMap(c => c.parts.flatMap(p => p.units))).filter(unitOk); const ready = allU.length ? Math.round(allU.filter(u => done.has(u.id)).length / allU.length * 100) : 0;
    const fpT = getFocusPrefs();
    const fmtT = s => `${String(Math.floor(Math.max(0, s) / 60)).padStart(2, '0')}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;
    root.innerHTML = `<div class="wrap">
    <div class="fm-today-cluster">
      <div>
        <div class="k">${esc(cy.title)} · Focus Session</div>
        <div class="fm-big-time" id="fd-focus-big" style="margin-top:8px">${fmtT(fpT.secs)}</div>
        <div class="fm-big-meta" id="fd-focus-meta" style="margin-top:8px">${esc(fpT.mood.toUpperCase())} · ${esc(fpT.mixCode)}</div>
      </div>
      <div class="du"><div><i>DUE</i><b>${String(due).padStart(3, '0')}</b></div><div><i>SIM</i><b>${pc ? `T-${String(pc.daysLeft).padStart(2, '0')}` : '---'}</b></div><div><i>READY</i><b>${String(ready).padStart(3, ' ')}%</b></div><p></p></div>
      <div class="hero" style="text-align:left;margin:0"><span class="k">Next drill</span><h2>${nu ? `${esc(fc.title)}: ${esc(nu.title)}` : `${esc(fc.title)}: every unit done`}</h2><button class="btn dark" data-start-f ${!due && !nus.length && !nF ? 'disabled' : ''}>Begin Focused Block</button></div>
    </div>
    <div class="fm-today-normal">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span class="k" style="min-width:0;flex:1">${new Date().toLocaleDateString('en-GB', { weekday: 'long' })} · <span>${st} day streak</span></span><div style="display:flex;gap:8px;align-items:center;flex:none">${vfSeg()}<button class="ibtn" data-util aria-label="Settings">${ICON.menu}</button></div></div>
    <h1>${esc(cy.title)}</h1><p class="soft">${cy.systems.map(s => esc(s.title)).join(' · ')}</p>
    ${glareHTML(bySys)}
    <div class="du"><div><i>DUE</i><b>${String(due).padStart(3, '0')}</b></div><div><i>SIM</i><b>${pc ? `T-${String(pc.daysLeft).padStart(2, '0')}` : '---'}</b></div><div><i>READY</i><b>${String(ready).padStart(3, ' ')}%</b></div><p data-dustat></p></div>
    ${pc ? `<p class="soft" style="margin:6px 2px 0;font-size:14px">${pc.left} of ${pc.total} units to go · ${pc.perDay} a day · ${pc.fKnown} of ${pc.fTotal} facts · <span style="color:${pc.behind ? 'var(--redink)' : 'var(--grnink)'}">${pc.left === 0 ? 'every unit done' : pc.behind ? `behind by ${pc.behind}` : 'on track'}</span></p>` : '<p class="muted" style="margin:6px 2px 0;font-size:14px">Set your sim date in Settings (top right) to pace the units.</p>'}
    <div class="hero"><h2>${nu ? `${esc(fc.title)}: ${esc(nu.title)}` : `${esc(fc.title)}: every unit done`}</h2>
      <div class="pills"><span class="pill">${Math.min(due, budget)} reviews</span>${nF ? `<span class="pill">${nF} new fact${nF > 1 ? 's' : ''}</span>` : ''}${nus.length ? `<span class="pill">${nus.length} new unit${nus.length > 1 ? 's' : ''}</span>` : ''}<span class="pill">${mins} min</span></div>
      <button class="btn dark" data-start ${!due && !nus.length && !nF ? 'disabled' : ''}>Start</button></div>
    <span class="k">Focus system</span><div class="grid2" style="margin-top:8px">${tiles}</div>
    <button class="row" data-c5 style="margin-top:12px"><span class="tag amb">KNO</span><span><b>Cycle 5 oral prep (45 Qs)</b><br><span class="muted" style="font-size:14px">Edge.pdf verbatim · FORDEC / NITS / PA · TO/GA MEL</span></span><span class="chev">›</span></button>
    ${stale ? `<button class="row" data-backup style="margin-top:16px"><span class="tag m-new">SAVE</span><span><b>Back up your progress</b><br><span class="muted" style="font-size:14px">${lb ? `Last backup ${new Date(lb).toLocaleDateString('en-GB')}` : 'Never backed up'} · due</span></span><span class="chev">›</span></button>` : ''}</div></div>`;
    $$('[data-focus]', root).forEach(b => b.onclick = async () => { await setSetting('focus', b.dataset.focus); render(); });
    const startGo = () => { const go = async () => { if (dripF.length) { await runMoreFacts(dripF, 'New facts from the manuals'); await new Promise(r => setTimeout(r, 320)); } if (nus.length) runChain(nus); }; due ? runReview(budget, nus.length || dripF.length ? go : null) : go(); };
    $('[data-start]', root).onclick = startGo;
    $('[data-start-f]', root).onclick = startGo;
    $('[data-c5]', root).onclick = openCycle5;
    if (stale) $('[data-backup]', root).onclick = openBackup;
    $('[data-util]', root).onclick = openUtil;
    wireGlare(root, bySys, budget);
  }
  if (TAB === 'learn') {
    const chipsHTML = active => [...COURSE().map(x => `<button class="chip" data-focus="${x.key}" aria-pressed="${x.key === active}" style="${x.key === active ? 'border-color:var(--ink);color:var(--ink);box-shadow:inset 0 0 0 1px var(--ink)' : ''}">${esc(x.title)}</button>`),
      `<button class="chip" data-focus="cycle5" aria-pressed="${active === 'cycle5'}" style="${active === 'cycle5' ? 'border-color:var(--amb);color:var(--ambink);box-shadow:inset 0 0 0 1px var(--amb)' : ''}">Cycle 5 Test</button>`,
      `<button class="chip" data-focus="cockpit3d" aria-pressed="${active === 'cockpit3d'}" style="${active === 'cockpit3d' ? 'border-color:var(--ink);color:var(--ink);box-shadow:inset 0 0 0 1px var(--ink)' : ''}">Cockpit 3D</button>`].join('');
    if (focus === 'cockpit3d') {
      const c3data = await c3dData();
      root.innerHTML = `<div class="wrap"><div style="display:flex;justify-content:space-between;align-items:center"><span class="k">Interactive spatial deck · NG &amp; MAX</span>${vfSeg()}</div><h1>Cockpit 3D</h1><div class="pills" style="margin:8px 0">${chipsHTML('cockpit3d')}</div>
        <div id="c3d-tab-host"></div>
        <div class="part" style="margin-top:16px"><span class="k">Briefing videos</span></div>
        ${(c3data.videos || []).map(c3dVideoCardHTML).join('')}
        <p class="muted" style="font-size:12px;margin:6px 0 0">Tip: Opening a panel from 3D hands off to the working interactive switch/light simulator (systems.js) so iOS Safari stays light on WebGL contexts. In viewers without WebGL, high-res clickable poster overlays load automatically.</p></div>`;
      $$('[data-focus]', root).forEach(b => b.onclick = async () => { await setSetting('focus', b.dataset.focus); render(); });
      $$('[data-c3d-vid]', root).forEach(b => b.onclick = () => openVideoById(b.dataset.c3dVid));
      C3D_TAB_CLEANUP = await mountCockpitUI($('#c3d-tab-host', root), { mode: 'explore', preset: VF === 'ng' ? 'ng' : VF === 'max' ? 'max' : 'compare' });
    } else if (focus === 'cycle5') {
      const data = await c5Data();
      const states = new Map((await db.cardStates.toArray()).map(st => [st.cardId, st]));
      const ts = data.typed || [], ds = data.tableDrills || [];
      const seenT = ts.filter(t => states.has(`c5t:${t.id}`)).length;
      const seenD = ds.filter(d => states.has(`c5d:${d.id}`)).length;
      const a1n = ds.filter(d => d.table === 'A.1').length;
      const b8n = ds.filter(d => d.table === 'B.8').length;
      const sysBtns = (attr, counts) => ['engine', 'pitot', 'fuel', 'press'].map(k => `<button class="chip" ${attr}="${k}">${esc(SYS_LABEL[k])} (${counts[k] || 0})</button>`).join('');
      const tCounts = ts.reduce((m, t) => (m[t.sys] = (m[t.sys] || 0) + 1, m), {});
      root.innerHTML = `<div class="wrap"><div style="display:flex;justify-content:space-between;align-items:center"><span class="k">Edge.pdf · FSRS-scheduled</span><span class="tag amb">CYCLE 5</span></div><h1>Cycle 5 active recall</h1><div class="pills" style="margin:8px 0">${chipsHTML('cycle5')}</div>
      <p class="soft" style="margin:4px 0 12px">Test exact numbers, limits, tail splits, and table specs. Every answer feeds straight into your <b>Today</b> reviews and <b>Weak spots</b>.</p>
      <div class="part"><span class="k">1 · Typed recall (numbers &amp; limits)</span></div>
      <div class="card"><b>Type the exact threshold or tail split</b><p class="muted" style="font-size:13px;margin:4px 0 10px">${seenT}/${ts.length} graded. Forces exact recall of speeds, times, pressures, temps, and VT- tail splits.</p>
        <button class="btn amb" data-c5typed="all" style="min-height:48px;font-size:14px">Start typed recall (${ts.length})</button>
        <div class="pills" style="margin-top:10px">${sysBtns('data-c5typed', tCounts)}</div></div>
      <div class="part"><span class="k">2 · Interactive table drills</span></div>
      <div class="card"><b>A.1 (LEAP-1B vs CFM56-7) &amp; B.8 (7-Phase PI-QRH)</b><p class="muted" style="font-size:13px;margin:4px 0 10px">${seenD}/${ds.length} graded. Drill engine differences side by side and match every PI-QRH flight phase to its exact Config &amp; Thrust.</p>
        <div class="pills"><button class="chip" data-c5tbl="all">All (${ds.length})</button><button class="chip" data-c5tbl="A.1">A.1 MAX vs NG (${a1n})</button><button class="chip" data-c5tbl="B.8">B.8 7-Phase (${b8n})</button></div></div>
      <div class="part"><span class="k">3 · 3D Cockpit location &amp; differences</span></div>
      <div class="card"><b>Paired NG ↔ MAX diff pins &amp; Find It spatial quiz</b><p class="muted" style="font-size:13px;margin:4px 0 10px">Inspect A.1 &amp; cockpit layout differences directly on both 3D bays, then tap the exact panel from memory (graded into FSRS).</p>
        <div class="pills"><button class="chip" data-c5-diffs>NG ↔ MAX diff pins</button><button class="chip" data-c5-find>Find It spatial quiz</button></div></div>
      <div class="part"><span class="k">4 · Reference, CRM &amp; MELs</span></div>
      <button class="row" data-c5ref><span class="tag amb">REF</span><span><b>Full Cycle 5 verbatim deck</b><br><span class="muted" style="font-size:14px">All 45 Q&amp;As · FORDEC / NITS / PA · TO/GA MELs</span></span><span class="chev">›</span></button>
      <button class="row" data-c5mel><span class="tag blu">MEL</span><span><b>MEL / CDL quick reference</b><br><span class="muted" style="font-size:14px">34 NG vs MAX items &amp; discrepancy notes</span></span><span class="chev">›</span></button></div>`;
      $$('[data-focus]', root).forEach(b => b.onclick = async () => { await setSetting('focus', b.dataset.focus); render(); });
      $$('[data-c5typed]', root).forEach(b => b.onclick = () => runC5Typed(b.dataset.c5typed));
      $$('[data-c5tbl]', root).forEach(b => b.onclick = () => runC5Tables(b.dataset.c5tbl));
      $('[data-c5-diffs]', root).onclick = () => openCockpit3D({ mode: 'diffs', preset: 'compare' });
      $('[data-c5-find]', root).onclick = () => openCockpit3D({ mode: 'find', preset: 'compare' });
      $('[data-c5ref]', root).onclick = openCycle5;
      $('[data-c5mel]', root).onclick = openMelRef;
    } else {
    const c = COURSE().find(x => x.key === focus) || COURSE()[0]; const all = c.parts.flatMap(p => p.units);
    let foundNext = false, alt = 0; const out = []; const known = await knownSet(); const F = await factsData();
    const fLeft = u => (u.facts || []).filter(id => !known.has(`fx:${id}`) && vfOk(FACTS_V.get(id)));
    const c3d = await c3dData().catch(() => null);
    const sysZoneDefault = { press: 'press', fuel: 'fuel', pitot: 'probe', engine: 'start' }[c.key] || null;
    const sysVids = (c3d?.videos || []).filter(v => (v.systems || []).includes(c.key) || (v.systems || []).includes('all'));
    for (const p of c.parts) {
      out.push(`<div class="part"><span class="k">${esc(p.title)}</span>${p.group ? `<p class="muted" style="margin:4px 0 0;font-size:14px">${esc(GROUP_TXT[p.group])}</p>` : ''}</div>`);
      for (const u of p.units) {
        if (!unitOk(u)) continue;
        const d = done.has(u.id); const nx = !d && !foundNext; if (nx) foundNext = true;
        const m = u.kind === 'failure' || u.kind === 'failure2' ? await mastery(failureCards(u.id)) : null;
        const nf = (u.facts || []).filter(id => vfOk(FACTS_V.get(id))).length, nk = nf - fLeft(u).length;
        const fsub = nf ? ` · ${nk ? `${nk} of ${nf}` : nf} manual fact${nf > 1 ? 's' : ''}${(u.tasks || []).length ? ` · ${u.tasks.length} panel task${u.tasks.length > 1 ? 's' : ''}` : ''}` : (u.tasks || []).length ? ` · ${u.tasks.length} panel task${u.tasks.length > 1 ? 's' : ''}` : '';
        const hasVid = c3dVideosForLesson(u.id, c3d).length ? ' · <span class="tag amb">VIDEO</span>' : '';
        const sub = (u.kind === 'lesson2' && u.ngTitle && VF !== 'max' ? `NG: ${esc(u.ngTitle)} · ` : '') + (u.kind === 'lesson2' ? `How it works ${u.max && u.ng && u.max !== u.ng ? '<span class="tag max">MAX</span> <span class="tag ng">NG</span> differences' : '<span class="tag both">MAX = NG</span>'}` : u.kind === 'failure' || u.kind === 'failure2' ? failSub(u) : u.kind === 'lights' ? `${u.items.length} lights` : u.kind === 'topic' ? esc([...new Set(u.facts.map(id => F.get(id)?.srcs[0].manual).filter(Boolean))].join(', ')) : u.kind === 'lesson' ? 'How it works' : u.kind === 'brief' ? 'Start here: how each failure shows up and your first move' : '') + fsub + hasVid;
        out.push(`<button class="node ${d ? 'done' : nx ? 'next' : ''}" data-u="${esc(u.id)}" aria-label="${esc(u.title)}${d ? ', done' : nx ? ', next' : ''}"><span class="b">${d ? ICON.check : nx ? ICON.play : unitIcon(u)}</span><span class="t"><b>${esc(u.title)}</b><span>${sub}${m ? ` <span class="tag m-${m}">${m}</span>` : ''}</span></span></button>`);
        if (d && fLeft(u).length) out.push(`<button class="morefx" data-mf="${esc(u.id)}">Finish the facts in this unit <span class="muted">${fLeft(u).length} left</span></button>`);
      }
    }
    PTMAP = await ptData(); const weakBy = {}; await factsData(); for (const w of await weakCards()) { const k = cardSys(w.cardId); if (k) weakBy[k] = (weakBy[k] || 0) + 1; }
    const sysState = k => { const cs = COURSE().filter(x => x.key === k); const us = cs.flatMap(x => x.parts.flatMap(p => p.units)).filter(unitOk); const dn = us.filter(u => done.has(u.id)).length; return weakBy[k] ? 'amb' : !us.length || !dn ? 'dim' : dn === us.length ? 'grn' : 'mid'; };
    const covMap = c.key === 'general' ? '' : `<div class="cov" aria-label="Panel coverage">${[['fuel', 'FUEL'], ['bleed', 'BLEED AIR'], ['press', 'PRESS'], ['start', 'ENG START'], ['fire', 'FIRE'], ['probe', 'PROBE HEAT']].map(([id, n]) => { const k = PANEL_SYS[id] === 'fire' ? 'engine' : PANEL_SYS[id]; return `<button class="cv ${sysState(k)}" data-cov="${id}">${n}</button>`; }).join('')}</div><p class="muted" style="font-size:12px;margin:4px 2px 0">Panels: dim not started · white in progress · amber weak spots · green all units done. Push one to open it.</p>`;
    const c3dStrip = `<div class="c3d-sys-strip">${c.key === 'fuel' ? `<button type="button" class="btn amb" data-sys-fuel3d style="min-height:40px;font-size:13px;padding:0 12px">Open Fuel 3D Simulator</button>` : ''}<button type="button" class="chip" data-sys-3d>${sysZoneDefault ? `Open ${c.key === 'press' ? 'Pressurisation' : esc(c.title)} in 3D` : 'Open 3D Deck'}</button><button type="button" class="chip" data-sys-diff>NG ↔ MAX pins</button><button type="button" class="chip" data-sys-find>Find It quiz</button></div>${sysVids.length ? `<div style="margin:6px 0 8px">${sysVids.slice(0, 3).map(c3dVideoCardHTML).join('')}</div>` : ''}`;
    root.innerHTML = `<div class="wrap"><div style="display:flex;justify-content:space-between;align-items:center"><span class="k">${esc(c.ref)} · ${VF === 'both' ? 'MAX and NG together' : VF.toUpperCase() + ' only'}</span>${vfSeg()}</div><h1>${esc(c.title)}</h1><div class="pills" style="margin:8px 0">${chipsHTML(c.key)}</div>${covMap}${c3dStrip}<div class="rail">${out.join('')}</div><p class="muted" style="margin-top:14px">You can open any unit. The glowing one is next.</p></div>`;
    $$('[data-focus]', root).forEach(b => b.onclick = async () => { await setSetting('focus', b.dataset.focus); render(); });
    $$('[data-u]', root).forEach(b => b.onclick = () => runUnit(all.find(u => u.id === b.dataset.u)));
    $$('[data-cov]', root).forEach(b => b.onclick = () => openPanel(b.dataset.cov));
    const sf3 = $('[data-sys-fuel3d]', root); if (sf3) sf3.onclick = () => openFuel3DSim('F1');
    $('[data-sys-3d]', root).onclick = () => openCockpit3D({ mode: 'explore', zone: sysZoneDefault, sys: c.key, preset: sysZoneDefault ? (VF === 'ng' ? 'ng' : 'max') : 'compare' });
    $('[data-sys-diff]', root).onclick = () => openCockpit3D({ mode: 'diffs', sys: c.key, preset: 'compare' });
    $('[data-sys-find]', root).onclick = () => openCockpit3D({ mode: 'find', sys: c.key, preset: 'compare' });
    $$('[data-c3d-vid]', root).forEach(b => b.onclick = () => openVideoById(b.dataset.c3dVid));
    $$('[data-mf]', root).forEach(b => b.onclick = () => { const u = all.find(x => x.id === b.dataset.mf); runMoreFacts(fLeft(u).map(id => F.get(id)).filter(Boolean), u.title); });
    }
  }
  if (TAB === 'practise') {
    const iaSig = k => iaLines(CL(k)).map(lineText).join('|');
    const iaAll = [...new Set(ALLCY().flatMap(c => c.systems).flatMap(s => (s.checklists || []).filter(k => CL(k).verified && CL(k).lines.some(x => x.immediate))))];
    const iaKeys = iaAll.filter(k => CL(k).variant === 'max' || !iaAll.some(m => CL(m).variant === 'max' && iaSig(m) === iaSig(k)));
    const rows = [];
    for (const s of cy.systems) {
      const ms = await Promise.all(ALLCY().flatMap(c => c.systems).filter(x => x.key === s.key).flatMap(x => x.checklists || []).filter(k => CL(k).verified).map(k => mastery(failureCards(k)))); const n = t => ms.filter(m => m === t).length;
      rows.push(`<div class="card"><b>${esc(s.title)}</b><div class="pills" style="margin:8px 0"><span class="tag m-solid">${n('solid')} solid</span><span class="tag m-learning">${n('learning')} learning</span><span class="tag m-new">${n('new')} new</span></div><div class="grid2"><button class="btn ghost" data-ready="${s.key}" style="min-height:48px;font-size:16px">Ready check</button><button class="btn ghost" data-qb="${s.key}" style="min-height:48px;font-size:16px">QB questions</button></div></div>`);
    }
    const simLog = await getSetting('simLog', []); const last = simLog[simLog.length - 1]; const weakN = (await weakCards()).length;
    root.innerHTML = `<div class="wrap"><span class="k">Practise</span><h1>Drill what matters</h1>
    <div class="card"><b>Sim session</b><p class="soft" style="margin:4px 0 8px">A failure comes in, then maybe a second. Name it, make your first move, memory items, checklist, then a debrief. MAX or NG at random.${last ? ` Last: ${last.ok}/${last.n}, ${last.v.toUpperCase()}.` : ''}</p>
      <div class="pills">${[['all', 'All systems'], ...cy.systems.map(x => [x.key, x.title])].map(([k, t]) => `<button class="chip" data-sim="${k}">${esc(t)}</button>`).join('')}</div></div>
    <button class="row" data-c5><span class="tag amb">KNO</span><span><b>Cycle 5 oral prep</b><br><span class="muted" style="font-size:14px">All 45 Edge.pdf questions verbatim · FORDEC / NITS / PA · self-grade</span></span><span class="chev">›</span></button>
    <button class="row" data-mel><span class="tag blu">MEL</span><span><b>MEL / CDL quick reference</b><br><span class="muted" style="font-size:14px">34 NG vs MAX items · Cycle 5 flags &amp; manual discrepancies</span></span><span class="chev">›</span></button>
    <button class="row" data-weak><span class="tag ${weakN ? 'm-new' : ''}">${weakN}</span><span><b>Weak spots</b><br><span class="muted" style="font-size:14px">Everything you keep missing, in one place</span></span><span class="chev">›</span></button>
    <button class="row" data-build><span class="tag amb">ORDER</span><span><b>Checklist build</b><br><span class="muted" style="font-size:14px">Put whole checklists back in order, 3 at a time</span></span><span class="chev">›</span></button>
    <button class="row" data-ia><span class="tag amb">MEMORY</span><span><b>Immediate action items</b><br><span class="muted" style="font-size:14px">${iaKeys.length} checklists in this cycle, MAX and NG</span></span><span class="chev">›</span></button>
    <button class="row" data-cold><span class="tag amb">COLD</span><span><b>Memory item cold call</b><br><span class="muted" style="font-size:14px">A failure with no warning. Name it, do the memory items, against the clock</span></span><span class="chev">›</span></button>
    <button class="row" data-casc><span class="tag blu">TRACE</span><span><b>Trace the cascade</b><br><span class="muted" style="font-size:14px">Cause, light, MASTER CAUTION, QRH checklist</span></span><span class="chev">›</span></button>
    <button class="row" data-phase><span class="tag blu">FCTM</span><span><b>When to act</b><br><span class="muted" style="font-size:14px">Phase of flight: when to stop, when to do the checklist, when to land</span></span><span class="chev">›</span></button>
    <button class="row" data-land><span class="tag amb">QRH</span><span><b>Land now?</b><br><span class="muted" style="font-size:14px">Which checklists tell you to land at the nearest suitable airport</span></span><span class="chev">›</span></button>
    <button class="row" data-comb><span class="tag blu">FCTM</span><span><b>Combined failures</b><br><span class="muted" style="font-size:14px">Which checklist first?</span></span><span class="chev">›</span></button>
    <h2>Mastery by system</h2>${rows.join('')}</div>`;
    $('[data-c5]', root).onclick = openCycle5;
    $('[data-mel]', root).onclick = openMelRef;
    $('[data-ia]', root).onclick = () => runIA(iaKeys);
    $$('[data-sim]', root).forEach(b => b.onclick = () => runSim(b.dataset.sim));
    $('[data-weak]', root).onclick = openWeak;
    $('[data-build]', root).onclick = async () => { const allK = ALLCY().flatMap(c => c.systems).flatMap(x => x.checklists || []).filter(k => CL(k).verified && clChunks(CL(k)).length); const ms = await Promise.all(allK.map(async k => [k, (await db.cardStates.get(`cl:${k}`))])); const weak = ms.filter(([, st]) => st && (st.lapses > 0 || st.state === 3)).map(([k]) => k); runBuild(shuffle([...shuffle(weak).slice(0, 2), ...shuffle(allK)]).filter((k, i, a) => a.indexOf(k) === i).slice(0, 3)); };
    $('[data-comb]', root).onclick = () => runCombined('all');
    $('[data-cold]', root).onclick = runCold; $('[data-casc]', root).onclick = runCascade; $('[data-land]', root).onclick = runLand; $('[data-phase]', root).onclick = runPhase;
    $$('[data-ready]', root).forEach(b => b.onclick = () => runReady(b.dataset.ready));
    $$('[data-qb]', root).forEach(b => b.onclick = () => runQB(b.dataset.qb));
  }
  if (TAB === 'lookup') {
    root.innerHTML = `<div class="wrap"><div style="display:flex;justify-content:space-between;align-items:center"><span class="k">Look up</span>${varSeg()}</div><h1>Find anything</h1><div class="hw-rail${UI_STATE.lookupQ ? ' open' : ''}"><button class="hw-rail-key" data-rail aria-label="Search">⌕</button><div class="hw-rail-du"><input class="search" id="q" type="search" value="${esc(UI_STATE.lookupQ)}" placeholder="A light, alert or QRH checklist" aria-label="Search"><small data-rcount></small></div></div><div class="k" style="margin:14px 0 6px">Panels: try any switch</div><div class="grid2">${[['fuel', 'Fuel'], ['bleed', 'Bleed air'], ['press', 'Pressurization'], ['start', 'Engine start'], ['fire', 'Fire protection'], ['probe', 'Probe heat']].map(([k, t]) => `<button class="tile" data-panel="${k}"><b>${t}</b><span class="muted" style="font-size:13px">${V.toUpperCase()} panel</span></button>`).join('')}</div><button class="row" data-diffs style="margin-top:10px"><span class="tag max">MAX</span><span><b>MAX and NG differences</b><br><span class="muted" style="font-size:14px">Every difference in your cycle, side by side</span></span><span class="chev">›</span></button><div id="res"></div>
    ${cy.systems.map(s => `<h2>${esc(s.title)}</h2>${(s.checklists || []).filter(k => CL(k).verified).map(k => `<button class="row" data-fail="${k}"><span class="tag amb">QRH ${esc(CL(k).ref)}</span><span>${esc(CL(k).title)}</span><span class="chev">›</span></button>`).join('')}`).join('')}</div>`;
    let qDeb = null;
    const runLookup = () => {
      const inp = $('#q', root), res = $('#res', root), rc = $('[data-rcount]', root);
      if (!inp || !res) return;
      const q = inp.value.trim().toLowerCase();
      UI_STATE.lookupQ = inp.value;
      if (q.length < 2) { res.innerHTML = ''; if (rc) rc.textContent = ''; return; }
      const tk = q.split(/\s+/).filter(Boolean); const hit = t => { const h = t.toLowerCase(); return tk.every(w => h.includes(w)); };
      const cl = Object.entries(D.refs.checklists).filter(([, c]) => c.variant === V && c.verified && hit(c.title + ' ' + c.ref)).slice(0, 10).map(([k, c]) => `<button class="row" data-fail="${k}"><span class="tag amb">QRH ${esc(c.ref)}</span><span>${esc(c.title)}</span><span class="chev">›</span></button>`);
      const it = D.search.filter(r => r[3] !== 'QRH' && hit(r[1])).slice(0, 15).map(r => `<button class="row" data-item="${r[0]}"><span>${esc(r[1])}</span><span class="chev">›</span></button>`);
      res.innerHTML = [...cl, ...it].join('') || `<p class="muted" style="margin:8px 0">No match. Try:</p><div class="fm-sugg-row">${['DUAL BLEED', 'ENG FAIL', 'PROBE HEAT', 'CABIN ALT'].map(x => `<button class="chip" data-lk-sugg="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
      if (rc) rc.textContent = `${cl.length + it.length} results`;
    };
    root.onclick = e => {
      const sg = e.target.closest('[data-lk-sugg]');
      if (sg) { const inp = $('#q', root); $('.hw-rail', root)?.classList.add('open'); if (inp) { inp.value = sg.dataset.lkSugg; runLookup(); } return; }
      const i = e.target.closest('[data-item]'); if (i) openItem(i.dataset.item);
      const f = e.target.closest('[data-fail]'); if (f) openFailureRef(f.dataset.fail);
      const pn = e.target.closest('[data-panel]'); if (pn) openPanel(pn.dataset.panel);
      if (e.target.closest('[data-diffs]')) openDiffs();
    };
    { const rl = $('.hw-rail', root); $('[data-rail]', root).onclick = () => { rl.classList.toggle('open'); snd('button'); if (rl.classList.contains('open')) setTimeout(() => $('#q', root).focus(), 180); }; }
    $('#q', root).oninput = e => {
      UI_STATE.lookupQ = e.target.value;
      clearTimeout(qDeb);
      qDeb = setTimeout(runLookup, 120);
    };
    if (UI_STATE.lookupQ.trim().length >= 2) runLookup();
  }
}

// ---------- boot ----------
document.addEventListener('click', async e => { const f = e.target.closest('[data-vf]'); if (f && f.dataset.vf !== VF) { VF = f.dataset.vf; await setSetting('vfocus', VF); return render(); } });
document.addEventListener('click', async e => { const b = e.target.closest('[data-var]'); if (!b || b.dataset.var === V) return; V = b.dataset.var; await setSetting('variant', V); render(); });
$$('.tabs button').forEach(b => b.onclick = () => {
  const root = $('#root');
  if (root) UI_STATE.scroll[TAB] = root.scrollTop;
  TAB = b.dataset.tab;
  const saved = UI_STATE.scroll[TAB] || 0;
  Promise.resolve(render()).then(() => { const r = $('#root'); if (r) r.scrollTop = saved; });
});
document.addEventListener('keydown', e => {
  if (document.querySelector('#fd-fm-sheet.open, #fd-fm-cmd.open, #fd-fm-debrief.open')) return;
  const tag = (e.target?.tagName || '').toUpperCase();
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;
  const top = [...document.querySelectorAll('.screen:not(.out)')].pop();
  if (e.key === 'Escape' && top) { e.preventDefault(); history.back(); return; }
  if (typing || e.metaKey || e.ctrlKey || e.altKey || !top) return;
  if (/^[1-4]$/.test(e.key)) {
    const opts = top.querySelectorAll('.opt, [data-oi]');
    const btn = opts[+e.key - 1];
    if (btn && !btn.disabled) { e.preventDefault(); btn.click(); }
  } else if (e.key === 'Enter' && tag !== 'BUTTON' && tag !== 'A') {
    const cta = top.querySelector('.foot button:not(:disabled)');
    if (cta) { e.preventDefault(); cta.click(); }
  }
});
(async () => {
  try {
    [D.search, D.refs, D.lessons, D.stories, D.course] = await Promise.all([j('data/search.json'), j('data/refs.json'), j('data/lessons.json'), j('data/stories.json'), j('data/course.json')]);
    V = await getSetting('variant', 'max'); VF = await getSetting('vfocus', 'both'); await factsData(); c5Data().catch(() => {});
    navigator.storage?.persist?.().catch(() => {});
    loadChapter(2).catch(() => {});
    initFocus({
      modeChanged: () => { if (!stack.length && TAB === 'today') render(); },
      jumpItems: () => {
        const goTab = tab => {
          const n = stack.length;
          if (n) {
            while (stack.length) { const s = stack.pop(); s.el.classList.add('out'); setTimeout(() => s.el.remove(), 220); }
            try { history.go(-n); } catch {}
          }
          TAB = tab;
          $('#root').scrollTop = 0;
          render();
        };
        const items = [
          { kind: 'DRILL', title: 'Cycle 5: Typed Recall', sub: '21 numbers, limits & tail splits', key: 'T', act: () => runC5Typed('all') },
          { kind: 'DRILL', title: 'Cycle 5: Table Drills', sub: 'A.1 LEAP-1B/CFM56-7 & B.8 PI-QRH', key: 'B', act: () => runC5Tables('all') },
          { kind: '3D', title: 'Cockpit 3D Explorer', sub: 'NG & MAX full flight deck · interactive hotspots', key: '3D', act: () => openCockpit3D({ mode: 'explore', preset: 'compare' }) },
          { kind: '3D', title: 'Fuel 3D Cutaway Simulator', sub: 'Live tanks, pumps, crossfeed, valves & F1–F8 beats', key: 'FUL', act: () => openFuel3DSim('F1') },
          { kind: '3D', title: 'NG ↔ MAX Diff Pins', sub: '8 paired cockpit differences on both 3D bays', key: 'DIF', act: () => openCockpit3D({ mode: 'diffs', preset: 'compare' }) },
          { kind: 'DRILL', title: 'Find It · 3D Spatial Quiz', sub: 'Locate 12 controls in 3D · FSRS-graded', key: 'FND', act: () => openCockpit3D({ mode: 'find', preset: 'compare' }) },
          { kind: 'REF', title: 'Cycle 5 Verbatim Deck', sub: '45 Edge.pdf Q&As · CRM · TO/GA MELs', key: 'KNO', act: openCycle5 },
          { kind: 'MEL', title: 'MEL / CDL Quick Reference', sub: '34 NG vs MAX items & discrepancies', key: 'MEL', act: openMelRef },
          { kind: 'APP', title: 'Settings & Offline Pack', sub: '24 ambient tracks · lighting · backup', key: 'SET', act: openUtil },
          { kind: 'TAB', title: 'Go to Today', sub: 'Daily review & Focus cluster', key: '1', act: () => goTab('today') },
          { kind: 'TAB', title: 'Go to Learn', sub: 'Systems & Cycle 5 Test', key: '2', act: () => goTab('learn') },
          { kind: 'TAB', title: 'Go to Practise', sub: 'Sim session, cold call & drills', key: '3', act: () => goTab('practise') },
          { kind: 'TAB', title: 'Go to Look up', sub: 'Search lights, QRH & diffs', key: '4', act: () => goTab('lookup') }
        ];
        const cl = Object.entries(D.refs?.checklists || {}).filter(([, c]) => c.variant === V && c.verified)
          .map(([k, c]) => ({ kind: 'QRH', title: c.title, sub: `${c.variant.toUpperCase()} QRH ${c.ref}`, key: c.ref, act: () => openFailureRef(k) }));
        return [...items, ...cl];
      }
    });
    render();
  } catch (e) { $('#root').innerHTML = `<div class="card">Could not load Flight Deck data (${esc(e.message)}). Open it once while online.</div>`; }
})();

// ---------- screen readers: announce the new question and the answer feedback only ----------
{
  const say = t => { const el = document.getElementById('say'); if (!el || !t) return; el.textContent = ''; setTimeout(() => { el.textContent = t.replace(/\s+/g, ' ').trim().slice(0, 400); }, 30); };
  let last = '';
  new MutationObserver(() => {
    const scr = [...document.querySelectorAll('.screen:not(.out)')].pop();
    const fb = scr?.querySelector('.foot .fbh'); const q = scr?.querySelector('.sbody .q, .sbody h1');
    const t = fb ? [...scr.querySelectorAll('.foot .wrap > :not(button)')].map(x => x.innerText).join('. ') : q ? q.innerText : '';
    if (t && t !== last) { last = t; say(t); }
  }).observe(document.body, { childList: true, subtree: true });
}
window.__fdBuild = id => buildReview(id); window.__fdD = () => D; window.__fdCourse = () => COURSE();
