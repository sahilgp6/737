"""QRH Maneuvers chapter (MAN.05, MAN.1 non-normal maneuvers, MAN.2 flight patterns) from the QRH PDFs.
Reads each page's text lines with their positions, keeps the manual's words, and writes:
  /home/claude/src/{MAX,NG}_QRH_man.txt   every extracted line, for the quote check
  content/verified/facts/maneuvers.json   question cards in the facts format (unit = MN* / MP* topics)"""
import pymupdf, re, json, hashlib, os, sys, collections
ROOT = os.path.join(os.path.dirname(__file__), '..')
PDF = {'max': '/mnt/user-data/uploads/f5004e69-MAX_QRH.pdf', 'ng': '/mnt/user-data/uploads/bbb93ccf-NG_QRH.pdf'}
SKIP = re.compile(r'^(737 Flight Crew Operations Manual|Boeing Proprietary.*|D6-27370.*|MAN\.\d+\.\d+|[A-Z][a-z]+ \d+, 20\d\d|Maneuvers -?|Maneuvers|Chapter MAN|Section \d+|Non-Normal Maneuvers|Flight Patterns|Introduction|File Highlight|Intentionally|Blank|\s*)$')
def lines(p):
    out = []
    for b in p.get_text('dict')['blocks']:
        for l in b.get('lines', []):
            t = ''.join(s['text'] for s in l['spans'])
            if not t.strip(): continue
            bold = all(s['flags'] & 16 for s in l['spans'] if s['text'].strip())
            size = max(s['size'] for s in l['spans'] if s['text'].strip())
            out.append({'t': t, 'x0': l['bbox'][0], 'y0': l['bbox'][1], 'x1': l['bbox'][2], 'y1': l['bbox'][3], 'dir': tuple(round(v) for v in l['dir']), 'bold': bold, 'size': size})
    return out
def pages(v):
    d = pymupdf.open(PDF[v]); res = []
    for i in range(len(d)):
        L = lines(d[i]); ref = next((l['t'].strip() for l in L if re.fullmatch(r'MAN\.(05|1|2)\.\d+', l['t'].strip()) and (l['y0'] > 560 or l['dir'] != (1, 0))), None)
        if ref: res.append((ref, i, L))
    return res
clean = lambda s: re.sub(r'\s+', ' ', s.replace('­', '')).strip()
# ---------- MAN.05 and MAN.1: upright pages: headings, paragraphs, bullet lists, notes, warnings, two-column tables ----------
HDR2 = [('Pilot Flying', 'Pilot Monitoring'), ('Captain', 'First Officer')]
def page_elems(ref, L):
    U = [l for l in L if l['dir'] == (1, 0) and not SKIP.match(l['t'].strip())]
    if not U: return []
    m = 27 if int(ref.split('.')[-1]) % 2 == 0 else 45   # body margin: even pages 27, odd pages 45
    heads = []
    for a, b in HDR2:
        for la in U:
            if la['t'].strip() == a and la['bold']:
                lb = next((l for l in U if l['t'].strip() == b and abs(l['y0'] - la['y0']) < 2), None)
                if lb: heads.append((la, lb))
    heads.sort(key=lambda h: h[0]['y0'])
    used = set(); elems = []
    for k, (la, lb) in enumerate(heads):
        used |= {id(la), id(lb)}
        y_end = heads[k + 1][0]['y0'] if k + 1 < len(heads) else 1e9
        split = (la['x0'] + lb['x0']) / 2
        body_after = [l for l in U if l['y0'] > la['y1'] and l['y0'] < y_end and l['x0'] < m + 2.5 and id(l) not in used]
        y_stop = min([l['y0'] for l in body_after], default=y_end)
        T = [l for l in U if la['y1'] < l['y0'] < min(y_stop, y_end) and id(l) not in used]
        cols = []
        for side in (0, 1):
            C = sorted([l for l in T if (l['x0'] < split) == (side == 0)], key=lambda l: l['y0'])
            items = []; prev = None
            for l in C:
                t = l['t'].strip(); bul = t.startswith('•')
                if items and not bul and prev is not None and l['y0'] - prev['y1'] < 3.0 and not (prev['t'].strip().startswith('•') is False and l['x0'] < prev['x0'] - 1):
                    items[-1]['t'] += ' ' + t; items[-1]['x1'] = max(items[-1]['x1'], l['x1'])
                else: items.append({'t': t.lstrip('• ').strip(), 'lv': l['x0'], 'y': l['y0'], 'x1': l['x1']})
                prev = l
            cols.append(items)
        for l in T: used.add(id(l))
        elems.append({'k': 'table', 'y': la['y0'], 'who': (la['t'].strip(), lb['t'].strip()), 'cols': [[{'t': clean(i['t']), 'lv': i['lv'], 'span': side == 0 and i['x1'] > split + 25} for i in c] for side, c in enumerate(cols)]})
    # body text: paragraphs, list items, headings
    B = sorted([l for l in U if id(l) not in used], key=lambda l: l['y0'])
    para = None
    for l in B:
        t = l['t'].strip()
        if l['bold'] and l['size'] >= 11.5 and not t.startswith(('WARNING', 'CAUTION')):
            para = None; elems.append({'k': 'h1', 'y': l['y0'], 't': clean(t)}); continue
        if l['bold'] and l['size'] < 11.5 and l['x0'] < m + 2.5 and not t.startswith(('WARNING', 'CAUTION')) and para and para['k'] != 'warn' and False: pass
        starts = t.startswith(('•', 'Note:', 'WARNING:', 'CAUTION:')) or para is None or l['y0'] - para['y1'] > 3.0 or (l['x0'] < m + 2.5 and para['k'] == 'li')
        if starts:
            k = 'li' if t.startswith('•') else 'note' if t.startswith('Note:') else 'warn' if t.startswith(('WARNING:', 'CAUTION:')) else ('h2' if l['bold'] else 'p')
            para = {'k': k, 'y': l['y0'], 'y1': l['y1'], 't': t.lstrip('• ').strip() if k == 'li' else t}; elems.append(para)
        else:
            para['t'] += ' ' + t; para['y1'] = l['y1']
    for e in elems:
        if 't' in e: e['t'] = clean(e['t'])
    return sorted(elems, key=lambda e: e['y'])

