// Interactive 3D B737 Fuel System Simulator & Cutaway (NG & MAX).
// P5 overhead panel + Sculta B-rep CAD swept integral wing box, center tank,
// centrifugal AC boost pumps, rotating impellers, motorized shutoff/crossfeed valves,
// check valves, venturi scavenge jet pump, and bypass-engine nacelles — driven live
// by systems.js (SYSTEMS.fuel) + sound.js per FCOM 12.20.1–12.20.5.
import * as THREE from './vendor/three/three.module.min.js';
import { RoomEnvironment } from './vendor/three/RoomEnvironment.js';
import { GLTFLoader } from './vendor/three/GLTFLoader.js';
import { SYSTEMS } from './systems.js';
import { snd } from './sound.js';

const CAPS = {
  max: { m1: 3869, ctr: 12990, m2: 3869, total: 20728 },
  ng:  { m1: 3915, ctr: 13066, m2: 3915, total: 20896 }
};

export const FUEL_BEATS = [
  {
    id: 'F1', label: 'F1 · Priority',
    title: 'Center Tank Feeds Both Engines First',
    note: 'Center boost pumps produce higher pressure than main tank pumps, so Center fuel drains first while all 6 pumps are ON.',
    preset: 'both',
    setup: { variant: 'max', tanks: { m1: 1, ctr: 0.72, m2: 1 }, toggles: { ctrL: 'down', ctrR: 'down', m1a: 'down', m1f: 'down', m2f: 'down', m2a: 'down' }, knobs: { xfeed: 'CLOSED' }, conds: { lever1: 'IDLE', lever2: 'IDLE', fire1: 'in', fire2: 'in', ctrfuel: 'yes', pumpfail: 'none', filter1: false, filter2: false, xstick: false }, altFt: 28000, tempC: -18, rate: 25 }
  },
  {
    id: 'F2', label: 'F2 · Low Press',
    title: 'Main vs Center LOW PRESSURE Logic',
    note: '1 AFT pump is OFF: its amber LOW PRESSURE light turns ON even when unfailed. Turn a Center pump OFF with fuel present and its light stays dark.',
    preset: 'panel',
    setup: { variant: 'max', tanks: { m1: 0.9, ctr: 0.55, m2: 0.9 }, toggles: { ctrL: 'up', ctrR: 'down', m1a: 'up', m1f: 'down', m2f: 'down', m2a: 'down' }, knobs: { xfeed: 'CLOSED' }, conds: { lever1: 'IDLE', lever2: 'IDLE', fire1: 'in', fire2: 'in', ctrfuel: 'yes', pumpfail: 'none', filter1: false, filter2: false, xstick: false }, altFt: 32000, tempC: -22, rate: 0 }
  },
  {
    id: 'F3', label: 'F3 · Suction',
    title: 'Suction Feed & Climb Air Bubbles',
    note: 'Main 1 boost pumps are OFF. Engine 1 suction-feeds directly from Main 1 through the bypass check valve; dissolved air released at altitude can restrict flow.',
    preset: 'tanks',
    setup: { variant: 'max', tanks: { m1: 0.78, ctr: 0, m2: 0.78 }, toggles: { ctrL: 'up', ctrR: 'up', m1a: 'up', m1f: 'up', m2f: 'down', m2a: 'down' }, knobs: { xfeed: 'CLOSED' }, conds: { lever1: 'IDLE', lever2: 'IDLE', fire1: 'in', fire2: 'in', ctrfuel: 'no', pumpfail: 'none', filter1: false, filter2: false, xstick: false }, altFt: 39000, tempC: -32, rate: 10 }
  },
  {
    id: 'F4', label: 'F4 · Crossfeed',
    title: 'Crossfeed & ENG / SPAR Shutoff Valves',
    note: 'Crossfeed OPEN joins the left and right manifolds so Main 2 can feed both engines. Pull Fire Switch 1 to watch ENG 1 & SPAR 1 valves close.',
    preset: 'valves',
    setup: { variant: 'max', tanks: { m1: 0.55, ctr: 0, m2: 0.95 }, toggles: { ctrL: 'up', ctrR: 'up', m1a: 'up', m1f: 'up', m2f: 'down', m2a: 'down' }, knobs: { xfeed: 'OPEN' }, conds: { lever1: 'IDLE', lever2: 'IDLE', fire1: 'in', fire2: 'in', ctrfuel: 'no', pumpfail: 'none', filter1: false, filter2: false, xstick: false }, altFt: 35000, tempC: -24, rate: 25 }
  },
  {
    id: 'F5', label: 'F5 · Scavenge',
    title: 'Scavenge Jet Pump & Main 1 Temp Sensor',
    note: 'With Main 1 FWD pump ON, the center tank scavenge jet pump begins transferring remaining center fuel to Main 1 when Main 1 is about one-half, continuing for the rest of the flight. Fuel temp is sensed in Main 1.',
    preset: 'tanks',
    setup: { variant: 'max', tanks: { m1: 0.48, ctr: 0.14, m2: 0.56 }, toggles: { ctrL: 'up', ctrR: 'up', m1a: 'down', m1f: 'down', m2f: 'down', m2a: 'down' }, knobs: { xfeed: 'CLOSED' }, conds: { lever1: 'IDLE', lever2: 'IDLE', fire1: 'in', fire2: 'in', ctrfuel: 'yes', pumpfail: 'none', filter1: false, filter2: false, xstick: false }, altFt: 37000, tempC: -36, rate: 8 }
  },
  {
    id: 'F6', label: 'F6 · Limits',
    title: 'Tank Capacities & 453 kg Imbalance',
    note: 'Random imbalance limit: 453 kg max between Main 1 & Main 2. Center > 453 kg requires main tanks full. Toggle MAX ↔ NG to compare capacities (20,728 vs 20,896 kg).',
    preset: 'tanks',
    setup: { variant: 'ng', tanks: { m1: 0.72, ctr: 0, m2: 0.90 }, toggles: { ctrL: 'up', ctrR: 'up', m1a: 'down', m1f: 'down', m2f: 'down', m2a: 'down' }, knobs: { xfeed: 'CLOSED' }, conds: { lever1: 'IDLE', lever2: 'IDLE', fire1: 'in', fire2: 'in', ctrfuel: 'no', pumpfail: 'none', filter1: false, filter2: false, xstick: false }, altFt: 30000, tempC: -14, rate: 0 }
  },
  {
    id: 'F7', label: 'F7 · Reserves',
    title: 'Balance Imbalance Before Reserve',
    note: 'Open Crossfeed and shut off the lighter tank pumps to feed both engines from Main 2 until balanced, then close Crossfeed to avoid drifting back.',
    preset: 'both',
    setup: { variant: 'max', tanks: { m1: 0.24, ctr: 0, m2: 0.48 }, toggles: { ctrL: 'up', ctrR: 'up', m1a: 'up', m1f: 'up', m2f: 'down', m2a: 'down' }, knobs: { xfeed: 'OPEN' }, conds: { lever1: 'IDLE', lever2: 'IDLE', fire1: 'in', fire2: 'in', ctrfuel: 'no', pumpfail: 'none', filter1: false, filter2: false, xstick: false }, altFt: 22000, tempC: -8, rate: 30 }
  },
  {
    id: 'F8', label: 'F8 · MEL 28-22',
    title: 'MEL 28-22-01 · Main Aft Pump Inop (MAX)',
    note: 'No. 1 AFT pump failed. Switch it OFF (other pump supplies pressure). Aft pump inop: 3,402 kg takeoff, 1,134 kg landing each main tank; no ETOPS > 120 min.',
    preset: 'both',
    setup: { variant: 'max', tanks: { m1: 0.89, ctr: 0.20, m2: 0.89 }, toggles: { ctrL: 'down', ctrR: 'down', m1a: 'down', m1f: 'down', m2f: 'down', m2a: 'down' }, knobs: { xfeed: 'CLOSED' }, conds: { lever1: 'IDLE', lever2: 'IDLE', fire1: 'in', fire2: 'in', ctrfuel: 'yes', pumpfail: 'm1a', filter1: false, filter2: false, xstick: false }, altFt: 10000, tempC: 4, rate: 0 }
  }
];

