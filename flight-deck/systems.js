// Light logic for the panels, from the 737NG FCOM (Controls and Indicators unless noted).
// Each light rule takes the switch state (st), the conditions (c), valve states (v) and latched faults (L).
// A light value is 0 (off), 'dim' or 1 (bright / on).
const ON = (st, id) => st.toggles[id] === 'down';      // poster switches: up = OFF, down = ON
const OFF = (st, id) => st.toggles[id] === 'up';

export const SYSTEMS = {
  fuel: {
    conds: [
      { id: 'lever1', label: 'Engine 1 start lever', opts: [['CUTOFF', 'CUTOFF'], ['IDLE', 'IDLE']], def: 'CUTOFF' },
      { id: 'lever2', label: 'Engine 2 start lever', opts: [['CUTOFF', 'CUTOFF'], ['IDLE', 'IDLE']], def: 'CUTOFF' },
      { id: 'fire1', label: 'Engine 1 fire switch', opts: [['in', 'In'], ['up', 'Pulled up']], def: 'in' },
      { id: 'fire2', label: 'Engine 2 fire switch', opts: [['in', 'In'], ['up', 'Pulled up']], def: 'in' },
      { id: 'ctrfuel', label: 'Fuel in center tank', opts: [['yes', 'Yes'], ['no', 'No']], def: 'yes' },
      { id: 'pumpfail', label: 'Fuel pump fails', opts: [['none', 'None'], ['m1a', 'No. 1 AFT'], ['m1f', 'No. 1 FWD'], ['m2f', 'No. 2 FWD'], ['m2a', 'No. 2 AFT'], ['ctrl', 'CTR L'], ['ctrr', 'CTR R']], def: 'none' },
      { id: 'filter1', label: 'Engine 1 fuel filter contaminated', chk: true },
      { id: 'filter2', label: 'Engine 2 fuel filter contaminated', chk: true },
      { id: 'xstick', label: 'Crossfeed valve fails to move', chk: true },
    ],
    // valves: open command, and a condition that stops the valve
    valves: {
      eng1: { open: (st, c) => c.lever1 === 'IDLE' && c.fire1 === 'in' }, spar1: { open: (st, c) => c.lever1 === 'IDLE' && c.fire1 === 'in' },
      eng2: { open: (st, c) => c.lever2 === 'IDLE' && c.fire2 === 'in' }, spar2: { open: (st, c) => c.lever2 === 'IDLE' && c.fire2 === 'in' },
      xfeed: { open: st => st.knobs.xfeed === 'OPEN', stuck: c => c.xstick },
    },
    lights(st, c, v) {
      // ENG VALVE CLOSED / SPAR VALVE CLOSED: off open; bright in transit or disagree; dim closed
      const blue = s => s === 'open' ? 0 : s === 'closed' ? 'dim' : 1;
      const pumpLow = id => c.pumpfail === id;
      return {
        eng1: blue(v.eng1), spar1: blue(v.spar1), eng2: blue(v.eng2), spar2: blue(v.spar2),
        // crossfeed VALVE OPEN: off closed; bright in transit or disagree; dim open
        xvalve: v.xfeed === 'open' ? 'dim' : v.xfeed === 'closed' ? 0 : 1,
        fb1: c.filter1 ? 1 : 0, fb2: c.filter2 ? 1 : 0,
        // main tank LOW PRESSURE: on if output pressure low, or switch OFF
        m1a: OFF(st, 'm1a') || pumpLow('m1a') ? 1 : 0, m1f: OFF(st, 'm1f') || pumpLow('m1f') ? 1 : 0,
        m2f: OFF(st, 'm2f') || pumpLow('m2f') ? 1 : 0, m2a: OFF(st, 'm2a') || pumpLow('m2a') ? 1 : 0,
        // center tank LOW PRESSURE: on if output pressure low and switch ON; off if switch OFF
        ctrl: ON(st, 'ctrL') && (c.ctrfuel === 'no' || pumpLow('ctrl')) ? 1 : 0,
        ctrr: ON(st, 'ctrR') && (c.ctrfuel === 'no' || pumpLow('ctrr')) ? 1 : 0,
      };
    },
    // fuel moves along the panel lines: a side has pump pressure and its engine runs; the crossfeed line when the valve is open
    flows(st, c, v) {
      const pr = (ids) => ids.some(id => ON(st, id) && c.pumpfail !== id.toLowerCase());
      const ctr = c.ctrfuel === 'yes' && (ON(st, 'ctrL') && c.pumpfail !== 'ctrl' || ON(st, 'ctrR') && c.pumpfail !== 'ctrr');
      const L = (pr(['m1a', 'm1f']) || ctr) && v.eng1 === 'open', R = (pr(['m2a', 'm2f']) || ctr) && v.eng2 === 'open';
      return { left: L, right: R, xfeed: v.xfeed === 'open' && (L || R) };
    },
    notes: {
      ctrl: 'Center tank pump switch ON with no fuel in the tank gives low output pressure, so the light comes on.',
      ctrr: 'Center tank pump switch ON with no fuel in the tank gives low output pressure, so the light comes on.',
    },
  },

  bleed: {
    conds: [
      { id: 'phase', label: 'Airplane', opts: [['gnd', 'On the ground'], ['slow', 'In flight, flaps not up'], ['cruise', 'In flight, flaps up']], def: 'gnd' },
      { id: 'apu', label: 'APU', opts: [['off', 'Not running'], ['run', 'Running']], def: 'off' },
      { id: 'eng', label: 'Engines', opts: [['run', 'Running'], ['off', 'Shut down']], def: 'run' },
      { id: 'btrip1', label: 'Engine 1 bleed overtemperature or overpressure', chk: true },
      { id: 'btrip2', label: 'Engine 2 bleed overtemperature or overpressure', chk: true },
      { id: 'ptrip1', label: 'Left pack trips off', chk: true },
      { id: 'ptrip2', label: 'Right pack trips off', chk: true },
      { id: 'leak1', label: 'Bleed duct leak, left side', chk: true },
      { id: 'leak2', label: 'Bleed duct leak, right side', chk: true },
    ],
    latches: { bleed1: c => c.btrip1, bleed2: c => c.btrip2, pack1: c => c.ptrip1, pack2: c => c.ptrip2 },
    resets: { reset: ['bleed1', 'bleed2', 'pack1', 'pack2'] },
    lights(st, c, v, L, btn) {
      // isolation valve: CLOSE closes; OPEN opens; AUTO closes if both engine BLEED ON and both PACK AUTO or HIGH, else opens
      const iso = st.toggles.iso === 'up' ? false : st.toggles.iso === 'down' ? true
        : !(ON(st, 'bleed1') && ON(st, 'bleed2') && st.toggles.lpack !== 'up' && st.toggles.rpack !== 'up');
      // APU bleed valve opens when switch ON and APU operating
      const apuValve = ON(st, 'apu') && c.apu === 'run';
      const ram = c.phase !== 'cruise';
      return {
        dual: apuValve && (ON(st, 'bleed1') || (ON(st, 'bleed2') && iso)) ? 1 : 0,
        ram1: ram ? 1 : 0, ram2: ram ? 1 : 0,
        bleed1: L.bleed1 ? 1 : 0, bleed2: L.bleed2 ? 1 : 0, pack1: L.pack1 ? 1 : 0, pack2: L.pack2 ? 1 : 0,
        wbo1: c.leak1 || btn.ovht ? 1 : 0, wbo2: c.leak2 || btn.ovht ? 1 : 0,
        _iso: iso,
      };
    },
    // bleed air moves along the panel lines from each open source
    flows(st, c) {
      const iso = st.toggles.iso === 'up' ? false : st.toggles.iso === 'down' ? true : !(ON(st, 'bleed1') && ON(st, 'bleed2') && st.toggles.lpack !== 'up' && st.toggles.rpack !== 'up');
      const L = ON(st, 'bleed1') && c.eng !== 'off', R = ON(st, 'bleed2') && c.eng !== 'off', A = ON(st, 'apu') && c.apu === 'run';
      return { left: L, right: R, apu: A, iso: iso && (L || R || A) };
    },
  },

  press: {
    conds: [
      { id: 'ctl', label: 'Auto controllers', opts: [['ok', 'Both normal'], ['one', 'One fails'], ['two', 'Both fail']], def: 'ok' },
      { id: 'abort', label: 'Airplane descends before it reaches the FLT ALT', chk: true },
    ],
    lights(st, c) {
      const m = st.knobs.mode;
      return {
        // single failure in AUTO: AUTO FAIL and ALTN; selector to ALTN extinguishes AUTO FAIL, ALTN stays (FCOM 2.20)
        autofail: (m === 'AUTO' && c.ctl !== 'ok') || (m === 'ALTN' && c.ctl === 'two') ? 1 : 0,
        altn: (m === 'ALTN' && c.ctl !== 'two') || (m === 'AUTO' && c.ctl === 'one') ? 1 : 0,
        manual: m === 'MAN' ? 1 : 0,
        offsched: c.abort && m !== 'MAN' && c.ctl !== 'two' ? 1 : 0,
      };
    },
    // outflow VALVE position: the switch moves the valve only with the mode selector in MAN ("OPEN – opens outflow valve electrically
    // with pressurization mode selector in MAN position"); "In MAN mode, the outflow valve full range of motion takes up to 20 seconds."
    // (FCOM 2.10, 2.40). The needle moves toward the side the switch is marked (CLOSE left, OPEN right).
    needles: { valve: (st, c, v, dt) => st.knobs.mode !== 'MAN' ? v : st.toggles.valve === 'right' ? v + dt / 20 : st.toggles.valve === 'left' ? v - dt / 20 : v },
  },

  start: {
    conds: [{ id: 'lever1', label: 'Engine 1 start lever', opts: [['CUTOFF', 'CUTOFF'], ['IDLE', 'IDLE']], def: 'CUTOFF' }],
    lights: () => ({}),
  },

  fire: {
    conds: [
      { id: 'f1', label: 'Engine 1 fire', chk: true }, { id: 'f2', label: 'Engine 2 fire', chk: true },
      { id: 'fapu', label: 'APU fire', chk: true }, { id: 'fww', label: 'Main wheel well fire', chk: true },
      { id: 'o1', label: 'Engine 1 overheat', chk: true }, { id: 'o2', label: 'Engine 2 overheat', chk: true },
      { id: 'l1a', label: 'Engine 1 loop A fails', chk: true }, { id: 'l1b', label: 'Engine 1 loop B fails', chk: true },
      { id: 'l2a', label: 'Engine 2 loop A fails', chk: true }, { id: 'l2b', label: 'Engine 2 loop B fails', chk: true },
      { id: 'lapu', label: 'APU detector loop fails', chk: true },
      { id: 'bL', label: 'L bottle discharged or low pressure', chk: true }, { id: 'bR', label: 'R bottle discharged or low pressure', chk: true },
      { id: 'bA', label: 'APU bottle discharged or low pressure', chk: true },
      { id: 'ovr1', label: 'Lock override pressed, engine 1 fire switch', chk: true },
      { id: 'ovr2', label: 'Lock override pressed, engine 2 fire switch', chk: true },
      { id: 'ovrA', label: 'Lock override pressed, APU fire switch', chk: true },
    ],
    // "Illumination of an engine fire switch or ENG OVERHEAT light unlocks the engine fire switch. The switches may also be unlocked
    // manually." (FCOM 8.20) "Fire Switch Override: Push – unlocks fire switch." (FCOM 8.10). A lit switch is unlocked by the panel itself.
    unlocked(id, st, c, L) { return id === 'fire1' ? !!(L.ovht1 || c.ovr1) : id === 'fire2' ? !!(L.ovht2 || c.ovr2) : !!c.ovrA; },
    // "Rotating the engine fire switch electrically "fires" a squib, discharging the extinguishing agent into the related engine. Rotating
    // the switch the other way discharges the remaining bottle." (FCOM 8.20) Left discharges the L bottle, right the R bottle, as the
    // handle is marked (DISCH L, R). APU: "Rotate (left or right) – discharges APU fire bottle." (FCOM 8.10)
    discharge(id, side) { return id === 'fireapu' ? ['disA'] : [side === 'L' ? 'disL' : 'disR']; },
    lights(st, c) {
      const t = st.toggles.test, ovhtTest = t === 'right', faultTest = t === 'left';
      // FAULT: OVHT DET NORMAL - both loops of an engine failed; A or B - the selected loop failed
      const loopFault = (det, a, b) => det === 'mid' ? a && b : det === 'left' ? a : b;
      const ext = st.toggles.ext !== 'mid';
      return {
        ovht1: c.o1 || ovhtTest ? 1 : 0, ovht2: c.o2 || ovhtTest ? 1 : 0,
        wheel: c.fww || ovhtTest ? 1 : 0,
        fault: faultTest || loopFault(st.toggles.det1, c.l1a, c.l1b) || loopFault(st.toggles.det2, c.l2a, c.l2b) ? 1 : 0,
        apudet: faultTest || c.lapu ? 1 : 0,
        bot1: c.bL || c.disL ? 1 : 0, bot2: c.bR || c.disR ? 1 : 0, apubot: c.bA || c.disA ? 1 : 0,
        extL: ext ? 1 : 0, extR: ext ? 1 : 0, extA: ext ? 1 : 0,
        _handles: { fire1: c.f1 || ovhtTest, fireapu: c.fapu || ovhtTest, fire2: c.f2 || ovhtTest },
      };
    },
  },
};