TOP = ['Approach to Stall or Stall Recovery', 'Ground Proximity Warning System (GPWS) Response', 'Overrun Warnings (ORW)', 'Rejected Takeoff',
       'Runway Awareness and Advisory System (RAAS)', 'Traffic Avoidance', 'Upset Recovery', 'Windshear']
TAIL = re.compile(r'VT-[A-Z]{3}|\b69\d{3}\b')
def maneuvers(v):
    """[(maneuver, sub, ref, elem)] in manual order, MAN.05 and MAN.1"""
    out = []; cur = 'Introduction'; sub = ''
    for ref, i, L in pages(v):
        if not ref.startswith(('MAN.05', 'MAN.1.')): continue
        for e in page_elems(ref, L):
            if e['k'] in ('h1', 'h2'):
                if e['t'] in TOP: cur, sub = e['t'], ''
                elif e['t'] != 'General' and not TAIL.search(e['t']): sub = e['t'].rstrip(':')
                continue
            out.append((cur, sub, ref, e))
    return out
SENT = re.compile(r'(?<=[.!?])\s+(?=[A-Z“"*(])')
def sentences(t): return [x.strip() for x in SENT.split(t) if x.strip()]
def cut(t):
    w = t.split(); k = max(2, min(len(w) - 2, round(len(w) * .45)))
    return ' '.join(w[:k]), ' '.join(w[k:])
