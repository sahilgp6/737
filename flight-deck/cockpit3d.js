// Interactive 3D B737 NG & MAX Flight Deck navigator, NG<->MAX comparator, and Find-It quiz stage.
// Reuses vendor/three r170 + RoomEnvironment (already precached in sw.js) with zero extra deps.
import * as THREE from './vendor/three/three.module.min.js';
import { RoomEnvironment } from './vendor/three/RoomEnvironment.js';

const STATE_HEX = {
  dim: 0x5c636a,
  mid: 0xeae7e1,
  amb: 0xf59e0b,
  grn: 0x22c55e,
  sel: 0x38bdf8,
  hit: 0x22c55e,
  miss: 0xef4444
};

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeMicroMaps(w = 512, h = 512, seed = 42) {
  const rng = mulberry32(seed);
  const cR = document.createElement('canvas'); cR.width = w; cR.height = h;
  const cB = document.createElement('canvas'); cB.width = w; cB.height = h;
  const gr = cR.getContext('2d'), gb = cB.getContext('2d');
  gr.fillStyle = '#9e9e9e'; gr.fillRect(0, 0, w, h);
  gb.fillStyle = '#808080'; gb.fillRect(0, 0, w, h);
  for (let i = 0; i < 1600; i++) {
    const a = rng() * 0.08, hi = rng() > 0.5;
    gr.fillStyle = hi ? `rgba(235,235,235,${a * 2})` : `rgba(60,60,60,${a * 2})`;
    gb.fillStyle = hi ? `rgba(220,220,220,${a * 2.4})` : `rgba(40,40,40,${a * 2.4})`;
    const x = rng() * w, y = rng() * h, l = 30 + rng() * 160;
    gr.fillRect(x, y, l, 1); gb.fillRect(x, y, l, 1);
  }
  const rTex = new THREE.CanvasTexture(cR); rTex.wrapS = rTex.wrapT = THREE.RepeatWrapping;
  const bTex = new THREE.CanvasTexture(cB); bTex.wrapS = bTex.wrapT = THREE.RepeatWrapping;
  return { roughnessMap: rTex, bumpMap: bTex };
}

function makeBevelBox(w, h, r, depth) {
  const s = new THREE.Shape(), hw = w / 2, hh = h / 2;
  s.moveTo(-hw + r, -hh); s.lineTo(hw - r, -hh); s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r); s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh); s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r); s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 2 });
  g.center();
  return g;
}

function makeFloorTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#141618'; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = 'rgba(255,255,255,0.035)'; g.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(8, 8);
  return t;
}

function makePlateLabelTex(title, sub) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#111214'; g.fillRect(0, 0, 512, 128);
  g.fillStyle = '#EAE7E1'; g.font = '700 46px ui-monospace, SFMono-Regular, Menlo, monospace';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(title, 256, 52);
  g.fillStyle = '#8F9499'; g.font = '700 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  g.fillText(sub, 256, 98);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function loadImg(url) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

function rectBorderGeo(w, h, pad = 0.02) {
  const x = w / 2 + pad, y = h / 2 + pad;
  return new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-x, -y, 0), new THREE.Vector3(x, -y, 0),
    new THREE.Vector3(x, y, 0), new THREE.Vector3(-x, y, 0),
    new THREE.Vector3(-x, -y, 0)
  ]);
}

