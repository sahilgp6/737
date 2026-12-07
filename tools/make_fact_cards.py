"""Turn the uncovered manual sentences (content/verified/facts/raw.json) into fact cards.
Cloze: one key value blanked (a number with its unit, a panel word in capitals, or an opposite pair such as open/closed);
the answer is always the exact manual text. Recall: when no single value can be blanked, and for MEL items.
Identical MAX and NG sentences become one card for both."""
import json, re, os, random, collections, hashlib
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
raw = json.load(open(f'{ROOT}/content/verified/facts/raw.json'))
key = lambda t: re.sub(r'[^a-z0-9]+', '', t.lower())
random.seed(737)

# ---- merge identical MAX / NG sentences ----
merged = collections.OrderedDict()
for f in raw:
    if f.get('kind') == 'recall':
        k = ('MEL', f['ref'], f['prompt'])
        merged[k] = {**f, 'variants': ['max'], 'srcs': [{'manual': 'MEL', 'variant': 'max', 'ref': f['ref']}]}
        continue
    k = (f['manual'], f['sys'], key(f['text']))
    src = {'manual': f['manual'], 'ref': f['ref'] or f['section'].split(': ', 1)[-1]}
    if f['variant']: src['variant'] = f['variant']
    if k in merged:
        m = merged[k]
        if f['variant'] and f['variant'] not in m['variants']: m['variants'].append(f['variant']); m['srcs'].append(src); m['texts'].append(f['text'])
    else:
        merged[k] = {**f, 'variants': [f['variant']] if f['variant'] else ['max', 'ng'], 'srcs': [src], 'texts': [f['text']]}


# ---- plan: removed / explained / taught (tools/fact_plan.py) ----
import fact_plan as FP
import glob as _g
LES = [l for f in sorted(_g.glob(f'{ROOT}/content/teaching/lessons/*.json')) for l in json.load(open(f))]
LT = {}
for l in LES:
    S_, N = FP.lesson_text(l); LT[l['id']] = (l['system'], l.get('variants', ['max']), S_, N)
plan = {}           # merged key -> decision
prev_off = {}; prev_kept = {}
for k, m in merged.items():
    t = m.get('text') or m.get('prompt', '')
    if m.get('kind') != 'recall':
        pk = (m['srcs'][0]['manual'], m['srcs'][0]['ref'])
        why = FP.removed(t, prev_off.get(pk, False), shared=m['section'] in ('Limitations', 'Normal procedures', 'Supplementary procedures'), sys_=m['sys'])
        prev_off[pk] = bool(why and why.startswith('about another')); prev_kept[pk] = not why and bool(re.search(FP.STRICT[m['sys']], t, re.I))
        if why: plan[k] = {'state': 'removed', 'reason': why}; continue
        ex = FP.explained(t, m['sys'], m['variants'], LT)
        if ex: plan[k] = {'state': 'explained', 'lesson': ex[0], 'match': round(ex[1], 2)}; continue
    plan[k] = {'state': 'taught', 'unit': FP.route(m)}
print('plan:', collections.Counter(p['state'] for p in plan.values()))

UNIT = r'(?:\s?(?:%|°C|°F|psid|psi|feet|ft|knots|kts|kgs|kg|kilograms|lbs|lb|seconds|second|minutes|minute|hours|degrees|°|nm|units|sea level feet/minute|feet per minute|fpm))'
NUM = re.compile(r'(?<![\w.,/-])(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(' + UNIT + r')(?![\w])')
BARE = re.compile(r'(?<![\w.,/-])(\d{2,3}(?:,\d{3})*|\d+\.\d+)(?![\w.]|\.\d)')
CAPS = re.compile(r'(?<![\w–-])([A-Z][A-Z0-9/]{1,}(?:[ -][A-Z][A-Z0-9/]{1,}){0,3})(?![\w])')
SKIP_CAPS = {'AC', 'DC', 'APU', 'EEC', 'FMC', 'CDU', 'PFD', 'ND', 'ATC', 'QRH', 'FCOM', 'NNC', 'MCP', 'MSL', 'AGL', 'VNAV', 'LNAV', 'IRS', 'GPS', 'ADIRU', 'NOTE', 'CAUTION', 'WARNING', 'AFM', 'FAA', 'MEL', 'ETOPS', 'EDTO', 'DDG', 'NG', 'MAX', 'TOC', 'SP', 'NP', 'AMM', 'CAR', 'PIC', 'OFP', 'II', 'III', 'IV', 'VI'}
OPP = [('open', 'closed'), ('opens', 'closes'), ('illuminates', 'extinguishes'), ('illuminated', 'extinguished'), ('increase', 'decrease'), ('increases', 'decreases'),
       ('above', 'below'), ('automatically', 'manually'), ('left', 'right'), ('higher', 'lower'), ('faster', 'slower'), ('minimum', 'maximum'), ('before', 'after'),
       ('primary', 'alternate'), ('on', 'off'), ('both', 'either'), ('forward', 'aft'), ('captain', 'first officer')]
