"""Coverage audit and fact cards for the cycle systems.
Every sentence in the in-scope pages of the source manuals is checked against what the app already teaches (quotes in data/*.json).
Sentences the app does not cover become fact cards (cloze or recall), with the exact manual text as the answer.
Usage: python3 tools/gen_facts.py --src /home/claude/src   -> content/verified/facts/facts.json and content/verified/facts/coverage.json"""
import json, glob, re, sys, os, collections, argparse
ap = argparse.ArgumentParser(); ap.add_argument('--src', default='/home/claude/src'); ap.add_argument('--check', action='store_true'); A = ap.parse_args()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import srcfind; srcfind.SRC = A.src
from pages import pages
norm = lambda s: re.sub(r'\s+', ' ', s.replace('‑', '-')).strip()
APP = os.path.join(ROOT, 'flight-deck', 'data')
key = lambda t: re.sub(r'[^a-z0-9]+', '', t.lower())

# ---- what the app already teaches ----
have = collections.defaultdict(list)
def walk(o):
    if isinstance(o, dict):
        if 'text' in o and isinstance(o.get('src'), dict) and 'ref' in o['src']:
            s = o['src']; have[(s['manual'], s.get('variant'))].append(key(o['text']))
        for v in o.values(): walk(v)
    elif isinstance(o, list):
        for v in o: walk(v)
for f in glob.glob(f'{APP}/*.json'):
    if os.path.basename(f) in ('qb.json', 'search.json', 'phase.json', 'panel_tasks.json') or (os.path.basename(f) == 'facts.json' and not A.check): continue
    walk(json.load(open(f)))
HAVE = {k: ' || '.join(v) for k, v in have.items()}
def covered(manual, v, s):
    t = key(s); h = HAVE.get((manual, v), '')
    if t in h: return True
    # an app quote that is most of this sentence
    got = 0
    for q in have.get((manual, v), []):
        if len(q) >= .6 * len(t) and q in t: return True
        if A.check and len(q) >= 20 and q in t: got += len(q)
    return A.check and got >= .8 * len(t)

# ---- scope: which pages belong to the four cycle systems ----
SYS = {'engine': 'Engine', 'pitot': 'Pitot / Static System', 'fuel': 'Fuel System', 'press': 'Pressurisation and Air Conditioning'}
KW = {
 'engine': r'\bengine start|start lever|start switch|ignition|igniter|starter|\bEGT\b|\bN1\b|\bN2\b|thrust reverser|reverse thrust|\bEEC\b|engine oil|oil pressure|oil temperature|engine vibration|motoring|hot start|wet start',
 'pitot': r'pitot|static port|static source|air data|airspeed disagree|IAS DISAGREE|ALT DISAGREE|AOA DISAGREE|alpha vane|angle of attack|\bTAT\b|probe heat|standby (airspeed|altimeter|instrument)|ISFD|(?<!radio )altimeter|altitude display|unreliable airspeed|airspeed unreliable',
 'fuel': r'\bfuel\b|crossfeed|center tank|main tank',
 'press': r'pressuriz|outflow|cabin alt|\bpacks?\b|bleed|isolation valve|recirc|zone temp|trim air|ram door|equipment cooling|duct|DUAL BLEED|WING.BODY',
}
def sys_of(ref, txt):
    ch = ref.split('.')[0]
    if ch == '2': return 'press'
    if ch == '12': return 'fuel'
    if ch == '7': return None if ref.startswith('7.30') or re.search(r'\bAPU\b', txt[:400]) and not re.search(r'engine', txt[:400], re.I) else 'engine'
    if ch == '3': return 'pitot' if re.search(r'probe|pitot', txt, re.I) else None
    if ch == '10': return 'multi-pitot' if re.search(KW['pitot'], txt, re.I) else None
    if ch == '15': return 'multi-cab' if re.search(r'cabin altitude', txt, re.I) else None
    return 'multi'   # L, NP, SP: decide per sentence