def build(v):
    cards = []; lists = []
    E = maneuvers(v); last_lead = {}
    for n, (man, sub, ref, e) in enumerate(E):
        ctx = man + (f': {sub}' if sub else ''); src = {'manual': 'QRH', 'ref': ref, 'variant': v}
        if e['k'] in ('p', 'note', 'warn'):
            if TAIL.search(e['t']): continue
            for snt in sentences(e['t']):
                if snt is sentences(e['t'])[-1] or snt == sentences(e['t'])[-1]:
                    if n + 1 < len(E) and E[n + 1][3]['k'] == 'li': last_lead[(man, sub)] = snt; continue
                cards.append({'man': man, 'sub': sub, 'ctx': ctx, 'type': 'sent', 'text': snt, 'src': src})
        elif e['k'] == 'li':
            if TAIL.search(e['t']): continue
            lead = last_lead.get((man, sub))
            if lead: lists.append((man, ctx, lead, e['t'], src, sub))
            else: cards.append({'man': man, 'sub': sub, 'ctx': ctx, 'type': 'sent', 'text': e['t'], 'src': src})
        elif e['k'] == 'table':
            who = e['who']; L0, L1 = e['cols']
            for side, col in ((0, L0), (1, L1)):
                chunk = []; phase = ''
                def flush():
                    acts = [i['t'] for i in chunk]
                    if len(acts) >= 2 and len(set(acts)) == len(acts):
                        for k in range(0, len(acts), 6):
                            part = acts[k:k + 6]
                            if len(part) >= 2: cards.append({'man': man, 'sub': sub, 'ctx': ctx + (f', {phase}' if phase else ''), 'type': 'order', 'who': who[side], 'items': part, 'src': src})
                            else: cards.append({'man': man, 'sub': sub, 'ctx': ctx, 'type': 'who', 'who': who, 'side': side, 'text': part[0], 'src': src})
                    else:
                        for a in dict.fromkeys(acts): cards.append({'man': man, 'sub': sub, 'ctx': ctx, 'type': 'who', 'who': who, 'side': side, 'text': a, 'src': src})
                for it in col:
                    if TAIL.search(it['t']): continue
                    if it['span']: cards.append({'man': man, 'sub': sub, 'ctx': ctx, 'type': 'sent', 'text': it['t'], 'src': src}); continue
                    if side == 0 and (it['t'].endswith(':') or re.fullmatch(r'[A-Z ]{6,}', it['t'])):
                        flush(); chunk = []; phase = it['t'].rstrip(':'); continue
                    if side == 0 and 'following' in phase: lists.append((man, ctx + f' ({who[0]})', phase + ':', it['t'], src, sub)); continue
                    if side == 1: cards.append({'man': man, 'sub': sub, 'ctx': ctx, 'type': 'who', 'who': who, 'side': 1, 'text': it['t'], 'src': src}); continue
                    chunk.append(it)
                if side == 0: flush()
    # who cards: drop an action that the other pilot also has in the same table context
    seen = collections.defaultdict(set)
    for c in cards:
        if c['type'] == 'who': seen[(c['ctx'], c['text'])].add(c['side'])
    cards = [c for c in cards if not (c['type'] == 'who' and len(seen[(c['ctx'], c['text'])]) > 1)]
    cards = list({json.dumps(c, sort_keys=True): c for c in cards}.values())
    return cards, lists

# ---------- MAN.2 flight patterns: callout boxes on a turned page ----------
def callouts(L):
    """Group the turned lines of a flight pattern page into callouts: a title line, then its bullet lines and their continuation lines."""
    R = [l for l in L if l['dir'] != (1, 0) and l['t'].strip()]
    if not R: return []
    dx, dy = R[0]['dir']
    def sa(l):   # s: stacking position (next line), a: start of the text along its own direction
        if (dx, dy) == (0, -1): return l['x0'], l['y1'], l['y0']
        if (dx, dy) == (0, 1): return -l['x1'], -l['y0'], -l['y1']
        return l['y0'], -l['x0'], -l['x1']
    P = []
    for l in R:
        s, a, e = sa(l); P.append({'t': l['t'], 's': s, 'a': a, 'e': e})
    P.sort(key=lambda p: p['s'])
    groups = []; placed = []
    for p in P:
        t = p['t'].strip(); raw = p['t']
        if raw.startswith('   ') or t[:1].islower() or t.startswith('('):
            best = None
            for q, g, k in placed:
                d = p['s'] - q['s']
                if 3 < d <= 14 and not (p['e'] > q['a'] + 2 or p['a'] < q['e'] - 2) and (best is None or d < best[0]): best = (d, g, k)
            if best:
                _, g, k = best
                if k >= 0: g['items'][k] += ' ' + t
                else: g['title'] += ' ' + t
                g['last'] = max(g['last'], p['s']); placed.append((p, g, k)); continue
        if t.startswith('•'):
            cand = [g for g in groups if abs(g['a'] - p['a']) <= 8 and 3 < p['s'] - g['last'] <= 14]
            if cand: g = max(cand, key=lambda g: g['last'])
            else: g = {'title': '', 'items': [], 'a': p['a'], 'last': p['s']}; groups.append(g)
            g['items'].append(t.lstrip('• ').strip()); g['last'] = p['s']; placed.append((p, g, len(g['items']) - 1)); continue
        g = {'title': t, 'items': [], 'a': p['a'], 'last': p['s']}; groups.append(g); placed.append((p, g, -1))
    return [{'title': clean(g['title']), 'items': [clean(i) for i in g['items']]} for g in groups]
