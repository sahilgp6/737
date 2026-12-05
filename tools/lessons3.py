"""Lessons added from the Cycle 5 questionnaire review. Every quote is located in the manual text; refs come from the page footers (FCOM, FCTM) or are the document's own section/page (OMA, MEL)."""
import json, sys
sys.path.insert(0, '/home/claude/gen')
from srcfind import find, load, norm

F = {('FCOM', 'max'): 'MAX_FCOM.txt', ('FCOM', 'ng'): 'NG_FCOM.txt', ('FCTM', None): 'MAX_FCTM.txt', ('OMA', None): 'OMA.txt', ('MEL', 'max'): 'MAX_MEL.txt'}

def Q(manual, v, *texts, anchor=None, ref=None):
    out = []
    for t in texts:
        fn = F[(manual, v)]
        if ref:
            _, s_, *_ = load(fn); a = s_.find(norm(anchor)) if anchor else 0
            assert a >= 0 and s_.find(norm(t), a) >= 0, ('NOT FOUND', fn, t); r = ref
        else:
            r, _ = find(fn, t, anchor)  # asserts the text is in the manual
        assert r, ('no ref', t)
        src = {'manual': manual, 'ref': r}
        if v: src['variant'] = v
        out.append({'text': t, 'src': src})
    return out

def built(qs): return [dict(t) for t in dict.fromkeys(tuple(sorted(q['src'].items())) for q in qs)]
L = []
def lesson(id, system, order, title, hook, prose, quotes, aid, takeaways, check, variants):
    L.append({'id': id, 'system': system, 'module': id[0], 'stage': 3, 'order': order, 'title': title,
              'hook': {'question': hook[0], 'options': hook[1], 'correct': hook[2]},
              'teach': {'prose': prose, 'quotes': quotes}, 'ties': [], 'memoryAid': {'text': aid, 'method': 'picture'},
              'takeaways': takeaways, 'check': [{'prompt': c[0], 'options': c[1], 'correct': c[2], 'teachesPart': 'teach'} for c in check],
              'builtFrom': built(quotes), 'variants': variants})

# ---------------- ENGINE ----------------
lesson('E6', 'engine', 6, 'Starter duty cycle and when to abort a start',
 ('How long can one start attempt use the starter on the MAX?', ['2 minutes', '3 minutes', '5 minutes'], 1),
 'Each start attempt has a starter time limit: 2 minutes on the NG, 3 minutes on the MAX, with at least 10 seconds between attempts. Extended motoring has its own limits. Abort the start, with the ABORTED ENGINE START checklist, for any of four conditions: N1 or N2 does not increase (or increases very slowly) after EGT increases; no oil pressure by the time the engine is stable at idle; no EGT increase by 15 seconds after the start lever goes to IDLE; EGT quickly nears or exceeds the start limit. Do not move the start lever to IDLE early, or a hot start can occur.',
 Q('FCOM', 'ng', 'Each start attempt is limited to 2 minutes of starter usage.', 'A minimum of 10 seconds is needed between start attempts.', 'Starter usage is limited to 15 minutes for the first two extended engine motorings.')
 + Q('FCOM', 'max', 'Each start attempt is limited to 3 minutes of starter usage.', 'A minimum of 10 seconds is needed between start attempts.', 'Starter usage is limited to 5 minutes for all extended engine motorings.',
     'the N1 or N2 does not increase or increases very slowly after the EGT increases', 'there is no oil pressure indication by the time that the engine is stable at idle',
     'the EGT does not increase by 15 seconds after the engine start lever is moved to IDLE detent', 'the EGT quickly nears or exceeds the start limit',
     'do not move an engine start lever to IDLE detent early or a hot start can occur')
 + Q('FCOM', 'ng', 'the EGT does not increase by 15 seconds after the engine start lever is moved to IDLE detent'),
 'NG 2, MAX 3, then 10 seconds rest. No light in 15, abort.',
 ['Starter time per attempt: NG 2 minutes, MAX 3 minutes.', 'At least 10 seconds between attempts (both).', 'Abort: no N1/N2 increase after EGT rise, no oil pressure at idle, no EGT rise by 15 s, EGT near or over the start limit.'],
 [('Which is NOT an abort start condition in the FCOM?', ['No EGT increase by 15 seconds after the start lever goes to IDLE', 'No oil pressure indication when stable at idle', 'N1 below 20% at the moment the start switch goes to GRD'], 2),
  ('Minimum time between start attempts, NG and MAX?', ['10 seconds', '20 seconds', '2 minutes'], 0)], ['max', 'ng'])