function makeMicroMaps() {
  const cR = document.createElement('canvas'); cR.width = cR.height = 256;
  const g = cR.getContext('2d');
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 256, 256);
  let seed = 42;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rng() > 0.5 ? 'rgba(235,235,235,0.12)' : 'rgba(60,60,60,0.12)';
    g.fillRect(rng() * 256, rng() * 256, 20 + rng() * 90, 1);
  }
  const t = new THREE.CanvasTexture(cR);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function makePanelPlateTex() {
  const c = document.createElement('canvas'); c.width = 768; c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#62686E'; g.fillRect(0, 0, 768, 1024);
  // Subtle brushed texture
  g.fillStyle = 'rgba(255,255,255,0.025)';
  for (let y = 0; y < 1024; y += 3) g.fillRect(0, y, 768, 1);
  // Recessed white border around main tank pumps section
  g.strokeStyle = '#E5E7EB'; g.lineWidth = 4;
  g.strokeRect(48, 560, 672, 396);
  // Section dividers & title
  g.fillStyle = '#1E2226'; g.fillRect(0, 0, 768, 52);
  g.fillStyle = '#F0ECE4'; g.font = '700 28px ui-monospace, Menlo, monospace';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('FUEL · P5 FORWARD OVERHEAD', 384, 27);

  // Fuel temp arc label
  g.fillStyle = '#F0ECE4'; g.font = '700 20px ui-monospace, Menlo, monospace';
  g.fillText('FUEL TEMP', 384, 106);

  // Crossfeed label
  g.fillStyle = '#F0ECE4'; g.font = '700 24px ui-monospace, Menlo, monospace';
  g.fillText('CROSSFEED', 384, 342);
  g.font = '700 18px ui-monospace, Menlo, monospace';
  g.fillStyle = '#D5D8DC';
  g.fillText('CLOSED', 248, 434);
  g.fillText('OPEN', 520, 434);

  // White manifold schematic painted on panel
  g.strokeStyle = '#F3F4F6'; g.lineWidth = 10; g.lineCap = 'round';
  g.beginPath();
  g.moveTo(190, 910); g.lineTo(190, 390); // Left manifold
  g.moveTo(578, 910); g.lineTo(578, 390); // Right manifold
  g.moveTo(190, 434); g.lineTo(578, 434); // Crossfeed bridge
  g.stroke();

  // Center tank labels
  g.fillStyle = '#111417'; g.fillRect(210, 540, 348, 34);
  g.fillStyle = '#F0ECE4'; g.font = '700 21px ui-monospace, Menlo, monospace';
  g.fillText('CENTER · HIGH PRESS', 384, 558);

  // Pump labels
  const lbl = (txt, x, y) => { g.fillStyle = '#F0ECE4'; g.font = '700 20px ui-monospace, Menlo, monospace'; g.fillText(txt, x, y); };
  lbl('L', 250, 706); lbl('R', 518, 706);
  lbl('OFF', 384, 628); lbl('ON', 384, 706);
  lbl('1 AFT', 132, 932); lbl('1 FWD', 286, 932);
  lbl('2 FWD', 482, 932); lbl('2 AFT', 636, 932);
  lbl('MAIN 1', 210, 984); lbl('MAIN 2', 558, 984);
  lbl('OFF', 384, 804); lbl('ON', 384, 898);

  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeTempDialTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#111316'; g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#E5E7EB'; g.lineWidth = 4;
  g.beginPath(); g.arc(128, 128, 118, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i <= 10; i++) {
    const deg = -140 + i * 28;
    const rad = (deg - 90) * Math.PI / 180;
    const r0 = i % 2 === 0 ? 84 : 96;
    g.strokeStyle = i <= 2 ? '#60A5FA' : (i >= 9 ? '#F87171' : '#F3F4F6');
    g.lineWidth = i % 2 === 0 ? 5 : 3;
    g.beginPath();
    g.moveTo(128 + Math.cos(rad) * r0, 128 + Math.sin(rad) * r0);
    g.lineTo(128 + Math.cos(rad) * 110, 128 + Math.sin(rad) * 110);
    g.stroke();
  }
  g.fillStyle = '#E5E7EB'; g.font = '700 26px ui-monospace, Menlo, monospace';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('°C', 128, 72);
  g.font = '700 18px ui-monospace, Menlo, monospace';
  g.fillStyle = '#9CA3AF';
  g.fillText('MAIN 1', 128, 174);
  g.fillText('-50', 60, 198); g.fillText('+50', 196, 198); g.fillText('0', 128, 36);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeKorryTex(text, colorHex, litMode) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = litMode ? colorHex : '#1C1F23';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = litMode ? '#FFFFFF' : '#3A4046'; g.lineWidth = 8;
  g.strokeRect(4, 4, 248, 120);
  g.fillStyle = litMode ? '#090A0B' : '#6A7178';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const lines = text.split('\n');
  g.font = lines.length > 1 ? '800 34px ui-monospace, Menlo, monospace' : '800 40px ui-monospace, Menlo, monospace';
  lines.forEach((ln, i) => g.fillText(ln, 128, 64 + (i - (lines.length - 1) / 2) * 38));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeTankLabelCanvas() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return { c, g: c.getContext('2d'), tex };
}