// High-resolution non-WebGL poster fallback with aligned clickable hotspots & diff pins.
function mountPosterFallback(container, data, opts) {
  const {
    base = 'assets/cockpit3d/',
    zoneStates = {},
    mode = 'explore', // explore | diffs | find
    initialPreset = 'compare',
    initialZone = null,
    onSelectZone = () => {},
    onSelectDiff = () => {},
    onPickFind = () => {}
  } = opts;
  let curMode = mode, curSelZone = initialZone, curSelDiff = null, bayView = initialPreset === 'ng' || initialPreset === 'max' ? initialPreset : 'both';
  let curDeck = 'ovh';

  const wrap = document.createElement('div');
  wrap.className = 'c3d-fb';
  container.innerHTML = '';
  container.appendChild(wrap);

  function render() {
    const fams = bayView === 'both' ? ['ng', 'max'] : [bayView];
    const deckBar = ['ovh', 'mip', 'ped'].map(d => `<button type="button" class="chip" data-fb-deck="${d}" aria-pressed="${d === curDeck}">${{ ovh: 'Overhead', mip: 'MIP', ped: 'Pedestal' }[d]}</button>`).join('');
    wrap.innerHTML = `<div class="c3d-fb-note">Interactive high-res poster view · WebGL unavailable on this viewer</div>
      <div class="pills" style="margin:6px 0 8px">${deckBar}</div>
      <div class="c3d-fb-grid ${fams.length === 2 ? 'two' : 'one'}">${fams.map(fam => {
        const zones = curMode === 'diffs' ? '' : (data.zones || []).filter(z => z.deck === curDeck).map(z => {
          const [u0, v0, u1, v1] = z.rect[fam];
          const st = curMode === 'find' ? 'find' : (zoneStates[z.id] || 'dim');
          const sel = curSelZone === z.id ? ' sel' : '';
          return `<button type="button" class="c3d-fb-z st-${st}${sel}" data-fb-z="${z.id}" data-fb-v="${fam}" style="left:${u0 * 100}%;top:${v0 * 100}%;width:${(u1 - u0) * 100}%;height:${(v1 - v0) * 100}%" aria-label="${fam.toUpperCase()} ${z.label}"><span>${curMode === 'find' ? '' : z.short}</span></button>`;
        }).join('');
        const pins = curMode === 'diffs' ? (data.diffs || []).filter(d => d.deck === curDeck).map((d, i) => {
          const [u, v] = fam === 'ng' ? d.ngPt : d.maxPt;
          const sel = curSelDiff === d.id ? ' sel' : '';
          return `<button type="button" class="c3d-fb-pin${sel}" data-fb-d="${d.id}" style="left:${u * 100}%;top:${v * 100}%" aria-label="${d.title}">${i + 1}</button>`;
        }).join('') : '';
        return `<div class="c3d-fb-bay"><div class="c3d-fb-lbl">${fam === 'ng' ? 'B737 NG' : 'B737 MAX'}</div><div class="c3d-fb-imgwrap"><img src="${base}${fam}_${curDeck}_alb.jpg" alt="${fam.toUpperCase()} ${curDeck} panel">${zones}${pins}</div></div>`;
      }).join('')}</div>`;
    wrap.querySelectorAll('[data-fb-deck]').forEach(b => b.onclick = () => { curDeck = b.dataset.fbDeck; render(); });
    wrap.querySelectorAll('[data-fb-z]').forEach(b => b.onclick = () => {
      const z = data.zones.find(x => x.id === b.dataset.fbZ);
      if (!z) return;
      if (curMode === 'find') onPickFind(z.id, b.dataset.fbV);
      else { curSelZone = z.id; render(); onSelectZone(z, b.dataset.fbV); }
    });
    wrap.querySelectorAll('[data-fb-d]').forEach(b => b.onclick = () => {
      const d = data.diffs.find(x => x.id === b.dataset.fbD);
      if (!d) return;
      curSelDiff = d.id; render(); onSelectDiff(d);
    });
  }
  render();

  return {
    webgl: false,
    setMode(m) { curMode = m; curSelDiff = null; render(); },
    setPreset(p) {
      if (p === 'ng' || p === 'max') bayView = p;
      else if (p === 'compare') bayView = 'both';
      else if (['ovh', 'mip', 'ped'].includes(p)) curDeck = p;
      render();
    },
    focusZone(id, fam) {
      const z = data.zones.find(x => x.id === id);
      if (!z) return;
      curDeck = z.deck;
      curSelZone = id;
      if (fam === 'ng' || fam === 'max') bayView = fam;
      render();
    },
    focusDiff(id) {
      const d = data.diffs.find(x => x.id === id);
      if (!d) return;
      curMode = 'diffs';
      curDeck = d.deck;
      curSelDiff = id;
      bayView = 'both';
      render();
    },
    setNight() {},
    setDof() {},
    setZoneStates(s) { Object.assign(zoneStates, s); render(); },
    flashFindResult() {},
    getStats() { return 'Poster 2D fallback (WebGL unavailable)'; },
    dispose() { container.innerHTML = ''; }
  };
}