CH_OK = lambda ref: ref.split('.')[0] in ('2', '12', '7', '3', '10', '15') or ref.startswith(('L.10', 'NP.21', 'SP.2.', 'SP.3.', 'SP.7.', 'SP.10.', 'SP.12.', 'SP.16.'))
SECTION = lambda ref: {'L': 'Limitations', 'NP': 'Normal procedures', 'SP': 'Supplementary procedures'}.get(ref.split('.')[0], 'System description')

def paragraphs(txt):
    out, cur, eff = [], [], False
    lines = txt.split('\n')
    for l in lines:
        s = l.strip()
        if not s:
            if cur: out.append((' '.join(cur), eff)); cur = []
            continue
        s = re.sub(r'^\s*737 NG/MAX Flight Crew Training Manual\s*', '', s).strip()
        if not s: continue
        if re.search(r'Boeing Proprietary|737 Flight Crew Operations Manual|737 NG/MAX Flight Crew Training Manual|^Copyright|Intentionally$|^Blank$', s): continue
        if re.fullmatch(r'(VT-\w{3}(\s*-\s*VT-\w{3})?,?\s*)+', s):
            if cur: out.append((' '.join(cur), eff)); cur = []
            eff = True; continue
        words = s.split()
        if len(words) <= 8 and not re.search(r'[.:;,–]$', s) and all(w[0].isupper() or w.lower() in SMALL or not w[0].isalpha() for w in words) and not re.search(r'\d', s):
            if cur: out.append((' '.join(cur), eff)); cur = []
            continue   # a heading line
        cur.append(s)
    if cur: out.append((' '.join(cur), eff))
    return out
SMALL = {'and', 'or', 'of', 'the', 'to', 'for', 'in', 'on', 'with', 'a', 'an', 'by', 'at', '–', '-', '/'}
ABBR = r'(?<!No)(?<!approx)(?<!e\.g)(?<!i\.e)(?<!Fig)'
def sentences(p):
    p = norm(p)
    parts = re.split(ABBR + r'(?<=[a-z0-9\)%”])\.\s+(?=[A-Z])', p)
    return [x if x.endswith(('.', ':')) else x + '.' for x in (s.strip() for s in parts) if x]
def good(s):
    w = re.findall(r'[A-Za-z]{2,}', s)
    if len(w) < 7: return False
    if re.search(r'radio altim|5G C-Band|GPS position|VT-[A-Z]{3}|\b\d{5}\b|Line Numbers?\b|-600/700|serial number', s, re.I): return False   # tail- or line-number specific
    if re.search(r'\.{4,}|Table of Contents|\bTOC\b|^Page|Intentionally Blank|File Highlight|Revision|See title page', s): return False
    if len(s) > 420: return False
    if len(re.findall(r'\b[a-z]{2,} (?!(?:Captain|First|Officer|Engine|Master|Flight|Pilot|Boeing|VNAV|LNAV|Mach|ATC|QRH|FCOM|MCP|FMC|CDU|PFD|ND|EICAS|NNC|Non)\b)[A-Z][a-z]{2,}', s)) >= 3: return False   # flowchart text run together
    low = re.findall(r'\b[a-z]{3,}\b', s)
    if len(low) < 5: return False   # diagram labels
    return True

facts, cov = [], []
for v, fn in (('ng', 'NG_FCOM.txt'), ('max', 'MAX_FCOM.txt')):
    for ref, txt in pages(fn):
        if 'TOC' in ref or not CH_OK(ref): continue
        base = sys_of(ref, txt)
        if base is None: continue
        n_all = n_cov = n_eff = 0
        for para, eff in paragraphs(txt):
            for s in sentences(para):
                if not good(s): continue
                sy = base
                if base == 'multi-cab':
                    if not re.search(r'cabin altitude', s, re.I): continue
                    sy = 'press'
                if base == 'multi-pitot':
                    if not re.search(KW['pitot'], s, re.I): continue
                    sy = 'pitot'
                if base == 'multi':
                    hits = [k for k, rx in KW.items() if re.search(rx, s, re.I)]
                    if not hits: continue
                    sy = hits[0]
                if eff: n_eff += 1; continue
                n_all += 1
                if covered('FCOM', v, s): n_cov += 1; continue
                facts.append({'manual': 'FCOM', 'variant': v, 'ref': ref, 'sys': sy, 'section': SECTION(ref), 'text': s})
        if n_all or n_eff: cov.append({'manual': 'FCOM', 'variant': v, 'ref': ref, 'sentences': n_all, 'covered': n_cov, 'tailSpecific': n_eff})