export function mountFuel3D(container, opts = {}) {
  const { initialBeat = null, initialVariant = 'max', manual = false, onUpdate = () => {} } = opts;

  const sys = SYSTEMS.fuel;
  const sim = {
    variant: initialVariant === 'ng' ? 'ng' : 'max',
    toggles: { ctrL: 'down', ctrR: 'down', m1a: 'down', m1f: 'down', m2f: 'down', m2a: 'down' },
    knobs: { xfeed: 'CLOSED' },
    conds: { lever1: 'IDLE', lever2: 'IDLE', fire1: 'in', fire2: 'in', ctrfuel: 'yes', pumpfail: 'none', filter1: false, filter2: false, xstick: false },
    tanks: { m1: 1.0, ctr: 0.72, m2: 1.0 },
    altFt: 28000,
    tempC: -18,
    rate: 15, // drain speed multiplier
    valves: { eng1: 'open', spar1: 'open', eng2: 'open', spar2: 'open', xfeed: 'closed' },
    valveProg: { eng1: 1, spar1: 1, eng2: 1, spar2: 1, xfeed: 0 }, // 1=open, 0=closed
    scavLatched: false,
    activeBeat: null
  };

  function applyBeat(beatId) {
    const b = FUEL_BEATS.find(x => x.id === beatId);
    if (!b) return null;
    const s = b.setup;
    sim.variant = s.variant;
    sim.toggles = { ...s.toggles };
    sim.knobs = { ...s.knobs };
    sim.conds = { ...s.conds };
    sim.tanks = { ...s.tanks };
    sim.altFt = s.altFt;
    sim.tempC = s.tempC;
    sim.rate = s.rate;
    sim.scavLatched = s.tanks.m1 <= 0.50 && s.toggles.m1f === 'down' && s.conds.pumpfail !== 'm1f' && s.tanks.ctr > 0.004;
    sim.activeBeat = beatId;
    // Sync immediate valve target so beat feels crisp
    for (const k of ['eng1', 'spar1', 'eng2', 'spar2', 'xfeed']) {
      const want = sys.valves[k].open(sim, sim.conds);
      sim.valveProg[k] = want ? 1 : 0;
      sim.valves[k] = want ? 'open' : 'closed';
    }
    if (ctrlRef) ctrlRef.setPreset(b.preset);
    onUpdate(snapshot());
    return b;
  }

  function snapshot() {
    const cap = CAPS[sim.variant];
    const kg = {
      m1: Math.round(sim.tanks.m1 * cap.m1),
      ctr: Math.round(sim.tanks.ctr * cap.ctr),
      m2: Math.round(sim.tanks.m2 * cap.m2)
    };
    const lights = sys.lights(sim, sim.conds, sim.valves);
    const imbal = Math.abs(kg.m1 - kg.m2);
    return {
      variant: sim.variant,
      toggles: { ...sim.toggles },
      knobs: { ...sim.knobs },
      conds: { ...sim.conds },
      tanks: { ...sim.tanks },
      kg,
      cap,
      imbal,
      imbalWarn: imbal > 453,
      altFt: sim.altFt,
      tempC: sim.tempC,
      rate: sim.rate,
      valves: { ...sim.valves },
      lights,
      activeBeat: sim.activeBeat
    };
  }

  // Non-WebGL crisp interactive fallback (all switches, valves & tanks stay fully functional!)
  let renderer;
  container.innerHTML = '';
  const canvas = document.createElement('canvas');
  canvas.className = 'c3d-canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Interactive 3D Boeing 737 Fuel System Simulator');
  container.appendChild(canvas);

  let hasWebGL = true;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    hasWebGL = false;
  }

  let ctrlRef = null;
  if (!hasWebGL) {
    container.innerHTML = '<div class="c3d-fb"><div class="c3d-fb-note">WebGL unavailable in this viewer · Interactive Fuel controls below stay 100% live via systems.js</div><div id="f3-fb-readout" style="margin-top:12px;display:grid;grid-template-columns:repeat(3,1fr);gap:8px"></div></div>';
    const ro = container.querySelector('#f3-fb-readout');
    const paintFb = () => {
      const sn = snapshot();
      ro.innerHTML = [['MAIN 1', sn.kg.m1, sn.cap.m1, sn.tanks.m1], ['CENTER', sn.kg.ctr, sn.cap.ctr, sn.tanks.ctr], ['MAIN 2', sn.kg.m2, sn.cap.m2, sn.tanks.m2]].map(([lbl, v, mx, p]) =>
        `<div style="border:1px solid var(--line);border-radius:4px;padding:10px;background:#141618"><div class="mono" style="font-size:11px;color:#9CA3AF">${lbl}</div><div class="mono" style="font-size:18px;font-weight:700;color:#F59E0B">${v.toLocaleString()} kg</div><div style="height:8px;background:#22262B;border-radius:2px;margin-top:6px;overflow:hidden"><div style="height:100%;width:${Math.round(p * 100)}%;background:#F59E0B"></div></div><div class="mono" style="font-size:10px;color:#6B7280;margin-top:3px">${Math.round(p * 100)}% of ${mx.toLocaleString()}</div></div>`).join('');
    };
    const timer = setInterval(() => {
      stepPhysics(0.05);
      paintFb();
      onUpdate(snapshot());
    }, 100);
    if (initialBeat) applyBeat(initialBeat);
    paintFb();
    return {
      webgl: false,
      applyBeat,
      setPreset() {},
      togglePan() { return 'both'; },
      setAutoPan() { return false; },
      getPreset() { return 'both'; },
      getAutoPan() { return false; },
      togglePump(id) { sim.toggles[id] = sim.toggles[id] === 'down' ? 'up' : 'down'; snd('toggle'); paintFb(); onUpdate(snapshot()); },
      toggleCrossfeed() { sim.knobs.xfeed = sim.knobs.xfeed === 'OPEN' ? 'CLOSED' : 'OPEN'; snd('knob'); paintFb(); onUpdate(snapshot()); },
      setCond(k, v) { sim.conds[k] = v; snd(k.startsWith('fire') ? 'guard' : 'button'); paintFb(); onUpdate(snapshot()); },
      setVariant(v) { sim.variant = v === 'ng' ? 'ng' : 'max'; paintFb(); onUpdate(snapshot()); },
      setRate(r) { sim.rate = +r; onUpdate(snapshot()); },
      setAlt(a) { sim.altFt = +a; onUpdate(snapshot()); },
      setTemp(t) { sim.tempC = +t; onUpdate(snapshot()); },
      refuel() { sim.tanks = { m1: 1, ctr: 0.72, m2: 1 }; sim.conds.ctrfuel = 'yes'; paintFb(); onUpdate(snapshot()); },
      snapshot,
      dispose() { clearInterval(timer); container.innerHTML = ''; }
    };
  }

  // ---------- Full Real-Time Three.js 3D Simulator ----------
  const isMobile = Math.min(window.innerWidth || 800, window.innerHeight || 600) < 640;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0B0D10');
  scene.fog = new THREE.Fog('#0B0D10', 65, 130);
  let envTex = null;
  try {
    const pm = new THREE.PMREMGenerator(renderer);
    envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.85;
    pm.dispose();
  } catch {}

  const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.2, 160);
  const key = new THREE.DirectionalLight(0xFFF5E6, 2.35);
  key.position.set(5, 11, 8);
  key.castShadow = true;
  const shSz = isMobile ? 1024 : 2048;
  key.shadow.mapSize.set(shSz, shSz);
  Object.assign(key.shadow.camera, { near: 1, far: 30, left: -10, right: 10, top: 8, bottom: -6 });
  key.shadow.bias = -0.0004;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xA8C8EE, 1.05);
  rim.position.set(-7, 6, -6);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xE8EEF5, 0.45);
  fill.position.set(2, -1, 8);
  scene.add(fill);
  scene.add(new THREE.HemisphereLight(0x9FB0C4, 0x1A1E24, 0.55));

  const roughMap = makeMicroMaps();
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(52, 42),
    new THREE.MeshStandardMaterial({ color: 0x121519, roughnessMap: roughMap, roughness: 0.78, metalness: 0.14 })
  );
  floor.rotation.x = -Math.PI / 2; floor.position.y = -2.75; floor.receiveShadow = true;
  scene.add(floor);

  const matMetal = new THREE.MeshStandardMaterial({ color: 0x3A414A, roughnessMap: roughMap, metalness: 0.72, roughness: 0.36 });
  const matStainless = new THREE.MeshStandardMaterial({ color: 0xB8C2CC, roughnessMap: roughMap, metalness: 0.88, roughness: 0.26 });
  const matBypassPipe = new THREE.MeshStandardMaterial({ color: 0x7A8794, roughnessMap: roughMap, metalness: 0.82, roughness: 0.32 });
  const matChrome = new THREE.MeshStandardMaterial({ color: 0xDDE2E8, metalness: 0.92, roughness: 0.18 });
  const matFuel = new THREE.MeshPhysicalMaterial({ color: 0xC8963E, emissive: 0x5C3A0A, emissiveIntensity: 0.12, transparent: true, opacity: 0.52, roughness: 0.12, metalness: 0.04, clearcoat: 0.92, clearcoatRoughness: 0.10, depthWrite: false });
  const matFireRed = new THREE.MeshPhysicalMaterial({ color: 0xB91C1C, emissive: 0xEF4444, emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.1 });

  const pickables = []; // clickable 3D parts

  // ---------- 1. LEFT: Functional 3D Overhead Fuel Panel (P5) ----------
  const pGroup = new THREE.Group();
  pGroup.position.set(-3.35, 0.48, 0.25);
  pGroup.rotation.y = 0.22;
  pGroup.rotation.x = -0.04;
  scene.add(pGroup);

  const pw = 3.0, ph = 4.0;
  const pBody = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.18, ph + 0.18, 0.32), matMetal);
  pBody.castShadow = true; pBody.receiveShadow = true; pGroup.add(pBody);

  const pFace = new THREE.Mesh(
    new THREE.PlaneGeometry(pw, ph),
    new THREE.MeshStandardMaterial({ map: makePanelPlateTex(), roughnessMap: roughMap, roughness: 0.52, metalness: 0.25 })
  );
  pFace.position.z = 0.165; pFace.receiveShadow = true; pGroup.add(pFace);

  // Instanced corner screws
  const screwGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.03, 8); screwGeo.rotateX(Math.PI / 2);
  const screws = new THREE.InstancedMesh(screwGeo, matChrome, 6);
  const dum = new THREE.Object3D();
  [[-1.36, 1.86], [1.36, 1.86], [-1.36, -1.86], [1.36, -1.86], [-1.36, 0], [1.36, 0]].forEach(([x, y], i) => {
    dum.position.set(x, y, 0.18); dum.rotation.set(0, 0, i * 0.4); dum.updateMatrix(); screws.setMatrixAt(i, dum.matrix);
  });
  pGroup.add(screws);

  const uvToP = (px, py) => [(px / 768 - 0.5) * pw, (0.5 - py / 1024) * ph];

  // Physical 3D Fuel Temperature Dial Gauge + Moving Needle
  const [tx, ty] = uvToP(384, 210);
  const dialGrp = new THREE.Group(); dialGrp.position.set(tx, ty, 0.19); pGroup.add(dialGrp);
  dialGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.09, 28).rotateX(Math.PI / 2), matMetal));
  const dialFace = new THREE.Mesh(new THREE.CircleGeometry(0.28, 28), new THREE.MeshBasicMaterial({ map: makeTempDialTex() }));
  dialFace.position.z = 0.048; dialGrp.add(dialFace);
  const tempNeedle = new THREE.Group(); tempNeedle.position.z = 0.056;
  const nBlade = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.22, 0.01), new THREE.MeshBasicMaterial({ color: 0xEF4444 }));
  nBlade.position.y = 0.08; tempNeedle.add(nBlade);
  dialGrp.add(tempNeedle);

  // Physical 3D CROSSFEED Rotary Knob
  const [kx, ky] = uvToP(384, 434);
  const xfeedPivot = new THREE.Group(); xfeedPivot.position.set(kx, ky, 0.18); pGroup.add(xfeedPivot);
  const xKnobBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.10, 24).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x262B31, roughness: 0.4, metalness: 0.35 }));
  xKnobBase.castShadow = true; xfeedPivot.add(xKnobBase);
  const xKnobBar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.46, 0.16), new THREE.MeshPhysicalMaterial({ color: 0xF3F4F6, roughness: 0.32, clearcoat: 0.35 }));
  xKnobBar.position.z = 0.11; xKnobBar.castShadow = true; xfeedPivot.add(xKnobBar);
  const xHit = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.35, 16).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ visible: false }));
  xHit.userData = { action: 'xfeed' }; xfeedPivot.add(xHit); pickables.push(xHit);

  // Physical 3D Toggle Switches (6 AC Fuel Pumps)
  const switchDefs = [
    ['ctrL', 292, 668], ['ctrR', 476, 668],
    ['m1a', 132, 854], ['m1f', 286, 854], ['m2f', 482, 854], ['m2a', 636, 854]
  ];
  const toggleMeshes = {};
  for (const [id, px, py] of switchDefs) {
    const [sx, sy] = uvToP(px, py);
    const base = new THREE.Group(); base.position.set(sx, sy, 0.17); pGroup.add(base);
    base.add(new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, 0.06, 16).rotateX(Math.PI / 2), matChrome));
    const batPivot = new THREE.Group(); batPivot.position.z = 0.03; base.add(batPivot);
    const bat = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.026, 0.32, 14).rotateX(Math.PI / 2), matChrome);
    bat.position.z = 0.15; bat.castShadow = true; batPivot.add(bat);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.048, 14, 14), matChrome);
    tip.position.z = 0.31; batPivot.add(tip);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.46), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.z = 0.16; hit.userData = { action: 'pump', id }; base.add(hit); pickables.push(hit);
    toggleMeshes[id] = batPivot;
  }

  // Physical Backlit 3D Korry Annunciator Lamps (13 lamps driven by SYSTEMS.fuel.lights!)
  const korryDefs = [
    ['eng1', 'ENG VALVE\nCLOSED', '#38BDF8', 176, 132],
    ['spar1', 'SPAR VALVE\nCLOSED', '#38BDF8', 176, 206],
    ['eng2', 'ENG VALVE\nCLOSED', '#38BDF8', 592, 132],
    ['spar2', 'SPAR VALVE\nCLOSED', '#38BDF8', 592, 206],
    ['fb1', 'FILTER\nBYPASS', '#F59E0B', 176, 304],
    ['xvalve', 'VALVE\nOPEN', '#38BDF8', 384, 304],
    ['fb2', 'FILTER\nBYPASS', '#F59E0B', 592, 304],
    ['ctrl', 'LOW\nPRESS', '#F59E0B', 292, 594],
    ['ctrr', 'LOW\nPRESS', '#F59E0B', 476, 594],
    ['m1a', 'LOW\nPRESS', '#F59E0B', 132, 774],
    ['m1f', 'LOW\nPRESS', '#F59E0B', 286, 774],
    ['m2f', 'LOW\nPRESS', '#F59E0B', 482, 774],
    ['m2a', 'LOW\nPRESS', '#F59E0B', 636, 774]
  ];
  const korrys = {};
  for (const [id, txt, col, px, py] of korryDefs) {
    const [lx, ly] = uvToP(px, py);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.21, 0.08), new THREE.MeshStandardMaterial({ color: 0x16191D, roughness: 0.5 }));
    housing.position.set(lx, ly, 0.19); pGroup.add(housing);
    const texOff = makeKorryTex(txt, col, false);
    const texOn = makeKorryTex(txt, col, true);
    const mat = new THREE.MeshBasicMaterial({ map: texOff });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.39, 0.185), mat);
    face.position.set(lx, ly, 0.233); pGroup.add(face);
    korrys[id] = { mat, texOff, texOn, last: -1 };
  }

  // ---------- 1b. Mini Start Levers & Fire Switches Pedestal Strip below P5 ----------
  const ctrlStrip = new THREE.Group();
  ctrlStrip.position.set(-3.35, -2.02, 1.18);
  ctrlStrip.rotation.y = 0.22;
  ctrlStrip.rotation.x = -0.52;
  scene.add(ctrlStrip);
  const stripBase = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.95, 0.24), matMetal);
  stripBase.castShadow = true; stripBase.receiveShadow = true; ctrlStrip.add(stripBase);

  const leverMeshes = {};
  const fireMeshes = {};
  [[-1.05, 1], [1.05, 2]].forEach(([ox, num]) => {
    // Start Lever
    const lp = new THREE.Group(); lp.position.set(ox, 0.08, 0.14); ctrlStrip.add(lp);
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.08), matChrome);
    stem.position.y = 0.14; lp.add(stem);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.28, 16).rotateZ(Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xF3F4F6, roughness: 0.35 }));
    cap.position.y = 0.31; lp.add(cap);
    const lHit = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.45), new THREE.MeshBasicMaterial({ visible: false }));
    lHit.position.y = 0.2; lHit.userData = { action: 'lever', num }; lp.add(lHit); pickables.push(lHit);
    leverMeshes[num] = lp;
  });
  [[-0.35, 1], [0.35, 2]].forEach(([ox, num]) => {
    const fp = new THREE.Group(); fp.position.set(ox, 0.0, 0.16); ctrlStrip.add(fp);
    const fh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.52, 0.20), matFireRed);
    fh.castShadow = true; fp.add(fh);
    const fHit = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.68, 0.44), new THREE.MeshBasicMaterial({ visible: false }));
    fHit.userData = { action: 'fire', num }; fp.add(fHit); pickables.push(fHit);
    fireMeshes[num] = fp;
  });
  const stripLbl = makeTankLabelCanvas();
  stripLbl.g.fillStyle = '#181C21'; stripLbl.g.fillRect(0, 0, 512, 128);
  stripLbl.g.fillStyle = '#EAE7E1'; stripLbl.g.font = '700 22px ui-monospace, Menlo, monospace';
  stripLbl.g.textAlign = 'center'; stripLbl.g.textBaseline = 'middle';
  stripLbl.g.fillText('LEVER 1   FIRE 1   FIRE 2   LEVER 2', 256, 48);
  stripLbl.g.fillStyle = '#9CA3AF'; stripLbl.g.font = '700 18px ui-monospace, Menlo, monospace';
  stripLbl.g.fillText('TAP TO CUTOFF/IDLE OR PULL/RESET', 256, 94);
  stripLbl.tex.needsUpdate = true;
  const sLab = new THREE.Mesh(new THREE.PlaneGeometry(2.86, 0.44), new THREE.MeshBasicMaterial({ map: stripLbl.tex }));
  sLab.position.set(0, -0.34, 0.13); ctrlStrip.add(sLab);

  // ---------- 2. RIGHT: Sculta B-rep CAD Boeing 737 Swept Wing & Center Tank Cutaway ----------
  // Oriented to match FCOM 12.20.5 pilot's planform: No. 1 (left), Center, No. 2 (right),
  // engines forward (top), wings swept aft (down/out), tilted toward viewer so every
  // internal rib, boost pump, valve, check valve & scavenge jet pump is unobstructed.
  const tGroup = new THREE.Group();
  tGroup.position.set(2.35, 0.18, 0.25);
  tGroup.rotation.x = 0.98;
  tGroup.scale.setScalar(0.86);
  scene.add(tGroup);

  const cadGroup = new THREE.Group();
  tGroup.add(cadGroup);

  const leZ = ax => -(0.62 - (ax - 1.10) * 0.335); // Sculta +Y -> glTF -Z (forward / up on screen)
  const teZ = ax => -(-0.62 - (ax - 1.10) * 0.160); // Sculta -Y -> glTF +Z (aft / down on screen)

  // Conformal swept Jet-A1 liquid volumes (match wingbox.sculta exact planform, inset 0.05m)
  function makeSweptLiquid(ptsXZ, height) {
    const sh = new THREE.Shape();
    sh.moveTo(ptsXZ[0][0], -ptsXZ[0][1]);
    for (let i = 1; i < ptsXZ.length; i++) sh.lineTo(ptsXZ[i][0], -ptsXZ[i][1]);
    sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: height, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2); // Shape XY -> world X,-Z extruded upward along +Y
    const mesh = new THREE.Mesh(geo, matFuel.clone());
    mesh.position.y = 0.05;
    mesh.renderOrder = 3;
    tGroup.add(mesh);
    return mesh;
  }

  const tankM1Liq = makeSweptLiquid([
    [-1.18, teZ(1.18) - 0.06], [-3.76, teZ(3.76) - 0.06],
    [-3.76, leZ(3.76) + 0.08], [-1.18, leZ(1.18) + 0.08]
  ], 0.24);
  const tankCtrLiq = makeSweptLiquid([
    [-1.05, 0.55], [1.05, 0.55], [1.05, -0.55], [-1.05, -0.55]
  ], 0.38);
  const tankM2Liq = makeSweptLiquid([
    [1.18, teZ(1.18) - 0.06], [3.76, teZ(3.76) - 0.06],
    [3.76, leZ(3.76) + 0.08], [1.18, leZ(1.18) + 0.08]
  ], 0.24);

  const tankM1 = { liq: tankM1Liq, lc: makeTankLabelCanvas() };
  const tankCtr = { liq: tankCtrLiq, lc: makeTankLabelCanvas() };
  const tankM2 = { liq: tankM2Liq, lc: makeTankLabelCanvas() };

  // Compact aviation telemetry strips placed CLEAR below/aft of the swept wingbox
  function makeCallout(lc, x, y, z, w = 1.62, h = 0.36) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: lc.tex, transparent: true }));
    m.position.set(x, y, z);
    m.rotation.x = -0.92; // face camera cleanly perpendicular
    tGroup.add(m);
    return m;
  }
  makeCallout(tankM1.lc, -2.65, 0.15, 1.56, 1.58, 0.36);
  makeCallout(tankCtr.lc, 0.0,  0.15, 1.24, 1.72, 0.38);
  makeCallout(tankM2.lc,  2.65, 0.15, 1.56, 1.58, 0.36);

  const imbalLC = makeTankLabelCanvas();
  const imbalMesh = makeCallout(imbalLC, 0.0, 0.15, 1.72, 2.25, 0.34);

  // Exact FCOM 12.20.5 pump coordinates inside wingbox tanks
  const pumpPos = {
    m1a:  [-2.72, 0.055, teZ(2.72) - 0.24],
    m1f:  [-1.56, 0.055, teZ(1.56) - 0.36],
    ctrL: [-0.72, 0.055, -0.30],
    ctrR: [ 0.72, 0.055, -0.30],
    m2f:  [ 1.56, 0.055, teZ(1.56) - 0.36],
    m2a:  [ 2.72, 0.055, teZ(2.72) - 0.24]
  };
  const pumpMeshes = {};
  for (const [id, [px, py, pz]] of Object.entries(pumpPos)) {
    const pg = new THREE.Group();
    pg.position.set(px, py, pz);
    // Subtle status pip recessed on top dome cap (no floating neon torus halos!)
    const led = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.024, 14),
      new THREE.MeshBasicMaterial({ color: 0x334155 })
    );
    led.position.set(0, 0.455, 0);
    pg.add(led);
    const impPivot = new THREE.Group();
    impPivot.position.set(0, 0.02, 0);
    pg.add(impPivot);
    tGroup.add(pg);
    pumpMeshes[id] = { grp: pg, imp: impPivot, led };
  }

  // Exact FCOM 12.20.5 stainless-steel manifolds, suction bypasses, crossfeed, scavenge & APU feed
  function makePipe(pts, r = 0.036, mat = matStainless) {
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, r, 12, false), mat);
    mesh.castShadow = true;
    tGroup.add(mesh);
    return curve;
  }

  const mY = 0.14;
  // Main left & right engine manifolds
  const curveL = makePipe([[-2.72, mY, teZ(2.72) - 0.24], [-2.18, mY, 0.02], [-2.18, -0.02, -0.58], [-2.18, -0.34, -0.92]], 0.038);
  const curveR = makePipe([[ 2.72, mY, teZ(2.72) - 0.24], [ 2.18, mY, 0.02], [ 2.18, -0.02, -0.58], [ 2.18, -0.34, -0.92]], 0.038);
  // Pump feeder tees into manifolds
  makePipe([[-1.56, mY, teZ(1.56) - 0.36], [-1.56, mY, -0.10], [-2.18, mY, -0.10]], 0.032);
  makePipe([[ 1.56, mY, teZ(1.56) - 0.36], [ 1.56, mY, -0.10], [ 2.18, mY, -0.10]], 0.032);
  // Center pump feeds to left/right manifolds
  const curveCL = makePipe([[-0.72, mY, -0.30], [-1.45, mY, -0.30], [-2.18, mY, -0.30]], 0.034);
  const curveCR = makePipe([[ 0.72, mY, -0.30], [ 1.45, mY, -0.30], [ 2.18, mY, -0.30]], 0.034);
  // Crossfeed interconnect straight across center tank
  const curveXfeed = makePipe([[-2.18, mY, -0.10], [0.0, mY, -0.10], [2.18, mY, -0.10]], 0.034);
  // Suction feed bypass lines (parallel around main boost pumps, per FCOM 12.20.2 / 12.20.5)
  makePipe([[-2.42, 0.09, teZ(2.42) - 0.14], [-2.68, 0.09, -0.25], [-2.18, 0.09, -0.45]], 0.022, matBypassPipe);
  makePipe([[ 2.42, 0.09, teZ(2.42) - 0.14], [ 2.68, 0.09, -0.25], [ 2.18, 0.09, -0.45]], 0.022, matBypassPipe);
  // Center tank scavenge jet pump motive line (from M1 FWD) + discharge line (Center -> Main 1)
  const curveScav = makePipe([[0.0, 0.10, 0.22], [-0.55, 0.10, 0.22], [-1.45, 0.16, 0.22]], 0.024, matBypassPipe);
  makePipe([[-1.56, 0.20, teZ(1.56) - 0.36], [-1.05, 0.22, 0.22], [0.0, 0.22, 0.22]], 0.016, matBypassPipe);
  // APU fuel feed branch off left engine manifold inside Main 1 toward rear spar (FCOM 12.20.3 / 12.20.5)
  makePipe([[-2.18, mY, 0.05], [-1.92, mY, 0.36], [-1.72, mY, 0.56]], 0.024, matBypassPipe);
  // Manual defueling branch outboard of Engine 2 toward refueling station (FCOM 12.20.4 / 12.20.5)
  makePipe([[2.18, mY, -0.35], [2.72, mY, -0.18], [3.16, 0.10, -0.05]], 0.024, matBypassPipe);

  // Motorized shutoff valves (mounted on manifolds with Sculta CAD actuator housings + rotating blade)
  const vAnchors = {
    spar1: [-2.18, 0.02, -0.48, Math.PI / 2, 0.92],
    eng1:  [-2.18, -0.26, -0.84, Math.PI / 2, 0.85],
    spar2: [ 2.18, 0.02, -0.48, Math.PI / 2, 0.92],
    eng2:  [ 2.18, -0.26, -0.84, Math.PI / 2, 0.85],
    xfeed: [ 0.0,  mY,   -0.10, 0,           0.96]
  };
  const vMeshes = {};
  for (const [k, [vx, vy, vz, ry, sc]] of Object.entries(vAnchors)) {
    const g = new THREE.Group();
    g.position.set(vx, vy, vz);
    g.rotation.y = ry;
    g.scale.setScalar(sc);
    // Crisp mechanical position indicator blade on top override shaft
    const disc = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.026, 0.036),
      new THREE.MeshBasicMaterial({ color: 0x22C55E })
    );
    disc.position.set(0, 0.328, 0);
    g.add(disc);
    tGroup.add(g);
    vMeshes[k] = { g, disc };
  }

  // Engine nacelle anchors (under leading edge of Main 1 & Main 2, front facing -Z forward)
  const engGroups = {};
  const engFanPivots = {};
  const engGlows = {};
  const engFirePips = {};
  [[-2.18, 1], [2.18, 2]].forEach(([ex, num]) => {
    const eg = new THREE.Group();
    eg.position.set(ex, -0.56, -0.96);
    eg.scale.setScalar(0.95);
    // Subtle deep core status glow (dark when off, soft warm amber when running, red on fire)
    const coreGlow = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.14, 0.06, 20).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x1E293B })
    );
    coreGlow.position.set(0, 0, 0.56);
    eg.add(coreGlow);
    // Small fire indicator band at pylon root (hidden unless fire switch pulled)
    const firePip = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.05, 0.32),
      new THREE.MeshBasicMaterial({ color: 0xEF4444 })
    );
    firePip.position.set(0, 0.48, 0.05);
    firePip.visible = false;
    eg.add(firePip);
    tGroup.add(eg);
    engGroups[num] = eg;
    engGlows[num] = coreGlow.material;
    engFirePips[num] = firePip;
  });

  // Scavenge jet pump & APU shutoff anchors
  const scavAnchor = new THREE.Group();
  scavAnchor.position.set(0.0, 0.12, 0.22);
  scavAnchor.scale.setScalar(0.95);
  tGroup.add(scavAnchor);

  const checkAnchors = [
    [-2.18, mY, -0.22, Math.PI / 2],
    [ 2.18, mY, -0.22, Math.PI / 2],
    [-1.45, mY, -0.30, 0],
    [ 1.45, mY, -0.30, 0],
    [-1.92, mY,  0.36, Math.PI / 4] // APU bypass check valve
  ].map(([cx, cy, cz, ry]) => {
    const g = new THREE.Group();
    g.position.set(cx, cy, cz);
    g.rotation.y = ry;
    g.scale.setScalar(0.55);
    tGroup.add(g);
    return g;
  });

  // Load all 7 Sculta CAD B-rep GLBs asynchronously
  const loader = new GLTFLoader();
  const loadGlb = url => new Promise((res, rej) => loader.load(url, g => res(g.scene), undefined, rej));
  const ready = Promise.all([
    loadGlb('./assets/fuel3d/b737_wingbox.glb'),
    loadGlb('./assets/fuel3d/b737_boost_pump.glb'),
    loadGlb('./assets/fuel3d/b737_pump_impeller.glb'),
    loadGlb('./assets/fuel3d/b737_shutoff_valve.glb'),
    loadGlb('./assets/fuel3d/b737_check_valve.glb'),
    loadGlb('./assets/fuel3d/b737_scavenge_jet.glb'),
    loadGlb('./assets/fuel3d/b737_engine_nacelle.glb')
  ]).then(([wingbox, pumpProto, impProto, valveProto, checkProto, scavProto, engProto]) => {
    if (disposed) return;
    const enableShadows = obj => {
      obj.traverse(c => {
        if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; }
      });
    };
    enableShadows(wingbox);
    cadGroup.add(wingbox);

    // 6 boost pumps + 6 spinning centrifugal impellers
    for (const [id, pm] of Object.entries(pumpMeshes)) {
      const pClone = pumpProto.clone(true);
      pClone.scale.setScalar(0.92);
      enableShadows(pClone);
      pm.grp.add(pClone);
      const iClone = impProto.clone(true);
      iClone.scale.setScalar(0.90);
      pm.imp.add(iClone);
    }

    // 5 motorized shutoff/crossfeed valves
    for (const vm of Object.values(vMeshes)) {
      const vClone = valveProto.clone(true);
      enableShadows(vClone);
      vm.g.add(vClone);
    }
    // APU shutoff valve seated inside Main 1 rear-spar station
    const apuValve = valveProto.clone(true);
    apuValve.position.set(-1.72, mY, 0.56);
    apuValve.rotation.y = Math.PI / 4;
    apuValve.scale.setScalar(0.62);
    enableShadows(apuValve);
    tGroup.add(apuValve);

    // Check valves along pump outlets & APU bypass
    for (const ca of checkAnchors) ca.add(checkProto.clone(true));

    // Venturi scavenge jet pump in Center Tank sump
    enableShadows(scavProto);
    scavAnchor.add(scavProto);

    // 2 cutaway engines with separate spinning fan+spinner groups
    for (const num of [1, 2]) {
      const eClone = engProto.clone(true);
      enableShadows(eClone);
      const fanGrp = new THREE.Group();
      const move = [];
      eClone.traverse(c => {
        if (c.name && (c.name.includes('fan_blade') || c.name.includes('spinner'))) move.push(c);
      });
      for (const m of move) { m.removeFromParent(); fanGrp.add(m); }
      eClone.add(fanGrp);
      engGroups[num].add(eClone);
      engFanPivots[num] = fanGrp;
    }
  }).catch(err => console.warn('fuel3d GLB load error', err));

  // Tangent-aligned capsule fuel flow dashes along manifolds (no bouncing neon balls!)
  const PULSE_N = 9;
  const pGeo = new THREE.CapsuleGeometry(0.016, 0.14, 4, 8);
  pGeo.rotateX(Math.PI / 2); // align capsule along +Z for lookAt(tangent)
  function makeFlowStream(curve, colorHex) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.90 });
    const inst = new THREE.InstancedMesh(pGeo, mat, PULSE_N);
    inst.renderOrder = 4;
    tGroup.add(inst);
    return { inst, curve, mat, active: false, dir: 1 };
  }
  const flows = {
    L:  makeFlowStream(curveL, 0xF59E0B),
    R:  makeFlowStream(curveR, 0xF59E0B),
    CL: makeFlowStream(curveCL, 0xFBBF24),
    CR: makeFlowStream(curveCR, 0xFBBF24),
    XF: makeFlowStream(curveXfeed, 0x38BDF8),
    SC: makeFlowStream(curveScav, 0xC084FC)
  };
  const _tan = new THREE.Vector3(), _look = new THREE.Vector3();

  // Suction Feed Air Bubbles inside Main Tank when boost pumps OFF in climb
  const BUB_N = 28;
  const bubInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.028, 7, 7),
    new THREE.MeshBasicMaterial({ color: 0xE0F2FE, transparent: true, opacity: 0.72 }),
    BUB_N
  );
  bubInst.renderOrder = 5;
  tGroup.add(bubInst);

  // ---------- Camera Orbit / Presets / Tap-vs-Drag ----------
  const curTarget = new THREE.Vector3(-0.05, 0.10, 0.25);
  const goalTarget = curTarget.clone();
  const curPos = new THREE.Vector3(-0.05, 1.35, 14.5);
  const goalPos = curPos.clone();
  let zoomDist = 14.5;

  let curPreset = 'both', autoPan = false, autoPanClock = 0, autoPanSide = 'panel';

  function setPreset(p, { userAction = false } = {}) {
    if (userAction) autoPan = false;
    curPreset = p;
    const r = container.getBoundingClientRect();
    const asp = (r.width || 640) / Math.max(1, r.height || 360);
    const halfTanH = Math.tan(17 * Math.PI / 180) * asp;
    const fitZ = hw => Math.max(14.5, hw / Math.max(0.08, halfTanH));
    if (p === 'both')        { goalTarget.set(asp < 0.85 ? 0.35 : -0.05, 0.08, 0.25); goalPos.set(asp < 0.85 ? 0.35 : -0.05, 1.35, fitZ(5.65)); }
    else if (p === 'panel')  { goalTarget.set(-3.35, 0.12, 0.35); goalPos.set(-1.65, 0.35, Math.max(8.6, 2.2 / Math.max(0.08, halfTanH))); }
    else if (p === 'tanks')  { goalTarget.set(2.35, 0.15, 0.15); goalPos.set(2.35, 0.85, Math.max(7.8, 3.6 / Math.max(0.08, halfTanH))); }
    else if (p === 'valves') { goalTarget.set(2.15, 0.18, 0.15); goalPos.set(2.15, 0.55, Math.max(5.2, 2.6 / Math.max(0.08, halfTanH))); }
    zoomDist = goalPos.distanceTo(goalTarget);
  }
  function togglePan() {
    autoPan = false;
    const next = curPreset === 'panel' ? 'tanks' : 'panel';
    setPreset(next);
    return next;
  }
  function setAutoPan(on) {
    autoPan = !!on;
    autoPanClock = 0;
    if (autoPan) {
      autoPanSide = curPreset === 'panel' ? 'tanks' : 'panel';
      setPreset(autoPanSide);
    }
    return autoPan;
  }

  let dragging = false, moved = 0, lx = 0, ly = 0;
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  const onDown = e => { dragging = true; moved = 0; lx = e.clientX; ly = e.clientY; try { canvas.setPointerCapture(e.pointerId); } catch {} };
  const onMove = e => {
    if (!dragging) return;
    const dx = e.clientX - lx, dy = e.clientY - ly;
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 5) {
      autoPan = false;
      if (e.buttons === 2 || e.shiftKey) {
        // Right-drag or Shift-drag pans horizontally/vertically between Panel and Tanks
        const panScale = zoomDist * 0.0014;
        const shiftX = Math.max(-4.5, Math.min(4.5, goalTarget.x - dx * panScale)) - goalTarget.x;
        const shiftY = Math.max(-1.8, Math.min(2.2, goalTarget.y + dy * panScale)) - goalTarget.y;
        goalTarget.x += shiftX; goalPos.x += shiftX;
        goalTarget.y += shiftY; goalPos.y += shiftY;
      } else {
        const off = new THREE.Vector3().subVectors(goalPos, goalTarget);
        const yaw = Math.atan2(off.x, off.z) - dx * 0.0055;
        const pit = Math.max(-0.15, Math.min(1.05, Math.asin(Math.max(-0.95, Math.min(0.95, off.y / Math.max(0.01, off.length())))) + dy * 0.0055));
        goalPos.set(goalTarget.x + Math.sin(yaw) * Math.cos(pit) * zoomDist, goalTarget.y + Math.sin(pit) * zoomDist, goalTarget.z + Math.cos(yaw) * Math.cos(pit) * zoomDist);
      }
    }
    lx = e.clientX; ly = e.clientY;
  };
  const onCtx = e => e.preventDefault();
  const onUp = e => {
    const tap = dragging && moved < 8;
    dragging = false;
    if (!tap) return;
    const r = canvas.getBoundingClientRect();
    ptr.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    ptr.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    ray.setFromCamera(ptr, camera);
    const hits = ray.intersectObjects(pickables, false);
    if (!hits.length) return;
    const ud = hits[0].object.userData;
    if (ud.action === 'pump') { sim.toggles[ud.id] = sim.toggles[ud.id] === 'down' ? 'up' : 'down'; snd('toggle'); }
    else if (ud.action === 'xfeed') { sim.knobs.xfeed = sim.knobs.xfeed === 'OPEN' ? 'CLOSED' : 'OPEN'; snd('knob'); }
    else if (ud.action === 'lever') { const k = `lever${ud.num}`; sim.conds[k] = sim.conds[k] === 'IDLE' ? 'CUTOFF' : 'IDLE'; snd('button'); }
    else if (ud.action === 'fire') { const k = `fire${ud.num}`; sim.conds[k] = sim.conds[k] === 'in' ? 'up' : 'in'; snd('guard'); }
    onUpdate(snapshot());
  };
  const onWheel = e => {
    e.preventDefault();
    autoPan = false;
    const dir = new THREE.Vector3().subVectors(goalPos, goalTarget).normalize();
    zoomDist = Math.max(4.0, Math.min(48.0, zoomDist + e.deltaY * 0.01));
    goalPos.copy(goalTarget).addScaledVector(dir, zoomDist);
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('contextmenu', onCtx);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  function stepPhysics(dt) {
    // Move valves smoothly toward commanded state
    for (const k of ['eng1', 'spar1', 'eng2', 'spar2', 'xfeed']) {
      const def = sys.valves[k];
      const stuck = def.stuck?.(sim.conds);
      const want = def.open(sim, sim.conds) ? 1 : 0;
      if (!stuck) {
        const diff = want - sim.valveProg[k];
        if (Math.abs(diff) > 0.005) {
          sim.valveProg[k] += Math.sign(diff) * Math.min(Math.abs(diff), dt * 0.9);
          sim.valves[k] = 'transit';
        } else {
          sim.valveProg[k] = want;
          sim.valves[k] = want ? 'open' : 'closed';
        }
      } else {
        sim.valves[k] = 'transit';
      }
    }

    // Center tank fuel availability
    if (sim.tanks.ctr <= 0.004) sim.conds.ctrfuel = 'no';
    else if (sim.conds.ctrfuel === 'no' && sim.tanks.ctr > 0.02) sim.tanks.ctr = 0;

    // Drain fuel at scaled sim speed
    const burnBase = 0.00022 * sim.rate * dt; // normalized fraction/sec scaled nicely for learning
    const e1Run = sim.conds.lever1 === 'IDLE' && sim.valveProg.eng1 > 0.4 && sim.valveProg.spar1 > 0.4;
    const e2Run = sim.conds.lever2 === 'IDLE' && sim.valveProg.eng2 > 0.4 && sim.valveProg.spar2 > 0.4;
    const ctrOnL = sim.toggles.ctrL === 'down' && sim.conds.pumpfail !== 'ctrl' && sim.tanks.ctr > 0;
    const ctrOnR = sim.toggles.ctrR === 'down' && sim.conds.pumpfail !== 'ctrr' && sim.tanks.ctr > 0;
    const m1On = (sim.toggles.m1a === 'down' && sim.conds.pumpfail !== 'm1a') || (sim.toggles.m1f === 'down' && sim.conds.pumpfail !== 'm1f');
    const m2On = (sim.toggles.m2f === 'down' && sim.conds.pumpfail !== 'm2f') || (sim.toggles.m2a === 'down' && sim.conds.pumpfail !== 'm2a');
    const xfOpen = sim.valveProg.xfeed > 0.5;

    if (burnBase > 0) {
      if (e1Run) {
        if (ctrOnL || (xfOpen && ctrOnR)) sim.tanks.ctr = Math.max(0, sim.tanks.ctr - burnBase * 0.35);
        else if (m1On) sim.tanks.m1 = Math.max(0, sim.tanks.m1 - burnBase);
        else if (xfOpen && m2On) sim.tanks.m2 = Math.max(0, sim.tanks.m2 - burnBase);
        else sim.tanks.m1 = Math.max(0, sim.tanks.m1 - burnBase); // suction feed
      }
      if (e2Run) {
        if (ctrOnR || (xfOpen && ctrOnL)) sim.tanks.ctr = Math.max(0, sim.tanks.ctr - burnBase * 0.35);
        else if (m2On) sim.tanks.m2 = Math.max(0, sim.tanks.m2 - burnBase);
        else if (xfOpen && m1On) sim.tanks.m1 = Math.max(0, sim.tanks.m1 - burnBase);
        else sim.tanks.m2 = Math.max(0, sim.tanks.m2 - burnBase); // suction feed
      }
    }

    // Scavenge jet pump (FCOM 12.20.3 verbatim):
    // With Main 1 FWD pump ON, begins when Main 1 qty is ~1/2; once started, continues for remainder of flight.
    const m1fOn = sim.toggles.m1f === 'down' && sim.conds.pumpfail !== 'm1f';
    if (m1fOn && sim.tanks.m1 <= 0.50 && sim.tanks.ctr > 0.004) sim.scavLatched = true;
    const scavActive = sim.scavLatched && m1fOn && sim.tanks.ctr > 0.004;
    if (scavActive && dt > 0) {
      const tr = Math.min(sim.tanks.ctr, 0.00018 * Math.max(1, sim.rate * 0.5) * dt);
      sim.tanks.ctr -= tr;
      sim.tanks.m1 = Math.min(1, sim.tanks.m1 + tr * (CAPS[sim.variant].ctr / CAPS[sim.variant].m1));
    }
    return { e1Run, e2Run, ctrOnL, ctrOnR, m1On, m2On, xfOpen, scavActive };
  }

  function paintTankLabel(tObj, title, kg, cap, pct, highlight = '#F59E0B') {
    const { g, c, tex } = tObj.lc;
    g.fillStyle = '#111418'; g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = highlight; g.lineWidth = 5; g.strokeRect(3, 3, c.width - 6, c.height - 6);
    g.fillStyle = '#9CA3AF'; g.font = '700 24px ui-monospace, Menlo, monospace';
    g.textAlign = 'center'; g.fillText(title, 256, 36);
    g.fillStyle = '#F8FAFC'; g.font = '700 44px ui-monospace, Menlo, monospace';
    g.fillText(`${kg.toLocaleString()} kg`, 256, 84);
    g.fillStyle = highlight; g.font = '700 20px ui-monospace, Menlo, monospace';
    g.fillText(`${Math.round(pct * 100)}% · MAX ${cap.toLocaleString()}`, 256, 114);
    tex.needsUpdate = true;
  }

  function resize() {
    const r = container.getBoundingClientRect();
    const w = Math.max(300, Math.round(r.width || 640));
    const h = Math.max(240, Math.round(r.height || 360));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  if (ro) ro.observe(container);

  let raf = 0, disposed = false, lastT = performance.now(), labelTick = -999;
  function tick(now) {
    if (disposed) return;
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.08, (now - lastT) / 1000);
    lastT = now;
    stepFrame(dt, now);
  }
  function stepFrame(dt, now) {
    resize();

    const fs = stepPhysics(dt);
    const lights = sys.lights(sim, sim.conds, sim.valves);

    // Smooth toggle bats & rotary knob
    for (const [id, pivot] of Object.entries(toggleMeshes)) {
      const target = sim.toggles[id] === 'down' ? 0.62 : -0.62;
      pivot.rotation.x += (target - pivot.rotation.x) * 0.24;
    }
    const xfTarget = sim.knobs.xfeed === 'OPEN' ? -Math.PI / 2 : 0;
    xfeedPivot.rotation.z += (xfTarget - xfeedPivot.rotation.z) * 0.22;

    // Start levers & fire switches
    leverMeshes[1].rotation.x = sim.conds.lever1 === 'IDLE' ? 0.35 : -0.45;
    leverMeshes[2].rotation.x = sim.conds.lever2 === 'IDLE' ? 0.35 : -0.45;
    fireMeshes[1].position.z = sim.conds.fire1 === 'up' ? 0.34 : 0.16;
    fireMeshes[2].position.z = sim.conds.fire2 === 'up' ? 0.34 : 0.16;

    // Fuel temp needle (-50 to +50 C mapped to +140..-140 deg)
    const normT = Math.max(0, Math.min(1, (sim.tempC + 50) / 100));
    tempNeedle.rotation.z = (140 - normT * 280) * Math.PI / 180;

    // Korry lamps
    for (const [id, k] of Object.entries(korrys)) {
      const val = lights[id] || 0;
      const key = val ? 1 : 0;
      if (k.last !== key) { k.last = key; k.mat.map = val ? k.texOn : k.texOff; k.mat.needsUpdate = true; }
      k.mat.color.setScalar(val === 'dim' ? 0.58 : 1.0);
    }

    // Tank liquid levels
    tankM1.liq.scale.y = Math.max(0.01, sim.tanks.m1);
    tankCtr.liq.scale.y = Math.max(0.01, sim.tanks.ctr);
    tankM2.liq.scale.y = Math.max(0.01, sim.tanks.m2);

    // Spinning AC boost pump impellers + subtle dome status LED pip
    for (const [id, pm] of Object.entries(pumpMeshes)) {
      const failed = sim.conds.pumpfail === id.toLowerCase();
      const hasFuel = id.startsWith('ctr') ? sim.tanks.ctr > 0.01 : (id.startsWith('m1') ? sim.tanks.m1 > 0.01 : sim.tanks.m2 > 0.01);
      const running = sim.toggles[id] === 'down' && !failed && hasFuel;
      if (running) pm.imp.rotation.y += dt * 11.0;
      pm.led.material.color.setHex(failed ? 0xEF4444 : (running ? 0x22C55E : (id.startsWith('m') ? 0xF59E0B : 0x334155)));
    }

    // Rotating physical valve top indicator blades (Y axis: inline = OPEN, 90° = CLOSED)
    for (const [k, vm] of Object.entries(vMeshes)) {
      vm.disc.rotation.y = (1 - sim.valveProg[k]) * (Math.PI / 2);
      vm.disc.material.color.setHex(sim.valves[k] === 'transit' ? 0xF59E0B : (sim.valveProg[k] > 0.5 ? 0x22C55E : 0x38BDF8));
    }

    // Engine fan rotation, deep core glow & pylon fire indicator
    if (engFanPivots[1] && fs.e1Run) engFanPivots[1].rotation.z += dt * 9.5;
    if (engFanPivots[2] && fs.e2Run) engFanPivots[2].rotation.z += dt * 9.5;
    engGlows[1].color.setHex(sim.conds.fire1 === 'up' ? 0xEF4444 : (fs.e1Run ? 0xD97706 : 0x1E293B));
    engGlows[2].color.setHex(sim.conds.fire2 === 'up' ? 0xEF4444 : (fs.e2Run ? 0xD97706 : 0x1E293B));
    engFirePips[1].visible = sim.conds.fire1 === 'up';
    engFirePips[2].visible = sim.conds.fire2 === 'up';

    // Animated tangent-aligned fuel flow dashes
    flows.CL.active = fs.ctrOnL && (fs.e1Run || (fs.xfOpen && fs.e2Run));
    flows.CR.active = fs.ctrOnR && (fs.e2Run || (fs.xfOpen && fs.e1Run));
    flows.L.active = fs.e1Run;
    flows.R.active = fs.e2Run;
    flows.XF.active = fs.xfOpen && ((fs.e1Run && (fs.m2On || fs.ctrOnR)) || (fs.e2Run && (fs.m1On || fs.ctrOnL)));
    flows.XF.dir = (fs.m2On || fs.ctrOnR) && !fs.m1On ? -1 : 1;
    flows.SC.active = fs.scavActive;
    const tSec = now * 0.001;
    for (const fl of Object.values(flows)) {
      fl.inst.visible = fl.active;
      if (!fl.active) continue;
      for (let i = 0; i < PULSE_N; i++) {
        let u = (tSec * 0.40 * (fl.dir || 1) + i / PULSE_N) % 1;
        if (u < 0) u += 1;
        fl.curve.getPointAt(u, dum.position);
        fl.curve.getTangentAt(u, _tan);
        _look.copy(dum.position).add(_tan);
        dum.lookAt(_look);
        dum.scale.setScalar(1);
        dum.updateMatrix();
        fl.inst.setMatrixAt(i, dum.matrix);
      }
      fl.inst.instanceMatrix.needsUpdate = true;
    }

    // Suction-feed air bubbles inside swept wing tank when boost pumps OFF in climb
    const suctionShow = (fs.e1Run && !fs.m1On && !fs.ctrOnL && !fs.xfOpen) || (fs.e2Run && !fs.m2On && !fs.ctrOnR && !fs.xfOpen);
    bubInst.visible = suctionShow;
    if (suctionShow) {
      const sideSign = (fs.e1Run && !fs.m1On) ? -1 : 1;
      const altScale = Math.max(0.3, sim.altFt / 38000);
      for (let i = 0; i < BUB_N; i++) {
        const bp = ((tSec * (0.38 + altScale * 0.85) + i * 0.17) % 1);
        const bx = sideSign * (1.45 + ((i * 0.37) % 1.9));
        const bz = ((leZ(Math.abs(bx)) + teZ(Math.abs(bx))) * 0.5) + Math.sin(i * 2.3 + tSec * 2.5) * 0.25;
        dum.position.set(bx, 0.08 + bp * 0.42, bz);
        dum.rotation.set(0, 0, 0);
        dum.scale.setScalar(0.55 + altScale * 0.65); dum.updateMatrix();
        bubInst.setMatrixAt(i, dum.matrix);
      }
      bubInst.instanceMatrix.needsUpdate = true;
    }

    // Update tank digital labels ~6×/sec
    if (now - labelTick > 160) {
      labelTick = now;
      const sn = snapshot();
      paintTankLabel(tankM1, `MAIN 1 (${sn.variant.toUpperCase()})`, sn.kg.m1, sn.cap.m1, sn.tanks.m1, sn.tanks.m1 < 0.25 ? '#EF4444' : '#38BDF8');
      paintTankLabel(tankCtr, 'CENTER TANK', sn.kg.ctr, sn.cap.ctr, sn.tanks.ctr, '#F59E0B');
      paintTankLabel(tankM2, `MAIN 2 (${sn.variant.toUpperCase()})`, sn.kg.m2, sn.cap.m2, sn.tanks.m2, sn.tanks.m2 < 0.25 ? '#EF4444' : '#38BDF8');

      const { g, c, tex } = imbalLC;
      g.clearRect(0, 0, c.width, c.height);
      if (sn.imbalWarn) {
        g.fillStyle = 'rgba(245,158,11,0.92)'; g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = '#090A0B'; g.font = '800 32px ui-monospace, Menlo, monospace';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(`IMBAL ${sn.imbal.toLocaleString()} kg (>453)`, 256, 64);
      } else {
        g.fillStyle = 'rgba(17,20,24,0.82)'; g.fillRect(0, 0, c.width, c.height);
        g.strokeStyle = '#334155'; g.lineWidth = 4; g.strokeRect(2, 2, c.width - 4, c.height - 4);
        g.fillStyle = '#94A3B8'; g.font = '700 26px ui-monospace, Menlo, monospace';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(`IMBAL ${sn.imbal.toLocaleString()} kg · OK (≤453)`, 256, 64);
      }
      tex.needsUpdate = true;
    }

    // Optional smooth Auto-Pan between Overhead Panel and Fuel System Cutaway
    if (autoPan && dt > 0) {
      autoPanClock += dt;
      if (autoPanClock >= 3.2) {
        autoPanClock = 0;
        autoPanSide = autoPanSide === 'panel' ? 'tanks' : 'panel';
        setPreset(autoPanSide);
        onUpdate(snapshot());
      }
    }

    curTarget.lerp(goalTarget, autoPan ? 0.065 : 0.14);
    curPos.lerp(goalPos, autoPan ? 0.065 : 0.14);
    camera.position.copy(curPos);
    camera.lookAt(curTarget);
    renderer.render(scene, camera);
  }

  ctrlRef = {
    webgl: true,
    ready,
    applyBeat,
    setPreset: p => setPreset(p, { userAction: true }),
    togglePan,
    setAutoPan,
    getPreset: () => curPreset,
    getAutoPan: () => autoPan,
    togglePump(id) { sim.toggles[id] = sim.toggles[id] === 'down' ? 'up' : 'down'; snd('toggle'); onUpdate(snapshot()); },
    toggleCrossfeed() { sim.knobs.xfeed = sim.knobs.xfeed === 'OPEN' ? 'CLOSED' : 'OPEN'; snd('knob'); onUpdate(snapshot()); },
    setCond(k, v) { sim.conds[k] = v; snd(k.startsWith('fire') ? 'guard' : 'button'); onUpdate(snapshot()); },
    setVariant(v) { sim.variant = v === 'ng' ? 'ng' : 'max'; onUpdate(snapshot()); },
    setRate(r) { sim.rate = +r; onUpdate(snapshot()); },
    setAlt(a) { sim.altFt = +a; onUpdate(snapshot()); },
    setTemp(t) { sim.tempC = +t; onUpdate(snapshot()); },
    refuel() { sim.tanks = { m1: 1, ctr: 0.72, m2: 1 }; sim.conds.ctrfuel = 'yes'; sim.scavLatched = false; onUpdate(snapshot()); },
    stepFrame,
    snapshot,
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('contextmenu', onCtx);
      canvas.removeEventListener('wheel', onWheel);
      scene.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        const ms = o.material ? [].concat(o.material) : [];
        for (const m of ms) { m.map?.dispose(); m.dispose(); }
      });
      roughMap.dispose();
      envTex?.dispose();
      renderer.renderLists.dispose();
      renderer.dispose();
      container.innerHTML = '';
    }
  };

  if (initialBeat) applyBeat(initialBeat);
  else {
    for (const k of ['eng1', 'spar1', 'eng2', 'spar2', 'xfeed']) {
      const w = sys.valves[k].open(sim, sim.conds);
      sim.valveProg[k] = w ? 1 : 0; sim.valves[k] = w ? 'open' : 'closed';
    }
    onUpdate(snapshot());
  }
  if (!manual) raf = requestAnimationFrame(tick);
  else stepFrame(0, 0);
  return ctrlRef;
}
