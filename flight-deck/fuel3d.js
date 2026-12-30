// Interactive 3D B737 Fuel System Simulator & Cutaway (NG & MAX).
// Driven live by systems.js (SYSTEMS.fuel) + sound.js with physical 3D toggle switches,
// rotating crossfeed knob, backlit Korry annunciators, fuel temp dial, start levers,
// fire switches, animated tank volumes, spinning boost pumps, valve butterflies,
// scavenge jet transfer, and suction-feed air bubbles.
import * as THREE from './vendor/three/three.module.min.js';
import { RoomEnvironment } from './vendor/three/RoomEnvironment.js';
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
    note: 'Crossfeed OPEN joins the left and right manifolds so Main 2 can feed both engines. Pull Fire Switch 1 to watch ENG 1 & SPAR 1 valves slam closed.',
    preset: 'valves',
    setup: { variant: 'max', tanks: { m1: 0.55, ctr: 0, m2: 0.95 }, toggles: { ctrL: 'up', ctrR: 'up', m1a: 'up', m1f: 'up', m2f: 'down', m2a: 'down' }, knobs: { xfeed: 'OPEN' }, conds: { lever1: 'IDLE', lever2: 'IDLE', fire1: 'in', fire2: 'in', ctrfuel: 'no', pumpfail: 'none', filter1: false, filter2: false, xstick: false }, altFt: 35000, tempC: -24, rate: 25 }
  },
  {
    id: 'F5', label: 'F5 · Scavenge',
    title: 'Scavenge Jet Pump & Main 1 Temp Sensor',
    note: 'When Center drops below ~50% (and Main 1 below ~75%), the scavenge jet pump transfers remaining Center fuel into Main 1. Fuel temperature is sensed only in Main 1.',
    preset: 'tanks',
    setup: { variant: 'max', tanks: { m1: 0.58, ctr: 0.14, m2: 0.62 }, toggles: { ctrL: 'up', ctrR: 'up', m1a: 'down', m1f: 'down', m2f: 'down', m2a: 'down' }, knobs: { xfeed: 'CLOSED' }, conds: { lever1: 'IDLE', lever2: 'IDLE', fire1: 'in', fire2: 'in', ctrfuel: 'yes', pumpfail: 'none', filter1: false, filter2: false, xstick: false }, altFt: 37000, tempC: -36, rate: 8 }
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
  scene.fog = new THREE.Fog('#0B0D10', 18, 42);
  let envTex = null;
  try {
    const pm = new THREE.PMREMGenerator(renderer);
    envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.55;
    pm.dispose();
  } catch {}

  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.2, 60);
  const key = new THREE.DirectionalLight(0xFFF3E2, 2.1);
  key.position.set(4, 10, 9);
  key.castShadow = true;
  const shSz = isMobile ? 1024 : 2048;
  key.shadow.mapSize.set(shSz, shSz);
  Object.assign(key.shadow.camera, { near: 1, far: 30, left: -10, right: 10, top: 8, bottom: -6 });
  key.shadow.bias = -0.0004;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x93C5FD, 0.85);
  rim.position.set(-8, 6, -6);
  scene.add(rim);
  scene.add(new THREE.HemisphereLight(0x8899AA, 0x181B1F, 0.45));

  const roughMap = makeMicroMaps();
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 36),
    new THREE.MeshStandardMaterial({ color: 0x13161A, roughnessMap: roughMap, roughness: 0.72, metalness: 0.22 })
  );
  floor.rotation.x = -Math.PI / 2; floor.position.y = -2.75; floor.receiveShadow = true;
  scene.add(floor);
  const grid = new THREE.GridHelper(32, 32, 0x2A3038, 0x1B1F25);
  grid.position.y = -2.74; scene.add(grid);

  const matMetal = new THREE.MeshStandardMaterial({ color: 0x333940, roughnessMap: roughMap, metalness: 0.62, roughness: 0.44 });
  const matChrome = new THREE.MeshStandardMaterial({ color: 0xDDE2E8, metalness: 0.92, roughness: 0.18 });
  const matGlass = new THREE.MeshPhysicalMaterial({ color: 0xB8D0E4, transparent: true, opacity: 0.16, roughness: 0.08, metalness: 0.08, depthWrite: false, clearcoat: 0.8 });
  const matPipeGlass = new THREE.MeshPhysicalMaterial({ color: 0x8CA2B8, transparent: true, opacity: 0.28, roughness: 0.12, metalness: 0.12, depthWrite: false });
  const matFuel = new THREE.MeshPhysicalMaterial({ color: 0xD97706, emissive: 0xB45309, emissiveIntensity: 0.28, transparent: true, opacity: 0.82, roughness: 0.14, metalness: 0.05 });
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
  stripLbl.g.fillStyle = '#EAE7E1'; stripLbl.g.font = '700 28px ui-monospace, Menlo, monospace';
  stripLbl.g.textAlign = 'center'; stripLbl.g.textBaseline = 'middle';
  stripLbl.g.fillText('LEVER 1     FIRE 1   FIRE 2     LEVER 2', 256, 48);
  stripLbl.g.fillStyle = '#9CA3AF'; stripLbl.g.font = '700 22px ui-monospace, Menlo, monospace';
  stripLbl.g.fillText('TAP TO CUTOFF/IDLE OR PULL/RESET', 256, 94);
  stripLbl.tex.needsUpdate = true;
  const sLab = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.45), new THREE.MeshBasicMaterial({ map: stripLbl.tex }));
  sLab.position.set(0, -0.32, 0.13); ctrlStrip.add(sLab);

  // ---------- 2. RIGHT: Real-Time 3D Wing & Center Fuel Tank Cutaway ----------
  const tGroup = new THREE.Group();
  tGroup.position.set(2.35, -0.15, 0);
  scene.add(tGroup);

  function buildTank(x, w, h, d) {
    const grp = new THREE.Group(); grp.position.set(x, 0.0, 0); tGroup.add(grp);
    const shell = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matGlass);
    grp.add(shell);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), new THREE.LineBasicMaterial({ color: 0x64748B, transparent: true, opacity: 0.72 }));
    grp.add(edges);
    // Floor frame
    const tray = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.10, d + 0.08), matMetal);
    tray.position.y = -h / 2 - 0.05; tray.receiveShadow = true; grp.add(tray);
    // Live liquid volume scaled in Y from bottom
    const liqGeo = new THREE.BoxGeometry(w - 0.08, h - 0.08, d - 0.08);
    liqGeo.translate(0, (h - 0.08) / 2, 0);
    const liq = new THREE.Mesh(liqGeo, matFuel.clone());
    liq.position.y = -h / 2 + 0.04;
    grp.add(liq);
    // Label card above tank
    const lc = makeTankLabelCanvas();
    const lMesh = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(1.55, w * 0.96), 0.42), new THREE.MeshBasicMaterial({ map: lc.tex }));
    lMesh.position.set(0, h / 2 + 0.34, 0.15);
    grp.add(lMesh);
    return { grp, liq, lc, h, w };
  }

  const tankM1 = buildTank(-2.45, 1.95, 1.50, 1.35);
  const tankCtr = buildTank(0.0, 2.35, 1.72, 1.55);
  const tankM2 = buildTank(2.45, 1.95, 1.50, 1.35);

  // 6 Physical Spinning AC Boost Pumps inside the tanks
  const pumpPos = {
    m1a: [-2.85, -0.58, 0.15], m1f: [-2.05, -0.58, 0.15],
    ctrL: [-0.55, -0.68, 0.15], ctrR: [0.55, -0.68, 0.15],
    m2f: [2.05, -0.58, 0.15], m2a: [2.85, -0.58, 0.15]
  };
  const pumpMeshes = {};
  for (const [id, [px, py, pz]] of Object.entries(pumpPos)) {
    const pg = new THREE.Group(); pg.position.set(px, py, pz); tGroup.add(pg);
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.22, 18), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.32 }));
    pg.add(housing);
    const imp = new THREE.Group(); imp.position.y = 0.13;
    imp.add(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.06), matChrome));
    imp.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.28), matChrome));
    pg.add(imp);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.025, 8, 20).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x22C55E }));
    ring.position.y = 0.10; pg.add(ring);
    pumpMeshes[id] = { imp, ring };
  }

  // Transparent Manifold Piping + Crossfeed + Engines
  function makePipe(pts, r = 0.065) {
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, r, 10, false), matPipeGlass);
    tGroup.add(mesh);
    return curve;
  }
  const curveL = makePipe([[-2.45, -0.75, 0], [-2.45, -1.25, 0], [-2.45, -1.85, 0.45], [-2.45, -1.85, 1.45]]);
  const curveR = makePipe([[2.45, -0.75, 0], [2.45, -1.25, 0], [2.45, -1.85, 0.45], [2.45, -1.85, 1.45]]);
  const curveCL = makePipe([[-0.55, -0.82, 0], [-0.55, -1.25, 0], [-2.45, -1.25, 0]]);
  const curveCR = makePipe([[0.55, -0.82, 0], [0.55, -1.25, 0], [2.45, -1.25, 0]]);
  const curveXfeed = makePipe([[-2.45, -1.25, 0.02], [2.45, -1.25, 0.02]], 0.06);
  const curveScav = makePipe([[-0.85, -0.65, -0.25], [-1.55, -0.35, -0.25], [-2.05, 0.10, -0.25]], 0.042);

  // Physical Rotating Valves (ENG 1/2, SPAR 1/2, CROSSFEED)
  function makeValve(x, y, z, col = 0x38BDF8) {
    const g = new THREE.Group(); g.position.set(x, y, z); tGroup.add(g);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 16).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1E293B, metalness: 0.7, roughness: 0.35 }));
    g.add(body);
    const disc = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.22), new THREE.MeshBasicMaterial({ color: col }));
    disc.position.z = 0.02; g.add(disc);
    return { g, disc };
  }
  const vMeshes = {
    spar1: makeValve(-2.45, -1.52, 0.16),
    eng1:  makeValve(-2.45, -1.85, 0.92),
    spar2: makeValve(2.45, -1.52, 0.16),
    eng2:  makeValve(2.45, -1.85, 0.92),
    xfeed: makeValve(0.0, -1.25, 0.06, 0xF59E0B)
  };

  // Stylized Engine 1 & Engine 2 nacelles
  const engGlows = {};
  [[-2.45, 1], [2.45, 2]].forEach(([ex, num]) => {
    const eg = new THREE.Group(); eg.position.set(ex, -1.85, 1.72); tGroup.add(eg);
    eg.add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.65, 20).rotateX(Math.PI / 2), matMetal));
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.16, 0.12, 18).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x22C55E }));
    core.position.z = 0.30; eg.add(core);
    engGlows[num] = core.material;
  });

  // Animated Flowing Fuel Pulses along manifolds (InstancedMesh)
  const PULSE_N = 8;
  const pGeo = new THREE.SphereGeometry(0.052, 8, 8);
  function makeFlowStream(curve, colorHex) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    const inst = new THREE.InstancedMesh(pGeo, mat, PULSE_N);
    tGroup.add(inst);
    return { inst, curve, mat, active: false, dir: 1 };
  }
  const flows = {
    L: makeFlowStream(curveL, 0xF59E0B),
    R: makeFlowStream(curveR, 0xF59E0B),
    CL: makeFlowStream(curveCL, 0xFBBF24),
    CR: makeFlowStream(curveCR, 0xFBBF24),
    XF: makeFlowStream(curveXfeed, 0x38BDF8),
    SC: makeFlowStream(curveScav, 0xA855F7)
  };

  // Suction Feed Air Bubbles (visible when boost pumps OFF in climb!)
  const BUB_N = 26;
  const bubInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.036, 7, 7), new THREE.MeshBasicMaterial({ color: 0xE0F2FE, transparent: true, opacity: 0.72 }), BUB_N);
  tGroup.add(bubInst);

  // Imbalance Banner above Center Tank
  const imbalLC = makeTankLabelCanvas();
  const imbalMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.44), new THREE.MeshBasicMaterial({ map: imbalLC.tex, transparent: true }));
  imbalMesh.position.set(0, 1.92, 0.16); tGroup.add(imbalMesh);

  // ---------- Camera Orbit / Presets / Tap-vs-Drag ----------
  const curTarget = new THREE.Vector3(-0.05, 0.05, 0.25);
  const goalTarget = curTarget.clone();
  const curPos = new THREE.Vector3(-0.05, 1.45, 14.4);
  const goalPos = curPos.clone();
  let zoomDist = 14.4;

  function setPreset(p) {
    if (p === 'both')   { goalTarget.set(-0.05, 0.05, 0.25); goalPos.set(-0.05, 1.45, 14.4); }
    else if (p === 'panel')  { goalTarget.set(-3.35, 0.12, 0.35); goalPos.set(-1.65, 0.35, 8.6); }
    else if (p === 'tanks')  { goalTarget.set(2.35, 0.15, 0.15); goalPos.set(2.35, 1.15, 9.2); }
    else if (p === 'valves') { goalTarget.set(2.35, -1.45, 0.65); goalPos.set(2.35, 1.2, 6.6); }
    zoomDist = goalPos.distanceTo(goalTarget);
  }

  let dragging = false, moved = 0, lx = 0, ly = 0;
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  const onDown = e => { dragging = true; moved = 0; lx = e.clientX; ly = e.clientY; try { canvas.setPointerCapture(e.pointerId); } catch {} };
  const onMove = e => {
    if (!dragging) return;
    const dx = e.clientX - lx, dy = e.clientY - ly;
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 5) {
      const off = new THREE.Vector3().subVectors(goalPos, goalTarget);
      const yaw = Math.atan2(off.x, off.z) - dx * 0.0055;
      const pit = Math.max(-0.15, Math.min(1.05, Math.asin(Math.max(-0.95, Math.min(0.95, off.y / Math.max(0.01, off.length())))) + dy * 0.0055));
      goalPos.set(goalTarget.x + Math.sin(yaw) * Math.cos(pit) * zoomDist, goalTarget.y + Math.sin(pit) * zoomDist, goalTarget.z + Math.cos(yaw) * Math.cos(pit) * zoomDist);
    }
    lx = e.clientX; ly = e.clientY;
  };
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
    const dir = new THREE.Vector3().subVectors(goalPos, goalTarget).normalize();
    zoomDist = Math.max(4.0, Math.min(18.0, zoomDist + e.deltaY * 0.008));
    goalPos.copy(goalTarget).addScaledVector(dir, zoomDist);
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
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

    // Scavenge jet transfer: Center -> Main 1 when Center < 50% and Main 1 < 75%
    const scavActive = sim.tanks.ctr > 0.01 && sim.tanks.ctr < 0.50 && sim.tanks.m1 < 0.78 && (m1On || sim.rate > 0);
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

    // Spinning AC boost pumps
    for (const [id, pm] of Object.entries(pumpMeshes)) {
      const failed = sim.conds.pumpfail === id.toLowerCase();
      const running = sim.toggles[id] === 'down' && !failed && (id.startsWith('ctr') ? sim.tanks.ctr > 0.01 : (id.startsWith('m1') ? sim.tanks.m1 > 0.01 : sim.tanks.m2 > 0.01));
      if (running) pm.imp.rotation.y += dt * 10.5;
      pm.ring.material.color.setHex(failed ? 0xEF4444 : (running ? 0x22C55E : 0x475569));
    }

    // Rotating physical valve butterflies
    for (const [k, vm] of Object.entries(vMeshes)) {
      vm.disc.rotation.z = sim.valveProg[k] * (Math.PI / 2);
      vm.disc.material.color.setHex(sim.valves[k] === 'transit' ? 0xF59E0B : (sim.valveProg[k] > 0.5 ? 0x22C55E : 0x38BDF8));
    }

    // Engine glow states
    engGlows[1].color.setHex(fs.e1Run ? 0x22C55E : (sim.conds.fire1 === 'up' ? 0xEF4444 : 0x334155));
    engGlows[2].color.setHex(fs.e2Run ? 0x22C55E : (sim.conds.fire2 === 'up' ? 0xEF4444 : 0x334155));

    // Animated fuel stream pulses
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
        let u = (tSec * 0.45 * (fl.dir || 1) + i / PULSE_N) % 1;
        if (u < 0) u += 1;
        fl.curve.getPointAt(u, dum.position);
        dum.rotation.set(0, 0, 0); dum.scale.setScalar(1); dum.updateMatrix();
        fl.inst.setMatrixAt(i, dum.matrix);
      }
      fl.inst.instanceMatrix.needsUpdate = true;
    }

    // Suction-feed air bubbles when boost pumps are OFF and engine runs
    const suctionShow = (fs.e1Run && !fs.m1On && !fs.ctrOnL && !fs.xfOpen) || (fs.e2Run && !fs.m2On && !fs.ctrOnR && !fs.xfOpen);
    bubInst.visible = suctionShow;
    if (suctionShow) {
      const sideX = (fs.e1Run && !fs.m1On) ? -2.45 : 2.45;
      const altScale = Math.max(0.3, sim.altFt / 38000);
      for (let i = 0; i < BUB_N; i++) {
        const bp = ((tSec * (0.4 + altScale * 0.9) + i * 0.17) % 1);
        dum.position.set(sideX + Math.sin(i * 2.1 + tSec * 3) * 0.48, -0.65 + bp * 1.15, (i % 5 - 2) * 0.18);
        dum.scale.setScalar(0.55 + altScale * 0.75); dum.updateMatrix();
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

    curTarget.lerp(goalTarget, 0.14);
    curPos.lerp(goalPos, 0.14);
    camera.position.copy(curPos);
    camera.lookAt(curTarget);
    renderer.render(scene, camera);
  }

  ctrlRef = {
    webgl: true,
    applyBeat,
    setPreset,
    togglePump(id) { sim.toggles[id] = sim.toggles[id] === 'down' ? 'up' : 'down'; snd('toggle'); onUpdate(snapshot()); },
    toggleCrossfeed() { sim.knobs.xfeed = sim.knobs.xfeed === 'OPEN' ? 'CLOSED' : 'OPEN'; snd('knob'); onUpdate(snapshot()); },
    setCond(k, v) { sim.conds[k] = v; snd(k.startsWith('fire') ? 'guard' : 'button'); onUpdate(snapshot()); },
    setVariant(v) { sim.variant = v === 'ng' ? 'ng' : 'max'; onUpdate(snapshot()); },
    setRate(r) { sim.rate = +r; onUpdate(snapshot()); },
    setAlt(a) { sim.altFt = +a; onUpdate(snapshot()); },
    setTemp(t) { sim.tempC = +t; onUpdate(snapshot()); },
    refuel() { sim.tanks = { m1: 1, ctr: 0.72, m2: 1 }; sim.conds.ctrfuel = 'yes'; onUpdate(snapshot()); },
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