def patterns(v):
    out = []; cur = None
    for ref, i, L in pages(v):
        if not ref.startswith('MAN.2.'): continue
        title = next((l['t'].strip() for l in L if l['dir'] == (1, 0) and l['bold'] and l['size'] >= 11.5 and not SKIP.match(l['t'].strip())), None)
        if title: cur = title
        out.append((cur, ref, callouts(L)))
    return out

# ---------- source text for the quote check: what the PDF holds, in reading pieces ----------
def source_text(v):
    out = []
    for ref, i, L in pages(v):
        if ref.startswith(('MAN.05', 'MAN.1.')):
            for e in page_elems(ref, L):
                if e['k'] == 'table': out += [x['t'] for c in e['cols'] for x in c]
                else: out.append(e['t'])
        R = [l for l in L if l['dir'] != (1, 0) and l['t'].strip()]
        if R:   # turned lines, with the lines that continue them (wrapped callout items)
            dx, dy = R[0]['dir']
            key = (lambda l: (l['x0'], l['y0'], l['y1'])) if (dx, dy) == (0, -1) else (lambda l: (-l['x1'], l['y0'], l['y1']))
            S = sorted(R, key=lambda l: key(l)[0])
            for k, l in enumerate(S):
                chain = [l['t'].strip()]; last = l
                out.append(chain[0].lstrip('• ').strip())
                for m in S[k + 1:]:
                    if key(m)[0] - key(last)[0] > 14: break
                    if key(m)[0] - key(last)[0] > 3 and not (m['y0'] > last['y1'] + 2 or m['y1'] < last['y0'] - 2):
                        chain.append(m['t'].strip()); last = m
                        out.append(clean(' '.join(chain)).lstrip('• ').strip())
                    if len(chain) >= 5: break
                if chain[0].upper().startswith('NOTE'):   # boxed notes: centred continuation lines
                    ch = [chain[0]]; last = l
                    for m in S[k + 1:]:
                        if key(m)[0] - key(last)[0] > 14: break
                        if key(m)[0] - key(last)[0] > 3 and not (m['y0'] > l['y1'] + 40 or m['y1'] < l['y0'] - 40) and not m['t'].strip().startswith('•'):
                            ch.append(m['t'].strip()); last = m; out.append(clean(' '.join(ch)))
    return '\n'.join(clean(x) for x in out if x)

# ---------- question cards ----------
from difflib import SequenceMatcher
def sim(a, b): return SequenceMatcher(None, a.lower().split(), b.lower().split()).ratio()
def cid(*parts): return 'mx' + hashlib.md5(json.dumps(parts, ensure_ascii=False).encode()).hexdigest()[:10]
UNITS = {'Introduction': 'MN0', 'Approach to Stall or Stall Recovery': 'MN1', 'Ground Proximity Warning System (GPWS) Response': 'MN2', 'Overrun Warnings (ORW)': 'MN3',
         'Rejected Takeoff': 'MN4', 'Runway Awareness and Advisory System (RAAS)': 'MN5', 'Traffic Avoidance': 'MN6', 'Upset Recovery': 'MN7', 'Windshear': 'MN8'}
