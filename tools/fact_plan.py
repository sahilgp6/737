"""Where each manual sentence goes, and in which format it is taught.

state  taught     : a card, attached to a unit (a lesson, or a topic unit of the same system)
       explained  : a lesson already teaches it in other words (every content word and every number is in that lesson)
       removed    : a heading, an introduction, bulletin administration, or text about another aircraft system
Used by tools/make_fact_cards.py. Every decision is written to content/verified/facts/plan.json for audit."""
import re, json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
I = re.I

# ---------- removed ----------
HEADING = [
    (r'^This (section|chapter) (describes|addresses|contains|provides|gives|explains|covers)|^This bulletin provides information about', 'introduction to a section'),
    (r'^(Refer to|See) [^.]{0,80}\.?$', 'cross-reference only'),
    (r'^Technical Details:? *$', 'heading'),
    (r'Figure \d+ (identifies|shows)', 'refers to a figure that is not in the app'),
    (r'(This|The) FCOM bulletin will remain in effect|When this bulletin is incorporated|will be revised in a future revision|Research is being conducted|is (still )?under investigation|Boeing is working with|Also included in the revision will be|This design change is now available', 'bulletin administration (status, investigation or revision notes)'),
]
# other aircraft systems that were caught in a shared page (Limitations, bulletins)
OTHER = r'pressurize the hydraulic|spoiler|hydraulic pump|electric motor driven|autopilot|autoflight|rudder servo|FMC (software restart|Update U10)|\bSIDs?\b|instrument departure|\bGPS\b|localizer|\bG/S\b|glide ?slope|Elevator Jam|tailwind component|nose gear steering|\bTCAS\b|landing gear'
CYCLE = r'fuel|crossfeed|engine|\bN1\b|\bN2\b|\bEGT\b|thrust|reverser|ignit|start|\bEEC\b|oil|bleed|\bpacks?\b|cabin|pressuri|outflow|air condition|duct|zone|recirc|isolation valve|pitot|static|air data|airspeed|altimeter|altitude|probe|\bTAT\b|angle of attack|\bAOA\b|anti-ice|icing|(?-i:\bAPU\b)'

STRICT = {
 'engine': r'\bengines?\b|\bstart|ignition|igniter|starter|\bEGT\b|\bN1\b|\bN2\b|revers|\bEEC\b|\boil\b|vibration|motoring|thrust|\bidle\b|anti-ice|icing|\bcowl|\bfan\b|fuel flow',
 'pitot': r'pitot|static|air data|airspeed|\bIAS\b|DISAGREE|alpha vane|angle of attack|\bAOA\b|\bTAT\b|probe|standby|ISFD|altimeter|altitude|\bQFE\b|\bQNH\b|barometric|RVSM|unreliable',
 'fuel': r'\bfuel\b|crossfeed|\btanks?\b|\bpumps?\b|imbalance|\bZFW\b',
 'press': r'pressuri|outflow|cabin|\bpacks?\b|bleed|isolation valve|recirc|zone|trim air|ram (door|air)|equipment cooling|\bducts?\b|DUAL BLEED|WING.BODY|air condition|oxygen|smoke|conditioned air|temperature|ventilation|\bAPU\b|anti-ice|depressur',
 'general': r'.'
}
NAMES = {'general': 'non-normal operation', 'engine': 'the engine', 'pitot': 'the pitot-static system', 'fuel': 'the fuel system', 'press': 'pressurisation or air conditioning'}
def removed(text, prev_removed_offtopic, shared=True, sys_=None, prev_kept=False):
    for rx, why in HEADING:
        if re.search(rx, text, I): return why
    if not shared: return None
    if re.search(r'pressurize the hydraulic', text, I): return 'about the hydraulic system (from a page shared with other systems)'
    if sys_ and not re.search(STRICT[sys_], text, I) and not (prev_kept and not re.search(OTHER, text, I)): return f'not about {NAMES[sys_]} (from a page shared with other systems)'
    if re.search(OTHER, text, I) and not re.search(CYCLE, text, I): return 'about another aircraft system (shared page)'
    if prev_removed_offtopic and not re.search(CYCLE, text, I) and len(text) < 260: return 'about another aircraft system (continues the sentence before)'
    return None