# ---- FCTM (one book for NG and MAX): only the sections that cover these systems, heading to next heading ----
FCTM_SECTIONS = {'Ice Crystal Icing': 'engine', 'Static Port Obstructions': 'pitot', 'Setting the Cabin Pressure Control System': 'press', 'Engine Out Taxi or Single Engine Taxi': 'engine',
 'Engine Failure Recognition': 'engine', 'Rotation and Liftoff - One Engine Inoperative': 'engine', 'Initial Climb - One Engine Inoperative': 'engine', 'Immediate Turn after Takeoff - One Engine Inoperative': 'engine',
 'Autopilot Engagement - One Engine Inoperative': 'engine', 'Flap Retraction - One Engine Inoperative': 'engine', 'Flaps Up - One Engine Inoperative': 'engine', 'Engine Failure During a Reduced Thrust (ATM) Takeoff': 'engine',
 'Engine Icing During Climb': 'engine', 'Engine Inoperative Climb': 'engine', 'Low Fuel Temperature': 'fuel', 'Engine Inoperative Cruise/Driftdown': 'engine', 'Engine Icing During Descent': 'engine',
 'Circling Approach - One Engine Inoperative': 'engine', 'Engine Failure On Final Approach': 'engine', 'Go-Around and Missed Approach - One Engine Inoperative': 'engine', 'Engine Failure During Go-Around and Missed Approach': 'engine',
 'Reverse Thrust Operation': 'engine', 'Engine Out Familiarization': 'engine', 'Rapid Descent': 'press', 'Cabin Altitude Warning': 'press', 'Fuel Burn-Off': 'fuel',
 'Engine Oil System Indications': 'engine', 'Engine Failure versus Engine Fire After Takeoff': 'engine', 'Engine Tailpipe Fire': 'engine', 'Loss of Engine Thrust Control': 'engine', 'Loss of Thrust on Both Engines': 'engine',
 'Airspeed Unreliable': 'pitot', 'Altitude Unreliable': 'pitot', 'Fuel Balance': 'fuel', 'Fuel Leak': 'fuel', 'Low Fuel': 'fuel'}
# added Dec 2026 (nothing left out): every other FCTM section that touches the cycle systems, and the general non-normal guidance
FCTM_NEW = {'Recommended Technique for an In-Flight Engine Shutdown': 'engine', 'Discharging Fire Bottles During an Evacuation': 'engine', 'Engines, APU': 'engine',
 'Takeoff - Engine Failure': 'engine', 'Noise Abatement - One Engine Inoperative': 'engine', 'Rejected Takeoff Decision': 'engine', 'Rejected Takeoff Maneuver': 'engine',
 'Go/Stop Decision Near V1': 'engine', 'Thrust Management': 'engine', 'Setting Thrust': 'engine', 'Maximum Thrust': 'engine', 'Thrust Use': 'engine', 'Backing with Reverse Thrust': 'engine',
 'Fuel': 'fuel', 'Minimum Fuel Operation - Takeoff': 'fuel', 'Operation in Icing Conditions': 'pitot', 'Cold Temperature Altitude Corrections': 'pitot',
 'Non-Normal Situation Guidelines': 'general', 'Examples of Non-Normal Situations': 'general', 'Situations Beyond the Scope of Non-Normal Checklists': 'general',
 'Checklists with Memory Steps': 'general', 'Non-Normal Conditions': 'general', 'Non-Normal Operations': 'engine',
 'RTO Execution Operational Margins': 'engine', 'Bird Strikes': 'engine', 'Training Flights': 'pitot',
 'Communications': 'general', 'Damage Assessment and Airplane Handling Evaluation': 'general', 'Landing Airport': 'general'}