lesson('E7', 'engine', 7, 'Engine start switch positions and ignition',
 ('Which start switch position gives ignition to both igniters whenever the start lever is in IDLE?', ['CONT', 'FLT', 'OFF'], 1),
 'GRD opens the start valve and closes the engine bleed valve, arms the igniters and releases to OFF at starter cutout. OFF: ignition is normally off, but both igniters come on with the start lever in IDLE for an uncommanded rapid N2 decrease, or with N2 in a band (NG 57% to 50%, MAX 86% to 66%). CONT gives ignition to the selected igniters while the engine runs, and both igniters in flight if N2 is below idle. FLT gives both igniters with the start lever in IDLE. The limitations require ignition on for takeoff, landing, heavy rain and anti-ice operation.',
 Q('FCOM', 'ng', 'N2 is between 57% and 50% or,', 'provides ignition to selected igniters when engine is operating and engine start lever is in IDLE', 'FLT – provides ignition to both igniters when engine start lever is in IDLE.')
 + Q('FCOM', 'max', 'N2 is between 86% and 66%', 'releases to OFF at starter cutout', 'an uncommanded rapid decrease in N2 occurs or,', 'FLT – provides ignition to both igniters when engine start lever is in IDLE.',
     'Engine ignition must be on for: • takeoff • landing • operation in heavy rain • anti-ice operation.'),
 'GRD starts, OFF watches, CONT keeps, FLT both.',
 ['There is no AUTO position: GRD, OFF, CONT, FLT.', 'OFF still lights both igniters for a rapid N2 decrease or N2 in a band (NG 57-50%, MAX 86-66%).', 'Ignition on for takeoff, landing, heavy rain, anti-ice.'],
 [('Ignition must be on for which of these?', ['Takeoff, landing, heavy rain, anti-ice operation', 'Takeoff and climb only', 'Only when the EEC selects it'], 0),
  ('With the start switch OFF, when do both igniters come on (start lever IDLE)?', ['Uncommanded rapid N2 decrease, or N2 in the FCOM band', 'Never', 'Whenever anti-ice is ON'], 0)], ['max', 'ng'])

lesson('E8', 'engine', 8, 'Engine failure at or after V1',
 ('An engine fails at V1. What is the best indicator of the correct rudder input?', ['The airplane heading', 'The control wheel position', 'The slip indicator only'], 0),
 'At or after V1 an engine failure first acts on yaw, like a crosswind. Stop the yaw with rudder; heading is the best indicator. Rotate at VR at a slightly slower rate, to a target pitch about 2 to 3 degrees below normal (12 to 13 degrees), then hold the desired speed. In flight, the correct rudder input centres the control wheel.',
 Q('FCTM', None, 'An engine failure at or after V1 initially affects yaw much like a crosswind effect.', 'The airplane heading is the best indicator of the correct rudder pedal input.',
   'To counter the thrust asymmetry due to an engine failure, stop the yaw with rudder.', 'resulting in a 12° to 13° target pitch attitude.',
   'In flight, correct rudder input approximately centers the control wheel.'),
 'Heading tells the feet. Wheel centred, rudder right.',
 ['Stop the yaw with rudder; heading shows the correct input.', 'Engine-out rotation: 12 to 13 degrees, slightly slower.', 'Correct rudder in flight centres the control wheel.'],
 [('Engine-out target pitch at liftoff, per the FCTM?', ['About 12 to 13 degrees', 'About 15 degrees', 'About 8 degrees'], 0)], ['max', 'ng'])

