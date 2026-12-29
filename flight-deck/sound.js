// Flight deck sounds, synthesized (no recordings). Mute is stored on this device.
import { focusMutesClicks, focusKeepsAlarms } from './focus.js';
let AC = null, OUT = null;
const ac = () => AC || (AC = new (window.AudioContext || window.webkitAudioContext)());
// master: volume, then a limiter so loud clicks do not crackle on a phone speaker
// volume 0 to 100 (old Low / Medium / High settings carry over)
const OLD = { low: 25, med: 55, high: 95 };
export const volume = () => { const v = localStorage.getItem('fd-vol'); return v == null ? 55 : OLD[v] ?? +v; };
const gainOf = v => 3 * v / 100;
export const setVolume = v => { localStorage.setItem('fd-vol', String(Math.round(v))); if (OUT) OUT.gain.value = gainOf(v); };
const out = () => { if (OUT) return OUT; const c = ac(); const lim = c.createDynamicsCompressor(); lim.threshold.value = -6; lim.knee.value = 4; lim.ratio.value = 12; lim.attack.value = .002; lim.release.value = .08;
  OUT = c.createGain(); OUT.gain.value = gainOf(volume()); OUT.connect(lim).connect(c.destination); return OUT; };
const wake = () => { if (AC && AC.state === 'suspended') AC.resume(); };
export const muted = () => localStorage.getItem('fd-mute') === '1';
export const setMuted = m => { localStorage.setItem('fd-mute', m ? '1' : '0'); if (m) stopAlarm(); };
function noise(dur, freq, q, gain, t0 = 0, decay = 6) {
  const c = ac(), n = Math.max(1, c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = gain;
  s.buffer = b; s.connect(f).connect(g).connect(out()); s.start(c.currentTime + t0);
}
function tone(freq, dur, gain, t0 = 0, type = 'sine', dest) {
  const c = ac(), o = c.createOscillator(), g = c.createGain(), t = c.currentTime + t0; o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(dest || out()); o.start(t); o.stop(t + dur + .02); return o;
}
// toggle: metal clack; knob: heavier detent thunk; button: hollow press and release; guard: plastic snap
export function snd(kind = 'toggle') {
  if (muted() || focusMutesClicks()) return;
  try { wake();
    if (kind === 'toggle') { noise(.018, 2600, 1.2, .24); noise(.01, 5200, 2, .08, .004); }
    else if (kind === 'knob') { noise(.03, 900, .9, .3, 0, 4); tone(140, .05, .12); }
    else if (kind === 'button') { noise(.012, 1500, 1.5, .18); noise(.012, 1100, 1.5, .12, .09); }
    else if (kind === 'guard') { noise(.008, 4200, 3, .2); }
    if (navigator.vibrate) navigator.vibrate(kind === 'knob' ? 12 : 8);
  } catch (e) {}
}
// aural warnings for the sim: fire warning bell, intermittent cabin altitude warning horn
let alarm = null;
export function startAlarm(kind) {
  stopAlarm(); if (muted() || !focusKeepsAlarms()) return;
  try {
    wake(); const c = ac(); const al = c.createGain(); al.gain.value = .7; al.connect(out()); let on = true;
    const ring = () => { if (!on) return; if (kind === 'bell') { for (let i = 0; i < 6; i++) { tone(1180, .09, .22, i * .085, 'triangle', al); tone(2360, .07, .06, i * .085, 'sine', al); } }
      else { tone(440, .5, .18, 0, 'square', al); tone(660, .5, .06, 0, 'square', al); } };
    ring(); const id = setInterval(ring, kind === 'bell' ? 520 : 1000);
    alarm = { stop() { on = false; clearInterval(id); al.gain.setTargetAtTime(0, c.currentTime, .02); setTimeout(() => al.disconnect(), 300); } };
  } catch (e) {}
}
export function stopAlarm() { if (alarm) { alarm.stop(); alarm = null; } }

// reset gauge: a rising servo whine while the needle climbs, with a detent tick every tenth
export function riser(ms) {
  if (muted()) return { set() {}, stop() {} };
  try { wake(); const c = ac(), o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.Q.value = 6;
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(440, t + ms / 1000);
    o2.frequency.setValueAtTime(55.5, t); o2.frequency.exponentialRampToValueAtTime(221, t + ms / 1000);
    f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(2600, t + ms / 1000);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.07, t + .06); g.gain.linearRampToValueAtTime(.13, t + ms / 1000);
    o.connect(f); o2.connect(f); f.connect(g).connect(out()); o.start(t); o2.start(t);
    let lastTick = 0;
    return {
      set(p) { const k = Math.floor(p * 10); if (k > lastTick) { lastTick = k; noise(.012, 1800 + k * 260, 2, k >= 8 ? .28 : .16); if (navigator.vibrate) navigator.vibrate(k >= 8 ? 14 : 6); } },
      stop(done) { const n = c.currentTime; g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n);
        if (!done) { o.frequency.cancelScheduledValues(n); o.frequency.setValueAtTime(o.frequency.value, n); o.frequency.exponentialRampToValueAtTime(70, n + .35); }
        g.gain.exponentialRampToValueAtTime(.0001, n + (done ? .05 : .35)); o.stop(n + .4); o2.stop(n + .4);
        if (done) { tone(880, .12, .25, .03, 'triangle'); tone(1320, .22, .2, .14, 'triangle'); if (navigator.vibrate) navigator.vibrate([20, 40, 60]); } } };
  } catch (e) { return { set() {}, stop() {} }; }
}