export async function mountCockpit3D(container, data, opts = {}) {
  const {
    base = 'assets/cockpit3d/',
    night = true,
    dof = true,
    mode = 'explore', // explore | diffs | find
    initialPreset = 'compare',
    initialZone = null,
    initialDiff = null,
    zoneStates = {},
    onSelectZone = () => {},
    onSelectDiff = () => {},
    onPickFind = () => {},
    onStats = () => {}
  } = opts;

  container.innerHTML = '';
  const canvas = document.createElement('canvas');
  canvas.className = 'c3d-canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Interactive 3D Boeing 737 NG and MAX cockpit');
  container.appendChild(canvas);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    return mountPosterFallback(container, data, opts);
  }

  let disposed = false;
  const maxAniso = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4;
  const isMobile = Math.min(window.innerWidth || 800, window.innerHeight || 600) < 640;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0B0C0E');
  scene.fog = new THREE.Fog('#0B0C0E', 18, 44);
  let envTex = null;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.5;
    pmrem.dispose();
  } catch (e) {}

  const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.2, 65);
  const keyLight = new THREE.DirectionalLight(0xFFF3E2, 1.85);
  keyLight.position.set(2.5, 9.5, 9.0);
  keyLight.castShadow = true;
  const shSize = isMobile ? 1024 : 2048;
  keyLight.shadow.mapSize.set(shSize, shSize);
  Object.assign(keyLight.shadow.camera, { near: 1, far: 30, left: -12, right: 12, top: 8, bottom: -6 });
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.025;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xB8CCE2, 0.9);
  rimLight.position.set(-7, 5, -6);
  scene.add(rimLight);
  const hemi = new THREE.HemisphereLight(0x6E7882, 0x16181A, 0.34);
  scene.add(hemi);

  const micro = makeMicroMaps(512, 512, 737);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 42),
    new THREE.MeshStandardMaterial({ map: makeFloorTex(), roughnessMap: micro.roughnessMap, metalness: 0.25, roughness: 0.72 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.35;
  floor.receiveShadow = true;
  scene.add(floor);

  const matHousing = new THREE.MeshStandardMaterial({ color: 0x26292D, roughnessMap: micro.roughnessMap, bumpMap: micro.bumpMap, bumpScale: 0.006, metalness: 0.42, roughness: 0.56 });
  const matSteel = new THREE.MeshStandardMaterial({ color: 0xB8BEC4, roughnessMap: micro.roughnessMap, metalness: 0.88, roughness: 0.26 });
  const matGripWhite = new THREE.MeshPhysicalMaterial({ color: 0xECE8DF, metalness: 0.06, roughness: 0.38, clearcoat: 0.25 });
  const matBakelite = new THREE.MeshPhysicalMaterial({ color: 0x1E2023, metalness: 0.08, roughness: 0.46, clearcoat: 0.25 });
  const matFireRed = new THREE.MeshPhysicalMaterial({ color: 0xB82018, emissive: 0xE6261A, emissiveIntensity: 0.62, metalness: 0.12, roughness: 0.34, clearcoat: 0.25 });
  const matGlass = new THREE.MeshPhysicalMaterial({ color: 0xDDEAF5, transparent: true, opacity: 0.045, roughness: 0.08, metalness: 0.08, clearcoat: 0.75 });

  // Load all 12 full-res textures in parallel
  const keys = ['ng_ovh_alb', 'ng_ovh_em', 'ng_mip_alb', 'ng_mip_em', 'ng_ped_alb', 'ng_ped_em', 'max_ovh_alb', 'max_ovh_em', 'max_mip_alb', 'max_mip_em', 'max_ped_alb', 'max_ped_em'];
  const imgs = {};
  const textures = {};
  await Promise.all(keys.map(async k => {
    const img = await loadImg(`${base}${k}.jpg`);
    imgs[k] = img;
    const tx = new THREE.Texture(img);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.anisotropy = Math.min(8, maxAniso);
    tx.needsUpdate = true;
    textures[k] = tx;
  }));

  if (disposed) {
    Object.values(textures).forEach(t => t.dispose());
    envTex?.dispose();
    renderer.dispose();
    return null;
  }

  const dummy = new THREE.Object3D();
  const screwGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.025, 8); screwGeo.rotateX(Math.PI / 2);
  const knobGeo = new THREE.CylinderGeometry(0.05, 0.056, 0.09, 18); knobGeo.rotateX(Math.PI / 2);
  const screwMats = [], knobMats = [], allEmissives = [], spillLights = [];
  const zoneHitMeshes = [];   // invisible raycast planes
  const zoneRecords = [];     // { z, fam, border, fill }
  const diffRecords = [];     // { d, fam, mesh, ring }
  const bayRefs = {};         // bayRefs[fam][deck] = { grp, w, h, zFace }

  function regScrews(obj, w, h, zOff) {
    obj.updateWorldMatrix(true, false);
    const m = new THREE.Matrix4();
    [[-w/2+0.09, h/2-0.09],[w/2-0.09, h/2-0.09],[-w/2+0.09,-h/2+0.09],[w/2-0.09,-h/2+0.09],[0,h/2-0.09],[0,-h/2+0.09]].forEach((pt, idx) => {
      dummy.position.set(pt[0], pt[1], zOff); dummy.rotation.set(0, 0, idx * 0.5); dummy.scale.setScalar(1); dummy.updateMatrix();
      m.multiplyMatrices(obj.matrixWorld, dummy.matrix); screwMats.push(m.clone());
    });
  }
  function regKnobs(obj, xs, y, zOff) {
    obj.updateWorldMatrix(true, false);
    const m = new THREE.Matrix4();
    xs.forEach(x => {
      dummy.position.set(x, y, zOff); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1); dummy.updateMatrix();
      m.multiplyMatrices(obj.matrixWorld, dummy.matrix); knobMats.push(m.clone());
    });
  }

  function makePosterPanel(albTex, emTex, w, h, depth) {
    const grp = new THREE.Group();
    const body = new THREE.Mesh(makeBevelBox(w + 0.14, h + 0.14, 0.06, depth), matHousing);
    body.castShadow = true; body.receiveShadow = true; grp.add(body);
    const mat = new THREE.MeshStandardMaterial({
      map: albTex, emissive: new THREE.Color(0xFFFFFF), emissiveMap: emTex, emissiveIntensity: 1.25,
      roughnessMap: micro.roughnessMap, bumpMap: micro.bumpMap, bumpScale: 0.006, metalness: 0.16, roughness: 0.58
    });
    allEmissives.push(mat);
    const zFace = depth / 2 + 0.038;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    face.position.z = zFace; face.receiveShadow = true; grp.add(face);
    return { grp, w, h, zFace };
  }

  function buildBay(fam, tag, sub, xPos) {
    const bay = new THREE.Group(); bay.position.set(xPos, 0, 0); scene.add(bay);
    bayRefs[fam] = {};

    const mipImg = imgs[`${fam}_mip_alb`];
    const mipW = 5.6, mipH = +(mipW * mipImg.naturalHeight / mipImg.naturalWidth).toFixed(3);
    const mipP = makePosterPanel(textures[`${fam}_mip_alb`], textures[`${fam}_mip_em`], mipW, mipH, 0.34);
    mipP.grp.position.set(0, 0.28, 0); bay.add(mipP.grp);
    bayRefs[fam].mip = mipP;

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(mipW * 0.88, mipH * 0.54), matGlass);
    glass.position.set(0, -0.06, mipP.zFace + 0.006); mipP.grp.add(glass);

    const brow = new THREE.Mesh(makeBevelBox(mipW + 0.24, 0.13, 0.04, 0.62), matBakelite);
    brow.position.set(0, mipH / 2 + 0.10, 0.20); brow.castShadow = true; brow.receiveShadow = true; mipP.grp.add(brow);

    const mipSpill = new THREE.PointLight(0x6AB8FF, 0.82, 5.2, 2.0);
    mipSpill.position.set(0, -0.55, 1.35); bay.add(mipSpill); spillLights.push(mipSpill);

    const ovhImg = imgs[`${fam}_ovh_alb`];
    const ovhH = 3.58, ovhW = +(ovhH * ovhImg.naturalWidth / ovhImg.naturalHeight).toFixed(3);
    const ovhP = makePosterPanel(textures[`${fam}_ovh_alb`], textures[`${fam}_ovh_em`], ovhW, ovhH, 0.26);
    ovhP.grp.position.set(0, 2.68, 0.96); ovhP.grp.rotation.x = 0.78; bay.add(ovhP.grp);
    bayRefs[fam].ovh = ovhP;

    [-1.02, 1.02].forEach(sx => {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 2.0), matHousing);
      st.position.set(sx, 2.40, -0.25); st.castShadow = true; bay.add(st);
    });

    const pedImg = imgs[`${fam}_ped_alb`];
    const pedH = 3.55, pedW = +(pedH * pedImg.naturalWidth / pedImg.naturalHeight).toFixed(3);
    const pedP = makePosterPanel(textures[`${fam}_ped_alb`], textures[`${fam}_ped_em`], pedW, pedH, 0.28);
    pedP.grp.position.set(0, -1.62, 1.88); pedP.grp.rotation.x = -1.16; bay.add(pedP.grp);
    bayRefs[fam].ped = pedP;

    // 3D physical throttle levers + trim wheels + Fire Handles
    const leverGrp = new THREE.Group(); leverGrp.position.set(0, 0.56, 0.19); pedP.grp.add(leverGrp);
    [-0.13, 0.13].forEach(lx => {
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.54, 0.05), matSteel);
      shaft.position.set(lx, 0.16, 0.21); shaft.rotation.x = -0.40; shaft.castShadow = true; leverGrp.add(shaft);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.19, 16), matGripWhite);
      grip.rotation.z = Math.PI / 2; grip.position.set(lx, 0.35, 0.39); grip.castShadow = true; leverGrp.add(grip);
    });
    [-0.76, 0.76].forEach(wx => {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.10, 28), matBakelite);
      wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, 0, 0.05); wheel.castShadow = true; wheel.receiveShadow = true; leverGrp.add(wheel);
    });
    [-0.29, 0.0, 0.29].forEach(fx => {
      const fh = new THREE.Mesh(makeBevelBox(0.082, 0.21, 0.018, 0.072), matFireRed);
      fh.position.set(fx, -0.09, 0.22); fh.castShadow = true; pedP.grp.add(fh);
    });
    const fireSpill = new THREE.PointLight(0xFF3A2A, 0.28, 1.8, 2.0);
    fireSpill.position.set(0, -0.09, 0.52); pedP.grp.add(fireSpill); spillLights.push(fireSpill);

    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.65),
      new THREE.MeshStandardMaterial({ map: makePlateLabelTex(tag, sub), roughness: 0.72, metalness: 0.12 })
    );
    plate.rotation.x = -Math.PI / 2; plate.position.set(0, -2.33, 3.65); plate.receiveShadow = true; bay.add(plate);

    bay.updateMatrixWorld(true);
    regScrews(mipP.grp, mipW, mipH, mipP.zFace + 0.015);
    regScrews(ovhP.grp, ovhW, ovhH, ovhP.zFace + 0.015);
    regScrews(pedP.grp, pedW, pedH, pedP.zFace + 0.015);
    regKnobs(mipP.grp, [-1.52, -0.82, -0.34, 0.14, 0.72, 1.52], mipH * 0.40, mipP.zFace + 0.025);
  }

  buildBay('ng', 'B737 NG', '6-DISPLAY · CFM56-7', -3.85);
  buildBay('max', 'B737 MAX', '4-DISPLAY · LEAP-1B', 3.85);

  const screwInst = new THREE.InstancedMesh(screwGeo, matSteel, screwMats.length);
  screwMats.forEach((m, i) => screwInst.setMatrixAt(i, m));
  screwInst.instanceMatrix.needsUpdate = true;
  scene.add(screwInst);

  const knobInst = new THREE.InstancedMesh(knobGeo, matSteel, knobMats.length);
  knobInst.castShadow = true;
  knobMats.forEach((m, i) => knobInst.setMatrixAt(i, m));
  knobInst.instanceMatrix.needsUpdate = true;
  scene.add(knobInst);

  // Build raycasted hotspot zones on BOTH bays from exact normalized poster coordinates
  const hitGeo = new THREE.PlaneGeometry(1, 1);
  for (const fam of ['ng', 'max']) {
    for (const z of (data.zones || [])) {
      const ref = bayRefs[fam]?.[z.deck];
      if (!ref || !z.rect?.[fam]) continue;
      const [u0, v0, u1, v1] = z.rect[fam];
      const zw = (u1 - u0) * ref.w;
      const zh = (v1 - v0) * ref.h;
      const lx = ((u0 + u1) / 2 - 0.5) * ref.w;
      const ly = (0.5 - (v0 + v1) / 2) * ref.h;
      const lz = ref.zFace + 0.026;

      const fillMat = new THREE.MeshBasicMaterial({ color: STATE_HEX.dim, transparent: true, opacity: 0.12, depthWrite: false });
      const fill = new THREE.Mesh(hitGeo, fillMat);
      fill.position.set(lx, ly, lz);
      fill.scale.set(zw, zh, 1);
      fill.userData = { zoneId: z.id, fam, zone: z };
      ref.grp.add(fill);
      zoneHitMeshes.push(fill);

      const borderMat = new THREE.LineBasicMaterial({ color: STATE_HEX.dim, transparent: true, opacity: 0.78 });
      const border = new THREE.Line(rectBorderGeo(zw, zh, 0.015), borderMat);
      border.position.set(lx, ly, lz + 0.008);
      ref.grp.add(border);

      zoneRecords.push({ z, fam, fill, border, baseZ: lz });
    }
  }

  // Paired NG <-> MAX Difference Pins
  const pinGeo = new THREE.SphereGeometry(0.11, 16, 16);
  const ringGeo = new THREE.RingGeometry(0.14, 0.19, 28);
  const diffHitMeshes = [];
  for (const d of (data.diffs || [])) {
    for (const fam of ['ng', 'max']) {
      const ref = bayRefs[fam]?.[d.deck];
      if (!ref) continue;
      const pt = fam === 'ng' ? d.ngPt : d.maxPt;
      const lx = (pt[0] - 0.5) * ref.w;
      const ly = (0.5 - pt[1]) * ref.h;
      const lz = ref.zFace + 0.10;
      const meshMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.95 });
      const mesh = new THREE.Mesh(pinGeo, meshMat);
      mesh.position.set(lx, ly, lz);
      mesh.userData = { diffId: d.id, fam, diff: d };
      ref.grp.add(mesh);
      diffHitMeshes.push(mesh);

      const ringMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(lx, ly, lz - 0.02);
      ref.grp.add(ring);

      diffRecords.push({ d, fam, mesh, ring });
    }
  }

  // Optional sharp-band Depth of Field (GLSL ES 1.00 compatible + ACES/sRGB parity)
  let rt = null, postScene = null, postCam = null, dofU = null, dofSupported = false;
  let rtW = 640, rtH = 360;
  try {
    if (renderer.capabilities.isWebGL2) {
      rt = new THREE.WebGLRenderTarget(rtW, rtH, {
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat, type: THREE.UnsignedByteType
      });
      rt.depthTexture = new THREE.DepthTexture(rtW, rtH);
      rt.depthTexture.type = THREE.UnsignedIntType;
      postScene = new THREE.Scene();
      postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      dofU = {
        tColor: { value: rt.texture },
        tDepth: { value: rt.depthTexture },
        uRes: { value: new THREE.Vector2(rtW, rtH) },
        uNear: { value: camera.near }, uFar: { value: camera.far },
        uFocus: { value: 14.0 }, uBand: { value: 2.6 }, uAp: { value: 0.0014 }, uMax: { value: 0.0028 }
      };
      postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        uniforms: dofU,
        toneMapped: true,
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
        fragmentShader: [
          'uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 uRes;',
          'uniform float uNear, uFar, uFocus, uBand, uAp, uMax; varying vec2 vUv;',
          'float linD(float d){ float z=d*2.0-1.0; return (2.0*uNear*uFar)/(uFar+uNear-z*(uFar-uNear)); }',
          'vec3 tap(vec2 o){ return texture2D(tColor, clamp(vUv + o, 0.002, 0.998)).rgb; }',
          'void main(){',
          '  vec4 b = texture2D(tColor, vUv);',
          '  vec2 q = vUv - 0.5; float vig = 1.0 - dot(q, q) * 0.14;',
          '  if(uMax <= 0.0001){ gl_FragColor = vec4(b.rgb * vig, 1.0);',
          '    #include <tonemapping_fragment>',
          '    #include <colorspace_fragment>',
          '    return; }',
          '  float dist = abs(linD(texture2D(tDepth, vUv).r) - uFocus);',
          '  float coc = clamp(max(0.0, dist - uBand) * uAp, 0.0, uMax);',
          '  if(coc < 0.00015){ gl_FragColor = vec4(b.rgb * vig, 1.0);',
          '    #include <tonemapping_fragment>',
          '    #include <colorspace_fragment>',
          '    return; }',
          '  vec2 s = coc * (1.0 / uRes) * 620.0;',
          '  vec3 acc = b.rgb;',
          '  acc += tap(vec2( 0.00,  1.00) * s); acc += tap(vec2( 0.87,  0.50) * s);',
          '  acc += tap(vec2( 0.87, -0.50) * s); acc += tap(vec2( 0.00, -1.00) * s);',
          '  acc += tap(vec2(-0.87, -0.50) * s); acc += tap(vec2(-0.87,  0.50) * s);',
          '  acc += tap(vec2( 0.35,  0.35) * s); acc += tap(vec2(-0.35, -0.35) * s);',
          '  acc += tap(vec2( 0.35, -0.35) * s); acc += tap(vec2(-0.35,  0.35) * s);',
          '  acc += tap(vec2( 0.55,  0.00) * s); acc += tap(vec2(-0.55,  0.00) * s);',
          '  gl_FragColor = vec4((acc / 13.0) * vig, 1.0);',
          '  #include <tonemapping_fragment>',
          '  #include <colorspace_fragment>',
          '}'
        ].join('\n')
      })));
      dofSupported = true;
    }
  } catch (e) {
    dofSupported = false;
  }

  let curMode = mode, nightSim = night, dofOn = dof;
  let selZoneId = initialZone, selDiffId = initialDiff;
  let flashMap = null; // { rightId, wrongId, until }
  let zoomDist = 15.6;
  const curTarget = new THREE.Vector3(0, 0.5, 0.21);
  const goalTarget = new THREE.Vector3(0, 0.5, 0.21);
  const curCamPos = new THREE.Vector3(0, 1.35, 15.6);
  const goalCamPos = new THREE.Vector3(0, 1.35, 15.6);
  let orbitYaw = 0, orbitPitch = 0, basePresetDist = 15.6;
  let dragging = false, moved = 0, lx = 0, ly = 0;

  function applyLighting() {
    keyLight.intensity = nightSim ? 1.85 : 3.05;
    hemi.intensity = nightSim ? 0.34 : 0.72;
    scene.environmentIntensity = nightSim ? 0.48 : 0.78;
    allEmissives.forEach(m => { m.emissiveIntensity = nightSim ? 1.30 : 0.55; });
    spillLights.forEach((l, i) => { l.intensity = (i % 2 === 0 ? (nightSim ? 0.85 : 0.4) : (nightSim ? 0.28 : 0.14)); });
  }

  function applyOverlays(now = 0) {
    const pulse = 0.55 + 0.45 * Math.sin(now * 0.006);
    for (const r of zoneRecords) {
      if (curMode === 'diffs') {
        r.fill.visible = false;
        r.border.visible = false;
        continue;
      }
      r.fill.visible = true;
      r.border.visible = true;
      if (curMode === 'find') {
        let col = 0x9ca3af, fOp = 0.03, bOp = 0.18;
        if (flashMap && now < flashMap.until) {
          if (r.z.id === flashMap.rightId) { col = STATE_HEX.hit; fOp = 0.32; bOp = 1.0; }
          else if (r.z.id === flashMap.wrongId) { col = STATE_HEX.miss; fOp = 0.30; bOp = 1.0; }
        }
        r.fill.material.color.setHex(col); r.fill.material.opacity = fOp;
        r.border.material.color.setHex(col); r.border.material.opacity = bOp;
        continue;
      }
      const stKey = zoneStates[r.z.id] || 'dim';
      const isSel = selZoneId === r.z.id;
      const col = isSel ? STATE_HEX.sel : (STATE_HEX[stKey] || STATE_HEX.dim);
      r.fill.material.color.setHex(col);
      r.fill.material.opacity = isSel ? (0.16 + 0.10 * pulse) : (stKey === 'dim' ? 0.06 : 0.11);
      r.border.material.color.setHex(col);
      r.border.material.opacity = isSel ? 1.0 : (stKey === 'amb' ? (0.65 + 0.35 * pulse) : 0.72);
    }

    for (const dr of diffRecords) {
      const show = curMode === 'diffs';
      dr.mesh.visible = show;
      dr.ring.visible = show;
      if (!show) continue;
      const isSel = selDiffId === dr.d.id;
      const col = isSel ? STATE_HEX.sel : 0xf59e0b;
      dr.mesh.material.color.setHex(col);
      dr.ring.material.color.setHex(col);
      const sc = isSel ? (1.25 + 0.35 * pulse) : (1.0 + 0.15 * Math.sin(now * 0.004));
      dr.mesh.scale.setScalar(isSel ? 1.25 : 0.92);
      dr.ring.scale.setScalar(sc);
      dr.ring.material.opacity = isSel ? 0.9 : 0.45;
    }
  }

  function worldPointFor(fam, deck, u0, v0, u1, v1) {
    const ref = bayRefs[fam]?.[deck];
    if (!ref) return new THREE.Vector3(0, 0.5, 0.21);
    ref.grp.updateWorldMatrix(true, false);
    const local = new THREE.Vector3(((u0 + u1) / 2 - 0.5) * ref.w, (0.5 - (v0 + v1) / 2) * ref.h, ref.zFace + 0.03);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(ref.grp.getWorldQuaternion(new THREE.Quaternion()));
    return { pos: local.applyMatrix4(ref.grp.matrixWorld), normal };
  }

  function setPreset(p) {
    orbitYaw = 0; orbitPitch = 0;
    if (p === 'compare') { goalTarget.set(0, 0.48, 0.21); goalCamPos.set(0, 1.38, 15.6); }
    else if (p === 'ng') { goalTarget.set(-3.85, 0.42, 0.21); goalCamPos.set(-3.85, 1.0, 8.2); }
    else if (p === 'max') { goalTarget.set(3.85, 0.42, 0.21); goalCamPos.set(3.85, 1.0, 8.2); }
    else if (p === 'ovh') { goalTarget.set(0, 2.7, 0.9); goalCamPos.set(0, 6.2, 12.2); }
    else if (p === 'mip') { goalTarget.set(0, 0.30, 0.21); goalCamPos.set(0, 0.65, 12.2); }
    else if (p === 'ped') { goalTarget.set(0, -1.6, 1.9); goalCamPos.set(0, 4.9, 10.6); }
    basePresetDist = goalCamPos.distanceTo(goalTarget);
    zoomDist = basePresetDist;
  }

  function focusZone(id, fam = 'max') {
    const z = data.zones.find(x => x.id === id);
    if (!z) return;
    selZoneId = id;
    const f = fam === 'ng' || fam === 'max' ? fam : 'max';
    const [u0, v0, u1, v1] = z.rect[f];
    const wp = worldPointFor(f, z.deck, u0, v0, u1, v1);
    const d = z.deck === 'mip' ? 4.4 : 4.1;
    goalTarget.copy(wp.pos);
    goalCamPos.copy(wp.pos).addScaledVector(wp.normal, d);
    orbitYaw = 0; orbitPitch = 0; basePresetDist = d; zoomDist = d;
  }

  function focusDiff(id) {
    const d = data.diffs.find(x => x.id === id);
    if (!d) return;
    curMode = 'diffs';
    selDiffId = id;
    const yOff = d.deck === 'ovh' ? 2.7 : d.deck === 'ped' ? -1.4 : 0.35;
    const zOff = d.deck === 'ovh' ? 0.95 : d.deck === 'ped' ? 1.85 : 0.21;
    const dist = d.deck === 'ovh' ? 12.4 : d.deck === 'ped' ? 10.8 : 13.0;
    goalTarget.set(0, yOff, zOff);
    goalCamPos.set(0, yOff + (d.deck === 'ped' ? 5.6 : 2.1), dist);
    orbitYaw = 0; orbitPitch = 0; basePresetDist = dist; zoomDist = dist;
  }

  function resize() {
    const r = container.getBoundingClientRect();
    const w = Math.max(300, Math.round(r.width || 640));
    const h = Math.max(220, Math.round(r.height || 360));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      rtW = Math.round(w * dpr); rtH = Math.round(h * dpr);
      if (rt) { rt.setSize(rtW, rtH); if (dofU) dofU.uRes.value.set(rtW, rtH); }
    }
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  function pickAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    if (curMode === 'diffs') {
      const hits = raycaster.intersectObjects(diffHitMeshes, false);
      if (hits.length) {
        const { diffId, diff } = hits[0].object.userData;
        selDiffId = diffId;
        onSelectDiff(diff);
      }
      return;
    }
    const hits = raycaster.intersectObjects(zoneHitMeshes, false);
    if (hits.length) {
      const { zoneId, fam, zone } = hits[0].object.userData;
      if (curMode === 'find') {
        onPickFind(zoneId, fam);
      } else {
        selZoneId = zoneId;
        focusZone(zoneId, fam);
        onSelectZone(zone, fam);
      }
    }
  }

  const onDown = e => { dragging = true; moved = 0; lx = e.clientX; ly = e.clientY; try { canvas.setPointerCapture(e.pointerId); } catch {} };
  const onMove = e => {
    if (!dragging) return;
    const dx = e.clientX - lx, dy = e.clientY - ly;
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 5) {
      orbitYaw = Math.max(-0.95, Math.min(0.95, orbitYaw - dx * 0.005));
      orbitPitch = Math.max(-0.35, Math.min(0.65, orbitPitch + dy * 0.005));
      const baseDir = new THREE.Vector3().subVectors(goalCamPos, goalTarget);
      const dist = zoomDist;
      const baseYaw = Math.atan2(baseDir.x, baseDir.z);
      const basePitch = Math.asin(Math.max(-0.95, Math.min(0.95, baseDir.y / Math.max(0.01, baseDir.length()))));
      const ny = baseYaw + orbitYaw;
      const np = Math.max(-0.15, Math.min(1.15, basePitch + orbitPitch));
      goalCamPos.set(
        goalTarget.x + Math.sin(ny) * Math.cos(np) * dist,
        Math.max(-0.8, goalTarget.y + Math.sin(np) * dist),
        goalTarget.z + Math.cos(ny) * Math.cos(np) * dist
      );
      orbitYaw = 0; orbitPitch = 0;
    }
    lx = e.clientX; ly = e.clientY;
  };
  const onUp = e => {
    const wasTap = dragging && moved < 8;
    dragging = false;
    if (wasTap) pickAt(e.clientX, e.clientY);
  };
  const onWheel = e => {
    e.preventDefault();
    const dir = new THREE.Vector3().subVectors(goalCamPos, goalTarget).normalize();
    zoomDist = Math.max(3.2, Math.min(20.0, zoomDist + e.deltaY * 0.008));
    goalCamPos.copy(goalTarget).addScaledVector(dir, zoomDist);
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  if (ro) ro.observe(container);

  applyLighting();
  if (initialDiff) focusDiff(initialDiff);
  else if (initialZone) focusZone(initialZone, initialPreset === 'ng' ? 'ng' : 'max');
  else setPreset(initialPreset);
  curTarget.copy(goalTarget);
  curCamPos.copy(goalCamPos);

  let rafId = 0, lastStatsAt = 0;
  let lastStatsStr = '';
  function tick(now) {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);
    resize();
    curTarget.lerp(goalTarget, 0.14);
    curCamPos.lerp(goalCamPos, 0.14);
    camera.position.copy(curCamPos);
    camera.lookAt(curTarget);
    applyOverlays(now);

    const dist = curCamPos.distanceTo(curTarget);
    const useDof = dofOn && dofSupported && rt && dist > 6.2; // auto-keep ultra-sharp during tight zooms
    let calls = 0, tris = 0;
    if (useDof) {
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        dofSupported = false;
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
      } else {
        calls = renderer.info.render.calls;
        tris = renderer.info.render.triangles;
        dofU.uFocus.value = dist;
        dofU.uBand.value = 2.6;
        dofU.uAp.value = 0.0012;
        dofU.uMax.value = 0.0026;
        renderer.setRenderTarget(null);
        renderer.render(postScene, postCam);
      }
    } else {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      calls = renderer.info.render.calls;
      tris = renderer.info.render.triangles;
    }
    if (now - lastStatsAt > 600) {
      lastStatsAt = now;
      lastStatsStr = `${useDof ? 'WebGL2+DoF' : (dofSupported ? 'WebGL2' : 'WebGL')} · ${calls} draws · ${tris.toLocaleString()} tris`;
      onStats(lastStatsStr);
    }
  }
  rafId = requestAnimationFrame(tick);

  return {
    webgl: true,
    setMode(m) { curMode = m; if (m !== 'diffs') selDiffId = null; },
    setPreset,
    focusZone,
    focusDiff,
    setNight(v) { nightSim = !!v; applyLighting(); },
    setDof(v) { dofOn = !!v; },
    setZoneStates(s) { Object.assign(zoneStates, s); },
    flashFindResult(rightId, wrongId, ms = 1400) { flashMap = { rightId, wrongId, until: performance.now() + ms }; },
    getStats() { return lastStatsStr; },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
      scene.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        const ms = o.material ? [].concat(o.material) : [];
        for (const m of ms) { if (m.map && !Object.values(textures).includes(m.map)) m.map.dispose(); m.dispose(); }
      });
      Object.values(textures).forEach(t => t.dispose());
      micro.roughnessMap.dispose(); micro.bumpMap.dispose();
      rt?.depthTexture?.dispose(); rt?.dispose();
      envTex?.dispose();
      renderer.renderLists.dispose();
      renderer.dispose();
      container.innerHTML = '';
    }
  };
}
