// Focus Mode, whole-app ambient lighting, 20:00 chrono, 24-track Blankie audio mixer,
// 5-state offline Cache Storage downloader, Raycast-style Quick Jump palette,
// pre-mounted live-region toast, ACP swipe-down handle, keyboard shortcuts, and Focus debrief slip.
const CACHE_NAME = 'b737-ambient-v1';
const DEFAULT_SECS = 20 * 60;
const MANIFEST_URL = 'assets/ambient/sounds.json';
const PINNED_IDS = ['airplane', 'brown-noise', 'rain', 'coffee-shop'];
const LS = {
  focus: 'fd-fm-on',
  mood: 'fd-fm-mood',
  muteClicks: 'fd-fm-mute-clicks',
  keepAlarms: 'fd-fm-keep-alarms',
  master: 'fd-fm-master',
  mix: 'fd-fm-mix',
  preset: 'fd-fm-preset'
};

const PRESETS = {
  CRUISE: { airplane: 65, 'brown-noise': 45 },
  RAIN: { airplane: 35, rain: 70 },
  NOISE: { 'brown-noise': 75 },
  CAFE: { 'coffee-shop': 50, 'lofi-beats': 35 }
};

const MOODS = [
  ['cruise', 'Cruise', '#72C7E8'],
  ['night', 'Night Flood', '#EBA948'],
  ['black', 'Blackout', '#66C784']
];