// 737 MAX bleed panel (FCOM MAX 2.10 and 2.20): BLEED light instead of BLEED TRIP OFF, no RAM DOOR lights, L and R RECIRC FAN.
// "Illuminated (amber) – excessive engine bleed air temperature, over-pressure or under-pressure ... requires reset. OR a failure within
// the bleed air system ... may not be resettable. OR an incorrect bleed air configuration after takeoff or go-around ... turning either
// BLEED switch ON will extinguish both BLEED lights." "In the case of a configuration discrepancy, the lights illuminate 45 seconds after
// the flaps are up, and extinguish when either bleed switch is placed ON. Ten minutes after the flaps are up, the airplane can be
// configured for landing with both engine bleeds OFF and the BLEED lights will not illuminate." (MAX FCOM 2.20)
SYSTEMS.bleed_max = {
  ...SYSTEMS.bleed,
  conds: [
    ...SYSTEMS.bleed.conds.filter(d => !['btrip1', 'btrip2'].includes(d.id)),
    { id: 'flapsup', label: 'Flaps up since (in flight)', opts: [['lt45', 'Less than 45 seconds'], ['mid', '45 seconds to 10 minutes'], ['gt10', 'More than 10 minutes']], def: 'mid' },
    { id: 'btrip1', label: 'Engine 1 bleed overtemperature, overpressure or underpressure', chk: true },
    { id: 'btrip2', label: 'Engine 2 bleed overtemperature, overpressure or underpressure', chk: true },
    { id: 'bfail1', label: 'Failure within the engine 1 bleed air system', chk: true },
    { id: 'bfail2', label: 'Failure within the engine 2 bleed air system', chk: true },
  ],
  lights(st, c, v, L, btn) {
    const ng = SYSTEMS.bleed.lights(st, c, v, L, btn);
    const cfg = c.phase === 'cruise' && c.flapsup === 'mid' && !ON(st, 'bleed1') && !ON(st, 'bleed2');
    return { ...ng, ram1: 0, ram2: 0, bleed1: L.bleed1 || c.bfail1 || cfg ? 1 : 0, bleed2: L.bleed2 || c.bfail2 || cfg ? 1 : 0 };
  },
};

