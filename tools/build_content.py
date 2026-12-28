#!/usr/bin/env python3
"""Check content integrity and build app data bundles.

Usage:
  python3 tools/build_content.py                 # integrity checks + build
  python3 tools/build_content.py --src DIR       # also check every quote against manual text in DIR

DIR holds the manual text extractions (pdftotext): MAX_FCOM_sys_raw.txt, NG_FCOM_raw.txt, ...
Manual text is never committed. Any error stops the build.
"""
import json, glob, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
C = os.path.join(ROOT, 'content')
OUT = os.path.join(ROOT, 'flight-deck', 'data')
SRC_FILES = {('FCOM', 'max'): ['MAX_FCOM_sys_raw.txt', 'MAX_FCOM.txt'],
             ('FCOM', 'ng'): ['NG_FCOM_raw.txt', 'NG_FCOM.txt'],
             ('QRH', 'max'): ['MAX_QRH.txt', 'MAX_QRH_raw.txt', 'MAX_QRH_man.txt'], ('QRH', 'ng'): ['NG_QRH.txt', 'NG_QRH_raw.txt', 'NG_QRH_man.txt'],
             ('FCTM', None): ['MAX_FCTM.txt'],
             ('MEL', 'max'): ['MAX_MEL.txt'], ('MEL', 'ng'): ['NG_MEL_raw.txt', 'NG_MEL.txt'],
             ('OMA', None): ['OMA.txt']}
errors = []

def load(p): return json.load(open(p, encoding='utf-8'))
def err(m): errors.append(m)

items = [it for f in sorted(glob.glob(f'{C}/verified/items/*.json')) for it in load(f)]
ties = load(f'{C}/verified/ties.json')
qrh = load(f'{C}/verified/refs/qrh.json')
tiles = load(f'{C}/verified/refs/tiles.json')
tables = load(f'{C}/verified/refs/table_pages.json')
qrh_pages = load(f'{C}/verified/refs/qrh_pages.json') if os.path.exists(f'{C}/verified/refs/qrh_pages.json') else {}
rules = load(f'{C}/verified/refs/rules.json')
qrh_cl = load(f'{C}/verified/refs/qrh_checklists.json') if os.path.exists(f'{C}/verified/refs/qrh_checklists.json') else {}
cycles = [load(f) for f in sorted(glob.glob(f'{C}/teaching/cycles/*.json'))]
panels = [load(f) for f in sorted(glob.glob(f'{C}/panels/*.json'))]
stories = [s for f in sorted(glob.glob(f'{C}/verified/stories/*.json')) for s in load(f)]
lessons = [l for f in sorted(glob.glob(f'{C}/teaching/lessons/*.json')) for l in load(f)]
FACTS = json.load(open(f'{C}/verified/facts/facts.json')) if os.path.exists(f'{C}/verified/facts/facts.json') else []
if os.path.exists(f'{C}/verified/facts/maneuvers.json'): FACTS += json.load(open(f'{C}/verified/facts/maneuvers.json'))   # QRH maneuvers and flight patterns (tools/parse_man.py)
PLAN = json.load(open(f'{C}/verified/facts/plan.json')) if os.path.exists(f'{C}/verified/facts/plan.json') else []
TOPICS = load(f'{C}/teaching/topics.json') if os.path.exists(f'{C}/teaching/topics.json') else []
if os.path.exists(f'{C}/verified/facts/maneuver_topics.json'): TOPICS += load(f'{C}/verified/facts/maneuver_topics.json')
PTASKS = load(f'{C}/teaching/panel_tasks.json') if os.path.exists(f'{C}/teaching/panel_tasks.json') else []


# 1. schema and unique ids
ids = {}
KINDS = {'light', 'indicator', 'alert', 'switch', 'limit', 'aural', 'flag'}
for it in items:
    if it['id'] in ids: err(f"duplicate id {it['id']}")
    ids[it['id']] = it
    if it.get('kind') not in KINDS: err(f"{it['id']}: bad kind")
    if not (it.get('max') or it.get('ng')): err(f"{it['id']}: no variant text")
    for v in ('max', 'ng'):
        for q in (it.get(v) or {}).get('quotes', []):
            if not q.get('text') or not q.get('src', {}).get('ref'): err(f"{it['id']}: quote without text or ref")
            if '—' in q['text']: pass  # verbatim text may hold any dash