# ---------- explained by a lesson ----------
STOP = set('a an the and or of to in on at by for with from is are be been was were it its this that these those as if when than then which who will can may must should not no do does into each per any all both either only also there their they out up over under between during after before about'.split())
def words(t): return [w for w in re.findall(r"[a-z0-9]+(?:[.,][0-9]+)?", t.lower().replace('–', '-')) if w not in STOP and len(w) > 1]
def stem(w): return re.sub(r'(ing|ed|es|s)$', '', w) if len(w) > 4 and not w[0].isdigit() else w
NUMS = lambda t: set(re.findall(r'\d+(?:[.,]\d+)*', t))
from difflib import SequenceMatcher
def lesson_text(l):
    """The single sentences a lesson teaches: prose, quotes, takeaways, memory aid, the correct answer of each check."""
    parts = [l['teach']['prose']] + [q['text'] for q in l['teach'].get('quotes', [])] + l.get('takeaways', []) + [(l.get('memoryAid') or {}).get('text', '')]
    parts += [c['prompt'] + ' ' + c['options'][c['correct']] for c in l.get('check', [])]
    sents = [re.sub(r'\s+', ' ', x).strip().lower() for p in parts for x in re.split(r'(?<=[.!?])\s+', p or '')]
    return [x for x in sents if len(x) >= 20], NUMS(' '.join(parts))
def explained(text, sys_, variants, LT):
    """Explained only when one lesson sentence says the same thing: the same sentence, or nearly the same words in the same order.
    A whole-lesson word match is not enough: a sentence with the opposite logic shares most of its words."""
    t = re.sub(r'\s+', ' ', text).strip().lower()
    if len(t) < 25: return None
    best = None
    for lid, (lsys, lvars, S, N) in LT.items():
        if lsys != sys_ or not set(variants) <= set(lvars) or not NUMS(text) <= N: continue
        for x in S:
            sc = 1.0 if t in x else SequenceMatcher(None, t, x).ratio()
            if sc >= .9 and NUMS(text) <= NUMS(x) and (best is None or sc > best[1]): best = (lid, sc)
    return best