OPPD = {**{a: b for a, b in OPP}, **{b: a for a, b in OPP}}

POS = {'AUTO', 'ALTN', 'MAN', 'OFF', 'ON', 'HIGH', 'OPEN', 'CLOSE', 'CLOSED', 'GRD', 'CONT', 'FLT', 'IDLE', 'CUTOFF', 'NORMAL', 'BOTH', 'IGN L', 'IGN R', 'ARM', 'TEST', 'RESET', 'LOW', 'MAX', 'ALTERNATE'}
# light, alert and display legends, per system, from the app's own item cards
import glob
CH_SYS = {2: 'press', 7: 'engine', 12: 'fuel', 3: 'pitot', 10: 'pitot', 15: 'press'}
LEG = collections.defaultdict(set)
for f in glob.glob(f'{ROOT}/flight-deck/data/items-ch*.json'):
    for it in json.load(open(f)):
        sy = CH_SYS.get(it.get('chapter'))
        if not sy: continue
        for c in re.findall(r'\b[A-Z][A-Z0-9]+(?:[ –-][A-Z][A-Z0-9]+){0,4}\b', it['title']):
            if c not in SKIP_CAPS and len(c) >= 3 and not c.startswith('VT'): LEG[sy].add(c.replace('–', '-'))
pool_num = collections.defaultdict(set); pool_caps = collections.defaultdict(set)
for m in merged.values():
    if m.get('kind') == 'recall': continue
    for n in NUM.finditer(m['text']): pool_num[(m['sys'], n.group(2).strip())].add(n.group(0))
    for c in CAPS.finditer(m['text']):
        if c.group(1) not in SKIP_CAPS and len(c.group(1)) >= 3: pool_caps[m['sys']].add(c.group(1))

def fmt_like(v, s):
    return f'{v:,}' if ',' in s else (f'{v:.1f}' if '.' in s else str(v))
def num_distractors(tok, unit, sy):
    pool = [p for p in pool_num[(sy, unit)] if key(p) != key(tok)]
    random.shuffle(pool); out = []
    for p in pool:
        if len(out) == 2: break
        if key(p) not in map(key, out): out.append(p)
    if len(out) < 2:
        raw_ = tok[:len(tok) - len(unit)].strip() if unit else tok
        try: v = float(raw_.replace(',', ''))
        except ValueError: v = None
        if v is not None:
            for c in (v * 2, v / 2, v + 10, v - 5, v * 1.5, v + 1):
                if c <= 0 or abs(c - v) < 1e-9: continue
                c = int(round(c)) if '.' not in raw_ else round(c, 1)
                cand = fmt_like(c, raw_) + (tok[len(raw_):] if unit else '')
                if key(cand) != key(tok) and key(cand) not in map(key, out): out.append(cand)
                if len(out) == 2: break
    return out[:2]