def fp_data(v):
    FP = json.load(open(os.path.join(ROOT, 'content/verified/flight_patterns_max.json')))
    if v == 'max': return {r: p for r, p in FP.items()}
    ng = {}
    base = {p['title']: p for p in FP.values()}
    import copy
    def cp(t): return copy.deepcopy(base[t])
    ng['MAN.2.2'] = cp('Takeoff')   # same as the MAX page: no version name, so the cards are shared
    t1 = cp('Takeoff'); t1['version'] = 'QRH MAN.2.1 version'
    C = {c[0]: c for c in t1['callouts']}
    C['Flaps up'][1] = ['Select VNAV (2 engine)', 'At flaps up speed, select LVL CHG (1 engine)', 'Select CON thrust (1 engine)', 'Do the NNC (as needed)', 'Do the After Takeoff checklist']
    C['Acceleration height'][1] = ['Set flaps up maneuvering speed', 'Retract flaps on schedule']
    C['Above 400 feet RA'][1] = ['Select or verify roll mode']
    C['Thrust reduction height'][1] = ['Select or verify climb thrust (2 engine)']
    t1['notes'] = [t1['notes'][0], 'Engage the autopilot when above minimum altitude for autopilot engagement (2 engine) or after a roll mode and LVL CHG are engaged (1 engine).']
    ng['MAN.2.1'] = t1
    ng['MAN.2.3'] = cp('GLS Approach - Fail Passive'); ng['MAN.2.4'] = cp('GLS Approach - Fail Operational Autoland')
    p5 = cp('ILS or GLS Approach - Fail Passive'); p5['title'] = 'ILS Approach - Fail Passive'
    for c in p5['callouts']:
        if c[0] == 'Intercept heading': c[1][0] = 'ILS tuned and identified'
    ng['MAN.2.5'] = p5; ng['MAN.2.6'] = cp('ILS Approach - Fail Operational Autoland'); ng['MAN.2.7'] = cp('Instrument Approach Using VNAV')
    p8 = cp('Instrument Approach Using IAN')
    for c in p8['callouts']:
        if c[0] == 'Fix': c[1] = ['Verify crossing altitude']
    ng['MAN.2.8'] = p8; ng['MAN.2.9'] = cp('Instrument Approach Using V/S'); ng['MAN.2.10'] = cp('Instrument Approach - RNAV (RNP) AR')
    ng['MAN.2.11'] = cp('Circling Approach'); ng['MAN.2.12'] = cp('Visual Traffic Pattern')
    g13 = cp('Go–Around and Missed Approach'); g13['version'] = 'QRH MAN.2.13 version'
    g13['callouts'] = [['After flaps retracted and at or above flap maneuver speed' if c[0].startswith('After planned') else c[0], c[1]] for c in g13['callouts']]
    for c in g13['callouts']:
        if c[0] == 'Initiation': c[1][0] = 'Push TO/GA,'; c[1][2] = 'Flaps 15 or __ (flaps 1, 1 engine)'
    ng['MAN.2.13'] = g13
    g14 = cp('Go–Around and Missed Approach')
    for c in g14['callouts']:
        if c[0] == 'Initiation': c[1][2] = 'Flaps 15 or __ (flaps 1, 1 engine)'
    ng['MAN.2.14'] = g14
    return ng