for x in qrh + tiles: ids[x['id']] = x
for l in lessons:
    if l['id'] in ids: err(f"duplicate id {l['id']}")
    ids[l['id']] = l

# 2. ties resolve
for t in ties:
    for k in ('from', 'to'):
        if t[k] not in ids: err(f"tie {t['from']} -> {t['to']}: {t[k]} not found")
for l in lessons:
    for r in l.get('ties', []) + (l.get('hook', {}).get('answerItemIds') or []):
        if r not in ids: err(f"lesson {l['id']}: {r} not found")

for pn in panels:
    for r in pn['items']+pn.get('lessons',[]):
        if r not in ids: err(f"panel {pn['id']}: {r} not found")
    for p in pn['pages']:
        if not os.path.exists(os.path.join(ROOT, 'flight-deck', p['img'])): err(f"missing image {p['img']}")

for st in stories:
    if st['item'] not in ids: err(f"story {st['id']}: item {st['item']} not found")
    for br in st['branches']:
        for r in br.get('items', []) + br.get('tiles', []) + ([br['qrh']] if br.get('qrh') else []):
            if r not in ids: err(f"story {st['id']}: {r} not found")

for cy in cycles:
    for sy in cy['systems']:
        for r in sy['qrh'] + sy['items']:
            if r not in ids: err(f"cycle {sy['key']}: {r} not found")
        for r in sy.get('checklists', []):
            if r not in qrh_cl: err(f"cycle {sy['key']}: checklist {r} not found")
for k, pgs in qrh_pages.items():
    if k not in ids: err(f'qrh pages for unknown {k}')
    for p in pgs:
        if not os.path.exists(os.path.join(ROOT, 'flight-deck', p['img'])): err(f"missing image {p['img']}")

# 3. table images exist
for n, vv in tables.items():
    for v, x in vv.items():
        for p in x['pages']:
            if not os.path.exists(os.path.join(ROOT, 'flight-deck', p['img'])): err(f"missing image {p['img']}")