def cloze(m):
    t = m['text']
    # 1. a number with a unit
    nums = list(NUM.finditer(t))
    if nums:
        n = max(nums, key=lambda x: len(x.group(0)))
        d = num_distractors(n.group(0), n.group(2).strip(), m['sys'])
        if len(d) == 2: return n.start(), n.end(), d
    # 2. a panel word in capitals
    caps = [c for c in CAPS.finditer(t) if c.group(1) in POS or c.group(1) in LEG[m['sys']]]
    if caps:
        c = max(caps, key=lambda x: len(x.group(1))); w = c.group(1)
        pool = sorted((POS if w in POS else LEG[m['sys']]) - {w}); pool = [p for p in pool if not re.search(r'\b' + re.escape(p) + r'\b', t)]
        random.shuffle(pool)
        if len(pool) >= 2: return c.start(1), c.end(1), pool[:2]
    # 3. an opposite pair
    for w in re.finditer(r'\b([A-Za-z]+(?: officer)?)\b', t):
        lw = w.group(1).lower()
        if lw in OPPD and lw not in ('on', 'off', 'both', 'either', 'after', 'before'):
            o = OPPD[lw]; o = o.capitalize() if w.group(1)[0].isupper() else o
            return w.start(1), w.end(1), [o]
    pm = re.search(r'\b(in flight|on the ground)\b', t)
    if pm: return pm.start(1), pm.end(1), ['on the ground' if pm.group(1) == 'in flight' else 'in flight']
    # 4. a bare number
    b = [x for x in BARE.finditer(t) if x.group(0) not in ('737',) and not re.search(r'No\.\s*$|engine\s*$|\b[A-Z]{1,3}\.\s*$|737-?\s*$', t[:x.start()])]
    if b:
        x = max(b, key=lambda y: len(y.group(0))); d = num_distractors(x.group(0), '', m['sys'])
        if len(d) == 2: return x.start(), x.end(), d
    return None

import sys as _s
SRC = '/home/claude/src'
FILES = {('FCOM', 'max'): ['MAX_FCOM_sys_raw.txt', 'MAX_FCOM.txt'], ('FCOM', 'ng'): ['NG_FCOM_raw.txt', 'NG_FCOM.txt'], ('FCTM', None): ['MAX_FCTM.txt'], ('MEL', 'max'): ['MAX_MEL.txt'], ('OMA', None): ['OMA.txt']}
nrm = lambda s: re.sub(r'\s+', ' ', s).strip(); TX = {}
def text(m, v):
    if (m, v) not in TX:
        raw = ''.join(open(os.path.join(SRC, f), errors='ignore').read() + '\n' for f in FILES[(m, v)] if os.path.exists(os.path.join(SRC, f)))
        raw = re.sub(r'(Boeing Proprietary\. Copyright © Boeing\. ECCN: 9E991\. See title page for details\.|D6-27370-\S+|[A-Z][a-z]+ \d{1,2}, \d{4}|737 Flight Crew Operations Manual|^\s*\d{1,2}\.\d{2}\.\d{1,3}\s*$)', ' ', raw, flags=re.M)
        st = '\n'.join(l for l in raw.split('\n') if not re.search(r'VT-[A-Z]{3}|\b\d{5}\b', l))
        TX[(m, v)] = nrm(raw) + ' ' + nrm(st)
    return TX[(m, v)]

# ---- steps in order: consecutive imperative sentences of one procedure (same manual, page or FCTM section, same aircraft) ----
keys = list(merged)
groups = []; cur = []
def can_order(k):
    m = merged[k]; t = m.get('text', '')
    if plan[k]['state'] != 'taught' or m.get('kind') == 'recall': return False
    if not (m['section'] in ('Normal procedures', 'Supplementary procedures') or m['section'].startswith('Training manual')): return False
    if not (FP.IMPER.match(t) and not re.match(r'^(?:•\s*)?(Do not|Avoid|Consider|Use)\b', t) and len(t) <= 260): return False
    return nrm(t) in text(m['srcs'][0]['manual'], m['srcs'][0].get('variant')) and all(nrm(x) in text(sr['manual'], sr.get('variant')) for x, sr in zip(m['texts'], m['srcs']))
sig = lambda k: (merged[k]['srcs'][0]['manual'], merged[k]['sys'], merged[k]['section'], merged[k]['srcs'][0]['ref'], tuple(merged[k]['variants']))
for i, k in enumerate(keys):
    if can_order(k) and cur and sig(cur[-1]) == sig(k) and keys.index(cur[-1]) == i - 1: cur.append(k)
    else:
        if len(cur) >= 3: groups.append(cur)
        cur = [k] if can_order(k) else []
if len(cur) >= 3: groups.append(cur)
in_order = {}
order_groups = []
for g in groups:
    for j in range(0, len(g), 6):
        ch = g[j:j + 6]
        if len(ch) < 3:
            if order_groups and len(order_groups[-1]) + len(ch) <= 8: order_groups[-1] += ch
            continue
        order_groups.append(ch)
for g in order_groups:
    for k in g: in_order[k] = g
print('order drills:', len(order_groups), 'sentences in them:', len(in_order))