# ---------- routing to a unit ----------
FCTM = {
 'engine': [('E8', r'Engine Failure Recognition|Rotation and Liftoff|Engine Failure versus Engine Fire'), ('E2', r'Engine Oil System'),
            ('ET2', r'Reverse Thrust'), ('ET3', r'Icing|Ice Crystal'),
            ('ET4', r'Initial Climb|Immediate Turn|Flap Retraction|Flaps Up|Reduced Thrust|Engine Inoperative Climb|Autopilot Engagement'),
            ('ET5', r'Cruise/Driftdown|Circling|Final Approach|Go-Around|Engine Out Familiarization|Engine Out Taxi|^Non-Normal Operations$'),
            ('ET6', r'Loss of Engine Thrust Control|Loss of Thrust on Both|Tailpipe Fire'),
            ('ET2', r'Backing with Reverse'), ('ET4', r'Takeoff - Engine Failure|Noise Abatement - One Engine|Derate Takeoff'),
            ('ET8', r'Rejected Takeoff|Go/Stop|RTO Execution|In-Flight Engine Shutdown|Fire Bottles|Engines, APU|Bird Strikes'), ('ET9', r'Thrust Management|Setting Thrust|Maximum Thrust|Thrust Use')],
 'fuel': [('FT1', r'Fuel Balance|Burn-Off'), ('FT2', r'Fuel Leak|Low Fuel Temperature'), ('F7', r'Low Fuel$'), ('FT2', r'^Fuel$|Minimum Fuel Operation')],
 'pitot': [('PT1', r'Airspeed Unreliable|Altitude Unreliable|Static Port'), ('PT3', r'Icing Conditions|Cold Temperature|Training Flights')],
 'general': [('NN1', r'.')],
 'press': [('J6', r'Cabin Altitude Warning'), ('JT1', r'Rapid Descent'), ('J5', r'Setting the Cabin Pressure')],
}
KW = {
 'engine': [
    ('ET2', r'revers'), ('ET3', r'anti-ice|icing|ice shedding|\bice\b|ice crystal|\bEAI\b'),
    ('ET1', r'FMC U14|N1 Limit Mode|N1 limit|\b5G\b|ASDA|\bRTO\b|rejected takeoff|FMC-R|\bFCC\b|CDU key'),
    ('E6', r'starter duty|abort|hot start|wet start|hung start|no EGT|EGT (rise|does not)|re-?engage|20% N2|starter (cool|limit)|fluid leak'),
    ('E7', r'ignition|igniter|(?-i:\bIGN\b)|ENGINE START switch|start switch|(?-i:\bCONT\b)|(?-i:\bFLT\b)'),
    ('E5', r'start valve|starter|engine start|start lever|cutout|motoring|crank|\bstart\b'),
    ('E3', r'alternate mode|(?-i:\bALTN\b)|normal mode|soft alternate|hard alternate|EEC mode|(?-i:\bON light)'),
    ('E4', r'\bidle\b|overboost|protect|redline|over-?speed|limit'),
    ('E1', r'\bEEC\b|electronic engine control|fuel metering|\bHMU\b|variable|bleed valve|fan|compressor|turbine|\bLEAP\b|\bCFM\b|accessory gearbox'),
    ('E2', r'display|indicat|\bN1\b|\bN2\b|\bEGT\b|\boil\b|vibration|fuel flow|pointer|dial|digit|readout|band|exceedance|(?-i:\bFF\b)'),
 ],
 'fuel': [
    ('FT1', r'fueling|refuel|defuel|transfer|serviced|scheduled to be full|balanc'),
    ('F6', r'capacit|usable|maximum tank|minimum tank|–43|-43|49°C|freezing point|imbalance between|limit'),
    ('F5', r'scavenge|jet pump|(?-i:\bAPU\b)|nitrogen|\bNGS\b|inert|fuel temperature|heat|hydraulic heat exchanger'),
    ('F3', r'suction|gravity'),
    ('F4', r'crossfeed|spar valve|shutoff valve|ENG VALVE CLOSED|SPAR VALVE|VALVE OPEN|FILTER BYPASS|filter'),
    ('F2', r'pump|LOW PRESSURE|override'),
    ('F1', r'.'),
 ],
 'pitot': [
    ('P6', r'ice crystal|\bICI\b'), ('P4', r'heat|heater'), ('P3', r'angle of attack|\bAOA\b|alpha vane|\bTAT\b|total air temperature|temperature probe|(?-i:\bSAT\b)'),
    ('P2', r'standby|\bISFD\b'), ('P5', r'DISAGREE|altimeter|altitude display|RVSM|\bQFE\b|\bQNH\b|barometric|transition altitude|unreliable|\bIAS\b|airspeed|altitude|\bIAN\b|glide path'),
    ('P1', r'.'),
 ],
 'press': [
    ('JT2', r'(?-i:\bAD 20)|bulletin|Cabin Pressurization Panel|PACK CONT VALVES|circuit breaker|oscillation|\bUTAS\b|Electromagnetic|(?-i:\bWOW\b)'),
    ('J6', r'cabin altitude warning|warning horn|intermittent horn|CABIN ALTITUDE (light|warning)|TAKEOFF CONFIG|oxygen mask|hypoxia'),
    ('JT3', r'unpressurized takeoff|no engine bleed takeoff|packs? off|sand|dust|volcanic|hot weather|cold weather|desert'),
    ('J7', r'both (auto )?controllers|dual controller|manual mode|(?-i:\bMAN\b)|outflow valve switch|manually control|unpressurized'),
    ('J4', r'relief valve|negative pressure|positive pressure'),
    ('A7', r'overboard exhaust|maximum differential|cabin differential pressure limit'),
    ('A2', r'isolation valve|DUAL BLEED|APU bleed|(?-i:\bAPU\b)'),
    ('A1', r'bleed|precooler|PRSOV|duct pressure|BLEED TRIP OFF|WING-BODY|wing anti|high stage|\b5th\b|\b9th\b|pneumatic'),
    ('A6', r'recirc|equipment cooling|(?-i:\bEQUIP\b)|gasper|lavatory|galley|exhaust fan|cooling (supply|exhaust)'),
    ('A5', r'zone|trim air|ZONE TEMP|duct temperature|temperature selector|\bCONT CAB\b|\bFWD CAB\b|\bAFT CAB\b|temperature'),
    ('A4', r'trip|PACK light|(?-i:\bHIGH\b)|overheat|ram air|ram door|air cycle machine|(?-i:\bACM\b)|heat exchanger|flow'),
    ('A3', r'\bpacks?\b|air conditioning|mix manifold|\beFCV\b|flow control valve|cabin air'),
    ('J3', r'controller|outflow|(?-i:\bCPC\b)|pressure controller'),
    ('J5', r'(?-i:\bAUTO\b)|(?-i:\bALTN\b)|FLT ALT|LAND ALT|schedul|cabin rate|rate of climb|differential|descent|OFF SCHED'),
    ('J2', r'panel|selector|indicator'),
    ('J1', r'.'),
 ],
}
def mel_unit(ref):
    if ref.startswith('28-22-01'): return 'F8'
    if ref.startswith('21-32-01'): return 'J4'  # positive pressure relief valves
    ata = ref[:2]
    return {'28': 'FT4', '21': 'JT4', '36': 'JT5', '30': 'PT2', '34': 'PT2'}.get(ata, 'ET7')