// Probe heat (FCOM 3.10.3, 3.20.4; same on MAX and NG). "Illuminated (amber) – related probe not heated." "ON – power is supplied to heat
// related system." "AUTO – power is automatically supplied to both A and B probe heat systems when either engine is running."
// "TAT TEST Switch Push - Electrical power applied to TEMP PROBE on the ground." The FCOM and AFM do not say which probes system A and
// system B heat, so with both engines shut down and one switch ON, one AUTO, the lights keep their last state and the panel says so.
const PROBES = ['capt', 'lelev', 'lalpha', 'temp', 'fo', 'relev', 'ralpha', 'aux'];
let probeLast = null;
SYSTEMS.probe = {
  conds: [
    { id: 'eng', label: 'Engines', opts: [['off', 'Both shut down'], ['run', 'At least one running']], def: 'off' },
    { id: 'air', label: 'Airplane', opts: [['gnd', 'On the ground'], ['air', 'In flight']], def: 'gnd' },
    { id: 'hfail', label: 'Probe heater fails', opts: [['none', 'None'], ['capt', 'CAPT PITOT'], ['lelev', 'L ELEV PITOT'], ['lalpha', 'L ALPHA VANE'], ['temp', 'TEMP PROBE'], ['fo', 'F/O PITOT'], ['relev', 'R ELEV PITOT'], ['ralpha', 'R ALPHA VANE'], ['aux', 'AUX PITOT']], def: 'none' },
  ],
  lights(st, c, v, L, btn) {
    const a = st.toggles.pha === 'down', b = st.toggles.phb === 'down';
    const powered = c.eng === 'run' || (a && b) ? true : (!a && !b) ? false : null;
    const out = {};
    for (const id of PROBES) {
      if (powered === null) { out[id] = probeLast ? probeLast[id] : 1; continue; }
      const heated = c.hfail !== id && (powered || (id === 'temp' && btn.tat && c.air === 'gnd'));
      out[id] = heated ? 0 : 1;
    }
    if (powered !== null) probeLast = { ...out };
    return { ...out, _unknown: powered === null };
  },
};

export const condDefaults = sys => Object.fromEntries((sys.conds || []).map(d => [d.id, d.chk ? false : d.def]));

// Conditions row: plain HTML controls under a panel
export function condsHTML(name, sys, c) {
  if (!sys.conds.length) return '';
  return `<div class="conds" data-sys="${name}">` + sys.conds.map(d => d.chk
    ? `<label class="cc"><input type="checkbox" data-c="${d.id}"${c[d.id] ? ' checked' : ''}> ${d.label}</label>`
    : `<label class="cs">${d.label} <select data-c="${d.id}">${d.opts.map(([v, l]) => `<option value="${v}"${c[d.id] === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`).join('') + '</div>';
}