cards = []
for k, m in merged.items():
    if plan[k]['state'] != 'taught' or k in in_order: continue
    cid = 'fx' + hashlib.md5(json.dumps([m.get('text') or m['prompt'], m['srcs']], ensure_ascii=False).encode()).hexdigest()[:10]
    base = {'mk': k, 'id': cid, 'sys': m['sys'], 'section': m['section'], 'variants': m['variants'], 'srcs': m['srcs']}
    if m.get('kind') == 'recall':
        cards.append({**base, 'kind': 'recall', 'prompt': m['prompt'], 'quotes': [{'text': q, 'src': m['srcs'][0]} for q in m['quotes']]}); continue
    c = cloze(m)
    quotes = [{'text': tx, 'src': s} for tx, s in zip(m['texts'], m['srcs'])]
    if c:
        a, b, d = c
        cards.append({**base, 'kind': 'cloze', 'text': m['text'], 'blank': [a, b], 'answer': m['text'][a:b], 'distractors': d, 'quotes': quotes})
    else:
        cut = m['text'].rfind(' ', 0, max(50, int(len(m['text']) * .55)))
        cards.append({**base, 'kind': 'recall', 'prompt': 'Complete the sentence: ' + m['text'][:cut] + ' …', 'quotes': quotes})
# keep only cards whose every quote is verbatim in the manual text (same test as build_content.py)
def pieces(t, T):
    # split a joined sentence into the longest runs that are verbatim in the manual
    w = nrm(t).split(' '); out = []; i = 0
    while i < len(w):
        j = i + 1; best = None
        while j <= len(w) and ' '.join(w[i:j]) in T: best = j; j += 1
        if best is None: i += 1; continue
        if best - i >= 6: out.append(' '.join(w[i:best]))
        i = best
    return out