# ---------------- PITOT / AIR DATA ----------------
lesson('P5', 'pitot', 5, 'IAS DISAGREE and altimeter limits',
 ('When does the IAS DISAGREE alert show?', ['Airspeeds differ by more than 5 knots for 5 seconds', 'Airspeeds differ by more than 10 knots', 'One airspeed fails'], 0),
 'The alert shows on both PFDs when the Captain and F/O airspeeds disagree by more than 5 knots for 5 seconds. It does not tell you which airspeed is wrong. For RVSM, the maximum in-flight difference between the Captain and F/O altitude displays is 200 feet. On the ground the limits depend on field elevation (50 or 60 feet between Captain and F/O, 75 feet to field elevation). The standby altimeter does not meet RVSM accuracy.',
 Q('FCOM', 'max', 'Indicates the Captain’s (left) and First Officer’s (right) airspeed values disagree by greater than 5 knots for more than 5 seconds.', 'does not indicate which airspeed value is erroneous.')
 + Q('FCOM', 'ng', 'Indicates the Captain’s and F/O’s airspeed indications disagree by more than 5 knots for 5 continuous seconds.',
     'The maximum allowable in-flight difference between Captain and First Officer altitude displays for RVSM operations is 200 feet.',
     'Standby altimeters do not meet altimeter accuracy requirements of RVSM airspace.', 'Sea Level to 5,000 feet 50 feet 75 feet', '5,001 to 10,000 feet 60 feet 75 feet')
 + Q('FCOM', 'max', 'The maximum allowable in-flight difference between Captain and First Officer altitude displays for RVSM operations is 200 feet.'),
 '5 for 5. 200 in the air.',
 ['IAS DISAGREE: more than 5 knots for 5 seconds; it does not show which side is wrong.', 'RVSM in flight: 200 feet maximum between Captain and F/O.', 'On the ground: 50 ft (to 5,000 ft elevation) or 60 ft between sides, 75 ft to field elevation.'],
 [('Maximum in-flight Captain to F/O altitude difference for RVSM?', ['200 feet', '75 feet', '50 feet'], 0),
  ('Does the IAS DISAGREE alert show which airspeed is wrong?', ['No', 'Yes, with an amber box', 'Only on the MAX'], 0)], ['max', 'ng'])

lesson('P6', 'pitot', 6, 'Ice crystal icing',
 ('Why is ice crystal icing difficult to detect?', ['Ice crystals give no significant weather radar returns', 'It only happens at night', 'It always causes heavy airframe ice'], 0),
 'Near convective weather, below freezing, the airplane can fly through high concentrations of small ice crystals. They collect in the engine core and the fan hub: vibration, power loss, engine damage. They give no significant radar returns and do not stick to cold airplane surfaces. Signs include rain on the windshield when it is too cold for liquid water, light to moderate turbulence, and IMC with no significant airframe ice and no radar returns at your altitude, but heavy precipitation below. Exit laterally if you can; climbing or descending out is not recommended. Do the Ice Crystal Icing checklist.',
 Q('FCOM', 'ng', 'Ice crystals can accumulate aft of the engine fan in the engine core.', 'Ice shedding can cause engine vibration, engine power loss and engine damage.',
   'Ice crystal icing is difficult to detect because ice crystals do not cause significant weather radar returns.', 'Ice crystals do not stick to cold airplane surfaces.',
   'If conditions allow, exit the ice crystal icing conditions laterally.', 'Climbing or descending to exit ice crystal icing conditions is not recommended.', 'Do the Ice Crystal Icing non-normal checklist.')
 + Q('FCOM', 'max', 'Ice crystals can accumulate aft of the engine fan in the engine core.'),
 'Rain too cold to be rain: go sideways.',
 ['No significant radar returns; no airframe ice.', 'Clue: rain on the windshield at temperatures too cold for water.', 'Exit laterally; climbing or descending out is not recommended.'],
 [('Recommended way to exit ice crystal icing?', ['Laterally, if conditions allow', 'Climb above it', 'Descend below it'], 0)], ['max', 'ng'])

# ---------------- FUEL ----------------
lesson('F6', 'fuel', 6, 'Tank capacities and fuel limitations',
 ('What is the maximum random fuel imbalance between the main tanks?', ['453 kg', '726 kg', '907 kg'], 0),
 'Usable fuel at level attitude: NG main tanks 3,915 kg each, center 13,066 kg, total 20,896 kg. MAX main tanks 3,869 kg each, center 12,990 kg, total 20,728 kg. Imbalance between main tanks is scheduled to zero, and random imbalance must not exceed 453 kg for taxi, takeoff, flight or landing. Main tanks must be full if the center tank holds more than 453 kg. Tank fuel temperature: maximum 49°C. Do not dry run a center tank pump.',
 Q('FCOM', 'ng', 'NO. 1 4,876 3,915', 'CENTER 16,273 13,066', 'TOTAL 26,025 20,896', 'Random fuel imbalance must not exceed 453 kgs for taxi, takeoff, flight or landing.',
   'Main tanks 1 and 2 must be full if center tank contains more than 453 kgs.', 'Maximum tank fuel temperature is 49°C.',
   'Intentional dry running of a center tank fuel pump (low pressure light illuminated) is prohibited.')
 + Q('FCOM', 'max', 'NO. 1 4,819 3,869', 'CENTER 16,179 12,990', 'TOTAL 25,817 20,728', 'Fuel imbalance between main wing tanks for taxi, takeoff, flight or landing must not exceed 453 kilograms.',
     'Main tanks 1 and 2 must be full if center tank contains more than 453 kilograms.'),
 '453 is the number: imbalance and center fuel.',
 ['NG: 3,915 / 3,915 / 13,066 kg (total 20,896). MAX: 3,869 / 3,869 / 12,990 kg (total 20,728).', 'Random imbalance: 453 kg maximum.', 'Center over 453 kg: main tanks must be full.'],
 [('Which airplane has the larger usable fuel total?', ['NG (20,896 kg)', 'MAX (20,728 kg)', 'They are the same'], 0),
  ('The center tank holds 1,000 kg. What must be true of the main tanks?', ['They must be full', 'They must be balanced within 726 kg', 'Nothing'], 0)], ['max', 'ng'])