FCTM_SECTIONS.update(FCTM_NEW)
L_, s_, offs_, owners_, foot_ = srcfind.load('MAX_FCTM.txt')
toc = {}; tocline = set(); tocord = []
for i, l in enumerate(L_):
    if i > 19900: break
    m = re.match(r'^(\s*)(\S.*?\S)\s*(?:\. ?){3,}.*?\d+\.\d+\s*$', l)
    if m: toc.setdefault(m.group(2).strip(' .'), len(m.group(1))); tocline.add(i); tocord.append((len(m.group(1)), m.group(2).strip(' .')))
heads = [(i, l.strip()) for i, l in enumerate(L_) if i not in tocline and i < 19900 and l.strip() in toc]
_cnt = collections.Counter(h for _, h in heads)
heads = [(i, h) for i, h in heads if _cnt[h] <= 4]   # titles repeated on every page are running headers, not section breaks
# the table-of-contents children of each title (a new section keeps its own children, stops at any other heading)
KIDS = collections.defaultdict(set)
for k, (lv0, t0) in enumerate(tocord):
    for lv2, t2 in tocord[k + 1:]:
        if lv2 <= lv0: break
        KIDS[t0].add(t2)
FCTM_COV = collections.defaultdict(lambda: [0, 0]); spans = {}
for n, (i, h) in enumerate(heads):
    if h not in FCTM_SECTIONS: continue
    lv = toc[h]; j = len(L_)
    for i2, h2 in heads[n + 1:]:
        if h2 != h and (toc[h2] <= lv or (h in FCTM_NEW and (h2 in FCTM_SECTIONS or h2 not in KIDS[h]))): j = i2; break
    if h not in spans or j - i > spans[h][1] - spans[h][0]: spans[h] = (i, j)
# headings that are also running page headers (more than 4 times): find their own section text by hand
for h in ('Cold Temperature Altitude Corrections', 'Non-Normal Operations'):
    lv = toc[h]; best = None
    for i in [k for k, l in enumerate(L_) if l.strip() == h and k not in tocline and k < 19300]:
        nxt = next((l.strip() for l in L_[i + 1:i + 10] if l.strip()), '')
        if nxt == h or nxt.startswith('Appendix') or len(nxt) < 40: continue   # a running header, not the section start
        j = next((i2 for i2, h2 in heads if i2 > i + 2 and h2 != h and (toc[h2] <= lv or h2 in FCTM_SECTIONS)), len(L_))
        if best is None: best = (i, j); spans[h] = best
        elif h.startswith('Cold') and i >= best[1]:   # the same title again with its own text (cold temperature: chapter 1 and the approach chapter)
            h2_ = f'{h} (approach)'; FCTM_SECTIONS[h2_] = FCTM_SECTIONS[h]; spans[h2_] = (i, j); break
for h, (i, j) in spans.items():
    txt = '\n'.join(L_[i + 1:j]); sy0 = FCTM_SECTIONS[h]
    for para, eff in paragraphs(txt):
        for s in sentences(para):
            if not good(s): continue
            FCTM_COV[h][0] += 1
            if covered('FCTM', None, s): FCTM_COV[h][1] += 1; continue
            facts.append({'manual': 'FCTM', 'variant': None, 'ref': None, 'sys': sy0, 'section': 'Training manual: ' + h, 'text': s})
for h, (a_, c_) in FCTM_COV.items(): cov.append({'manual': 'FCTM', 'variant': None, 'ref': h, 'sentences': a_, 'covered': c_, 'tailSpecific': 0})
missing = [h for h in FCTM_SECTIONS if h not in FCTM_COV]
print('FCTM sections not found:', missing)