def cards_for(v):
    raw, lists = build(v); out = []
    allsent = [c for c in raw if c['type'] == 'sent']
    def src(c): return dict(c['src'])
    def pick_d(ans, pool, n=2):
        got = []
        for x in pool:
            if x == ans or any(sim(x, y) > .5 for y in got + [ans]): continue
            got.append(x)
            if len(got) == n: break
        return got
    for c in raw:
        u = UNITS[c['man']]; pre = c['ctx']
        if c['type'] == 'sent':
            a, b = cut(c['text'])
            pool = [cut(x['text'])[1] for x in allsent if x['man'] == c['man'] and x is not c] + [cut(x['text'])[1] for x in allsent if x['man'] != c['man']]
            d = pick_d(b, pool)
            if len(d) < 2: continue
            out.append({'unit': u, 'kind': 'mcq', 'prompt': f'Complete from the QRH ({pre}): {a} …', 'answer': b, 'distractors': d, 'quotes': [{'text': c['text'], 'src': src(c)}], 'fmt': 'desc', 'part': c['sub'], 'role': 'sent'})
        elif c['type'] == 'order':
            out.append({'unit': u, 'kind': 'order', 'prompt': f"{pre}. {c['who']}: put the actions in the QRH order", 'items': c['items'], 'quotes': [{'text': i, 'src': src(c)} for i in c['items']], 'fmt': 'order', 'part': c['sub'], 'role': 'pf'})
        elif c['type'] == 'who':
            w = c['who']; out.append({'unit': u, 'kind': 'mcq', 'prompt': f"{pre}. Who does this? “{c['text']}”", 'answer': w[c['side']], 'distractors': [w[1 - c['side']]], 'quotes': [{'text': c['text'], 'src': src(c)}], 'fmt': 'desc', 'part': c['sub'], 'role': 'pm' if c['side'] else 'pf'})
    for man, ctx, lead, item, s, sub in lists:
        other = [x[3] for x in lists if x[0] != man]
        mine = {x[3].lower() for x in lists if x[2] == lead and x[1] == ctx}
        d = pick_d(item, [o for o in other if o.lower() not in mine])
        if len(d) < 2: continue
        out.append({'unit': UNITS[man], 'kind': 'mcq', 'prompt': f'{ctx}. {lead} Which one is on this list?', 'answer': item, 'distractors': d, 'quotes': [{'text': lead, 'src': s}, {'text': item, 'src': s}], 'fmt': 'desc', 'part': sub, 'role': 'list'})
    # flight patterns
    for ref, p in fp_data(v).items():
        name = p['title'] + (f" ({p['version']})" if p.get('version') else ''); u = 'MP-' + re.sub(r'[^A-Za-z0-9]+', '', p['title'])
        s = {'manual': 'QRH', 'ref': ref, 'variant': v}
        joined = [(t, '; '.join(i)) for t, i in p['callouts']]
        for t, j in joined:
            d = pick_d(j, [x for tt, x in joined if tt != t])
            if len(d) < 2: continue
            out.append({'unit': u, 'kind': 'mcq', 'prompt': f'Flight pattern: {name}. What does the pattern show at “{t}”?', 'answer': j, 'distractors': d,
                        'quotes': [{'text': t, 'src': s}] + [{'text': i, 'src': s} for i in dict(p['callouts'])[t]], 'fmt': 'desc', 'title': p['title'], 'part': name, 'role': 'pt'})
        titles = [t for t, _ in p['callouts']]
        if len(titles) >= 3:
            for k in range(0, len(titles), 6):
                part = titles[k:k + 6]
                if len(part) >= 2: out.append({'unit': u, 'kind': 'order', 'prompt': f'Flight pattern: {name}. Put these points in flight-path order', 'items': part, 'quotes': [{'text': t, 'src': s} for t in part], 'fmt': 'order', 'title': p['title'], 'part': name, 'role': 'path'})
        for n in p['notes']:
            a, b = cut(n); pool = [cut(x)[1] for q in fp_data(v).values() for x in q['notes'] if x != n] + [j for _, j in joined]
            d = pick_d(b, pool)
            out.append({'unit': u, 'kind': 'mcq', 'prompt': f'Flight pattern: {name}. Complete from the QRH: {a} …', 'answer': b, 'distractors': d, 'quotes': [{'text': n, 'src': s}], 'fmt': 'desc', 'title': p['title'], 'part': name, 'role': 'sent'})
    return out
def main():
    allc = {}
    for v in ('max', 'ng'):
        open(f'/home/claude/src/{v.upper()}_QRH_man.txt', 'w').write(source_text(v))
        for c in cards_for(v):
            k = json.dumps([c['unit'], c['prompt'], c.get('answer'), c.get('items')], ensure_ascii=False)
            if k in allc: allc[k]['variants'].append(v); allc[k]['srcs'].append(c['quotes'][0]['src']); allc[k]['quotes'] += c['quotes']
            else: c['variants'] = [v]; c['srcs'] = [c['quotes'][0]['src']]; allc[k] = c
    cards = []; topics = {}
    for k, c in allc.items():
        c['id'] = cid(k); c['sys'] = 'general'; c['section'] = 'QRH maneuvers'; c['prio'] = 1
        c['distractors'] = c.get('distractors', [])
        t = c.pop('title', None)
        if c['unit'].startswith('MP-'): topics[c['unit']] = 'QRH flight pattern: ' + t
        cards.append(c)
    first = {}
    for v in ('max', 'ng'):   # QRH part order: the order the parts appear in the manual
        for k, (man, sub, ref, e) in enumerate(maneuvers(v)): first.setdefault((UNITS[man], sub), (int(ref.split('.')[1] == '1'), float(ref.split('.')[-1]), k))
        for ref, p in fp_data(v).items(): first.setdefault(('MP-' + re.sub(r'[^A-Za-z0-9]+', '', p['title']), p['title'] + (f" ({p['version']})" if p.get('version') else '')), (2, float(ref.split('.')[-1]), 0))
    for i, c in enumerate(cards): first.setdefault((c['unit'], c['part']), (9, 0, i))
    cards = [c for _, c in sorted(enumerate(cards), key=lambda x: (first[(x[1]['unit'], x[1]['part'])], x[0]))]   # each QRH part together, in order
    json.dump(cards, open(os.path.join(ROOT, 'content/verified/facts/maneuvers.json'), 'w'), ensure_ascii=False, indent=0)
    names = {v: k for k, v in UNITS.items()}
    T = [{'id': u, 'system': 'all', 'title': ('QRH maneuvers: introduction' if u == 'MN0' else 'QRH maneuver: ' + names[u])} for u in sorted(names)] + [{'id': u, 'system': 'all', 'title': t} for u, t in topics.items()]
    json.dump(T, open(os.path.join(ROOT, 'content/verified/facts/maneuver_topics.json'), 'w'), ensure_ascii=False, indent=0)
    import collections as C_
    print(len(cards), 'cards', C_.Counter(c['unit'] for c in cards), C_.Counter(len(c['variants']) for c in cards))
