// 3D panels: poster artwork as the panel face, switches and knobs as real 3D parts that move and cast shadows.
import * as THREE from './vendor/three/three.module.min.js';
import { RoomEnvironment } from './vendor/three/RoomEnvironment.js';

let AC = null; // switch click, synthesized (no recordings)
function click(hard = 1) {
  try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); const t = AC.currentTime, n = AC.sampleRate * .018, b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 6);
    const src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); f.type = 'bandpass'; f.frequency.value = 2400 * hard; f.Q.value = 1.2; g.gain.value = .22;
    src.buffer = b; src.connect(f).connect(g).connect(AC.destination); src.start(t);
    if (navigator.vibrate) navigator.vibrate(8);
  } catch (e) {}
}
function stripeTex() {
  const c = document.createElement('canvas'); c.width = 32; c.height = 4; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 32, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.55, 'rgba(255,255,255,.95)'); gr.addColorStop(.7, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 32, 4); const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; return t;
}
const GLOW = { amber: 0xffb43a, blue: 0x5c9cff, green: 0x63f06f, red: 0xff4a3a };
const TILT = 50 * Math.PI / 180; // bat angle from the panel normal

function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 6, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.55, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t;
}

// one WebGL renderer per open panel is costly on phones (iOS allows few contexts): closed panels give theirs back for the next one
const POOL = [];
function getRenderer() {
  const r = POOL.pop() || new THREE.WebGLRenderer({ antialias: true, alpha: true });
  r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.NoToneMapping;
  if (!r.userData_env) { const pm = new THREE.PMREMGenerator(r); r.userData_env = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose(); }
  return r;
}
function giveBack(r, scene) {
  scene.traverse(o => { if (o.geometry) o.geometry.dispose(); const ms = o.material ? [].concat(o.material) : []; for (const m of ms) { if (m.map) m.map.dispose(); m.dispose(); } });
  r.renderLists.dispose();
  if (POOL.length < 2) POOL.push(r); else { r.userData_env?.dispose(); r.dispose(); }
}