# ---- OMA chapter 12 (fuel): every sentence, ref = the section number above it ----
Lo = open(os.path.join(A.src, 'OMA.txt'), errors='ignore').read().split('\n')
st = next(i for i, l in enumerate(Lo) if re.match(r'^\s*12\.1\s+\S', l) and i > 25420)
en = next(i for i, l in enumerate(Lo) if i > st and 'CHAPTER – 13' in l)
sec = '12'; buf = []; OMA_COV = collections.Counter()
def flush_oma():
    global buf
    txt = '\n'.join(buf); buf = []
    for para, eff in paragraphs(txt):
        for s_ in sentences(para):
            if not good(s_) or re.search(r'OPERATIONS MANUAL|IX/OPS|ISSUE-|PART- A', s_): continue
            OMA_COV[sec] += 1
            if covered('OMA', None, s_): continue
            facts.append({'manual': 'OMA', 'variant': None, 'ref': sec, 'sys': 'fuel', 'section': 'Operations manual: fuel', 'text': s_})
for l in Lo[st:en]:
    m = re.match(r'^\s*(12(?:\.\d+){1,3})\s+[A-Z]', l)
    if m: flush_oma(); sec = m.group(1); continue
    if re.search(r'OPERATIONS MANUAL|IX/OPS/001|PART- A|CHAPTER – 12|FUEL AND OIL REQUIREMENTS|^\s*12-\d+\s*$', l): continue
    buf.append(l)
flush_oma()
cov.append({'manual': 'OMA', 'variant': None, 'ref': 'Chapter 12', 'sentences': sum(OMA_COV.values()), 'covered': 0, 'tailSpecific': 0})

# ---- MAX MEL: each item for these systems becomes recall cards (dispatch conditions; crew operations) ----
Lm = open(os.path.join(A.src, 'MAX_MEL.txt'), errors='ignore').read().split('\n')
HDR = re.compile(r'^\s{2,8}((?:21|28|30|34|36|7[1-9]|80)-\d\d-\d\d(?:-\d\d)?[A-Z]?)\s{3,}(\S.*?)\s*$')
JUNK = re.compile(r'BOEING 737|MINIMUM EQUIPMENT LIST|DISPATCH DEVIATIONS GUIDE|ATA-\d|Issue \d+|Page:\s*\d|Docusign|Interval\s+Installed|^\s*[A-D]\s+\d+\s+\d+|^\s*[A-D]\s+-\s+')
PITOT30 = re.compile(r'probe|pitot|static|TAT|angle of attack|AOA|alpha', re.I)
PITOT34 = re.compile(r'pitot|static|air data|airspeed|altimeter|altitude|angle of attack|AOA|standby|ISFD|ADIRU|Mach', re.I)
items = collections.OrderedDict(); cur = None; titles = {}
for i, l in enumerate(Lm):
    if i < 2500: continue
    m = HDR.match(l)
    if m:
        code, title = m.group(1), m.group(2)
        base = re.match(r'\d\d-\d\d-\d\d', code).group(0)
        if code == base: titles[base] = title
        cur = code if code != base else (cur if cur and cur.startswith(base) and cur != base else base)
        items.setdefault(cur, []).append([])
        continue
    if cur is None: continue
    if HDR.match(l) is None and re.match(r'^\s{2,8}\d\d-\d\d-\d\d', l): cur = None; continue
    if JUNK.search(l): items[cur][-1].append(''); continue
    items[cur][-1].append(l)
def mel_sys(code, title):
    ata = code[:2]
    if ata in ('21', '36'): return 'press'
    if ata == '28': return 'fuel'
    if ata == '30': return 'pitot' if PITOT30.search(title) else None
    if ata == '34': return 'pitot' if PITOT34.search(title) else None
    return 'engine'
