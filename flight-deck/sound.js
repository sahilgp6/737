// Flight deck sounds, synthesized (no recordings). Mute is stored on this device.
let AC = null; const ac = () => AC || (AC = new (window.AudioContext || window.webkitAudioContext)());
export const muted = () => localStorage.getItem('fd-mute') === '1';
export const setMuted = m => { localStorage.setItem('fd-mute', m ? '1' : '0'); if (m) stopAlarm(); };
function noise(dur, freq, q, gain, t0 = 0, decay = 6) {
  const c = ac(), n = Math.max(1, c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = gain;
  s.buffer = b; s.connect(f).connect(g).connect(c.destination); s.start(c.currentTime + t0);
}
function tone(freq, dur, gain, t0 = 0, type = 'sine', out) {
  const c = ac(), o = c.createOscillator(), g = c.createGain(), t = c.currentTime + t0; o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(out || c.destination); o.start(t); o.stop(t + dur + .02); return o;
}
// toggle: metal clack; knob: heavier detent thunk; button: hollow press and release; guard: plastic snap
export function snd(kind = 'toggle') {
  if (muted()) return;
  try {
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
  stopAlarm(); if (muted()) return;
  try {
    const c = ac(); const out = c.createGain(); out.gain.value = .5; out.connect(c.destination); let on = true;
    const ring = () => { if (!on) return; if (kind === 'bell') { for (let i = 0; i < 6; i++) { tone(1180, .09, .22, i * .085, 'triangle', out); tone(2360, .07, .06, i * .085, 'sine', out); } }
      else { tone(440, .5, .18, 0, 'square', out); tone(660, .5, .06, 0, 'square', out); } };
    ring(); const id = setInterval(ring, kind === 'bell' ? 520 : 1000);
    alarm = { stop() { on = false; clearInterval(id); out.gain.setTargetAtTime(0, c.currentTime, .02); setTimeout(() => out.disconnect(), 300); } };
  } catch (e) {}
}
export function stopAlarm() { if (alarm) { alarm.stop(); alarm = null; } }