# 4. quotes against manual text (only when --src given)
if '--src' in sys.argv:
    d = sys.argv[sys.argv.index('--src') + 1]
    norm = lambda s: re.sub(r'\s+', ' ', s).strip()
    cache = {}
    def text(m, v):
        k = (m, v)
        if k not in cache:
            raw = ''
            for f in SRC_FILES.get(k, []):
                p = os.path.join(d, f)
                if os.path.exists(p): raw += open(p, encoding='utf-8', errors='ignore').read() + '\n'
            raw = re.sub(r'(Boeing Proprietary\. Copyright © Boeing\. ECCN: 9E991\. See title page for details\.|D6-27370-\S+|[A-Z][a-z]+ \d{1,2}, \d{4}|737 Flight Crew Operations Manual|^\s*\d{1,2}\.\d{2}\.\d{1,3}\s*$)', ' ', raw, flags=re.M)
            stripped = '\n'.join(l for l in raw.split('\n') if not re.search(r'VT-[A-Z]{3}|\b\d{5}\b', l))  # registration effectivity lines
            cache[k] = (norm(raw) + ' ' + norm(stripped), raw and True)
        return cache[k]
    n = 0
    def check(q, where):
        global n
        s = q['src']; t, ok = text(s['manual'], s.get('variant'))
        if not ok: err(f"{where}: no source text for {s['manual']} {s.get('variant')}"); return
        n += 1
        if norm(q['text']) not in t: err(f"{where}: quote not found in {s['manual']} {s.get('variant')} {s['ref']}: {q['text'][:80]}")
    for it in items:
        for v in ('max', 'ng'):
            for q in (it.get(v) or {}).get('quotes', []): check(q, it['id'])
    for l in lessons:
        for part in ('teach', 'diff'):
            for q in (l.get(part) or {}).get('quotes', []):
                check(q, l['id'])
                if 'ng' in l.get('variants', []) and q['src'].get('variant') == 'max': check({**q, 'src': {**q['src'], 'variant': 'ng'}}, l['id'] + ' (NG)')
    def stepcheck(stp, where):
        for k in ('text', 'control', 'action', 'then'):
            if stp.get(k): check({'text': stp[k].replace('Go to', 'Go to'), 'src': stp['src']}, where)
    _sch = json.loads(re.search(r'const SCHEMS = (\{.*?\});\n', open(os.path.join(ROOT, 'flight-deck', 'app.js'), encoding='utf-8').read()).group(1))
    for _id, _sc in _sch.items():
        for _k, _st in _sc['states'].items(): check(_st['q'], f'schematic {_id}.{_k}')
    for grp in rules.values():
        for q in grp: check(q, 'rules')
    for f in FACTS:
        for q in f['quotes']: check(q, f['id'])
    for t in PTASKS:
        for q in t['quotes']: check(q, t['id'])
        if 'lesson' in t and not any(l['id'] == t['lesson'] or l['id'] == t['lesson'] + 'n' for l in lessons): err(f"{t['id']}: no lesson {t['lesson']}")
        if 'qrh' in t and not any(c['title'] == t['qrh'] for c in qrh_cl.values()): err(f"{t['id']}: no QRH checklist {t['qrh']}")
        for q_ in t.get('qrhs', []):
            if not any(c['title'] == q_ for c in qrh_cl.values()): err(f"{t['id']}: no QRH checklist {q_}")
    # nothing left out: every in-scope sentence of the manuals must be taught somewhere
    import subprocess
    if FACTS: json.dump(FACTS, open(f'{OUT}/facts.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))   # the check reads the app copy
    r = subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'gen_facts.py'), '--src', d, '--check'], capture_output=True, text=True)
    print(r.stdout.strip().split('\n')[-1])
    if r.returncode: err('coverage: ' + r.stdout.strip().split('\n')[-1])
    for k, cl in qrh_cl.items():
        if not cl.get('verified'): continue
        s = {'manual': 'QRH', 'variant': cl['variant'], 'ref': cl['ref']}
        for x in [cl.get('condition'), cl.get('objective')] + [v for ln in cl['lines'] for kk, v in ln.items() if kk in ('text', 'control', 'action')]:
            if not x: continue
            parts = [y for y in re.split(r'(?<=[.:])\s+', norm(x)) if y]
            t_, ok_ = text('QRH', cl['variant'])
            if norm(x) in t_ or (len(parts) > 1 and all(y in t_ for y in parts)): n += 1
            else: check({'text': x, 'src': s}, k)
    PHASE = load(f'{C}/teaching/phase.json') if os.path.exists(f'{C}/teaching/phase.json') else []
    for ph in PHASE:
        for q in ph['quotes']: check(q, ph['id'])
        if not (0 <= ph['correct'] < len(ph['options'])): err(f"{ph['id']}: bad correct")
    json.dump(PHASE, open(f'{OUT}/phase.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    for st in stories:
        for br in st['branches']:
            for q in ([br['intro']] if br.get('intro') else []) + br.get('quotes', []): check(q, st['id'])
            for stp in br.get('steps', []): stepcheck(stp, st['id'])
    print(f'quotes checked: {n}')

if errors:
    print(f'{len(errors)} error(s):'); [print(' -', e) for e in errors[:50]]; sys.exit(1)

# build: one bundle per chapter, search index, refs
os.makedirs(OUT, exist_ok=True)
rev = {}
for t in ties: rev.setdefault(t['to'], []).append(t['from'])
by = {}
for it in items: by.setdefault(it['chapter'], []).append(it)
for ch, arr in by.items():
    json.dump(arr, open(f'{OUT}/items-ch{ch:02d}.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
SW = lambda s: set(re.findall(r"[A-Z0-9][A-Z0-9/'-]*", s.upper())) - {'L/R', 'LIGHT', 'LIGHTS', 'ALERT', 'ALERTS', 'INDICATION', 'INDICATIONS', 'THE', 'AND'}
def names_match(title, it):
    t = re.sub(r'\s*\((?:red|amber|white|green|blue)\)', '', it['title'], flags=re.I)
    cs = [c for c in [SW(re.sub(r'\([^)]*\)', '', t))] + [SW(p) for p in re.findall(r'\(([^)]*)\)', t)] if c]
    allw = set().union(*cs) if cs else set()
    return any(s and s <= allw for s in (SW(x) for x in re.split(r'\s+or\s+', title))) or any(c <= SW(title) for c in cs)
def see_for(c):
    q = f"qrh.{c['variant']}.{c['ref']}"
    return list(dict.fromkeys(t['from'] for t in ties if t.get('type') == 'qrh' and t['to'] == q and t.get('variant') in (None, c['variant']) and t['from'] in ids and (t.get('exact') or names_match(c['title'], ids[t['from']]))))
for _k, _c in qrh_cl.items(): _c['see'] = see_for(_c)
json.dump({'ties': ties, 'reverse': rev, 'qrh': qrh, 'tiles': tiles, 'tables': tables, 'qrhPages': qrh_pages, 'cycles': cycles, 'checklists': qrh_cl, 'rules': rules},
          open(f'{OUT}/refs.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
idx = [[it['id'], it['title'], it['chapter'], it['module'], 'm' if it.get('max') else '', 'n' if it.get('ng') else ''] for it in items]
idx += [[q['id'], ' / '.join(q['titles']), 0, 'QRH', q['variant'], ''] for q in qrh]
json.dump(idx, open(f'{OUT}/search.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
json.dump(stories, open(f'{OUT}/stories.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
json.dump(panels, open(f'{OUT}/panels.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
if lessons: json.dump(lessons, open(f'{OUT}/lessons.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
if FACTS: json.dump(FACTS, open(f'{OUT}/facts.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
# course per cycle system and variant: how it works, lights, failures to expect, put it together
ALIAS = [('item.10.ias-disagree-alert-amber', 'item.10.airspeed-disagree-alert-amber'), ('item.10.alt-disagree-alert-amber', 'item.10.altitude-disagree-alert-amber')]
def light_items(sy, V):
    chs = {'engine': (7, 8), 'pitot': (3, 10), 'press': (2, 15), 'fuel': (12,)}[sy['key']]
    out = list(sy['items'])
    for it in items:
        if it['chapter'] in chs and it.get(V) and it['kind'] in ('light', 'alert') and it['id'] not in out:
            t = it['title'].upper()
            if sy['key'] == 'engine' and ('APU' in t or (it['chapter'] == 8 and 'ENG' not in t)): continue
            if sy['key'] == 'pitot' and not re.search(r'PROBE|DISAGREE|AIRSPEED|ALTITUDE', t): continue
            if sy['key'] == 'press' and it['chapter'] == 15 and 'CABIN' not in t: continue
            out.append(it['id'])
    out = [i for i in out if i in ids and ids[i].get(V)]
    if sy['key'] == 'engine': out = [i for i in out if 'APU' not in ids[i]['title'].upper()]
    out = [i for i in out if not re.search(r'PRI in flight|^Fueling ', ids[i]['title'])]  # PFD display modes and the refuel panel are not cycle lights
    if 'item.12.engine-valve-closed-eng-valve-closed-and-spar-valve-closed-lights' in out: out = [i for i in out if i != 'item.12.closed-lights']  # A2 a is the engines; APU is not in this cycle
    return out
clean = lambda t: re.sub(r'\s*\((?:red|amber|white|green|blue)\)', '', t, flags=re.I).strip()
def failure_unit(k, keys):
    c = qrh_cl[k]; V = c['variant']; q = f"qrh.{V}.{c['ref']}"
    see = c['see']
    ia = [x for x in c['lines'] if x.get('immediate') and x['t'] in ('item', 'text')]
    first = (f"{ia[0]['control']} … {ia[0]['action']}" if ia[0]['t'] == 'item' else ia[0]['text']) if ia else None
    sent = [qrh_cl[o]['title'] for o in keys if o != k and any(x['t'] == 'goto' and re.search(r'page ' + re.escape(c['ref']) + r'\b', x['text']) for x in qrh_cl[o]['lines'])]
    land = any('nearest suitable airport' in (x.get('text') or '') for x in c['lines'])
    group = 'memory' if ia else 'alert' if see else 'sent' if sent else 'notice'
    return {'kind': 'failure', 'id': k, 'title': c['title'], 'ref': c['ref'], 'ia': bool(ia), 'first': first, 'see': see, 'seeT': [clean(ids[i]['title']) for i in see], 'sentFrom': sent, 'land': land, 'group': group, 'when': c.get('condition')}
GROUPS = [('memory', 'Act from memory'), ('alert', 'A light or alert names it'), ('notice', 'Spot it from the condition'), ('sent', 'Checklists you are sent to')]
# every taught fact belongs to one unit: a lesson (base id, E5 for E5 and E5n) or a topic unit (content/teaching/topics.json)
FBY = {}
for f in FACTS: FBY.setdefault(f['unit'], []).append(f)
TOP = {t['id']: t for t in TOPICS}
for f in FACTS:
    if f['unit'] not in TOP and not any(l['id'] in (f['unit'], f['unit'] + 'n') for l in lessons): err(f"{f['id']}: unit {f['unit']} does not exist")
def unit_facts(base, V):
    return [f['id'] for f in FBY.get(base, []) if V == 'both' or V in f['variants']]
def build_topic_units(topics, V):
    us = []
    for t in topics:
        fs = unit_facts(t['id'], V)
        if not fs: continue
        # about 30 facts a unit: a big topic becomes parts, in manual order
        n = -(-len(fs) // 30); sz = -(-len(fs) // n)
        chunks = [fs[i * sz:(i + 1) * sz] for i in range(n)]
        FP_ = {f['id']: f.get('part') for f in FACTS}
        if n > 1 and all(FP_.get(x) is not None for x in fs):   # QRH maneuver parts stay whole inside one unit
            groups = []
            for x in fs:
                if groups and FP_[groups[-1][0]] == FP_[x]: groups[-1].append(x)
                else: groups.append([x])
            chunks = [[]]
            for g in groups:
                if chunks[-1] and len(chunks[-1]) + len(g) > sz + 6: chunks.append([])
                chunks[-1] += g
            while len(chunks) > 1 and min(len(c) for c in chunks) < 8:   # no tiny units
                k = min(range(len(chunks)), key=lambda i: len(chunks[i])); j = k + 1 if k + 1 < len(chunks) else k - 1
                a_, b_ = sorted((k, j)); chunks[a_:b_ + 1] = [chunks[a_] + chunks[b_]]
            n = len(chunks)
        for i in range(n):
            us.append({'kind': 'topic', 'id': t['id'] + (f'-{i + 1}' if n > 1 else '') + ('' if V == 'both' else f'-{V}'), 'title': t['title'] + (f' ({i + 1} of {n})' if n > 1 else ''), 'facts': chunks[i]})
    return us
def topic_parts(K, V):
    us = build_topic_units([t for t in TOPICS if t['system'] == K], V)
    return [{'title': 'Procedures, technique and dispatch', 'units': us}] if us else []
def general_parts(V):
    gen = [t for t in TOPICS if t['system'] == 'all']
    buckets = [
        ('Non-normal guidelines', [t for t in gen if not t['id'].startswith(('MN', 'MP-', 'BL'))]),
        ('Active FCOM bulletins', [t for t in gen if t['id'].startswith('BL')]),
        ('QRH maneuvers', [t for t in gen if t['id'].startswith('MN')]),
        ('Flight patterns', [t for t in gen if t['id'].startswith('MP-')]),
    ]
    out = []
    for title, ts in buckets:
        us = build_topic_units(ts, V)
        if us: out.append({'title': title, 'units': us})
    return out
def ptasks(base, V):
    return [t['id'] for t in PTASKS if t.get('lesson') == base and (V == 'both' or V in t['variants'])]
def qtasks(title):  # panel tasks that belong to a QRH checklist (failure units)
    t0 = re.sub(r'\s*\(QRH [\d.]+ version\)$', '', title or '')
    return [t['id'] for t in PTASKS if t.get('qrh') == t0 or t0 in t.get('qrhs', [])]
courses = []
for cy in cycles:
    V = cy.get('variant', 'max')
    for sy in cy['systems']:
        parts = []
        ls = sorted([l for l in lessons if l.get('system') == sy['key'] and V in l.get('variants', ['max'])], key=lambda l: l['order'])
        if ls:
            parts.append({'title': 'How it works', 'units': [{'kind': 'lesson', 'id': l['id'], 'title': l['title'], 'facts': unit_facts(l['id'][:-1] if l['id'].endswith('n') else l['id'], V), 'tasks': ptasks(l['id'][:-1] if l['id'].endswith('n') else l['id'], V)} for l in ls]})
        li = light_items(sy, V)
        groups = [li[i:i + 5] for i in range(0, len(li), 5)]
        if groups: parts.append({'title': 'The lights and what they mean', 'units': [{'kind': 'lights', 'id': f"lights-{sy['key']}-{n + 1}" + ('' if V == 'max' else f'-{V}'), 'title': f"Lights {n + 1}: " + re.sub(r'\s*\(.*?\)|\s+Lights?$|\s+Alert$', '', ids[grp[0]]['title']).strip(), 'items': grp} for n, grp in enumerate(groups)]})
        keys = [k for k in sy.get('checklists', []) if qrh_cl[k].get('verified')]
        fu = [failure_unit(k, keys) for k in keys]
        parts.append({'title': 'Failures to expect', 'units': [{'kind': 'brief', 'id': f"brief-{sy['key']}-{V}", 'sys': sy['key'], 'title': f'What the instructor can give you ({len(fu)})'}]})
        for g, t in GROUPS:
            us = [u for u in fu if u['group'] == g]
            if us: parts.append({'title': t, 'group': g, 'units': us})
        if ls:
            parts += topic_parts(sy['key'], V)
        parts.append({'title': 'Put it together', 'units': [{'kind': 'combined', 'id': f"combined-{sy['key']}-{V}", 'sys': sy['key'], 'title': 'Combined failures'}, {'kind': 'ready', 'id': f"ready-{sy['key']}-{V}", 'sys': sy['key'], 'title': 'Ready check'}]})
        courses.append({'key': sy['key'], 'variant': V, 'title': sy['title'], 'ref': sy['ref'], 'parts': parts})
# combined course: MAX and NG taught together, differences highlighted in the app
def pair_title(t):
    t = re.sub(r'\s*\(.*?\)', '', t).strip().upper()
    return {'BLEED TRIP OFF': 'BLEED'}.get(t, t)
byv = {(c['variant'], c['key']): c for c in courses}
for cy in [c for c in cycles if c.get('variant') == 'max']:
    for sy in cy['systems']:
        K = sy['key']; M = byv[('max', K)]; N = byv[('ng', K)]
        parts = []
        lm = [l for l in lessons if l.get('system') == K]
        base = {}
        for l in sorted(lm, key=lambda l: l['order']):
            b = l['id'][:-1] if l['id'].endswith('n') else l['id']
            d = base.setdefault(b, {'kind': 'lesson2', 'id': b, 'title': l['title']})
            vs = l.get('variants', ['max'])
            if 'max' in vs: d['max'] = l['id']
            if 'ng' in vs: d['ng'] = l['id']
        LT_ = {l['id']: l['title'] for l in lessons}
        for b_, d in base.items():
            d['facts'] = unit_facts(b_, 'both'); d['tasks'] = ptasks(b_, 'both')
            if d.get('max') and d.get('ng') and d['max'] != d['ng']:
                d['title'] = LT_[d['max']]
                if LT_[d['ng']] != d['title']: d['ngTitle'] = LT_[d['ng']]
        if base: parts.append({'title': 'How it works', 'units': list(base.values())})
        li = list(dict.fromkeys(light_items(sy, 'max') + light_items(sy, 'ng')))
        # the same light under its MAX name and its NG name (IAS DISAGREE and Airspeed Disagree) sits side by side
        for a_, b_ in ALIAS:
            if a_ in li and b_ in li: li.remove(b_); li.insert(li.index(a_) + 1, b_)
        grp = [li[i:i + 5] for i in range(0, len(li), 5)]
        if len(grp) > 1 and len(grp[-1]) == 1: last = grp.pop(); grp[-1] = grp[-1] + last  # no unit of one light
        if grp: parts.append({'title': 'The lights and what they mean', 'units': [{'kind': 'lights', 'id': f"lights-{K}-{n + 1}-both", 'title': f"Lights {n + 1}: " + re.sub(r'\s*\(.*?\)|\s+Lights?$|\s+Alert$', '', ids[g[0]]['title']).strip(), 'items': g} for n, g in enumerate(grp)]})
        fm = [u for p in M['parts'] if p.get('group') for u in p['units']]
        fn = [u for p in N['parts'] if p.get('group') for u in p['units']]
        used = set(); fu = []
        for u in fm:
            m = next((x for x in fn if x['id'] not in used and pair_title(x['title']) == pair_title(u['title'])), None)
            if m: used.add(m['id'])
            fu.append({**u, 'kind': 'failure2', 'max': u['id'], 'ng': m['id'] if m else None, 'refs': {'max': u['ref'], 'ng': m['ref'] if m else None}, 'ngTitle': m['title'] if m else None, 'tasks': qtasks(u['title'])})
        for x in fn:
            if x['id'] not in used: fu.append({**x, 'kind': 'failure2', 'max': None, 'ng': x['id'], 'refs': {'max': None, 'ng': x['ref']}, 'tasks': qtasks(x['title'])})
        for u in fu:
            a, b = u['max'] and qrh_cl[u['max']], u['ng'] and qrh_cl[u['ng']]
            if a and b:
                lt = lambda c: [(x['t'], x.get('control'), x.get('action'), x.get('text')) for x in c['lines']]
                u['same'] = lt(a) == lt(b) and (a.get('condition') or '') == (b.get('condition') or '')
        parts.append({'title': 'Failures to expect', 'units': [{'kind': 'brief', 'id': f'brief-{K}-both', 'sys': K, 'title': f'What the instructor can give you ({len(fu)})'}]})
        for g, t in GROUPS:
            us = [u for u in fu if u['group'] == g]
            if us: parts.append({'title': t, 'group': g, 'units': us})
        parts += topic_parts(K, 'both')
        parts.append({'title': 'Put it together', 'units': [{'kind': 'combined', 'id': f'combined-{K}-both', 'sys': K, 'title': 'Combined failures'}, {'kind': 'ready', 'id': f'ready-{K}-both', 'sys': K, 'title': 'Ready check'}]})
        courses.append({'key': K, 'variant': 'both', 'title': sy['title'], 'ref': sy['ref'], 'parts': parts})
gp = general_parts('both')
if gp:
    courses.append({'key': 'general', 'variant': 'both', 'title': 'General', 'ref': 'FCTM / QRH', 'parts': gp})
# nothing left out: every manual sentence in scope has a decision, every taught fact is in a unit of the combined course exactly once
FIDS = {f['id'] for f in FACTS}; LIDS = {l['id'] for l in lessons}
for p in PLAN:
    st = p.get('state')
    if st == 'taught' and p.get('card') not in FIDS: err(f"plan: taught sentence without its card: {p['text'][:80]}")
    elif st == 'explained' and p.get('lesson') not in LIDS: err(f"plan: explained by a lesson that does not exist: {p['text'][:80]}")
    elif st == 'removed' and not p.get('reason'): err(f"plan: removed without a reason: {p['text'][:80]}")
    elif st not in ('taught', 'explained', 'removed'): err(f"plan: no decision: {p['text'][:80]}")
RAW = json.load(open(f'{C}/verified/facts/raw.json')) if os.path.exists(f'{C}/verified/facts/raw.json') else []
nk = lambda t: re.sub(r'[^a-z0-9]+', '', (t or '').lower())
PK = {(p['manual'], p['variant'], nk(p['text'])) for p in PLAN}
for r_ in RAW:
    if (r_['manual'], r_['variant'], nk(r_.get('text') or r_.get('prompt'))) not in PK: err(f"plan: sentence missing from the plan: {r_['manual']} {r_.get('ref')} {(r_.get('text') or r_.get('prompt'))[:80]}")
for c_ in [c for c in courses if c['variant'] == 'both']:
    got = [fid for p in c_['parts'] for u in p['units'] for fid in u.get('facts', [])]
    want = [f['id'] for f in FACTS if f['sys'] == c_['key']]
    if sorted(got) != sorted(want): err(f"course {c_['key']}: {len(set(want) - set(got))} facts not in a unit, {len(got) - len(set(got))} in two units")
    tk = [t for p in c_['parts'] for u in p['units'] for t in u.get('tasks', [])]
    if c_['key'] in ('fuel', 'press', 'engine') and not tk: err(f"course {c_['key']}: no panel tasks")
if errors:
    print(f'{len(errors)} error(s):'); [print(' -', e) for e in errors[:50]]; sys.exit(1)
print(f"plan: {len(PLAN)} manual sentences · taught {sum(p['state'] == 'taught' for p in PLAN)} · explained by a lesson {sum(p['state'] == 'explained' for p in PLAN)} · removed {sum(p['state'] == 'removed' for p in PLAN)}")
json.dump(PTASKS, open(f'{OUT}/panel_tasks.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
# the app reads only the combined MAX and NG course; the single-type trees are built for the checks above, not shipped
json.dump([c for c in courses if c['variant'] == 'both'], open(f'{OUT}/course.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('course:', [(c['key'], c['variant'], sum(len(p['units']) for p in c['parts'])) for c in courses])
for c in courses:
    print(' ', c['variant'], c['key'], [(p.get('group'), len(p['units'])) for p in c['parts'] if p.get('group')])

# QB questions per cycle system (from the QB app itself; not FCOM-checked)
try:
    s = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read(); i = s.find('const CHAPTERS=') + len('const CHAPTERS=')
    qch, _ = json.JSONDecoder().raw_decode(s[i:])
    MAPQ = {'engine': (['ch4'], r'\b(engine|N1|N2|EGT|oil|starter|start valve|thrust|reverser|EEC)\b'),
            'pitot': (['ch14'], r'(pitot|static port|airspeed|altimeter|probe heat|IAS DISAGREE|ALT DISAGREE|AOA|air data)'),
            'press': (['ch15', 'ch8'], r'(pressuri|cabin alt|pack|bleed|outflow|differential|air condition|recirc)'),
            'fuel': (['ch18'], r'(fuel|crossfeed|tank|imbalance|IMBAL)')}
    CL_RE = re.compile(r'\b737\s*CL\b|Classics?\s*(?:only|:)|CFM56-3|737-[345]00', re.I)
    qb = {}; cl_drop = {}
    for k, (chs, kw) in MAPQ.items():
        qs = [dict(q, src=c['title']) for c in qch if c['id'] in chs for q in c['questions']]
        qs += [dict(q, src=c['title']) for c in qch if c['id'] in ('ch5', 'mock377') for q in c['questions'] if re.search(kw, q['t'] + ' ' + ' '.join(q['o']), re.I)]
        seen = set(); uniq = [q for q in qs if not (q['t'] in seen or seen.add(q['t']))]
        kept = [q for q in uniq if not CL_RE.search(' '.join([q.get('t', ''), q.get('e', ''), *q.get('o', [])]))]
        cl_drop[k] = len(uniq) - len(kept)
        qb[k] = kept
    json.dump(qb, open(f'{OUT}/qb.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('qb:', {k: len(v) for k, v in qb.items()}, 'cl_filtered:', cl_drop)
except Exception as e:
    print('qb extract skipped:', e)
for src_name, dst_name in [('cycle5_kno.json', 'cycle5_kno.json'), ('mel_ref.json', 'mel.json')]:
    src_p = os.path.join(C, 'verified', src_name)
    if os.path.exists(src_p):
        data = json.load(open(src_p, encoding='utf-8'))
        json.dump(data, open(f'{OUT}/{dst_name}', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print(f'exported {dst_name}')
print(f'ok: {len(items)} items, {len(ties)} ties, {len(qrh)} QRH refs, {len(lessons)} lessons')

# keep the offline list in sw.js complete
import subprocess as _sp, os as _os
_sp.run([sys.executable, _os.path.join(_os.path.dirname(__file__), 'make_sw_list.py'), _os.path.join(_os.path.dirname(__file__), '..')], check=False)
