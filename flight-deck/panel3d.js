// 3D panels: poster artwork as the panel face, switches and knobs as real 3D parts that move and cast shadows.
import * as THREE from './vendor/three/three.module.min.js';
import { RoomEnvironment } from './vendor/three/RoomEnvironment.js';

const GLOW = { amber: 0xffb43a, blue: 0x5c9cff, green: 0x63f06f, red: 0xff4a3a };
const TILT = 50 * Math.PI / 180; // bat angle from the panel normal

function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 6, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.55, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t;
}

export function mountPanel3D(el, spec, name, { base = 'assets/panels/', state = {}, onChange = () => {}, system = null, conds = {} } = {}) {
  const s = spec[name], W = s.w, H = s.h; let dirty = true;
  const st = { lights: { ...(state.lights || {}) }, toggles: {}, knobs: {}, handles: { ...(state.handles || {}) } };
  for (const [id, t] of Object.entries(s.toggles || {})) st.toggles[id] = (state.toggles || {})[id] || t.start || t.base;
  for (const [id, k] of Object.entries(s.knobs || {})) st.knobs[id] = (state.knobs || {})[id] || k.base;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
  el.appendChild(renderer.domElement); renderer.domElement.style.cssText = 'width:100%;height:auto;display:block;touch-action:pan-y;border-radius:6px';
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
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
  const handles = {};
  for (const [id, [x, y, w, h]] of Object.entries(s.handles || {})) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w + 30, h + 30), new THREE.MeshBasicMaterial({ map: gt, color: 0xff5a3a, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.copy(P(x + w / 2, y + h / 2, .5)); root.add(m); handles[id] = m;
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
  const cv = renderer.domElement;
  cv.addEventListener('pointerdown', e => {
    const h = hitAt(e); drag = { x: e.clientX, y: e.clientY, moved: false, h, t0: Date.now() };
    if (h && h.object.userData.kind === 'toggle') { const id = h.object.userData.id, t = s.toggles[id];
      if (t.spring) { const p = local(h); const tp = P(t.x, t.y); const side = t.h ? (p.x < tp.x ? 'left' : 'right') : (p.y > tp.y ? 'up' : 'down'); st.toggles[id] = side; drag.spring = id; onChange({ kind: 'toggle', id, pos: side, label: t.labels[side], held: true }); compute(); } }
    if (h && h.object.userData.kind === 'button') { const id = h.object.userData.id; btn[id] = true; drag.button = id; onChange({ kind: 'button', id, label: s.buttons[id].label, held: true }); compute(); }
  });
  cv.addEventListener('pointermove', e => {
    if (!drag || drag.spring || drag.button) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 6) drag.moved = true;
    if (drag.moved && !drag.h) { tiltT.y = Math.max(-.32, Math.min(.32, dx / 300)); tiltT.x = Math.max(-.32, Math.min(.32, dy / 300)); dirty = true; }
  });
  const end = () => {
    if (!drag) return; const d = drag; drag = null;
    if (d.spring) { const id = d.spring, t = s.toggles[id]; setTimeout(() => { st.toggles[id] = t.spring; compute(); onChange({ kind: 'toggle', id, pos: t.spring, label: t.labels[t.spring], released: true }); }, Math.max(0, 700 - (Date.now() - d.t0))); return; }
    if (d.button) { const id = d.button; setTimeout(() => { btn[id] = false;
      if (system && system.resets && system.resets[id]) for (const lid of system.resets[id]) if (!system.latches[lid](C)) delete latch[lid];
      compute(); onChange({ kind: 'button', id, label: s.buttons[id].label, released: true }); }, Math.max(0, 300 - (Date.now() - d.t0))); return; }
    if (!d.h) { tiltT.x = tiltT.y = 0; dirty = true; return; }
    if (d.moved) return;
    const { kind, id } = d.h.object.userData;
    if (kind === 'toggle') { const t = s.toggles[id]; const order = t.h ? ['left', 'mid', 'right'] : ['up', 'mid', 'down']; const p = order.filter(o => t.pos.includes(o));
      // tap above (or left of) the nut to move the switch that way, below (or right) to move it the other way
      const lp = local(d.h), np = P(t.x, t.y); const dd = t.h ? lp.x - np.x : np.y - lp.y; const i = p.indexOf(st.toggles[id]);
      const nx = Math.abs(dd) < 6 ? p[(i + 1) % p.length] : p[Math.max(0, Math.min(p.length - 1, i + (dd < 0 ? -1 : 1)))];
      if (nx === st.toggles[id]) return; st.toggles[id] = nx; onChange({ kind, id, pos: nx, label: t.labels[nx] }); compute(); }
    else if (kind === 'knob') { const k = s.knobs[id], p = Object.keys(k.angles).sort((a, b) => k.angles[a] - k.angles[b]); const i = p.indexOf(st.knobs[id]);
      // tap the left side to turn it anticlockwise, the right side to turn it clockwise, the centre to step on
      const dx = local(d.h).x - P(k.x, k.y).x; const nx = Math.abs(dx) < k.r * .2 ? p[(i + 1) % p.length] : p[Math.max(0, Math.min(p.length - 1, i + (dx < 0 ? -1 : 1)))];
      if (nx === st.knobs[id]) return; st.knobs[id] = nx; onChange({ kind, id, pos: nx, label: nx }); compute(); }
    else if (kind === 'light') { if (sysLight(id)) { onChange({ kind, id, on: st.lights[id], system: true }); return; } st.lights[id] = !st.lights[id]; sync(); onChange({ kind, id, on: st.lights[id] }); }
    dirty = true;
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end); cv.addEventListener('pointerleave', () => { if (drag && !drag.spring && !drag.h) end(); });

  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let alive = true;
  const loop = () => {
    if (!alive) return; requestAnimationFrame(loop);
    let moving = false; const f = RM ? 1 : .28;
    for (const a of anim) { const tg = a.target(), c = a.obj[a.prop]; if (Math.abs(tg - c) > .001) { a.obj[a.prop] = c + (tg - c) * f; moving = true; } else a.obj[a.prop] = tg; }
    for (const k of ['x', 'y']) { const c = tilt[k], tg = tiltT[k]; if (Math.abs(tg - c) > .0005) { tilt[k] = c + (tg - c) * .2; moving = true; } else tilt[k] = tg; }
    root.rotation.set(tilt.x, tilt.y, 0);
    if (moving || dirty) { renderer.render(scene, cam); dirty = false; }
  };
  loop();
  return {
    state: st,
    set(next) { for (const g of ['lights', 'toggles', 'knobs', 'handles']) Object.assign(st[g], next[g] || {}); compute(); },
    setConds(next) { Object.assign(C, next); compute(); },
    lightsNow() { return { ...st.lights }; },
    destroy() { alive = false; ro.disconnect(); renderer.dispose(); el.removeChild(cv); }
  };
}