const ICONS = {
  search: '<svg class="fd-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4-4"/></svg>',
  sliders: '<svg class="fd-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 12h4M12 12h8M4 17h12"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="17" r="2"/></svg>'
};

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = s => `${String(Math.floor(Math.max(0, s) / 60)).padStart(2, '0')}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;
const fmtMB = b => `${(b / (1024 * 1024)).toFixed(b >= 10 * 1024 * 1024 ? 1 : 2)} MB`;

const readJSON = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const writeJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

// Fast synchronous checks imported by sound.js
export const focusActive = () => localStorage.getItem(LS.focus) === '1';
export const focusMutesClicks = () => focusActive() && localStorage.getItem(LS.muteClicks) !== '0';
export const focusKeepsAlarms = () => !focusActive() || localStorage.getItem(LS.keepAlarms) !== '0';

const state = {
  focus: focusActive(),
  mood: localStorage.getItem(LS.mood) || 'cruise',
  muteClicks: localStorage.getItem(LS.muteClicks) !== '0',
  keepAlarms: localStorage.getItem(LS.keepAlarms) !== '0',
  master: +(localStorage.getItem(LS.master) ?? 65),
  preset: localStorage.getItem(LS.preset) || 'CRUISE',
  mix: readJSON(LS.mix, { ...PRESETS.CRUISE }),
  secs: DEFAULT_SECS,
  sessionStartSecs: DEFAULT_SECS,
  sessAnswered: 0,
  sessCorrect: 0,
  running: false,
  done: false,
  overlay: null,        // null | 'drawer' | 'cmd' | 'debrief'
  cmdQ: '',
  sounds: [],
  manifestLoaded: false,
  manifestErr: null,
  cachedSet: new Set(),
  dlState: 'empty',     // empty | loading | error | populated
  dlDone: 0,
  dlTotal: 24,
  dlBytes: 0,
  dlTotalBytes: 0,
  dlFailedFile: '',
  dlFailedAt: 0,
  dlSlow: false,
  searchQuery: ''
};

// Audio elements map: id -> { el: HTMLAudioElement, blobUrl: string|null, fadeId: number|null }
const audioPool = new Map();
let timerId = null;
let slowTimerId = null;
let cmdDebounceId = null;
let sndDebounceId = null;
let toastTimer = null;
let toastPaused = false;
let toastRemaining = 0;
let toastShownAt = 0;
let lastFocusedBeforeOverlay = null;
let getJumpItems = () => [];
let onModeChange = () => {};
let onSettingsRender = null;
let railEl, bgEl, sheetEl, cmdEl, debriefEl, toastEl;
let histPushed = false;

// ---------- pre-mounted polite live-region toast (WCAG SC 2.2.1 pause on hover/focus) ----------
function startToastTimer(ms) {
  clearTimeout(toastTimer);
  toastRemaining = ms;
  toastShownAt = Date.now();
  toastTimer = setTimeout(() => {
    if (!toastEl || toastPaused) return;
    toastEl.classList.remove('open');
  }, ms);
}

export function showToast(msg, ms = 3000) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.classList.add('open');
  toastPaused = false;
  startToastTimer(ms);
}

// Track session answers for end-of-block Focus debrief slip (Peak-End Rule)
export function recordFocusAnswer(ok) {
  if (!state.focus) return;
  state.sessAnswered++;
  if (ok) state.sessCorrect++;
}

function applyRootTheme() {
  const de = document.documentElement;
  de.dataset.focus = state.focus ? 'on' : 'off';
  de.dataset.mood = state.mood;
  de.style.setProperty('--rem-frac', String(Math.max(0, Math.min(1, state.secs / state.sessionStartSecs))));
  try {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      if (state.focus) {
        meta.content = { cruise: '#05080C', night: '#0A0704', black: '#040504' }[state.mood] || '#05080C';
      } else {
        meta.content = matchMedia('(prefers-color-scheme: light)').matches ? '#DCE0E3' : '#0A0C0E';
      }
    }
  } catch {}
}

function updateTimeDOM() {
  const t = fmtTime(state.secs);
  const rt = document.getElementById('fd-rail-time');
  const rl = document.getElementById('fd-rail-lbl');
  if (rt) rt.textContent = t;
  if (rl) rl.textContent = state.done ? 'END' : state.running ? 'REM' : 'HLD';
  const bt = document.getElementById('fd-focus-big');
  if (bt) bt.textContent = t;
  const fm = document.getElementById('fd-focus-meta');
  if (fm) fm.textContent = `${state.mood.toUpperCase()} · ${mixCode()}`;
  document.documentElement.style.setProperty('--rem-frac', String(Math.max(0, Math.min(1, state.secs / state.sessionStartSecs))));
}

function mixCode() {
  const ids = Object.entries(state.mix).filter(([, v]) => v > 0).map(([k]) => k);
  if (!ids.length) return 'OFF';
  const first = ids[0].slice(0, 5).toUpperCase().replace(/-/g, '');
  return ids.length === 1 ? first : `${first}+${ids.length - 1}`;
}

// ---------- 24-track ambient audio engine ----------
async function loadManifest() {
  if (state.manifestLoaded) return state.sounds;
  try {
    const r = await fetch(MANIFEST_URL);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    state.sounds = await r.json();
    state.dlTotal = state.sounds.length;
    state.dlTotalBytes = state.sounds.reduce((a, s) => a + (s.bytes || 0), 0);
    state.manifestLoaded = true;
    state.manifestErr = null;
    await inspectCache();
  } catch (e) {
    state.manifestErr = e.message || 'Could not load sound catalog';
  }
  return state.sounds;
}

async function inspectCache() {
  if (!('caches' in window)) return;
  try {
    const cache = await caches.open(CACHE_NAME);
    const keys = await cache.keys();
    const cached = new Set(keys.map(req => new URL(req.url).pathname.split('/').pop()));
    state.cachedSet.clear();
    let bytes = 0;
    for (const s of state.sounds) {
      if (cached.has(s.file)) {
        state.cachedSet.add(s.file);
        bytes += s.bytes || 0;
      }
    }
    state.dlDone = state.cachedSet.size;
    state.dlBytes = bytes;
    if (state.dlState !== 'loading' && state.dlState !== 'error') {
      state.dlState = state.dlDone === state.sounds.length && state.sounds.length > 0 ? 'populated' : 'empty';
    }
  } catch {}
  notifySettings();
}

async function sourceUrlFor(s) {
  const path = `assets/ambient/${s.file}`;
  if (!('caches' in window)) return { url: path, blob: null };
  try {
    const cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(path);
    if (hit) {
      const b = await hit.blob();
      const url = URL.createObjectURL(b);
      return { url, blob: url };
    }
  } catch {}
  return { url: path, blob: null };
}

function targetVol(s, vol) {
  const norm = Math.min(1.5, s?.norm ?? 1);
  const peakCap = Math.min(1, s?.peakCap ?? 1);
  return Math.max(0, Math.min(peakCap, (vol / 100) * (state.master / 100) * norm));
}

function fadeAudio(entry, toVol, ms = 320, pauseAfter = false) {
  if (entry.fadeId) cancelAnimationFrame(entry.fadeId);
  const startVol = entry.el.volume;
  const t0 = performance.now();
  const step = now => {
    const p = Math.min(1, (now - t0) / ms);
    try { entry.el.volume = Math.max(0, Math.min(1, startVol + (toVol - startVol) * p)); } catch {}
    if (p < 1) entry.fadeId = requestAnimationFrame(step);
    else {
      entry.fadeId = null;
      if (pauseAfter && toVol <= 0.001) { try { entry.el.pause(); } catch {} }
    }
  };
  entry.fadeId = requestAnimationFrame(step);
}

async function ensurePlaying() {
  if (!state.manifestLoaded) await loadManifest();
  const activeIds = new Set(Object.entries(state.mix).filter(([, v]) => v > 0).map(([k]) => k));
  const shouldRun = state.focus && state.running && !state.done;

  for (const [id, entry] of audioPool.entries()) {
    if (!shouldRun || !activeIds.has(id)) fadeAudio(entry, 0, 280, true);
  }
  if (!shouldRun) return;

  for (const id of activeIds) {
    const s = state.sounds.find(x => x.id === id);
    if (!s) continue;
    let entry = audioPool.get(id);
    if (!entry) {
      const { url, blob } = await sourceUrlFor(s);
      const el = new Audio();
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0;
      el.src = url;
      entry = { el, blobUrl: blob, fadeId: null };
      audioPool.set(id, entry);
    }
    try {
      if (entry.el.paused) await entry.el.play();
      fadeAudio(entry, targetVol(s, state.mix[id]), 340, false);
    } catch {}
  }

  try {
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `Focus Mode · ${mixCode()}`,
        artist: 'B737 Flight Deck',
        album: `${state.mood.toUpperCase()} Lighting`
      });
    }
  } catch {}
}

function updateLiveVolumes() {
  for (const [id, entry] of audioPool.entries()) {
    const s = state.sounds.find(x => x.id === id);
    const v = state.mix[id] || 0;
    if (state.focus && state.running && v > 0) {
      try { entry.el.volume = targetVol(s, v); } catch {}
    }
  }
}

// ---------- 5-state offline pack downloader ----------
export async function downloadAllOffline() {
  if (state.dlState === 'loading') return;
  if (!state.manifestLoaded) await loadManifest();
  if (!state.sounds.length || !('caches' in window)) {
    state.dlState = 'error';
    state.dlFailedFile = state.manifestErr || 'Offline cache unavailable on this browser';
    state.dlFailedAt = Date.now();
    notifySettings();
    return;
  }
  state.dlState = 'loading';
  state.dlFailedFile = '';
  state.dlSlow = false;
  clearTimeout(slowTimerId);
  slowTimerId = setTimeout(() => { if (state.dlState === 'loading') { state.dlSlow = true; notifySettings(); } }, 15000);
  notifySettings();

  const cache = await caches.open(CACHE_NAME);
  for (const s of state.sounds) {
    if (state.cachedSet.has(s.file)) continue;
    const url = `assets/ambient/${s.file}`;
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      await cache.put(url, resp.clone());
      state.cachedSet.add(s.file);
      state.dlDone = state.cachedSet.size;
      state.dlBytes += s.bytes || 0;
      notifySettings();
    } catch {
      clearTimeout(slowTimerId);
      state.dlState = 'error';
      state.dlFailedFile = s.file;
      state.dlFailedAt = Date.now();
      notifySettings();
      showToast(`Download paused at ${state.dlDone}/${state.sounds.length}`);
      return;
    }
  }
  clearTimeout(slowTimerId);
  state.dlState = 'populated';
  state.dlSlow = false;
  notifySettings();
  showToast(`All ${state.sounds.length} ambient tracks cached offline`);
}

export async function removeAllOffline() {
  for (const entry of audioPool.values()) {
    try { entry.el.pause(); } catch {}
    if (entry.blobUrl) URL.revokeObjectURL(entry.blobUrl);
  }
  audioPool.clear();
  if ('caches' in window) {
    try { await caches.delete(CACHE_NAME); } catch {}
  }
  state.cachedSet.clear();
  state.dlDone = 0;
  state.dlBytes = 0;
  state.dlFailedFile = '';
  state.dlFailedAt = 0;
  state.dlState = 'empty';
  notifySettings();
  showToast('Offline ambient audio removed');
}

export function getOfflinePackHTML() {
  const tot = state.sounds.length || 24;
  const totMB = fmtMB(state.dlTotalBytes || 42519000);
  const doneMB = fmtMB(state.dlBytes);
  const leds = Array.from({ length: tot }, (_, i) => {
    const s = state.sounds[i];
    let cls = '';
    if (s && state.cachedSet.has(s.file)) cls = 'ok';
    else if (state.dlState === 'error' && s && s.file === state.dlFailedFile) cls = 'err';
    else if (state.dlState === 'loading' && i === state.dlDone) cls = 'busy';
    return `<span class="fm-sled ${cls}"></span>`;
  }).join('');

  if (state.dlState === 'populated') {
    return `<div class="fm-du"><div class="fm-du-lab">${state.dlDone}/${tot} READY · ${totMB}</div><div class="fm-sleds">${leds}</div></div>
      <div class="fm-btnrow"><button class="fm-rbtn" data-fm-open-acp style="flex:1">Open ACP</button><button class="fm-rbtn fm-danger" data-fm-rm style="flex:1">Remove</button></div>`;
  }
  if (state.dlState === 'loading') {
    return `<div class="fm-du" aria-busy="true"><div class="fm-du-lab">LOADING ${state.dlDone}/${tot} · ${doneMB} / ${totMB}</div><div class="fm-sleds">${leds}</div></div>
      <p class="muted" style="font-size:13px;margin:0">${state.dlSlow ? 'Taking longer than expected on this connection. You can keep studying while tracks cache.' : 'Caching all 24 ambient tracks for offline use.'}</p>`;
  }
  if (state.dlState === 'error') {
    const rem = Math.max(0, tot - state.dlDone);
    const ago = state.dlFailedAt ? Math.max(0, Math.round((Date.now() - state.dlFailedAt) / 1000)) : 0;
    return `<div class="fm-du fm-du-err" role="alert"><div class="fm-du-lab" style="color:var(--redink)">FAILED AT ${state.dlDone}/${tot} · ${esc(state.dlFailedFile)}</div><div class="fm-sleds">${leds}</div></div>
      <p class="soft" style="font-size:13px;margin:0;word-break:break-word">Could not cache <b>${esc(state.dlFailedFile)}</b>. ${state.dlDone} tracks saved offline.${ago ? ` Last attempted ${ago}s ago.` : ''}</p>
      <button class="btn" data-fm-dl>Retry Remaining (${rem})</button>`;
  }
  return `<div class="fm-du"><div class="fm-du-lab">NOT CACHED · ${state.dlDone}/${tot} · ${totMB}</div><div class="fm-sleds">${leds}</div></div>
    <p class="soft" style="font-size:13px;margin:0">All 24 ambient tracks (.m4a) stay out of initial install. Tap Load once while online to cache them offline.</p>
    <button class="btn" data-fm-dl>Load All 24 Offline (${totMB})</button>`;
}

export function getMoodPickerHTML() {
  return `<div class="fm-mood-grid">${MOODS.map(([id, label, sw]) =>
    `<button class="fm-mood-key" data-fm-mood="${id}" aria-pressed="${state.mood === id}"><span class="sw" style="background:${sw}"></span>${esc(label)}</button>`
  ).join('')}</div>`;
}

export function getFocusPrefs() {
  return {
    focus: state.focus,
    mood: state.mood,
    muteClicks: state.muteClicks,
    keepAlarms: state.keepAlarms,
    master: state.master,
    secs: state.secs,
    mixCode: mixCode()
  };
}

export function setMuteClicks(v) { state.muteClicks = !!v; localStorage.setItem(LS.muteClicks, v ? '1' : '0'); showToast(v ? 'Clicks muted in Focus' : 'Clicks enabled in Focus'); }
export function setKeepAlarms(v) { state.keepAlarms = !!v; localStorage.setItem(LS.keepAlarms, v ? '1' : '0'); showToast(v ? 'Sim alarms kept on' : 'Sim alarms muted in Focus'); }
export function setMasterVolume(v) {
  state.master = Math.max(0, Math.min(100, Math.round(v)));
  localStorage.setItem(LS.master, String(state.master));
  updateLiveVolumes();
}

export function setMood(m) {
  const hit = MOODS.find(([id]) => id === m);
  if (!hit) return;
  state.mood = m;
  localStorage.setItem(LS.mood, m);
  applyRootTheme();
  renderDrawerContent();
  notifySettings();
  updateTimeDOM();
  showToast(`Lighting: ${hit[1]}`);
}

export function toggleFocus(force) {
  const next = typeof force === 'boolean' ? force : !state.focus;
  state.focus = next;
  localStorage.setItem(LS.focus, next ? '1' : '0');
  if (next) {
    if (state.secs <= 0 || state.done) {
      state.secs = DEFAULT_SECS;
      state.sessionStartSecs = DEFAULT_SECS;
      state.sessAnswered = 0;
      state.sessCorrect = 0;
    }
    state.running = true;
    state.done = false;
    startChrono();
    showToast(`Focus ON · ${MOODS.find(x => x[0] === state.mood)?.[1] || state.mood}`);
  } else {
    state.running = false;
    stopChrono();
    if (state.overlay === 'drawer' || state.overlay === 'debrief') closeOverlay();
    showToast('Standard Flight Deck');
  }
  applyRootTheme();
  renderRail();
  ensurePlaying();
  onModeChange(state.focus);
}

function togglePlay() {
  if (!state.focus) return;
  if (state.done) { resetChrono(); return; }
  state.running = !state.running;
  if (state.running) startChrono(); else stopChrono();
  updateTimeDOM();
  ensurePlaying();
  renderDrawerContent();
  showToast(state.running ? 'Focus timer resumed' : 'Focus timer held');
}

function addMinutes(m) {
  state.secs = Math.min(90 * 60, Math.max(0, state.secs + m * 60));
  state.sessionStartSecs = Math.max(state.sessionStartSecs, state.secs);
  state.done = false;
  updateTimeDOM();
  showToast(`+${m} min · ${fmtTime(state.secs)} remaining`);
}

function resetChrono() {
  state.secs = DEFAULT_SECS;
  state.sessionStartSecs = DEFAULT_SECS;
  state.sessAnswered = 0;
  state.sessCorrect = 0;
  state.done = false;
  if (state.focus) { state.running = true; startChrono(); ensurePlaying(); }
  updateTimeDOM();
  renderDrawerContent();
}

function startChrono() {
  if (timerId) return;
  timerId = setInterval(() => {
    if (!state.focus || !state.running) return;
    if (state.secs <= 1) {
      state.secs = 0;
      state.running = false;
      state.done = true;
      stopChrono();
      ensurePlaying();
      updateTimeDOM();
      renderDrawerContent();
      showToast('20:00 Focus block complete', 4500);
      openOverlay('debrief');
      return;
    }
    state.secs--;
    updateTimeDOM();
  }, 1000);
}

function stopChrono() {
  if (timerId) { clearInterval(timerId); timerId = null; }
}

// ---------- persistent top-level rail & overlays ----------
function renderRail() {
  if (!railEl) return;
  railEl.innerHTML = `<div class="fm-stripe" aria-hidden="true"><i></i></div>
    <div class="fm-rail-row">
      <button class="fm-rbtn fm-mode" data-fm-toggle aria-pressed="${state.focus}">
        <span class="bar" aria-hidden="true"></span><span>${state.focus ? 'Focus' : 'Normal'}</span>
      </button>
      ${state.focus ? `
        <button class="fm-rbtn fm-chrono" data-fm-play aria-label="Pause or resume focus timer">
          <b id="fd-rail-lbl">${state.done ? 'END' : state.running ? 'REM' : 'HLD'}</b>
          <span id="fd-rail-time">${fmtTime(state.secs)}</span>
        </button>
        <div class="fm-rgrp">
          <button class="fm-rbtn fm-icon" data-fm-cmd aria-label="Quick Jump">${ICONS.search}</button>
          <button class="fm-rbtn fm-icon" data-fm-acp aria-label="Cabin mode and audio mixer">${ICONS.sliders}</button>
        </div>
      ` : `
        <button class="fm-rbtn" data-fm-cmd aria-label="Quick Jump">${ICONS.search}<span>Jump</span></button>
      `}
    </div>`;
  railEl.querySelector('[data-fm-toggle]').onclick = () => toggleFocus();
  railEl.querySelector('[data-fm-cmd]').onclick = () => openOverlay('cmd');
  const pl = railEl.querySelector('[data-fm-play]'); if (pl) pl.onclick = togglePlay;
  const acp = railEl.querySelector('[data-fm-acp]'); if (acp) acp.onclick = () => openOverlay('drawer');
}

function renderSoundRow(s) {
  const v = state.mix[s.id] || 0;
  const on = v > 0;
  const cached = state.cachedSet.has(s.file);
  return `<div class="fm-acp-row">
    <button class="fm-acp-btn" data-fm-ch="${esc(s.id)}" aria-pressed="${on}">${on ? 'ON' : 'OFF'}</button>
    <div class="fm-acp-mid">
      <div class="fm-acp-top">
        <span class="fm-acp-name">${esc(s.title)}</span>
        <span class="fm-acp-meta">${cached ? 'OFFLINE' : fmtMB(s.bytes || 0)}</span>
      </div>
      <input class="fm-range" type="range" min="0" max="100" value="${v || 50}" data-fm-vol="${esc(s.id)}" aria-label="${esc(s.title)} volume">
    </div>
    <span class="fm-acp-val">${on ? String(v).padStart(3, ' ') : '---'}</span>
  </div>`;
}

function renderDrawerContent() {
  if (!sheetEl) return;
  const presetRow = Object.keys(PRESETS).map(k =>
    `<button class="fm-pkey" data-fm-preset="${k}" aria-pressed="${state.preset === k}">${k}</button>`
  ).join('');
  const q = state.searchQuery.trim().toLowerCase();
  const list = state.sounds.filter(s => !q || `${s.title} ${s.subtitle} ${(s.moods || []).join(' ')}`.toLowerCase().includes(q));

  // Pareto 80/20: pin active tracks + 4 core favorites at top when unfiltered
  let rowsHTML = '';
  if (!state.manifestLoaded) {
    rowsHTML = `<p class="muted" style="font-size:14px;padding:12px 0">${esc(state.manifestErr || 'Loading 24 tracks...')}</p>`;
  } else if (!list.length) {
    rowsHTML = `<div class="fm-cmd-empty">No sounds match "${esc(state.searchQuery)}".
      <div class="fm-sugg-row">${['rain', 'airplane', 'noise', 'cafe'].map(t => `<button class="chip" data-fm-sndsugg="${t}">${t}</button>`).join('')}</div></div>`;
  } else if (q) {
    rowsHTML = list.map(renderSoundRow).join('');
  } else {
    const pinnedSet = new Set([...Object.keys(state.mix).filter(k => state.mix[k] > 0), ...PINNED_IDS]);
    const pinned = list.filter(s => pinnedSet.has(s.id));
    const rest = list.filter(s => !pinnedSet.has(s.id));
    rowsHTML = `<div class="fm-sub-k">Active &amp; Quick Picks</div>${pinned.map(renderSoundRow).join('')}
      <div class="fm-sub-k" style="margin-top:12px">All 24 Tracks (${rest.length} more)</div>${rest.map(renderSoundRow).join('')}`;
  }

  sheetEl.innerHTML = `
    <div class="fm-grab" id="fm-grab" aria-hidden="true"><span></span></div>
    <div class="fm-sheet-head">
      <span class="k">Cabin Mode &amp; ACP Audio</span>
      <button class="fm-rbtn" data-fm-close>Back</button>
    </div>
    <div class="fm-sec">
      ${getMoodPickerHTML()}
      <div class="fm-btnrow" style="margin-top:8px">
        <button class="fm-rbtn" data-fm-play style="flex:1">${state.running ? 'Hold' : 'Start'}</button>
        <button class="fm-rbtn" data-fm-plus5 style="flex:1">+5 Min</button>
        <button class="fm-rbtn" data-fm-reset style="flex:1">Reset 20:00</button>
      </div>
    </div>
    <div class="fm-sec">
      <div class="fm-acp-top" style="margin-bottom:6px">
        <span class="k">Master Ambient</span>
        <span class="fm-acp-val" id="fm-master-val">${String(state.master).padStart(3, ' ')}%</span>
      </div>
      <input class="fm-range" id="fm-master-in" type="range" min="0" max="100" value="${state.master}" aria-label="Master ambient volume">
    </div>
    <div class="fm-sec">
      <div class="fm-preset-row">${presetRow}</div>
      <input class="search fm-find" id="fm-snd-q" type="search" placeholder="Filter 24 sounds (rain, cabin, noise...)" value="${esc(state.searchQuery)}" aria-label="Filter ambient sounds">
      <div class="fm-acp-list" id="fm-acp-list">${rowsHTML}</div>
    </div>`;

  sheetEl.querySelector('[data-fm-close]').onclick = () => closeOverlay();
  sheetEl.querySelector('[data-fm-play]').onclick = togglePlay;
  sheetEl.querySelector('[data-fm-plus5]').onclick = () => addMinutes(5);
  sheetEl.querySelector('[data-fm-reset]').onclick = resetChrono;
  sheetEl.querySelectorAll('[data-fm-mood]').forEach(b => b.onclick = () => setMood(b.dataset.fmMood));
  sheetEl.querySelectorAll('[data-fm-preset]').forEach(b => b.onclick = () => {
    const k = b.dataset.fmPreset;
    state.preset = k;
    state.mix = { ...PRESETS[k] };
    localStorage.setItem(LS.preset, k);
    writeJSON(LS.mix, state.mix);
    if (state.focus && !state.running && !state.done) { state.running = true; startChrono(); }
    ensurePlaying();
    updateTimeDOM();
    renderDrawerContent();
    showToast(`Preset: ${k}`);
  });
  sheetEl.querySelector('#fm-master-in').oninput = e => {
    setMasterVolume(+e.target.value);
    const mv = sheetEl.querySelector('#fm-master-val');
    if (mv) mv.textContent = `${String(state.master).padStart(3, ' ')}%`;
  };
  sheetEl.querySelector('#fm-snd-q').oninput = e => {
    state.searchQuery = e.target.value;
    clearTimeout(sndDebounceId);
    sndDebounceId = setTimeout(() => {
      const pos = e.target.selectionStart;
      renderDrawerContent();
      const nq = sheetEl.querySelector('#fm-snd-q');
      if (nq) { nq.focus(); try { nq.setSelectionRange(pos, pos); } catch {} }
    }, 120);
  };
  sheetEl.querySelectorAll('[data-fm-sndsugg]').forEach(b => b.onclick = () => {
    state.searchQuery = b.dataset.fmSndsugg;
    renderDrawerContent();
  });
  sheetEl.querySelectorAll('[data-fm-ch]').forEach(b => b.onclick = () => {
    const id = b.dataset.fmCh;
    state.preset = 'CUSTOM';
    localStorage.setItem(LS.preset, 'CUSTOM');
    if ((state.mix[id] || 0) > 0) delete state.mix[id];
    else state.mix[id] = 55;
    writeJSON(LS.mix, state.mix);
    ensurePlaying();
    updateTimeDOM();
    renderDrawerContent();
  });
  sheetEl.querySelectorAll('[data-fm-vol]').forEach(inp => inp.oninput = e => {
    const id = e.target.dataset.fmVol;
    const v = +e.target.value;
    state.preset = 'CUSTOM';
    if (v <= 0) delete state.mix[id];
    else state.mix[id] = v;
    writeJSON(LS.mix, state.mix);
    const row = e.target.closest('.fm-acp-row');
    if (row) {
      const btn = row.querySelector('[data-fm-ch]');
      const val = row.querySelector('.fm-acp-val');
      if (btn) { btn.setAttribute('aria-pressed', v > 0); btn.textContent = v > 0 ? 'ON' : 'OFF'; }
      if (val) val.textContent = v > 0 ? String(v).padStart(3, ' ') : '---';
    }
    updateLiveVolumes();
    if (v > 0 && state.focus && state.running && !audioPool.has(id)) ensurePlaying();
    updateTimeDOM();
  });
}

function renderDebrief() {
  if (!debriefEl) return;
  const elapsed = fmtTime(state.sessionStartSecs);
  const acc = state.sessAnswered ? `${Math.round((state.sessCorrect / state.sessAnswered) * 100)}%` : '---';
  const grade = state.sessAnswered && (state.sessCorrect / state.sessAnswered) >= 0.8 ? 'SATISFACTORY' : 'BLOCK COMPLETE';
  debriefEl.innerHTML = `<div class="slip">
    <div class="sh">FOCUS SESSION DEBRIEF</div>
    <div class="srow"><span>ELAPSED</span><b>${elapsed}</b></div>
    <div class="srow"><span>LIGHTING</span><b>${esc(state.mood.toUpperCase())}</b></div>
    <div class="srow"><span>ANSWERED</span><b>${state.sessAnswered}</b></div>
    <div class="srow"><span>ACCURACY</span><b>${acc}</b></div>
    <div class="sg ok">${grade}</div>
  </div>
  <div class="fm-btnrow">
    <button class="btn" data-db-next style="flex:1">Start Next 20 Min</button>
    <button class="btn ghost" data-db-done style="flex:1">Done</button>
  </div>`;
  debriefEl.querySelector('[data-db-next]').onclick = () => { closeOverlay(); resetChrono(); };
  debriefEl.querySelector('[data-db-done]').onclick = () => closeOverlay();
}

function buildCmdItems() {
  const base = [
    { kind: 'MODE', title: state.focus ? 'Exit Focus Mode' : 'Enter Focus Mode', sub: state.focus ? 'Restore standard Flight Deck' : 'Ambient lighting + 20:00 timer', key: 'F', act: () => toggleFocus() },
    { kind: 'MOOD', title: 'Lighting: Cruise', sub: 'Deep cool slate & cyan rim', key: '1', act: () => { if (!state.focus) toggleFocus(true); setMood('cruise'); } },
    { kind: 'MOOD', title: 'Lighting: Night Flood', sub: 'Warm Boeing tungsten amber', key: '2', act: () => { if (!state.focus) toggleFocus(true); setMood('night'); } },
    { kind: 'MOOD', title: 'Lighting: Blackout', sub: 'Minimal obsidian & dim sage', key: '3', act: () => { if (!state.focus) toggleFocus(true); setMood('black'); } },
    { kind: 'ACP', title: 'Open Audio Control Panel', sub: `24 Blankie tracks · ${state.dlDone}/24 offline`, key: 'ACP', act: () => openOverlay('drawer') }
  ];
  return [...base, ...(getJumpItems() || [])];
}

function renderCmdList() {
  if (!cmdEl) return;
  const listEl = cmdEl.querySelector('#fm-cmd-list');
  if (!listEl) return;
  const all = buildCmdItems();
  const tk = state.cmdQ.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = all.filter(it => !tk.length || tk.every(w => `${it.kind} ${it.title} ${it.sub}`.toLowerCase().includes(w))).slice(0, 28);
  listEl.innerHTML = hits.length
    ? hits.map((it, i) => `<button class="fm-cmd-row" data-ci="${i}"><div><b>${esc(it.title)}</b><small>${esc(it.kind)} · ${esc(it.sub)}</small></div><span class="fm-kbd">${esc(it.key || '')}</span></button>`).join('')
    : `<div class="fm-cmd-empty">No match for "${esc(state.cmdQ)}".
        <div class="fm-sugg-row">${['fuel', 'TO/GA', 'crossfeed', 'night', 'MEL'].map(t => `<button class="chip" data-cmd-sugg="${t}">${t}</button>`).join('')}</div></div>`;
  listEl.querySelectorAll('[data-ci]').forEach(b => b.onclick = () => {
    const it = hits[+b.dataset.ci];
    closeOverlay();
    setTimeout(() => it?.act?.(), 60);
  });
  listEl.querySelectorAll('[data-cmd-sugg]').forEach(b => b.onclick = () => {
    state.cmdQ = b.dataset.cmdSugg;
    const inp = cmdEl.querySelector('#fm-cmd-in');
    if (inp) { inp.value = state.cmdQ; inp.focus(); }
    renderCmdList();
  });
}

export function openOverlay(kind) {
  if (state.overlay === kind) return;
  if (!state.overlay) lastFocusedBeforeOverlay = document.activeElement;
  state.overlay = kind;
  if (!histPushed) {
    try { history.pushState({ fmOverlay: kind }, ''); histPushed = true; } catch {}
  }
  if (kind === 'drawer') {
    loadManifest().then(() => { if (state.overlay === 'drawer') renderDrawerContent(); });
    renderDrawerContent();
    setTimeout(() => sheetEl?.querySelector('[data-fm-close]')?.focus(), 60);
  }
  if (kind === 'cmd') {
    state.cmdQ = '';
    const inp = cmdEl?.querySelector('#fm-cmd-in');
    if (inp) inp.value = '';
    renderCmdList();
    setTimeout(() => inp?.focus(), 60);
  }
  if (kind === 'debrief') {
    renderDebrief();
    setTimeout(() => debriefEl?.querySelector('[data-db-next]')?.focus(), 60);
  }
  syncOverlays();
}

export function closeOverlay(fromPop = false) {
  if (!state.overlay) return false;
  state.overlay = null;
  if (sheetEl) sheetEl.style.transform = '';
  syncOverlays();
  if (!fromPop && histPushed) {
    histPushed = false;
    try { history.back(); } catch {}
  } else {
    histPushed = false;
  }
  if (lastFocusedBeforeOverlay?.focus) {
    try { lastFocusedBeforeOverlay.focus(); } catch {}
  }
  lastFocusedBeforeOverlay = null;
  return true;
}

export function handleOverlayPopstate() {
  if (state.overlay) { closeOverlay(true); return true; }
  return false;
}

function syncOverlays() {
  bgEl?.classList.toggle('open', !!state.overlay);
  sheetEl?.classList.toggle('open', state.overlay === 'drawer');
  cmdEl?.classList.toggle('open', state.overlay === 'cmd');
  debriefEl?.classList.toggle('open', state.overlay === 'debrief');
}

function wireSheetSwipe() {
  let startY = null, dy = 0;
  sheetEl.addEventListener('touchstart', e => {
    if (state.overlay !== 'drawer') return;
    if (sheetEl.scrollTop > 2 && !e.target.closest('#fm-grab')) return;
    startY = e.touches[0].clientY;
    dy = 0;
  }, { passive: true });
  sheetEl.addEventListener('touchmove', e => {
    if (startY == null) return;
    dy = e.touches[0].clientY - startY;
    if (dy > 0) {
      sheetEl.style.transition = 'none';
      sheetEl.style.transform = `translateY(${dy}px)`;
    }
  }, { passive: true });
  const end = () => {
    if (startY == null) return;
    sheetEl.style.transition = '';
    if (dy > 85) { sheetEl.style.transform = ''; closeOverlay(); }
    else sheetEl.style.transform = '';
    startY = null; dy = 0;
  };
  sheetEl.addEventListener('touchend', end, { passive: true });
  sheetEl.addEventListener('touchcancel', end, { passive: true });
}

function notifySettings() {
  if (typeof onSettingsRender === 'function') onSettingsRender();
}

export function registerSettingsHost(fn) {
  onSettingsRender = fn;
  if (fn && !state.manifestLoaded) loadManifest().then(() => notifySettings());
}

export function getCreditsText() {
  if (!state.sounds.length) return '24 ambient tracks from Blankie (CC0 / Public Domain / CC BY 3.0 & 4.0).';
  const ccBy = state.sounds.filter(s => /^ccBy/i.test(s.license)).map(s => `${s.title} (${s.author}, ${s.license === 'ccBy4' ? 'CC BY 4.0' : 'CC BY 3.0'})`);
  const freeN = state.sounds.length - ccBy.length;
  return `${ccBy.join('; ')}. Remaining ${freeN} tracks: CC0 / Public Domain.`;
}

export function initFocus({ jumpItems, modeChanged } = {}) {
  if (jumpItems) getJumpItems = jumpItems;
  if (modeChanged) onModeChange = modeChanged;

  railEl = document.createElement('div');
  railEl.id = 'fd-rail';
  railEl.setAttribute('aria-label', 'Focus mode bar');

  bgEl = document.createElement('div');
  bgEl.id = 'fd-fm-bg';
  bgEl.onclick = () => closeOverlay();

  sheetEl = document.createElement('div');
  sheetEl.id = 'fd-fm-sheet';
  sheetEl.setAttribute('role', 'dialog');
  sheetEl.setAttribute('aria-modal', 'true');
  sheetEl.setAttribute('aria-label', 'Cabin mode and audio mixer');
  wireSheetSwipe();

  cmdEl = document.createElement('div');
  cmdEl.id = 'fd-fm-cmd';
  cmdEl.setAttribute('role', 'dialog');
  cmdEl.setAttribute('aria-modal', 'true');
  cmdEl.setAttribute('aria-label', 'Quick Jump');
  cmdEl.innerHTML = `<input class="fm-cmd-in" id="fm-cmd-in" type="search" placeholder="Jump to checklist, MEL, Cycle 5, lighting, or audio..." aria-label="Quick Jump search" autocomplete="off"><div class="fm-cmd-list" id="fm-cmd-list"></div>`;
  cmdEl.querySelector('#fm-cmd-in').oninput = e => {
    state.cmdQ = e.target.value;
    clearTimeout(cmdDebounceId);
    cmdDebounceId = setTimeout(renderCmdList, 90);
  };

  debriefEl = document.createElement('div');
  debriefEl.id = 'fd-fm-debrief';
  debriefEl.setAttribute('role', 'dialog');
  debriefEl.setAttribute('aria-modal', 'true');
  debriefEl.setAttribute('aria-label', 'Focus session debrief');

  toastEl = document.createElement('div');
  toastEl.id = 'fd-toast';
  toastEl.setAttribute('role', 'status');
  toastEl.setAttribute('aria-live', 'polite');
  toastEl.setAttribute('tabindex', '-1');
  toastEl.addEventListener('pointerenter', () => {
    toastPaused = true;
    clearTimeout(toastTimer);
    toastRemaining = Math.max(800, toastRemaining - (Date.now() - toastShownAt));
  });
  toastEl.addEventListener('pointerleave', () => {
    if (!toastEl.classList.contains('open')) return;
    toastPaused = false;
    startToastTimer(toastRemaining);
  });
  toastEl.addEventListener('focusin', () => {
    toastPaused = true;
    clearTimeout(toastTimer);
    toastRemaining = Math.max(800, toastRemaining - (Date.now() - toastShownAt));
  });
  toastEl.addEventListener('focusout', () => {
    if (!toastEl.classList.contains('open')) return;
    toastPaused = false;
    startToastTimer(toastRemaining);
  });

  document.body.prepend(railEl);
  document.body.append(bgEl, sheetEl, cmdEl, debriefEl, toastEl);

  applyRootTheme();
  renderRail();
  loadManifest();

  document.addEventListener('keydown', e => {
    const tag = (e.target?.tagName || '').toUpperCase();
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openOverlay('cmd'); return; }
    if (e.key === 'Escape' && state.overlay) { e.preventDefault(); closeOverlay(); return; }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFocus(); }
    else if (e.key === ' ' && state.focus && !state.overlay && tag !== 'BUTTON' && tag !== 'A') { e.preventDefault(); togglePlay(); }
  });
}
