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
             ('QRH', 'max'): ['MAX_QRH.txt', 'MAX_QRH_raw.txt'], ('QRH', 'ng'): ['NG_QRH.txt', 'NG_QRH_raw.txt'],
             ('FCTM', None): ['MAX_FCTM.txt'],
             ('MEL', 'max'): ['MAX_MEL.txt'], ('MEL', 'ng'): ['NG_MEL_raw.txt', 'NG_MEL.txt']}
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
            for q in (l.get(part) or {}).get('quotes', []): check(q, l['id'])
    def stepcheck(stp, where):
        for k in ('text', 'control', 'action', 'then'):
            if stp.get(k): check({'text': stp[k].replace('Go to', 'Go to'), 'src': stp['src']}, where)
    for grp in rules.values():
        for q in grp: check(q, 'rules')
    for k, cl in qrh_cl.items():
        if not cl.get('verified'): continue
        s = {'manual': 'QRH', 'variant': cl['variant'], 'ref': cl['ref']}
        for x in [cl.get('condition'), cl.get('objective')] + [v for ln in cl['lines'] for kk, v in ln.items() if kk in ('text', 'control', 'action')]:
            if not x: continue
            parts = [y for y in re.split(r'(?<=[.:])\s+', norm(x)) if y]
            t_, ok_ = text('QRH', cl['variant'])
            if norm(x) in t_ or (len(parts) > 1 and all(y in t_ for y in parts)): n += 1
            else: check({'text': x, 'src': s}, k)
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
json.dump({'ties': ties, 'reverse': rev, 'qrh': qrh, 'tiles': tiles, 'tables': tables, 'qrhPages': qrh_pages, 'cycles': cycles, 'checklists': qrh_cl, 'rules': rules},
          open(f'{OUT}/refs.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
idx = [[it['id'], it['title'], it['chapter'], it['module'], 'm' if it.get('max') else '', 'n' if it.get('ng') else ''] for it in items]
idx += [[q['id'], ' / '.join(q['titles']), 0, 'QRH', q['variant'], ''] for q in qrh]
json.dump(idx, open(f'{OUT}/search.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
json.dump(stories, open(f'{OUT}/stories.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
json.dump(panels, open(f'{OUT}/panels.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
if lessons: json.dump(lessons, open(f'{OUT}/lessons.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
# course per cycle system: how it works, when it goes wrong, put it together
def light_items(sy):
    chs = {'engine': (7, 8), 'pitot': (3, 10), 'press': (2, 15), 'fuel': (12,)}[sy['key']]
    out = list(sy['items'])
    for it in items:
        if it['chapter'] in chs and it.get('max') and it['kind'] in ('light', 'alert') and it['id'] not in out:
            t = it['title'].upper()
            if sy['key'] == 'engine' and ('APU' in t or (it['chapter'] == 8 and 'ENG' not in t)): continue
            if sy['key'] == 'pitot' and not re.search(r'PROBE|DISAGREE|AIRSPEED|ALTITUDE', t): continue
            if sy['key'] == 'press' and it['chapter'] == 15 and 'CABIN' not in t: continue
            out.append(it['id'])
    return [i for i in out if i in ids and ids[i].get('max')]
courses = []
for cy in cycles:
    for sy in cy['systems']:
        parts = []
        ls = sorted([l for l in lessons if l.get('system') == sy['key']], key=lambda l: l['order'])
        if ls:
            parts.append({'title': 'How it works', 'units': [{'kind': 'lesson', 'id': l['id'], 'title': l['title']} for l in ls]})
        li = light_items(sy)
        if sy['key'] != 'press' or True:
            groups = [li[i:i + 5] for i in range(0, len(li), 5)]
            if groups: parts.append({'title': 'The lights and what they mean', 'units': [{'kind': 'lights', 'id': f"lights-{sy['key']}-{n + 1}", 'title': f"Lights {n + 1}: " + ', '.join(re.sub(r'\s*\(.*?\)|\s+Lights?$|\s+Alert$', '', ids[g[0]]['title']).strip() for g in [grp[:1]]), 'items': grp} for n, grp in enumerate(groups)]})
        parts.append({'title': 'When it goes wrong', 'units': [{'kind': 'failure', 'id': k, 'title': qrh_cl[k]['title'], 'ref': qrh_cl[k]['ref'], 'ia': any(x.get('immediate') for x in qrh_cl[k]['lines'])} for k in sy.get('checklists', []) if qrh_cl[k].get('verified')]})
        parts.append({'title': 'Put it together', 'units': [{'kind': 'combined', 'id': f"combined-{sy['key']}", 'title': 'Combined failures'}, {'kind': 'ready', 'id': f"ready-{sy['key']}", 'title': 'Ready check'}]})
        courses.append({'key': sy['key'], 'title': sy['title'], 'ref': sy['ref'], 'parts': parts})
json.dump(courses, open(f'{OUT}/course.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('course:', [(c['key'], sum(len(p['units']) for p in c['parts'])) for c in courses])

# QB questions per cycle system (from the QB app itself; not FCOM-checked)
try:
    s = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read(); i = s.find('const CHAPTERS=') + len('const CHAPTERS=')
    qch, _ = json.JSONDecoder().raw_decode(s[i:])
    MAPQ = {'engine': (['ch4'], r'\b(engine|N1|N2|EGT|oil|starter|start valve|thrust|reverser|EEC)\b'),
            'pitot': (['ch14'], r'(pitot|static port|airspeed|altimeter|probe heat|IAS DISAGREE|ALT DISAGREE|AOA|air data)'),
            'press': (['ch15', 'ch8'], r'(pressuri|cabin alt|pack|bleed|outflow|differential|air condition|recirc)'),
            'fuel': (['ch18'], r'(fuel|crossfeed|tank|imbalance|IMBAL)')}
    qb = {}
    for k, (chs, kw) in MAPQ.items():
        qs = [dict(q, src=c['title']) for c in qch if c['id'] in chs for q in c['questions']]
        qs += [dict(q, src=c['title']) for c in qch if c['id'] in ('ch5', 'mock377') for q in c['questions'] if re.search(kw, q['t'] + ' ' + ' '.join(q['o']), re.I)]
        seen = set(); qb[k] = [q for q in qs if not (q['t'] in seen or seen.add(q['t']))]
    json.dump(qb, open(f'{OUT}/qb.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('qb:', {k: len(v) for k, v in qb.items()})
except Exception as e:
    print('qb extract skipped:', e)
print(f'ok: {len(items)} items, {len(ties)} ties, {len(qrh)} QRH refs, {len(lessons)} lessons')
