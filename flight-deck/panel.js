// Boeing 737 panel parts drawn as SVG, traced from the FCOM controls and indicators drawings
// and the NG overhead and aft control stand posters. Each builder returns an SVG string.
// Moving parts carry data-part and data-pos so the app can animate them.

const F = "'Roboto Condensed','Arial Narrow',Arial,sans-serif";
const C = {
  panel: '#8E9296', panelHi: '#A9ADB0', panelLo: '#5E6266', edge: '#3E4245',
  schem: '#E6E6E2', schemLine: '#A3A5A3', box: '#9C9E9C',
  legend: '#FFFFFF', bezel: '#1A1A1A', lensOff: '#0F0F0F',
  amber: '#FFB43A', amberDim: '#4E3C22', blueLit: '#3F7FE6', blueDim: '#1D2A40', blueTxtDim: '#3B5378',
  green: '#63F06F', greenDim: '#24452A', red: '#FF4A3A', redDim: '#4A1E1A',
  led: '#E4F3C4', ledGhost: '#1C2316'
};
let uid = 0;
const id = p => `${p}${++uid}`;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// shared gradients and the light glow; put once at the top of an SVG
export function defs(night = false) {
  return `<defs>
  <radialGradient id="knobW" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#FBFBF8"/><stop offset=".6" stop-color="#DCDDD8"/><stop offset="1" stop-color="#A9AAA5"/></radialGradient>
  <linearGradient id="barW" x1="0" x2="1"><stop offset="0" stop-color="#C9CAC5"/><stop offset=".35" stop-color="#FAFAF7"/><stop offset=".7" stop-color="#E4E5E0"/><stop offset="1" stop-color="#B5B6B1"/></linearGradient>
  <linearGradient id="chrome" x1="0" x2="1"><stop offset="0" stop-color="#8C8F91"/><stop offset=".3" stop-color="#F4F5F5"/><stop offset=".55" stop-color="#C3C6C8"/><stop offset="1" stop-color="#6E7173"/></linearGradient>
  <radialGradient id="bezelG" cx="50%" cy="30%" r="75%"><stop offset="0" stop-color="#E7E8E8"/><stop offset=".7" stop-color="#9A9D9F"/><stop offset="1" stop-color="#5D6062"/></radialGradient>
  <linearGradient id="panelG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.panelHi}"/><stop offset=".08" stop-color="${C.panel}"/><stop offset="1" stop-color="#868A8D"/></linearGradient>
  <linearGradient id="redH" x1="0" x2="1"><stop offset="0" stop-color="#8E2418"/><stop offset=".35" stop-color="#D04A33"/><stop offset=".7" stop-color="#B53A27"/><stop offset="1" stop-color="#7A1E14"/></linearGradient>
  <linearGradient id="spool" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#C8C9C4"/><stop offset=".4" stop-color="#FAFAF7"/><stop offset="1" stop-color="#B8B9B4"/></linearGradient>
  <filter id="glow" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="${night ? 2.2 : 1.1}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>`;
}

export const screw = (x, y) => `<g transform="translate(${x} ${y})"><circle r="4.2" fill="#D3D4D1" stroke="#6B6D6B" stroke-width=".8"/><path d="M-2.4 -2.4L2.4 2.4M2.4 -2.4L-2.4 2.4" stroke="#4A4C4B" stroke-width="1.3"/></g>`;
export const dzus = (x, y) => `<g transform="translate(${x} ${y})"><circle r="7.5" fill="#C7C9C6" stroke="#525453" stroke-width="1"/><circle r="5" fill="none" stroke="#7E807E" stroke-width=".8"/><rect x="-1.4" y="-6.5" width="2.8" height="13" rx="1" fill="#4A4C4B"/></g>`;
export const text = (x, y, s, o = {}) => `<text x="${x}" y="${y}" text-anchor="${o.anchor || 'middle'}" font-family="${F}" font-weight="700" font-size="${o.size || 10}" letter-spacing="${o.ls || .2}" fill="${o.fill || C.legend}"${o.rot ? ` transform="rotate(${o.rot} ${x} ${y})"` : ''}>${esc(s)}</text>`;
// grey label box used on the white schematic panels ("CROSS", "FEED", "OFF", "ON")
export const box = (x, y, s, o = {}) => { const w = o.w || (s.length * (o.size || 10) * .62 + 8); return `<rect x="${x - w / 2}" y="${y - (o.size || 10) - 1}" width="${w}" height="${(o.size || 10) + 5}" fill="${C.box}"/>${text(x, y, s, { size: o.size || 10 })}`; };