def route(m):
    s = m['sys']; sec = m['section']; man = m['srcs'][0]['manual']; t = m.get('text') or m.get('prompt', '')
    if man == 'MEL': return mel_unit(m['srcs'][0]['ref'])
    if man == 'OMA': return 'F7' if re.search(r'MINIMUM FUEL|MAYDAY|minimum fuel|final reserve|emergency', t) else 'FT3'
    if man == 'FCTM':
        sect = sec.replace('Training manual: ', '')
        for u, rx in FCTM[s]:
            if re.search(rx, sect): return u
    if s == 'engine' and sec == 'Limitations' and not re.search(r'revers|ignition|start', t, I): return 'ET1'
    if s == 'press' and sec == 'Limitations' and re.search(r'APU bleed|Run the APU', t): return 'A2'
    if s == 'fuel' and sec == 'Limitations': return 'F6'
    for u, rx in KW[s]:
        if re.search(rx, t, I): return u
    return {'engine': 'E2', 'fuel': 'F1', 'pitot': 'P1', 'press': 'J1'}[s]

# ---------- format and priority ----------
IMPER = re.compile(r'^(?:•\s*)?(Set|Verify|Do|Position|Select|Move|Push|Pull|Check|Monitor|Ensure|Advance|Allow|Turn|Use|Apply|Accomplish|Maintain|Retract|Extend|Reduce|Increase|Close|Open|Arm|Start|Stop|Wait|Hold|Release|Engage|Disengage|Consider|Avoid|Keep|Establish|Run|Rotate|Call|Confirm|Place|Disconnect|Trim|Fly|Accelerate|Level|Climb|Descend|Notify|Inform|Brief|Record|Observe|Shut|Leave|Return|Resume|Cycle|Deploy|Stow|Apply|Continue|Initiate|Complete|Plan|Select|Don|Declare)\b')
LOGIC = re.compile(r'illuminat|extinguish|\bopens?\b|\bcloses?\b|switch|selector|\blight\b|valve|automatically|when .* (ON|OFF|AUTO)', I)
WARN = re.compile(r'\b(do not|must not|prohibited|never|warning|caution|can result in|could result in|can cause|damage)\b', I)
def fmt_prio(card):
    if card['kind'] == 'order': return 'order', 2
    if card['srcs'][0]['manual'] == 'MEL': return 'mel', 2
    t = card.get('text') or ' '.join(q['text'] for q in card['quotes'])
    lim = card['section'] == 'Limitations'
    if card['kind'] == 'cloze' and re.search(r'\d', card['answer']): return 'value', 3 + lim
    if re.search(r'\d+\s?(%|°C|psi|feet|ft|knots|kts|kgs?|seconds|minutes|hours)', t): return 'value', 3 + lim
    if WARN.search(t): return ('logic' if LOGIC.search(t) else 'desc'), 3 + lim
    if LOGIC.search(t): return 'logic', 2 + lim
    return 'desc', 1 + lim