export function mountPanel3D(el, spec, name, { base = 'assets/panels/', state = {}, onChange = () => {}, system = null, conds = {} } = {}) {
  const s = spec[name], W = s.w, H = s.h; let dirty = true; const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const st = { lights: { ...(state.lights || {}) }, toggles: {}, knobs: {}, handles: { ...(state.handles || {}) }, fh: { ...(state.fh || {}) }, needles: { ...(state.needles || {}) } };
  for (const [id, t] of Object.entries(s.toggles || {})) st.toggles[id] = (state.toggles || {})[id] || t.start || t.base;
  for (const [id, k] of Object.entries(s.knobs || {})) st.knobs[id] = (state.knobs || {})[id] || k.base;

  const renderer = getRenderer();
  el.appendChild(renderer.domElement); renderer.domElement.style.cssText = 'width:100%;height:auto;display:block;touch-action:pan-y;border-radius:6px';
  const scene = new THREE.Scene();
  scene.environment = renderer.userData_env;
  const FOV = 9, dist = (H / 2) / Math.tan(FOV / 2 * Math.PI / 180) * 1.02;
  const cam = new THREE.PerspectiveCamera(FOV, W / H, 10, dist * 3); cam.position.set(0, 0, dist);
  const root = new THREE.Group(); scene.add(root);
  const P = (x, y, z = 0) => new THREE.Vector3(x - W / 2, H / 2 - y, z);
  const TL = new THREE.TextureLoader(); const tex = u => { const t = TL.load(base + u, () => dirty = true); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

  // face: exact artwork (unlit), plus a transparent plane that only shows shadows
  const face = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex(`${name}-bg.jpg`) })); root.add(face);
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.ShadowMaterial({ opacity: .38 })); shade.position.z = .2; shade.receiveShadow = true; root.add(shade);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-W * .35, H * .45, dist * .5); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -W / 2, right: W / 2, top: H / 2, bottom: -H / 2, near: 1, far: dist * 2 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 4; sun.shadow.bias = -.0005;
  root.add(sun); root.add(sun.target); scene.add(new THREE.AmbientLight(0xffffff, .7));

  const pick = []; const anim = []; // anim: {obj, prop:'x'|'y'|'z', get target}
  // annunciator lights
  const gt = glowTex(); const lights = {};
  for (const [id, [x, y, w, h, col]] of Object.entries(s.lights || {})) {
    const g = new THREE.Group(); g.position.copy(P(x + w / 2, y + h / 2, .4));
    const round = (s.lights[id][5] === 'round');
    const dim = new THREE.Mesh(round ? new THREE.CircleGeometry(w / 2 + 1.5, 40) : new THREE.PlaneGeometry(w - 4, h - 4), new THREE.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: .8 }));
    const lit = new THREE.Mesh(new THREE.PlaneGeometry(w + 26, h + 26), new THREE.MeshBasicMaterial({ map: gt, color: GLOW[col], transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false }));
    lit.position.z = .1; g.add(dim, lit); dim.userData = lit.userData = { kind: 'light', id }; pick.push(dim, lit); root.add(g); lights[id] = { dim, lit };
  }
  // toggle switches: chrome bat pivoting on the poster's nut
  const chrome = new THREE.MeshStandardMaterial({ color: 0xf2f4f6, metalness: 1, roughness: .2, envMapIntensity: 1.1 });
  const ang = (t, p) => p === 'mid' ? 0 : (t.h ? (p === 'right' ? 1 : -1) : (p === 'down' ? 1 : -1)) * TILT;
  for (const [id, t] of Object.entries(s.toggles || {})) {
    const piv = new THREE.Group(); piv.position.copy(P(t.x, t.y, 6)); root.add(piv);
    const L = 52, shaft = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 7.5, L, 32), chrome); shaft.rotation.x = Math.PI / 2; shaft.position.z = L / 2;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(8.5, 32, 20), chrome); ball.position.z = L; ball.scale.set(1, 1, 1.35);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 5, 6), chrome); collar.rotation.x = Math.PI / 2; collar.position.z = -3;
    for (const m of [shaft, ball]) { m.castShadow = true; m.userData = { kind: 'toggle', id }; pick.push(m); piv.add(m); }
    const hit = new THREE.Mesh(new THREE.PlaneGeometry(t.h ? 110 : 46, t.h ? 46 : 110), new THREE.MeshBasicMaterial({ visible: false })); hit.position.z = 1; hit.userData = { kind: 'toggle', id }; piv.add(hit); pick.push(hit);
    anim.push({ obj: piv.rotation, prop: t.h ? 'y' : 'x', target: () => ang(t, st.toggles[id]) });
    piv.rotation[t.h ? 'y' : 'x'] = ang(t, st.toggles[id]);
  }
  // knobs: metal body plus the poster's own knob face on top
  const metal = new THREE.MeshStandardMaterial({ color: 0x9a9c9e, metalness: .85, roughness: .35 });
  for (const [id, k] of Object.entries(s.knobs || {})) {
    const [sx, sy, sw, sh] = s.sprites[id]; const piv = new THREE.Group(); piv.position.copy(P(k.x, k.y, 0)); root.add(piv);
    const hgt = 12; const body = new THREE.Mesh(new THREE.CylinderGeometry(k.r - 1, k.r + 1, hgt, 48), metal); body.rotation.x = Math.PI / 2; body.position.z = hgt / 2; body.castShadow = true;
    const top = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: tex(`${name}-${id}.png`), transparent: true, alphaTest: .5 }));
    top.position.set(sx + sw / 2 - k.x, -(sy + sh / 2 - k.y), hgt + .3); top.castShadow = true;
    for (const m of [body, top]) { m.userData = { kind: 'knob', id }; pick.push(m); piv.add(m); }
    const a = p => -((k.angles[p] || 0) - (k.angles[k.base] || 0)) * Math.PI / 180;
    anim.push({ obj: piv.rotation, prop: 'z', target: () => a(st.knobs[id]) }); piv.rotation.z = a(st.knobs[id]);
  }
  // push buttons (momentary): pressed while held
  const btn = {}; const btnMesh = {};
  for (const [id, b] of Object.entries(s.buttons || {})) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(b.r + 6, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0 }));
    m.position.copy(P(b.x, b.y, .6)); m.userData = { kind: 'button', id }; pick.push(m); root.add(m); btnMesh[id] = m; btn[id] = false;
  }
  // flows along the panel's own lines
  const flows = {}; const flowMats = [];
  for (const [fid, f] of Object.entries(s.flows || {})) {
    const g = new THREE.Group(); g.visible = false; root.add(g); flows[fid] = g;
    for (let i = 0; i < f.pts.length - 1; i++) {
      const [x0, y0] = f.pts[i], [x1, y1] = f.pts[i + 1]; const len = Math.hypot(x1 - x0, y1 - y0);
      const t = stripeTex(); t.repeat.x = len / 22; const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .9 });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len + (f.w || 5), f.w || 5), mat); m.position.copy(P((x0 + x1) / 2, (y0 + y1) / 2, .35)); m.rotation.z = -Math.atan2(y1 - y0, x1 - x0);
      g.add(m); flowMats.push(t);
    }
  }
  // magenta marker: the next thing to move
  const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.14, 48), new THREE.MeshBasicMaterial({ color: 0xE04FD0, transparent: true, opacity: .95, depthWrite: false }));
  ring.visible = false; root.add(ring);
  const partAt = id => { const t = (s.toggles || {})[id], k = (s.knobs || {})[id], b = (s.buttons || {})[id], l = (s.lights || {})[id], hd = (s.handles || {})[id];
    if (hd) return [hd[0] + hd[2] / 2, hd[1] + hd[3] / 2, Math.max(hd[2], hd[3]) / 2 + 10];
    if (t) return [t.x, t.y, 30]; if (k) return [k.x, k.y, k.r + 12]; if (b) return [b.x, b.y, b.r + 12]; if (l) return [l[0] + l[2] / 2, l[1] + l[3] / 2, Math.max(l[2], l[3]) / 2 + 10]; return null; };
  const camT = { x: 0, y: 0, z: 0 };
  const handles = {};
  // fire switches: with sprites they are real parts: in, pulled up, turned left or right (FCOM 8.10)
  const red = new THREE.MeshStandardMaterial({ color: 0xc8141c, metalness: .1, roughness: .45 });
  for (const [id, [x, y, w, h]] of Object.entries(s.handles || {})) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w + 30, h + 30), new THREE.MeshBasicMaterial({ map: gt, color: 0xff5a3a, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false }));
    handles[id] = m;
    if (s.handleSprites && s.sprites?.[id]) {
      const [sx, sy, sw, sh] = s.sprites[id]; const piv = new THREE.Group(); piv.position.copy(P(x + w / 2, y + h / 2, 0)); root.add(piv);
      const body = new THREE.Mesh(new THREE.BoxGeometry(w - 4, h - 4, 14), red); body.position.z = 7; body.castShadow = true;
      const top = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: tex(`${name}-${id}.png`), transparent: true, alphaTest: .5 }));
      top.position.set(sx + sw / 2 - (x + w / 2), -(sy + sh / 2 - (y + h / 2)), 14.3);
      m.position.z = 14.6; piv.add(m);
      for (const o of [body, top]) { o.userData = { kind: 'handle', id }; pick.push(o); piv.add(o); }
      st.fh[id] = st.fh[id] || 'in';
      anim.push({ obj: piv.position, prop: 'z', target: () => st.fh[id] === 'in' ? 0 : 24 });
      anim.push({ obj: piv.scale, prop: 'x', target: () => st.fh[id] === 'in' ? 1 : 1.07 }); anim.push({ obj: piv.scale, prop: 'y', target: () => st.fh[id] === 'in' ? 1 : 1.07 });
      anim.push({ obj: piv.rotation, prop: 'z', target: () => st.fh[id] === 'L' ? .5 : st.fh[id] === 'R' ? -.5 : 0 });
    } else { m.position.copy(P(x + w / 2, y + h / 2, .5)); root.add(m); }
  }
  // gauge needles (outflow VALVE position): a value 0 to 1 between angles a0 and a1, moved by the system each frame
  const needles = {};
  for (const [id, n] of Object.entries(s.needles || {})) {
    const sh = new THREE.Shape(); const r0 = n.r0 || 3; sh.moveTo(-n.w / 2, r0); sh.lineTo(n.w / 2, r0); sh.lineTo(n.w * .12, n.len); sh.lineTo(-n.w * .12, n.len); sh.closePath();
    const piv = new THREE.Group(); piv.position.copy(P(n.x, n.y, .7)); root.add(piv);
    piv.add(new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ color: 0xf4f4f0 })));
    st.needles[id] = st.needles[id] ?? n.start ?? .5;
    const angle = () => -((n.a0 + (n.a1 - n.a0) * st.needles[id]) * Math.PI / 180);
    piv.rotation.z = angle(); anim.push({ obj: piv.rotation, prop: 'z', target: angle }); needles[id] = n;
  }
  const sync = () => {
    for (const [id, o] of Object.entries(lights)) { const v = st.lights[id]; const on = !!v, dim = v === 'dim';
      o.dim.visible = !on || dim; o.dim.material.opacity = dim ? .3 : .8; o.lit.visible = on; o.lit.material.opacity = dim ? .28 : .55; }
    for (const [id, m] of Object.entries(handles)) m.visible = !!st.handles[id];
    for (const [id, m] of Object.entries(btnMesh)) m.material.opacity = btn[id] ? .32 : 0;
  };
  // system engine: valves with transit, latched faults, light rules
  const C = { ...conds }; const valve = {}; const vt = {}; const latch = {}; const TRANSIT = 1500;
  const compute = () => {
    if (!system) { sync(); dirty = true; return; }
    for (const [vid, V] of Object.entries(system.valves || {})) {
      const want = V.open(st, C) ? 'open' : 'closed';
      if (valve[vid] === undefined) { valve[vid] = want; continue; }
      const cur = valve[vid];
      if (cur === 'transit' || cur === 'disagree') { if (cur === 'disagree' && !(V.stuck && V.stuck(C))) { valve[vid] = 'transit'; vt[vid] = setTimeout(() => { valve[vid] = V.open(st, C) ? 'open' : 'closed'; compute(); }, TRANSIT); } continue; }
      if (cur !== want) {
        if (V.stuck && V.stuck(C)) { valve[vid] = 'disagree'; valve['_' + vid] = cur; continue; }
        valve[vid] = 'transit'; clearTimeout(vt[vid]); vt[vid] = setTimeout(() => { valve[vid] = V.open(st, C) ? 'open' : 'closed'; compute(); }, TRANSIT);
      }
    }
    for (const [lid, f] of Object.entries(system.latches || {})) if (f(C)) latch[lid] = true;
    const out = system.lights(st, C, valve, latch, btn);
    for (const [k, v] of Object.entries(out)) if (k[0] !== '_') st.lights[k] = v;
    if (out._handles) Object.assign(st.handles, out._handles);
    if (system.flows) { const fl = system.flows(st, C, valve, latch); for (const [fid, g] of Object.entries(flows)) g.visible = !!fl[fid] && !RM; }
    sync(); dirty = true;
  };
  const sysLight = id => system && id in system.lights(st, C, valve, latch, btn);
  compute();

  // sizing
  const size = () => { const w = el.clientWidth || 320; renderer.setSize(w, w * H / W, false); dirty = true; };
  const ro = new ResizeObserver(size); ro.observe(el); size();

  // interaction: tap parts; drag empty area to tilt; spring switches act while held
  const ray = new THREE.Raycaster(), v = new THREE.Vector2();
  const hitAt = e => { const r = renderer.domElement.getBoundingClientRect(); v.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(v, cam); const h = ray.intersectObjects(pick, false).find(i => i.object.visible || i.object.userData.kind === 'toggle'); return h; };
  const local = h => root.worldToLocal(h.point.clone());
  let drag = null, tilt = { x: 0, y: 0 }, tiltT = { x: 0, y: 0 };
  const cv = renderer.domElement; const handlers = []; const timers = new Set();
  const on = (k, f) => { handlers.push([k, f]); cv.addEventListener(k, f); };
  const later = (f, ms) => { const t = setTimeout(() => { timers.delete(t); if (alive) f(); }, ms); timers.add(t); return t; };
  on('pointerdown', e => {
    const h = hitAt(e); drag = { x: e.clientX, y: e.clientY, moved: false, h, t0: Date.now() };
    if (h && h.object.userData.kind === 'toggle') { const id = h.object.userData.id, t = s.toggles[id];
      if (t.spring) { const p = local(h); const tp = P(t.x, t.y); const side = t.h ? (p.x < tp.x ? 'left' : 'right') : (p.y > tp.y ? 'up' : 'down'); st.toggles[id] = side; click(1); drag.spring = id; onChange({ kind: 'toggle', id, pos: side, label: t.labels[side], held: true }); compute(); } }
    if (h && h.object.userData.kind === 'button') { const id = h.object.userData.id; btn[id] = true; drag.button = id; onChange({ kind: 'button', id, label: s.buttons[id].label, held: true }); compute(); }
  });
  on('pointermove', e => {
    if (!drag || drag.spring || drag.button) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 6) drag.moved = true;
    if (drag.moved && !drag.h) { tiltT.y = Math.max(-.32, Math.min(.32, dx / 300)); tiltT.x = Math.max(-.32, Math.min(.32, dy / 300)); dirty = true; }
  });
  const end = () => {
    if (!drag) return; const d = drag; drag = null;
    if (d.spring) { const id = d.spring, t = s.toggles[id]; later(() => { st.toggles[id] = t.spring; compute(); onChange({ kind: 'toggle', id, pos: t.spring, label: t.labels[t.spring], released: true }); }, Math.max(0, 700 - (Date.now() - d.t0))); return; }
    if (d.button) { const id = d.button; later(() => { btn[id] = false;
      if (system && system.resets && system.resets[id]) for (const lid of system.resets[id]) if (!system.latches[lid](C)) delete latch[lid];
      compute(); onChange({ kind: 'button', id, label: s.buttons[id].label, released: true }); }, Math.max(0, 300 - (Date.now() - d.t0))); return; }
    if (!d.h) { tiltT.x = tiltT.y = 0; dirty = true; return; }
    if (d.moved) return;
    const { kind, id } = d.h.object.userData;
    if (kind === 'toggle') { const t = s.toggles[id]; const order = t.h ? ['left', 'mid', 'right'] : ['up', 'mid', 'down']; const p = order.filter(o => t.pos.includes(o));
      // tap above (or left of) the nut to move the switch that way, below (or right) to move it the other way
      const lp = local(d.h), np = P(t.x, t.y); const dd = t.h ? lp.x - np.x : np.y - lp.y; const i = p.indexOf(st.toggles[id]);
      const nx = Math.abs(dd) < 6 ? p[(i + 1) % p.length] : p[Math.max(0, Math.min(p.length - 1, i + (dd < 0 ? -1 : 1)))];
      if (nx === st.toggles[id]) return; st.toggles[id] = nx; click(1); onChange({ kind, id, pos: nx, label: t.labels[nx] }); compute(); }
    else if (kind === 'knob') { const k = s.knobs[id], p = Object.keys(k.angles).sort((a, b) => k.angles[a] - k.angles[b]); const i = p.indexOf(st.knobs[id]);
      // tap the left side to turn it anticlockwise, the right side to turn it clockwise, the centre to step on
      const dx = local(d.h).x - P(k.x, k.y).x; const nx = Math.abs(dx) < k.r * .2 ? p[(i + 1) % p.length] : p[Math.max(0, Math.min(p.length - 1, i + (dx < 0 ? -1 : 1)))];
      if (nx === st.knobs[id]) return; st.knobs[id] = nx; click(.7); onChange({ kind, id, pos: nx, label: nx }); compute(); }
    else if (kind === 'handle') { const [hx, , hw] = s.handles[id]; const cur = st.fh[id];
      if (cur === 'in') {
        const free = st.handles[id] || (system?.unlocked && system.unlocked(id, st, C, st.lights));
        if (!free) { onChange({ kind, id, locked: true }); return; }
        st.fh[id] = 'up'; click(.6); onChange({ kind, id, pos: 'up' }); compute();
      } else if (cur === 'up') {
        const dx = local(d.h).x - P(hx + hw / 2, 0).x;
        if (Math.abs(dx) < hw * .22) { st.fh[id] = 'in'; click(.6); onChange({ kind, id, pos: 'in' }); compute(); return; }
        const side = dx < 0 ? 'L' : 'R'; st.fh[id] = side; click(.9); onChange({ kind, id, pos: side }); compute();
        const keys = system?.discharge ? system.discharge(id, side) : [];
        // the BOTTLE DISCHARGED light comes on a few seconds after the switch is turned (FCOM 8.20); 2 s here is not an aircraft figure
        if (keys.length) later(() => { for (const k of keys) C[k] = true; compute(); onChange({ kind, id, discharged: side }); }, 2000);
      } else { st.fh[id] = 'up'; click(.6); onChange({ kind, id, pos: 'up' }); compute(); }
    }
    else if (kind === 'light') { if (sysLight(id)) { onChange({ kind, id, on: st.lights[id], system: true }); return; } st.lights[id] = !st.lights[id]; sync(); onChange({ kind, id, on: st.lights[id] }); }
    dirty = true;
  };
  on('pointerup', end); on('pointercancel', end); on('pointerleave', () => { if (drag && !drag.spring && !drag.h) end(); });

  let alive = true;
  const loop = () => {
    if (!alive) return; requestAnimationFrame(loop);
    let moving = false; const f = RM ? 1 : .28;
    for (const a of anim) { const tg = a.target(), c = a.obj[a.prop]; if (Math.abs(tg - c) > .001) { a.obj[a.prop] = c + (tg - c) * f; moving = true; } else a.obj[a.prop] = tg; }
    for (const k of ['x', 'y']) { const c = tilt[k], tg = tiltT[k]; if (Math.abs(tg - c) > .0005) { tilt[k] = c + (tg - c) * .2; moving = true; } else tilt[k] = tg; }
    root.rotation.set(tilt.x, tilt.y, 0);
    const tnow = performance.now(), dt = Math.min(.1, (tnow - (loop.t || tnow)) / 1000); loop.t = tnow;
    if (system?.needles) for (const id of Object.keys(needles)) { const f = system.needles[id]; if (!f) continue; const nv = Math.max(0, Math.min(1, f(st, C, st.needles[id], dt))); if (nv !== st.needles[id]) { st.needles[id] = nv; moving = true; } }
    const now = performance.now();
    if (!RM) for (const t of flowMats) t.offset.x = -(now / 1000) * 1.6 % 1;
    if (Object.values(flows).some(g => g.visible)) moving = true;
    if (ring.visible) { ring.material.opacity = .55 + .4 * Math.abs(Math.sin(now / 380)); moving = true; }
    const cz = dist * (1 - camT.z), cf = RM ? 1 : .09;
    for (const [k, v] of [['x', camT.x], ['y', camT.y], ['z', cz]]) { const c = cam.position[k]; if (Math.abs(v - c) > .3) { cam.position[k] = c + (v - c) * cf; moving = true; } else cam.position[k] = v; }
    if (moving || dirty) { renderer.render(scene, cam); dirty = false; }
  };
  loop();
  return {
    state: st,
    set(next) { for (const g of ['lights', 'toggles', 'knobs', 'handles', 'fh', 'needles']) Object.assign(st[g], next[g] || {}); compute(); },
    setConds(next) { Object.assign(C, next); compute(); },
    mark(id) { const a = id && partAt(id); if (!a) { ring.visible = false; dirty = true; return; } ring.position.copy(P(a[0], a[1], .8)); ring.scale.set(a[2], a[2], 1); ring.visible = true; dirty = true; },
    focus(id, zoom = .45) { const a = id && partAt(id); if (!a) { camT.x = camT.y = camT.z = 0; dirty = true; return; } const v = P(a[0], a[1]); camT.x = v.x; camT.y = v.y; camT.z = zoom; dirty = true; },
    lightsNow() { return { ...st.lights }; },
    condsNow() { return { ...C }; },
    destroy() { alive = false; ro.disconnect(); for (const t of timers) clearTimeout(t); for (const t of Object.values(vt)) clearTimeout(t); for (const [k, f] of handlers) cv.removeEventListener(k, f); if (cv.parentNode === el) el.removeChild(cv); scene.environment = null; giveBack(renderer, scene); }
  };
}