// annunciator light: dark lens, legend glows when lit (blue lights fill blue when lit, as on the 737)
export function light(x, y, w, h, lines, color = 'amber', lit = false, part = '') {
  const L = Array.isArray(lines) ? lines : [lines]; const longest = Math.max(...L.map(x => x.length)); const fs = Math.min(h > 26 ? 10.5 : 9.5, (w - 6) / (longest * .66), (h - 4) / (L.length * 1.15)); const lh = fs * 1.12;
  const y0 = y + h / 2 - (L.length - 1) * lh / 2 + fs * .36;
  let lens = C.lensOff, txt = C.amberDim, glow = '';
  if (color === 'amber') { txt = lit ? C.amber : C.amberDim; }
  if (color === 'green') { txt = lit ? C.green : C.greenDim; }
  if (color === 'red') { txt = lit ? C.red : C.redDim; }
  if (color === 'blue') { lens = lit ? C.blueLit : C.blueDim; txt = lit ? '#FFFFFF' : C.blueTxtDim; }
  if (lit) glow = ' filter="url(#glow)"';
  return `<g data-part="${part}" data-lit="${lit ? 1 : 0}"><rect x="${x - 2}" y="${y - 2}" width="${w + 4}" height="${h + 4}" rx="2.5" fill="${C.bezel}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="${lens}"/>${lit && color === 'blue' ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="#6FA4FF" opacity=".25" filter="url(#glow)"/>` : ''}<g${glow}>${L.map((s, i) => text(x + w / 2, y0 + i * lh, s, { size: fs, fill: txt, ls: .3 })).join('')}</g></g>`;
}

// toggle switch seen from the front: dark nut, chrome bat. pos: 'up' | 'down' | 'mid'
export function toggle(x, y, pos = 'up', part = '') {
  const bat = pos === 'mid' ? `<ellipse cx="0" cy="0" rx="5.5" ry="6" fill="url(#chrome)" stroke="#555" stroke-width=".6"/>`
    : `<g transform="scale(1 ${pos === 'up' ? 1 : -1})"><path d="M-3 0 L-4.2 -15 Q-5.5 -22 0 -23 Q5.5 -22 4.2 -15 L3 0 Z" fill="url(#chrome)" stroke="#555" stroke-width=".6"/><ellipse cx="0" cy="-19" rx="4.6" ry="4" fill="url(#chrome)" stroke="#555" stroke-width=".5"/></g>`;
  return `<g transform="translate(${x} ${y})" data-part="${part}" data-pos="${pos}"><circle r="10" fill="#2B2B2B"/><circle r="7.5" fill="#575A5C"/><circle r="4.5" fill="#1E1E1E"/>${bat}</g>`;
}

// round pushbutton (TRIP RESET, ALT HORN CUTOUT, OVHT TEST)
export const push = (x, y, r = 9) => `<g transform="translate(${x} ${y})"><circle r="${r + 3}" fill="url(#chrome)"/><circle r="${r}" fill="#151515"/><circle r="${r - 3}" fill="#262626"/></g>`;

// ENGINE START knob: round base with a bar grip, pointer at the top end. angle: degrees from up
export function startKnob(x, y, angle = -15, part = '') {
  return `<g transform="translate(${x} ${y})"><circle r="27" fill="#2A2B2C" opacity=".35" transform="translate(2 3)"/><g data-part="${part}" transform="rotate(${angle})"><circle r="25" fill="url(#knobW)" stroke="#8D8E8A" stroke-width="1"/><path d="M-10 -30 Q0 -34 10 -30 L13 38 Q0 46 -13 38 Z" fill="url(#barW)" stroke="#8D8E8A" stroke-width="1"/><rect x="-3.2" y="-29" width="1.8" height="30" fill="#222"/><rect x="1.4" y="-29" width="1.8" height="30" fill="#222"/></g></g>`;
}
// big round crossfeed selector with grip ridges; open = ridges across the line
export function crossfeedKnob(x, y, open = false, part = '') {
  return `<g transform="translate(${x} ${y})"><circle r="31" fill="#000" opacity=".2" transform="translate(2 3)"/><circle r="30" fill="url(#knobW)" stroke="#8D8E8A"/><g data-part="${part}" transform="rotate(${open ? 90 : 0})">${[-9, 0, 9].map(dx => `<rect x="${dx - 3.5}" y="-29" width="7" height="58" rx="3.5" fill="url(#barW)" stroke="#9A9B97" stroke-width=".7"/>`).join('')}<rect x="-1" y="-27" width="2" height="54" fill="#55575A"/></g></g>`;
}
// pressurization mode selector: pointer knob. angle from up (AUTO -45, ALTN 0, MAN 45)
export function pointerKnob(x, y, angle = -45, part = '') {
  return `<g transform="translate(${x} ${y})"><circle r="25" fill="#000" opacity=".22" transform="translate(3 4)"/><g data-part="${part}" transform="rotate(${angle})"><circle r="23" fill="url(#knobW)" stroke="#8D8E8A"/><path d="M-6 -36 Q0 -39 6 -36 L11 44 Q0 52 -11 44 Z" fill="url(#barW)" stroke="#8D8E8A"/><rect x="-1.2" y="-34" width="2.4" height="40" fill="#1E1E1E"/></g></g>`;
}
// knurled round knob (FLT ALT, LAND ALT, temperature)
export function knurlKnob(x, y, r = 17) {
  const ridges = Array.from({ length: 36 }, (_, i) => { const a = i * 10 * Math.PI / 180; return `M${(Math.cos(a) * (r - 3)).toFixed(1)} ${(Math.sin(a) * (r - 3)).toFixed(1)}L${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`; }).join('');
  return `<g transform="translate(${x} ${y})"><circle r="${r + 1}" fill="#000" opacity=".25" transform="translate(2 3)"/><circle r="${r}" fill="url(#knobW)" stroke="#8D8E8A"/><path d="${ridges}" stroke="#9FA09C" stroke-width="1.4"/><circle r="${r - 5}" fill="url(#knobW)"/></g>`;
}

// seven segment digits for the FLT ALT and LAND ALT windows
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '' };
function digit(x, y, ch, h, col) {
  const w = h * .52, t = h * .11, s = { a: [0, 0, w, 0], b: [w, 0, w, h / 2], c: [w, h / 2, w, h], d: [0, h, w, h], e: [0, h / 2, 0, h], f: [0, 0, 0, h / 2], g: [0, h / 2, w, h / 2] };
  return (SEG[ch] || '').split('').map(k => { const [x1, y1, x2, y2] = s[k]; const sk = .12 * h; const X = (xx, yy) => (x + xx + (h - yy) * sk / h).toFixed(1); return `<line x1="${X(x1, y1)}" y1="${(y + y1).toFixed(1)}" x2="${X(x2, y2)}" y2="${(y + y2).toFixed(1)}" stroke="${col}" stroke-width="${t.toFixed(1)}" stroke-linecap="round"/>`; }).join('');
}
export function ledWindow(x, y, w, h, value, n = 5) {
  const dh = h * .62, dw = dh * .52, gap = dh * .22, total = n * dw + (n - 1) * gap, x0 = x + (w - total) / 2 - dh * .06, y0 = y + (h - dh) / 2;
  const v = String(value).padStart(n, ' ').slice(-n);
  let g = '', d = '';
  for (let i = 0; i < n; i++) { const dx = x0 + i * (dw + gap); g += digit(dx, y0, '8', dh, C.ledGhost); d += digit(dx, y0, v[i], dh, C.led); }
  return `<rect x="${x - 3}" y="${y - 3}" width="${w + 6}" height="${h + 6}" rx="6" fill="#232526"/><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#050606"/>${g}<g filter="url(#glow)">${d}</g>`;
}