ok = []; fixed = dropped = 0
for c in cards:
    bad = [q for q in c['quotes'] if nrm(q['text']) not in text(q['src']['manual'], q['src'].get('variant'))]
    if not bad: ok.append(c); continue
    qs = []
    for q in c['quotes']:
        T = text(q['src']['manual'], q['src'].get('variant'))
        qs += [{'text': p_, 'src': q['src']} for p_ in ([q['text']] if nrm(q['text']) in T else pieces(q['text'], T))]
    if not qs: dropped += 1; continue
    prompt = c.get('prompt') or ('Complete from the manual: ' + qs[0]['text'][:max(30, len(qs[0]['text']) // 2)].rsplit(' ', 1)[0] + ' …')
    ok.append({k: v for k, v in c.items() if k not in ('text', 'blank', 'answer', 'distractors')} | {'kind': 'recall', 'prompt': prompt, 'quotes': qs}); fixed += 1
print('repaired into verbatim pieces:', fixed, 'dropped:', dropped); cards = ok

# ---- no self-graded cards: every recall card becomes multiple choice ----
# sentence cards: complete the sentence; the wrong endings come from other sentences of the same system and source
# MEL cards: the dispatch conditions (or crew operations) of this item, against those of other items in the same ATA chapter
def split_pt(t):
    w = t.split(' '); n = len(w)
    for k in range(int(n * .45), max(3, int(n * .3)), -1):
        if w[k - 1].lower() in ('is', 'are', 'the', 'to', 'when', 'if', 'and', 'or', 'with', 'by', 'for', 'of', 'a', 'an', 'in', 'on', 'at', 'must', 'can', 'will', 'should', 'be', 'that', 'than'): return ' '.join(w[:k]), ' '.join(w[k:])
    k = max(3, int(n * .45)); return ' '.join(w[:k]), ' '.join(w[k:])
CUT = lambda x, n=210: x if len(x) <= n else x[:n].rsplit(' ', 1)[0] + ' …'
ends = collections.defaultdict(list)
for c in cards:
    if c['kind'] != 'recall' or c['srcs'][0]['manual'] == 'MEL': continue
    t = max((q['text'] for q in c['quotes']), key=len); a, b = split_pt(t); c['_stem'], c['_end'], c['_t'] = a, b, t
    ends[(c['sys'], c['srcs'][0]['manual'])].append((c['id'], b))
melpool = collections.defaultdict(list)
for c in cards:
    if c['kind'] == 'recall' and c['srcs'][0]['manual'] == 'MEL':
        kind_ = 'O' if '(O)' in c['prompt'] else 'P'
        melpool[(c['srcs'][0]['ref'][:2], kind_)].append((c['id'], ' '.join(q['text'] for q in c['quotes'])))
out = []
for c in cards:
    if c['kind'] != 'recall': out.append(c); continue
    if c['srcs'][0]['manual'] == 'MEL':
        kind_ = 'O' if '(O)' in c['prompt'] else 'P'; me = ' '.join(q['text'] for q in c['quotes'])
        pool = [t for i, t in melpool[(c['srcs'][0]['ref'][:2], kind_)] if i != c['id'] and key(t[:120]) != key(me[:120])]
        if len(pool) < 2: pool += [t for (a_, k_), L in melpool.items() if k_ == kind_ for i, t in L if i != c['id'] and key(t[:120]) != key(me[:120])]
        random.shuffle(pool); pool = sorted(pool[:12], key=lambda t: abs(len(t) - len(me)))[:2]
        if len(pool) < 2: continue
        q = c['prompt'].replace(': when may it be inoperative?', ': which are the dispatch conditions?').replace(': what does the crew do (O)?', ': which is the crew procedure (O)?')
        out.append({k: v for k, v in c.items()} | {'kind': 'mcq', 'prompt': q, 'answer': CUT(me), 'distractors': [CUT(x) for x in pool]}); continue
    t, a, b = c['_t'], c['_stem'], c['_end']
    pool = [e for i, e in ends[(c['sys'], c['srcs'][0]['manual'])] if i != c['id'] and key(e) != key(b) and key(e) not in key(t)]
    random.shuffle(pool); pool = sorted(pool[:20], key=lambda e: abs(len(e) - len(b)))[:2]
    if len(pool) < 2: continue
    man = c['srcs'][0]['manual']
    out.append({k: v for k, v in c.items() if not k.startswith('_')} | {'kind': 'mcq', 'prompt': f'Complete from the {man}: {a} …', 'answer': CUT(b), 'distractors': [CUT(x) for x in pool]})
print('recall cards now multiple choice; left without a question:', len(cards) - len(out)); cards = out
# ---- order drills ----
for g in order_groups:
    m0 = merged[g[0]]; man = m0['srcs'][0]['manual']
    where = m0['section'].replace('Training manual: ', 'FCTM, ') if man == 'FCTM' else f"{man} {m0['srcs'][0]['ref']} ({m0['section'].lower()})"
    cid = 'fo' + hashlib.md5(json.dumps([merged[k]['text'] for k in g] + [m0['srcs']], ensure_ascii=False).encode()).hexdigest()[:10]
    cards.append({'mk': g[0], 'mks': g, 'id': cid, 'sys': m0['sys'], 'section': m0['section'], 'variants': m0['variants'], 'srcs': m0['srcs'], 'kind': 'order',
                  'prompt': f'Put these steps in the order the manual gives them: {where}', 'items': [merged[k]['text'] for k in g],
                  'quotes': [{'text': tx, 'src': sr} for k in g for tx, sr in zip(merged[k]['texts'], merged[k]['srcs'])]})

# ---- unit, format, priority; the plan for every manual sentence ----
by_k = {}
for c in cards:
    c['unit'] = plan[c['mk']]['unit']
    c['fmt'], c['prio'] = FP.fmt_prio(c)
    for k in c.get('mks', [c['mk']]): by_k[k] = c['id']
for k, p in plan.items():
    if p['state'] == 'taught':
        if k not in by_k: raise SystemExit(f'no card for a taught sentence: {k}')
        p['card'] = by_k[k]
out_plan = []
for k, m in merged.items():
    p = plan[k]
    for tx, sr in zip(m.get('texts') or [m.get('prompt')], m['srcs']):
        out_plan.append({'manual': sr['manual'], 'variant': sr.get('variant'), 'ref': sr['ref'], 'sys': m['sys'], 'section': m['section'], 'text': tx, **p})
json.dump(out_plan, open(f'{ROOT}/content/verified/facts/plan.json', 'w'), ensure_ascii=False, indent=0)
cards = [{k: v for k, v in c.items() if k not in ('mk', 'mks')} for c in cards]
print('formats:', dict(collections.Counter(c['fmt'] for c in cards)), 'units:', len({c['unit'] for c in cards}))
json.dump(cards, open(f'{ROOT}/content/verified/facts/facts.json', 'w'), ensure_ascii=False, separators=(',', ':'))
c = collections.Counter((x['kind']) for x in cards); s = collections.Counter(x['sys'] for x in cards)
print(len(cards), dict(c), dict(s))