n_mel = 0
for code, chunks in items.items():
    base = re.match(r'\d\d-\d\d-\d\d', code).group(0); title = titles.get(base, '')
    sub = '' if code == base else code
    sy = mel_sys(code, title)
    if not sy: continue
    prov, ops = [], []
    for ch in chunks:                      # one chunk per page: quotes never cross a page break
        txt = '\n'.join(ch); part = None; pv, op = [], []
        for l in txt.split('\n'):
            t = l.strip()
            if not t: continue
            if t.startswith('MAINTENANCE (M)'): part = 'M'; continue
            if t.startswith('OPERATIONS (O)'): part = 'O'; continue
            if part is None and re.search(r'may be inoperative|may be deactivated|may be open|may be closed|provided|Except for|ETOPS', t, re.I): part = 'P'
            if part == 'P': pv.append(t)
            elif part == 'O': op.append(t)
        if pv: prov.append(norm(' '.join(pv)))
        if op: ops.append(norm(' '.join(op)))
    ttl = f"MEL {base} {title}" + (f" ({sub})" if sub else '')
    if prov: facts.append({'manual': 'MEL', 'variant': 'max', 'ref': code, 'sys': sy, 'section': 'MEL (MAX)', 'kind': 'recall', 'prompt': f'{ttl}: when may it be inoperative?', 'quotes': prov}); n_mel += 1
    if ops: facts.append({'manual': 'MEL', 'variant': 'max', 'ref': code, 'sys': sy, 'section': 'MEL (MAX)', 'kind': 'recall', 'prompt': f'{ttl}: what does the crew do (O)?', 'quotes': ops}); n_mel += 1
cov.append({'manual': 'MEL', 'variant': 'max', 'ref': 'ATA 21, 28, 30, 34, 36, 71-80', 'sentences': n_mel, 'covered': 0, 'tailSpecific': 0})
print('OMA sentences', sum(OMA_COV.values()), 'MEL cards', n_mel)
if A.check:
    # MEL recall prompts are not sentences of the text: count a MEL item as covered when its card exists
    have_mel = {q.get('src', {}).get('ref') for f in json.load(open(os.path.join(APP, 'facts.json'))) for q in f['quotes'] if q['src']['manual'] == 'MEL'}
    # a sentence a lesson explains in other words, or that is a heading or about another system, is decided in plan.json (tools/fact_plan.py)
    PL = {(p['manual'], p['variant'], key(p['text'] or '')): p for p in json.load(open(os.path.join(ROOT, 'content/verified/facts/plan.json')))}
    LIDS = {l['id'] for l in json.load(open(os.path.join(APP, 'lessons.json')))}
    def decided(f):
        p = PL.get((f['manual'], f['variant'], key(f.get('text') or f.get('prompt') or '')))
        return p and ((p['state'] == 'explained' and p['lesson'] in LIDS) or (p['state'] == 'removed' and p.get('reason')))
    left = [f for f in facts if not (f['manual'] == 'MEL' and f['ref'] in have_mel) and not decided(f)]
    print(f'coverage check: {len(left)} in-scope manual sentences or MEL items are not taught')
    for f in left[:20]: print('  ', f['manual'], f.get('variant'), f['ref'], f.get('text', f.get('prompt'))[:120])
    sys.exit(1 if left else 0)
os.makedirs(os.path.join(ROOT, 'content/verified/facts'), exist_ok=True)
json.dump(facts, open(os.path.join(ROOT, 'content/verified/facts/raw.json'), 'w'), ensure_ascii=False, indent=0)
json.dump(cov, open(os.path.join(ROOT, 'content/verified/facts/coverage.json'), 'w'), ensure_ascii=False, indent=0)
c = collections.Counter((f['variant'] or 'both', f['sys'], f['section']) for f in facts)
for k in sorted(c): print(k, c[k])
print('pages', len(cov), 'sentences', sum(x['sentences'] for x in cov), 'covered', sum(x['covered'] for x in cov), 'tail-specific skipped', sum(x['tailSpecific'] for x in cov), 'new facts', len(facts))