// round gauge: bezel, black face, ticks, numbers, one or two needles
export function gauge(cx, cy, r, { a0, a1, min, max, major, minor = 0, labels = [], needles = [], title = [], unit = '' }) {
  const ang = v => a0 + (v - min) / (max - min) * (a1 - a0), P = (a, rr) => [cx + rr * Math.cos(a * Math.PI / 180), cy + rr * Math.sin(a * Math.PI / 180)];
  let t = '';
  for (let v = min; v <= max + 1e-9; v += (minor || major)) { const isMaj = Math.abs((v - min) / major - Math.round((v - min) / major)) < 1e-6; const [x1, y1] = P(ang(v), r - (isMaj ? 9 : 5)), [x2, y2] = P(ang(v), r - 1.5); t += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#FFF" stroke-width="${isMaj ? 2 : 1.1}"/>`; }
  const L = labels.map(([v, s]) => { const [x, y] = P(ang(v), r - (r > 30 ? 16 : 12)); return text(x.toFixed(1), (y + 3.5).toFixed(1), s, { size: r > 40 ? 9.5 : 8 }); }).join('');
  const N = needles.map(({ v, tag, part }) => { const a = ang(v); return `<g data-part="${part || ''}" transform="rotate(${a.toFixed(1)} ${cx} ${cy})"><path d="M${cx - 6} ${cy - 2.6} L${cx + r - 8} ${cy - 1} L${cx + r - 4} ${cy} L${cx + r - 8} ${cy + 1} L${cx - 6} ${cy + 2.6} Z" fill="#F4F4F2"/>${tag ? text(cx + r * .55, cy - 4, tag, { size: 8, fill: '#111' }) : ''}</g>`; }).join('');
  const T = title.map((s, i) => text(cx + (r * .28), cy + 2 + (i - (title.length - 1) / 2) * 10, s, { size: 8 })).join('');
  return `<g><circle cx="${cx + 2}" cy="${cy + 3}" r="${r + 7}" fill="#000" opacity=".3"/><circle cx="${cx}" cy="${cy}" r="${r + 7}" fill="url(#bezelG)"/><circle cx="${cx}" cy="${cy}" r="${r + 1.5}" fill="#2A2B2C"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="#0B0B0B"/>${t}${L}${T}${unit ? text(cx, cy + r * .62, unit, { size: 8 }) : ''}${N}<circle cx="${cx}" cy="${cy}" r="${r * .26}" fill="#1E1F20" stroke="#3A3B3C"/></g>`;
}

const frame = (w, h, body, night) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="bpanel" role="img">${defs(night)}${body}</svg>`;
const plate = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="url(#panelG)" stroke="${C.edge}" stroke-width="2"/>`;

// ---------- FUEL CONTROL PANEL (FCOM 12.10.1; NG poster) ----------
export function fuelPanel(s = {}, night = false) {
  const st = { engClosed: [0, 0], sparClosed: [0, 0], filter: [0, 0], xfeed: false, xfeedLight: 0, ctr: ['up', 'up'], ctrLow: [0, 0], main: ['down', 'down', 'down', 'down'], mainLow: [0, 0, 0, 0], temp: 22, ...s };
  const W = 300, H = 470, b = [];
  b.push(plate(2, 2, W - 4, 154));
  b.push(dzus(16, 18), dzus(W - 16, 18), dzus(16, 140), dzus(W - 16, 140));
  b.push(light(30, 12, 64, 22, ['ENG VALVE', 'CLOSED'], 'blue', st.engClosed[0], 'eng1'), light(30, 38, 64, 22, ['SPAR VALVE', 'CLOSED'], 'blue', st.sparClosed[0], 'spar1'));
  b.push(light(W - 94, 12, 64, 22, ['ENG VALVE', 'CLOSED'], 'blue', st.engClosed[1], 'eng2'), light(W - 94, 38, 64, 22, ['SPAR VALVE', 'CLOSED'], 'blue', st.sparClosed[1], 'spar2'));
  b.push(gauge(150, 64, 40, { a0: 180, a1: 360, min: -40, max: 40, major: 20, minor: 10, labels: [[-40, '-40'], [-20, '-20'], [0, '0'], [20, '20'], [40, '40']], title: [], needles: [{ v: st.temp, part: 'temp' }] }));
  b.push(text(150, 82, 'FUEL TEMP', { size: 7.5 }), text(150, 94, '°C', { size: 8 }));
  b.push(screw(112, 26), screw(188, 102));
  b.push(light(34, 120, 58, 26, ['FILTER', 'BY PASS'], 'amber', st.filter[0], 'fb1'), light(W - 92, 120, 58, 26, ['FILTER', 'BY PASS'], 'amber', st.filter[1], 'fb2'));
  b.push(light(121, 118, 58, 28, ['VALVE', 'OPEN'], 'blue', st.xfeedLight, 'xvalve'));
  // schematic plate
  b.push(`<rect x="4" y="158" width="${W - 8}" height="${H - 162}" rx="5" fill="${C.schem}" stroke="${C.edge}" stroke-width="2"/>`);
  const ln = d => `<path d="${d}" fill="none" stroke="${C.schemLine}" stroke-width="5"/><path d="${d}" fill="none" stroke="${C.schem}" stroke-width="2"/>`;
  b.push(ln('M60 205 H120 M180 205 H240'), ln('M60 205 V420 M240 205 V420'), ln('M120 205 V330 M180 205 V330'), ln('M60 330 H120 M180 330 H240'));
  b.push(box(110, 180, 'CROSS'), box(194, 180, 'FEED'));
  b.push(crossfeedKnob(150, 202, st.xfeed, 'xfeed'));
  b.push(light(98, 238, 50, 26, ['LOW', 'PRESSURE'], 'amber', st.ctrLow[0], 'ctrl'), light(152, 238, 50, 26, ['LOW', 'PRESSURE'], 'amber', st.ctrLow[1], 'ctrr'));
  b.push(box(150, 285, 'FUEL PUMPS', { size: 10 }));
  b.push(box(150, 300, 'OFF', { size: 9 }), toggle(128, 312, st.ctr[0], 'ctrL'), toggle(172, 312, st.ctr[1], 'ctrR'), box(108, 318, 'L', { size: 9 }), box(192, 318, 'R', { size: 9 }), box(150, 338, 'ON', { size: 9 }), box(150, 351, 'CTR', { size: 9 }));
  b.push(light(20, 352, 50, 26, ['LOW', 'PRESSURE'], 'amber', st.mainLow[0], 'm1a'), light(74, 352, 50, 26, ['LOW', 'PRESSURE'], 'amber', st.mainLow[1], 'm1f'), light(176, 352, 50, 26, ['LOW', 'PRESSURE'], 'amber', st.mainLow[2], 'm2f'), light(230, 352, 50, 26, ['LOW', 'PRESSURE'], 'amber', st.mainLow[3], 'm2a'));
  b.push(box(45, 398, 'AFT', { size: 9 }), box(99, 398, 'FWD', { size: 9 }), box(201, 398, 'FWD', { size: 9 }), box(255, 398, 'AFT', { size: 9 }), box(72, 410, 'OFF', { size: 8 }), box(228, 410, 'OFF', { size: 8 }));
  b.push(toggle(45, 424, st.main[0], 'm1aS'), toggle(99, 424, st.main[1], 'm1fS'), toggle(201, 424, st.main[2], 'm2fS'), toggle(255, 424, st.main[3], 'm2aS'));
  b.push(box(150, 424, 'FUEL', { size: 9 }), box(150, 437, 'PUMPS', { size: 9 }), box(72, 446, 'ON', { size: 8 }), box(228, 446, 'ON', { size: 8 }), box(72, 461, '1', { size: 9 }), box(228, 461, '2', { size: 9 }));
  b.push(screw(18, 172), screw(W - 18, 172), screw(18, H - 14), screw(W - 18, H - 14));
  return frame(W, H, b.join(''), night);
}

// ---------- ENGINE START PANEL (FCOM 7.10.20) ----------
export function startPanel(s = {}, night = false) {
  const pos = { GRD: -58, OFF: -18, CONT: 22, FLT: 58 }; const st = { sw: ['OFF', 'OFF'], ign: 'BOTH', ...s };
  const W = 320, H = 150, b = [plate(2, 2, W - 4, H - 4)];
  b.push(`<line x1="12" y1="14" x2="12" y2="${H - 14}" stroke="#FFF" stroke-width="1.3"/><line x1="${W - 12}" y1="14" x2="${W - 12}" y2="${H - 14}" stroke="#FFF" stroke-width="1.3"/>`);
  b.push(text(W / 2, 22, 'ENGINE START', { size: 12, ls: 1.5 }));
  [[78, 0], [242, 1]].forEach(([x, i]) => {
    b.push(text(x - 34, 56, 'GRD', { size: 9.5 }), text(x - 12, 46, 'OFF', { size: 9.5 }), text(x + 16, 46, 'CONT', { size: 9.5 }), text(x + 30, 64, 'FLT', { size: 9.5, anchor: 'start' }));
    b.push(startKnob(x, 88, pos[st.sw[i]], `start${i + 1}`), text(x, 140, String(i + 1), { size: 11 }));
  });
  const ig = { 'IGN L': -50, BOTH: 0, 'IGN R': 50 }[st.ign] ?? 0;
  b.push(text(160, 60, 'BOTH', { size: 8.5 }), text(138, 80, 'IGN', { size: 8.5 }), text(138, 90, 'L', { size: 8.5 }), text(182, 80, 'IGN', { size: 8.5 }), text(182, 90, 'R', { size: 8.5 }));
  b.push(`<g transform="translate(160 84)"><circle r="9" fill="#2B2B2B"/><g data-part="ign" transform="rotate(${ig})"><path d="M-3 4 L-3.6 -13 Q0 -17 3.6 -13 L3 4 Z" fill="url(#chrome)" stroke="#555" stroke-width=".6"/></g></g>`);
  b.push(screw(40, 136), screw(160, 136), screw(282, 136));
  return frame(W, H, b.join(''), night);
}

// ---------- ENGINE START LEVERS (aft control stand poster) ----------
export function startLevers(s = {}, night = false) {
  const st = { lever: ['CUTOFF', 'CUTOFF'], ...s }; const W = 240, H = 150, b = [];
  b.push(`<rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="6" fill="#55595C" stroke="#2A2D2F" stroke-width="2"/>`);
  b.push(`<rect x="70" y="18" width="100" height="116" rx="4" fill="#26282A"/>`);
  b.push(text(62, 34, 'IDLE', { size: 10, anchor: 'end' }), `<line x1="22" y1="40" x2="62" y2="40" stroke="#FFF" stroke-width="1.6"/>`, text(62, 124, 'CUTOFF', { size: 10, anchor: 'end' }), `<line x1="22" y1="130" x2="62" y2="130" stroke="#FFF" stroke-width="1.6"/>`);
  [[96, 0], [144, 1]].forEach(([x, i]) => {
    b.push(`<rect x="${x - 4}" y="24" width="8" height="104" rx="3" fill="#0D0E0F"/>`);
    const y = st.lever[i] === 'IDLE' ? 38 : 112;
    b.push(`<g data-part="lever${i + 1}" transform="translate(${x} ${y})"><path d="M-21 -13 Q-14 -6 -14 0 Q-14 6 -21 13 L21 13 Q14 6 14 0 Q14 -6 21 -13 Z" fill="url(#spool)" stroke="#8D8E8A"/>${text(0, 5, String(i + 1), { size: 14, fill: '#1A1A1A' })}</g>`);
  });
  b.push(text(W / 2, H - 4, 'ENGINE START LEVERS', { size: 8, ls: 1 }));
  return frame(W, H, b.join(''), night);
}

// ---------- CABIN PRESSURIZATION PANEL (FCOM 2.10; NG poster) ----------
export function pressPanel(s = {}, night = false) {
  const st = { autoFail: 0, offSched: 0, altn: 0, manual: 0, flt: 35000, land: 500, mode: 'AUTO', valve: 30, vsw: 'mid', ...s };
  const W = 300, H = 330, b = [plate(2, 2, W - 4, H - 4)];
  b.push(light(14, 10, 62, 30, ['AUTO', 'FAIL'], 'amber', st.autoFail, 'autofail'), light(82, 10, 62, 30, ['OFF SCHED', 'DESCENT'], 'amber', st.offSched, 'offsched'), light(150, 10, 62, 30, 'ALTN', 'green', st.altn, 'altn'), light(218, 10, 68, 30, 'MANUAL', 'green', st.manual, 'manual'));
  b.push(`<line x1="8" y1="50" x2="${W - 8}" y2="50" stroke="#FFF" stroke-width="1"/><line x1="172" y1="50" x2="172" y2="268" stroke="#FFF" stroke-width="1.4"/>`);
  b.push(text(88, 70, 'AUTO', { size: 12 }), text(236, 70, 'MANUAL', { size: 12 }));
  b.push(ledWindow(26, 82, 124, 40, st.flt), text(88, 140, 'FLT ALT', { size: 10.5 }), knurlKnob(88, 166, 17), screw(36, 166));
  b.push(ledWindow(26, 194, 124, 40, st.land), text(88, 252, 'LAND ALT', { size: 10.5 }), knurlKnob(88, 276, 15), screw(36, 286));
  b.push(gauge(228, 106, 22, { a0: 210, a1: 330, min: 0, max: 100, major: 25, needles: [{ v: st.valve, part: 'ofv' }] }));
  'VALVE'.split('').forEach((c, i) => b.push(text(266, 88 + i * 11, c, { size: 9 })));
  'CLOSE'.split('').forEach((c, i) => b.push(text(196, 140 + i * 11, c, { size: 9 })));
  'OPEN'.split('').forEach((c, i) => b.push(text(262, 144 + i * 11, c, { size: 9 })));
  b.push(`<g transform="translate(228 162)"><circle r="12" fill="#D9DADA" stroke="#555"/><circle r="9" fill="#2A2A2A"/><g data-part="vsw" transform="rotate(${st.vsw === 'left' ? -90 : st.vsw === 'right' ? 90 : 0}) rotate(-90)"><path d="M-3 0 L-4 -16 Q0 -21 4 -16 L3 0 Z" fill="url(#chrome)" stroke="#555" stroke-width=".6"/></g><circle r="3.5" fill="#E2462F"/></g>`);
  b.push(`<line x1="176" y1="200" x2="${W - 10}" y2="200" stroke="#FFF" stroke-width="1"/>`);
  b.push(text(236, 216, 'ALTN', { size: 10 }), text(194, 232, 'AUTO', { size: 10 }), text(274, 232, 'MAN', { size: 10 }));
  b.push(`<line x1="219" y1="226" x2="222" y2="230" stroke="#FFF" stroke-width="1.6"/><line x1="236" y1="222" x2="236" y2="227" stroke="#FFF" stroke-width="1.6"/><line x1="253" y1="226" x2="250" y2="230" stroke="#FFF" stroke-width="1.6"/>`);
  b.push(pointerKnob(236, 260, { AUTO: -45, ALTN: 0, MAN: 45 }[st.mode], 'mode'), screw(278, 258));
  b.push(`<rect x="22" y="290" width="${W - 44}" height="30" rx="2" fill="#0B0B0B"/>`, text(30, 302, 'CAB ALT', { size: 7, anchor: 'start' }), text(30, 315, 'FLT ALT', { size: 7, anchor: 'start' }), `<line x1="64" y1="294" x2="64" y2="316" stroke="#FFF" stroke-width=".8"/><line x1="26" y1="306" x2="${W - 26}" y2="306" stroke="#FFF" stroke-width=".6"/>`);
  [['LAND ALT', 'FL 160'], ['2000', 'FL 220'], ['4000', 'FL 260'], ['6000', 'FL 320'], ['8000', 'FL 410']].forEach(([a, f], i) => b.push(text(84 + i * 44, 302, a, { size: 7 }), text(84 + i * 44, 316, i ? f : '<FL 160', { size: 7 })));
  b.push(dzus(12, 70), dzus(W - 12, 70), dzus(12, 270), dzus(W - 12, 270));
  return frame(W, H, b.join(''), night);
}

// ---------- AIR CONDITIONING AND BLEED PANEL (FCOM 2.10; NG poster) ----------
export function bleedPanel(s = {}, night = false, ng = true) {
  const st = { dual: 0, ram: [0, 0], recirc: 'up', pack: ['mid', 'mid'], iso: 'mid', bleed: ['down', 'down'], apu: 'up', packTrip: [0, 0], wbo: [0, 0], bleedTrip: [0, 0], duct: [30, 32], ...s };
  const W = 300, H = 420, b = [];
  b.push(plate(2, 2, W - 4, 40), light(24, 10, 56, 26, ['DUAL', 'BLEED'], 'amber', st.dual, 'dual'));
  if (ng) b.push(light(94, 10, 62, 26, ['RAM DOOR', 'FULL OPEN'], 'blue', st.ram[0], 'ram1'), light(196, 10, 62, 26, ['RAM DOOR', 'FULL OPEN'], 'blue', st.ram[1], 'ram2'));
  b.push(dzus(12, 22), dzus(W - 12, 22));
  b.push(`<rect x="4" y="44" width="${W - 8}" height="${H - 48}" rx="5" fill="${C.schem}" stroke="${C.edge}" stroke-width="2"/>`);
  const ln = d => `<path d="${d}" fill="none" stroke="${C.schemLine}" stroke-width="5"/><path d="${d}" fill="none" stroke="${C.schem}" stroke-width="2"/>`;
  b.push(ln('M66 250 V372 M234 250 V372 M66 250 H234 M150 250 V262'), ln('M120 372 V340'));
  b.push(box(236, 64, 'RECIRC FAN', { size: 10 }), box(236, 78, 'OFF', { size: 8.5 }), toggle(236, 98, st.recirc, 'recirc'), box(236, 120, 'AUTO', { size: 8.5 }));
  b.push(gauge(140, 150, 40, { a0: 60, a1: 330, min: 0, max: 80, major: 20, minor: 10, labels: [[0, '0'], [20, '20'], [40, '40'], [60, '60'], [80, '80']], needles: [{ v: st.duct[0], tag: 'L', part: 'ductL' }, { v: st.duct[1], tag: 'R', part: 'ductR' }] }));
  b.push(text(158, 150, 'DUCT', { size: 7.5 }), text(158, 159, 'PRESS', { size: 7.5 }), text(158, 168, 'PSI', { size: 6.5, fill: '#7F9BD0' }));
  b.push(box(250, 150, 'OVHT', { size: 9 }), push(250, 170, 7), box(250, 194, 'TEST', { size: 9 }));
  b.push(box(46, 214, 'L PACK', { size: 10 }), box(254, 214, 'R PACK', { size: 10 }), box(80, 228, 'OFF', { size: 8 }), box(80, 241, 'AUTO', { size: 8 }), box(80, 254, 'HIGH', { size: 8 }), box(220, 228, 'OFF', { size: 8 }), box(220, 241, 'AUTO', { size: 8 }), box(220, 254, 'HIGH', { size: 8 }));
  b.push(toggle(48, 240, st.pack[0], 'packL'), toggle(252, 240, st.pack[1], 'packR'));
  b.push(box(150, 214, 'ISOLATION', { size: 9 }), box(150, 226, 'VALVE', { size: 9 }), box(150, 238, 'CLOSE', { size: 9 }), toggle(150, 262, st.iso, 'iso'), box(186, 256, 'AUTO', { size: 8 }), box(150, 290, 'OPEN', { size: 9 }));
  [[72, 0], [228, 1]].forEach(([x, i]) => b.push(light(x - 28, 274, 56, 26, ['PACK', ng ? 'TRIP OFF' : ''].filter(Boolean), 'amber', st.packTrip[i], `pack${i + 1}`), light(x - 28, 304, 56, 26, ['WING-BODY', 'OVERHEAT'], 'amber', st.wbo[i], `wbo${i + 1}`), light(x - 28, 334, 56, 26, ng ? ['BLEED', 'TRIP OFF'] : ['BLEED'], 'amber', st.bleedTrip[i], `bleed${i + 1}`)));
  b.push(box(150, 314, 'TRIP', { size: 9 }), push(150, 332, 8), box(150, 356, 'RESET', { size: 9 }));
  b.push(box(62, 380, 'OFF', { size: 8 }), box(238, 380, 'OFF', { size: 8 }), toggle(40, 390, st.bleed[0], 'bleed1S'), toggle(120, 390, st.apu, 'apuS'), toggle(260, 390, st.bleed[1], 'bleed2S'), box(62, 402, 'ON', { size: 8 }), box(238, 402, 'ON', { size: 8 }));
  b.push(box(40, 414, '1', { size: 8.5 }), box(120, 414, 'APU', { size: 8.5 }), box(260, 414, '2', { size: 8.5 }));
  b.push(screw(18, 58), screw(W - 18, 58), screw(18, H - 30), screw(W - 18, H - 30));
  return frame(W, H, b.join(''), night);
}

// ---------- ENGINE FIRE SWITCHES (aft control stand) ----------
export function firePanel(s = {}, night = false) {
  const st = { fire: [0, 0], ovht: [0, 0], fault: 0, bottle: [0, 0], pulled: [0, 0], ...s };
  const W = 340, H = 150, b = [plate(2, 2, W - 4, H - 4)];
  const handle = (x, label, lit, pulled, part) => `<g data-part="${part}" transform="translate(${x} ${pulled ? 34 : 40})"><rect x="-24" y="0" width="48" height="96" rx="9" fill="url(#redH)" stroke="#5A140C" stroke-width="1.2"/>${lit ? `<rect x="-24" y="0" width="48" height="96" rx="9" fill="#FF6A4A" opacity=".55" filter="url(#glow)"/>` : ''}${text(0, 16, 'DISCH', { size: 8.5 })}<path d="M-12 27 Q0 18 12 27" fill="none" stroke="#FFF" stroke-width="1.3"/>${text(-15, 30, 'L', { size: 7 })}${text(15, 30, 'R', { size: 7 })}${text(0, 78, label, { size: 34 })}</g>`;
  b.push(text(58, 22, 'OVHT DET', { size: 10 }), toggle(58, 46, 'mid', 'det1'), text(38, 50, 'A', { size: 9 }), text(78, 50, 'B', { size: 9 }), text(58, 72, 'NORMAL', { size: 8.5 }));
  b.push(light(28, 84, 62, 26, ['ENG 1', 'OVERHEAT'], 'amber', st.ovht[0], 'ovht1'));
  b.push(handle(126, '1', st.fire[0], st.pulled[0], 'fire1'));
  b.push(light(166, 46, 54, 22, 'FAULT', 'amber', st.fault, 'fault'));
  b.push(handle(258, '2', st.fire[1], st.pulled[1], 'fire2'));
  b.push(light(170, 84, 50, 26, ['ENG 2', 'OVERHEAT'], 'amber', st.ovht[1], 'ovht2'));
  b.push(light(196, 10, 58, 24, ['L BOTTLE', 'DISCHARGE'], 'amber', st.bottle[0], 'bot1'), light(260, 10, 58, 24, ['R BOTTLE', 'DISCHARGE'], 'amber', st.bottle[1], 'bot2'));
  b.push(dzus(12, 20), dzus(W - 12, 20), dzus(12, H - 18), dzus(W - 12, H - 18));
  return frame(W, H, b.join(''), night);
}

// ---------- UPPER DISPLAY, PRIMARY ENGINE INDICATIONS (MAX, FCOM 7.10.2) ----------
export function engineDisplay(s = {}, night = false) {
  const st = { n1: [0, 0], egt: [20, 20], n2: [0, 0], alerts: [[], []], ...s };
  const W = 340, H = 200, b = [`<rect x="0" y="0" width="${W}" height="${H}" rx="10" fill="#1C1E20"/><rect x="6" y="6" width="${W - 12}" height="${H - 12}" rx="4" fill="#000"/>`];
  const dial = (cx, cy, r, v, max, val, part, red) => {
    const a = 165 + Math.min(1, v / max) * 210, P = (aa, rr) => [cx + rr * Math.cos(aa * Math.PI / 180), cy + rr * Math.sin(aa * Math.PI / 180)];
    const [x0, y0] = P(165, r), [x1, y1] = P(375, r), [nx, ny] = P(a, r - 3), [rx1, ry1] = P(375, r - 6), [rx2, ry2] = P(375, r + 4);
    return `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 1 1 ${x1.toFixed(1)} ${y1.toFixed(1)}" fill="none" stroke="#FFF" stroke-width="2.4"/>${red ? `<line x1="${rx1.toFixed(1)}" y1="${ry1.toFixed(1)}" x2="${rx2.toFixed(1)}" y2="${ry2.toFixed(1)}" stroke="#FF3B30" stroke-width="3"/>` : ''}<path d="M${cx} ${cy} L${P(165, r).map(n => n.toFixed(1)).join(' ')} A${r} ${r} 0 ${a - 165 > 180 ? 1 : 0} 1 ${P(a, r).map(n => n.toFixed(1)).join(' ')} Z" fill="#6E7378" opacity=".55"/><line data-part="${part}" x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="#FFF" stroke-width="2.2"/><rect x="${cx - 2}" y="${cy - r - 10}" width="52" height="20" fill="#000" stroke="#FFF" stroke-width="1.4"/>${text(cx + 24, cy - r + 5, val, { size: 14 })}`;
  };
  b.push(text(18, 22, 'TAT +12c', { size: 9, anchor: 'start', fill: '#3FE0F0' }));
  b.push(dial(48, 64, 26, st.n1[0], 110, st.n1[0].toFixed(1), 'n1a'), dial(132, 64, 26, st.n1[1], 110, st.n1[1].toFixed(1), 'n1b'), text(90, 104, 'N1', { size: 10 }));
  b.push(dial(48, 150, 26, st.egt[0], 1100, String(Math.round(st.egt[0])), 'egta', 1), dial(132, 150, 26, st.egt[1], 1100, String(Math.round(st.egt[1])), 'egtb', 1), text(90, 190, 'EGT', { size: 10 }));
  b.push(`<rect x="210" y="14" width="56" height="15" fill="#0A5A64"/><rect x="272" y="14" width="56" height="15" fill="#0A5A64"/>`, text(238, 25, 'ENG1', { size: 9, fill: '#3FE8F8' }), text(300, 25, 'ENG2', { size: 9, fill: '#3FE8F8' }));
  const names = ['START VALVE OPEN', 'OIL FILTER BYPASS', 'LOW OIL PRESSURE', 'THRUST', 'FUEL FLOW'];
  names.forEach((n, k) => [0, 1].forEach(i => { const on = st.alerts[i].includes(n); if (!on) return; const x = 210 + i * 62, y = 34 + k * 28; const w = n.split(' '); const L = w.length > 2 ? [w.slice(0, 2).join(' '), w.slice(2).join(' ')] : n.length > 9 ? [w[0], w.slice(1).join(' ')] : [n]; b.push(`<rect x="${x}" y="${y}" width="56" height="24" fill="#FFB000" stroke="#000"/>`, ...L.map((s2, j) => text(x + 28, y + 10 + j * 9 + (L.length === 1 ? 5 : 0), s2, { size: 7.5, fill: '#000' }))); }));
  b.push(text(222, 186, 'N2', { size: 9, anchor: 'start' }), `<rect x="240" y="172" width="40" height="18" fill="#000" stroke="#FFF" stroke-width="1.2"/><rect x="286" y="172" width="40" height="18" fill="#000" stroke="#FFF" stroke-width="1.2"/>`, text(260, 186, st.n2[0].toFixed(1), { size: 11 }), text(306, 186, st.n2[1].toFixed(1), { size: 11 }));
  return frame(W, H, b.join(''), night);
}

// ---------- PANELS FROM THE POSTER (identical artwork, moving parts as sprites) ----------
// spec: assets/panels/panels.json (built by tools/make_panels.py). state: { lights:{id:1}, toggles:{id:'up'|'mid'|'down'}, knobs:{id:'POS'}, handles:{id:1} }
export function photoPanel(spec, name, state = {}, base = 'assets/panels/') {
  const s = spec[name]; const W = s.w, H = s.h; const u = ++uid; const out = [];
  const glow = { amber: '#FFB43A', blue: '#5C9CFF', green: '#63F06F', red: '#FF4A3A' };
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="ppanel" data-panel="${name}" role="img"><defs><filter id="pg${u}" x="-20%" y="-30%" width="140%" height="160%"><feGaussianBlur stdDeviation="6"/></filter></defs>`);
  out.push(`<image href="${base}${name}-bg.jpg" x="0" y="0" width="${W}" height="${H}"/>`);
  for (const [id, [x, y, w, h, col]] of Object.entries(s.lights || {})) {
    const lit = !!(state.lights || {})[id];
    out.push(`<g data-part="${id}" data-lit="${lit ? 1 : 0}" class="plight">${lit
      ? `<rect x="${x - 6}" y="${y - 6}" width="${w + 12}" height="${h + 12}" rx="8" fill="${glow[col]}" opacity=".35" filter="url(#pg${u})" style="mix-blend-mode:screen"/>`
      : `<rect x="${x + 2}" y="${y + 2}" width="${w - 4}" height="${h - 4}" rx="3" fill="#050505" opacity="${col === 'blue' ? .78 : .8}"/>`}</g>`);
  }
  for (const [id, [x, y, w, h]] of Object.entries(s.handles || {})) if ((state.handles || {})[id]) out.push(`<rect data-part="${id}" x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="#FF5A3A" opacity=".45" filter="url(#pg${u})" style="mix-blend-mode:screen"/>`);
  for (const [id, t] of Object.entries(s.toggles || {})) {
    const [x, y, w, h] = s.sprites[id]; const pos = (state.toggles || {})[id] || t.start || t.base;
    const href = `${base}${name}-${id}.png`;
    let tf = '';
    if (pos === 'mid') { out.push(`<g data-part="${id}" data-pos="mid" class="ptog"><image href="${href}" x="${x}" y="${y}" width="${w}" height="${h}" clip-path="circle(18px at ${t.x - x}px ${t.y - y}px)"/><ellipse cx="${t.x}" cy="${t.y + 1}" rx="9" ry="10" fill="url(#chromeP${u})" stroke="#555" stroke-width="1"/></g>`); continue; }
    if (pos !== t.base) tf = t.h ? ` transform="translate(${2 * t.x} 0) scale(-1 1)"` : ` transform="translate(0 ${2 * t.y}) scale(1 -1)"`;
    out.push(`<g data-part="${id}" data-pos="${pos}" class="ptog"${tf}><image href="${href}" x="${x}" y="${y}" width="${w}" height="${h}"/></g>`);
  }
  for (const [id, k] of Object.entries(s.knobs || {})) {
    const [x, y, w, h] = s.sprites[id]; const pos = (state.knobs || {})[id] || k.base; const a = (k.angles[pos] || 0) - (k.angles[k.base] || 0);
    out.push(`<g data-part="${id}" data-pos="${pos}" class="pknob" transform="rotate(${a} ${k.x} ${k.y})"><image href="${base}${name}-${id}.png" x="${x}" y="${y}" width="${w}" height="${h}"/></g>`);
  }
  out.push(`<defs><radialGradient id="chromeP${u}" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".6" stop-color="#C9CCCE"/><stop offset="1" stop-color="#6E7173"/></radialGradient></defs></svg>`);
  return out.join('');
}