lesson('F7', 'fuel', 7, 'MINIMUM FUEL and MAYDAY FUEL',
 ('Is a MINIMUM FUEL declaration an emergency?', ['Yes', 'No, it tells ATC an emergency is possible with more delay', 'Only below 30 minutes of fuel'], 1),
 'Declare MINIMUM FUEL when you are committed to one aerodrome and any change to the clearance may mean landing with less than planned final reserve fuel. It is not an emergency. Declare MAYDAY, MAYDAY, MAYDAY FUEL when the usable fuel predicted on landing at the nearest suitable aerodrome is less than planned final reserve fuel. Final reserve fuel is 30 minutes at holding speed at 1,500 ft above the destination alternate.',
 Q('OMA', None, 'This is not an emergency situation but an indication that an emergency situation is possible should any additional delay occur.', ref='12.2.2.1')
 + Q('OMA', None, 'when the calculated usable fuel predicted to be available upon landing at the nearest suitable aerodrome where a safe landing can be made is less than the planned final reserve fuel.', ref='12.2.2.2')
 + Q('OMA', None, 'required to fly for 30 minutes at holding speed at 450 m (1500 ft) above the destination alternate aerodrome elevation in standard conditions.', ref='12.1.3 e'),
 'MINIMUM: warning. MAYDAY: below final reserve.',
 ['MINIMUM FUEL: committed, any change may cut into final reserve; not an emergency.', 'MAYDAY FUEL: predicted landing fuel below final reserve.', 'Final reserve: 30 minutes holding at 1,500 ft.'],
 [('When do you declare MAYDAY FUEL?', ['Predicted landing fuel at the nearest suitable aerodrome is below planned final reserve', 'At any delay', 'When the LOW alert shows'], 0)], ['max', 'ng'])

lesson('F8', 'fuel', 8, 'MEL 28-22-01: main tank boost pump inoperative (MAX)',
 ('With a main tank aft pump inoperative, what is the minimum fuel in each main tank for takeoff?', ['3402 kg', '2177 kg', '1134 kg'], 0),
 'A main tank boost pump may be inoperative (3 of 4 required), except for ETOPS beyond 120 minutes, if the pump is deactivated and minimum fuel is kept in the tank. Aft pump inoperative: at least 3402 kg in each main tank for takeoff and 1134 kg for landing. Forward pump inoperative: 2177 kg for takeoff and 817 kg for landing.',
 Q('MEL', 'max', 'Except for ETOPS beyond 120 minutes, may be inoperative provided:', 'Appropriate minimum fuel quantities are maintained in associated tank.',
   'For main tank aft pump inoperative, the minimum fuel load in each main tank for takeoff is 7500 lb (3402 kg) and for landing is 2500 lb (1134 kg).',
   'For main tank forward pump inoperative, the minimum fuel load in each main tank for takeoff is 4800 lb (2177 kg) and for landing is 1800 lb (817 kg).', anchor='28-22-01 Main Tank Boost Pumps Interval', ref='28-22-01'),
 'Aft pump out: more fuel needed.',
 ['Not for ETOPS beyond 120 minutes.', 'Aft pump inoperative: 3402 kg takeoff, 1134 kg landing (each main tank).', 'Forward pump inoperative: 2177 kg takeoff, 817 kg landing.'],
 [('Forward pump inoperative: minimum landing fuel in each main tank?', ['817 kg', '1134 kg', '2177 kg'], 0)], ['max'])