if __name__ == '__main__': main()

def render_pages():
    """Page pictures for the units: flight patterns turned upright."""
    from PIL import Image
    od = os.path.join(ROOT, 'flight-deck/assets/qrh'); n = 0
    for v in ('max', 'ng'):
        d = pymupdf.open(PDF[v])
        for ref, i, L in pages(v):
            if ref.startswith('MAN.05'): continue
            p = d[i]; pix = p.get_pixmap(dpi=120, clip=pymupdf.Rect(20, 40, 377, 578))
            im = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
            from PIL import ImageDraw
            dr = ImageDraw.Draw(im); sc = 120 / 72
            for l in L:   # no registrations or serial numbers in a picture: white out effectivity lines
                if TAIL.search(l['t']) or re.search(r'\bSB (Adds|Deletes)\b', l['t']):
                    dr.rectangle([(l['x0'] - 20 - 2) * sc, (l['y0'] - 40 - 2) * sc, (l['x1'] - 20 + 2) * sc, (l['y1'] - 40 + 2) * sc], fill='white')
            if ref.startswith('MAN.2.'): im = im.rotate(-90, expand=True)
            im.save(os.path.join(od, f'man_{v}_{ref}.jpg'), quality=72); n += 1
    print(n, 'page pictures')
if __name__ == '__main__' and '--pages' in sys.argv: render_pages()

def teach_data():
    """What each unit shows before its questions, built from the same extraction: sections with text, lists and two-column tables; flight patterns in flight-path order."""
    out = {}
    for v in ('max', 'ng'):
        U = collections.defaultdict(list)
        for man, sub, ref, e in maneuvers(v):
            u = UNITS[man]; B = U[u]
            if not B or B[-1]['sub'] != sub: B.append({'sub': sub, 'ref': ref, 'blocks': []})
            bl = B[-1]['blocks']
            if 't' in e and TAIL.search(e['t']): continue
            if e['k'] == 'li':
                if bl and bl[-1]['k'] == 'list': bl[-1]['items'].append(e['t'])
                else:
                    lead = bl.pop()['t'] if bl and bl[-1]['k'] in ('p', 'note') and bl[-1]['t'].rstrip().endswith((':', ')')) else ''
                    bl.append({'k': 'list', 'lead': lead, 'items': [e['t']]})
            elif e['k'] == 'table':
                cols = [[{'t': i['t'], 'span': i['span'], 'phase': s == 0 and (i['t'].endswith(':') or bool(re.fullmatch(r'[A-Z ]{6,}', i['t'])))} for i in c if not TAIL.search(i['t'])] for s, c in enumerate(e['cols'])]
                bl.append({'k': 'table', 'who': list(e['who']), 'cols': cols})
            else: bl.append({'k': e['k'], 't': e['t']})
        P = collections.defaultdict(list)
        for ref, p in fp_data(v).items():
            P['MP-' + re.sub(r'[^A-Za-z0-9]+', '', p['title'])].append({'ref': ref, 'name': p['title'] + (f" ({p['version']})" if p.get('version') else ''), 'callouts': p['callouts'], 'notes': p['notes']})
        out[v] = {**U, **P}
    json.dump(out, open(os.path.join(ROOT, 'flight-deck/data/man_teach.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    # flight path order cards
if __name__ == '__main__': teach_data()