# ---------------- PRESSURIZATION AND AIR CONDITIONING ----------------
lesson('J7', 'press', 13, 'Dual controller failure and manual mode',
 ('AUTO FAIL is on and ALTN is off. What does that mean?', ['A single controller failure', 'A dual controller failure', 'Manual mode is selected'], 1),
 'AUTO FAIL with ALTN means a single controller failure: control has moved to the other controller. AUTO FAIL alone means a dual controller failure. Then use MAN: both auto controllers are bypassed and you drive the outflow valve with the spring-loaded switch. In MAN a separate DC motor on the DC standby system moves the valve faster: full travel takes up to 20 seconds. Watch the cabin altitude panel and the valve position indicator.',
 Q('FCOM', 'ng', 'indicates a single controller failure when ALTN light is also illuminated', 'indicates a dual controller failure when illuminated alone', 'both auto controllers bypassed',
   'In MAN mode, a separate DC motor, powered by the DC standby system, drives the outflow valve at a faster rate than during AUTO or ALTN modes.',
   'In MAN mode, the outflow valve full range of motion takes up to 20 seconds.')
 + Q('FCOM', 'max', 'indicates a dual controller failure when illuminated alone.', 'In MAN mode, the outflow valve full range of motion takes up to 20 seconds.'),
 'Alone means both. MAN: 20 seconds end to end.',
 ['AUTO FAIL + ALTN: single failure. AUTO FAIL alone: dual failure.', 'MAN: both controllers bypassed; spring-loaded outflow valve switch.', 'MAN valve travel: up to 20 seconds, DC standby motor.'],
 [('What does AUTO FAIL alone indicate?', ['Dual controller failure', 'Single controller failure', 'Outflow valve full open'], 0),
  ('In MAN, how long can the outflow valve take for its full range?', ['Up to 20 seconds', 'Up to 2 minutes', 'Up to 5 seconds'], 0)], ['max', 'ng'])

lesson('A7', 'press', 14, 'Air system limits, zone temperature and the overboard exhaust valve',
 ('What is the APU bleed maximum altitude?', ['10,000 ft', '17,000 ft', '41,000 ft'], 1),
 'APU bleed is limited to 17,000 ft (NG and MAX). Close the APU bleed valve with ground air connected and the isolation valve open, with engine No. 1 bleed valve open, or with the isolation and engine No. 2 bleed valves open. It may be open during engine start, but avoid engine power above idle. With an engine bleed switch ON, do not use a pack in HIGH for takeoff, approach or landing. Zone temperature selectors range from about 18°C to 30°C. The overboard exhaust valve is open on the ground and at low differential pressure; at higher differential pressure it normally closes.',
 Q('FCOM', 'ng', 'APU bleed: max alt 17,000 ft.', 'ground air connected and isolation valve open', 'engine no. 1 bleed valve open', 'isolation and engine no. 2 bleed valves open.',
   'APU bleed valve may be open during engine start, but avoid engine power above idle.',
   'With either one or both engine BLEED air switches ON, do not operate the air conditioning packs in HIGH for takeoff, approach or landing.',
   'The selector range is approximately 65°F (18°C) to 85°F (30°C).',
   'On the ground and in flight with low differential pressure, the overboard exhaust valve is open and warm air from the E & E compartment is discharged overboard.')
 + Q('FCOM', 'max', 'APU bleed: Maximum altitude 17,000 feet.', 'range is approximately 65°F (18°C) to 85°F (30°C).'),
 'APU bleed to 17. Zones 18 to 30.',
 ['APU bleed: 17,000 ft maximum (NG and MAX).', 'Engine bleed ON: no pack in HIGH for takeoff, approach or landing.', 'Zone selectors: about 18°C to 30°C.'],
 [('With an engine bleed switch ON, when may a pack NOT be in HIGH?', ['Takeoff, approach or landing', 'Cruise', 'Never restricted'], 0),
  ('Zone temperature selector range?', ['About 18°C to 30°C', 'About 10°C to 40°C', 'About 15°C to 25°C'], 0)], ['max', 'ng'])

# split mixed-variant lessons: X (MAX quotes) and Xn (NG quotes); FCTM/OMA quotes go to both
out = []
for l in L:
    vs = {q['src'].get('variant') for q in l['teach']['quotes']}
    if l['variants'] == ['max', 'ng'] and {'max', 'ng'} <= vs:
        for v, sfx in (('max', ''), ('ng', 'n')):
            m = json.loads(json.dumps(l)); m['id'] = l['id'] + sfx; m['variants'] = [v]
            m['teach']['quotes'] = [q for q in l['teach']['quotes'] if q['src'].get('variant') in (v, None)]
            m['builtFrom'] = built(m['teach']['quotes']); out.append(m)
    else: out.append(l)
L = out
json.dump(L, open('/home/claude/737/content/teaching/lessons/V3.json', 'w'), ensure_ascii=False, indent=1)
print(len(L), 'lessons')
