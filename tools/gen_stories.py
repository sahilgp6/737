#!/usr/bin/env python3
"""Generate item mind maps (stories) for chosen FCOM chapters from the manual text.

Every quote is copied from the source and checked again by build_content.py.
QRH checklists are kept as page images (as printed, registration lines removed)
plus their Condition and Objective text, so no step is lost or reworded.

Usage: python3 tools/gen_stories.py --src DIR --pdf-max QRH.pdf --set NAME CH[,CH] [--items prefix,...]
"""
import json, re, os, sys, glob, subprocess
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = sys.argv
SRC = A[A.index('--src') + 1]; QPDF = A[A.index('--pdf-max') + 1]
SET = A[A.index('--set') + 1]; CHS = [int(c) for c in A[A.index('--set') + 2].split(',')]
ONLY = A[A.index('--items') + 1].split(',') if '--items' in A else None
V = 'max'
items = [it for f in sorted(glob.glob(f'{ROOT}/content/verified/items/*.json')) for it in json.load(open(f))]
ties = json.load(open(f'{ROOT}/content/verified/ties.json'))
qrhref = {q['id']: q for q in json.load(open(f'{ROOT}/content/verified/refs/qrh.json'))}
norm = lambda s: re.sub(r'\s+', ' ', s).strip()
EFF = re.compile(r'VT-[A-Z]{3}|\b\d{5}\b')

# ---- FCOM system description sentences, by page ref ----
raw = open(f'{SRC}/MAX_FCOM_sys_raw.txt', encoding='utf-8', errors='ignore').read()
pages = raw.split('\f'); desc = []  # (ref, text)
for pg in pages:
    m = re.findall(r'^\s*(\d{1,2})\.(\d{2})\.(\d{1,3})\s*$', pg, re.M)
    if not m: continue
    ch, sec, n = map(int, m[-1])
    if sec < 20: continue
    L = [l for l in pg.split('\n') if l.strip() and not re.search(r'Boeing Proprietary|D6-27370|Flight Crew Operations Manual|^\s*[A-Z][a-z]+ \d{1,2}, \d{4}\s*$|^\s*\d{1,2}\.\d{2}\.\d{1,3}\s*$', l) and not EFF.search(l)]
    desc.append((f'{ch}.{sec}.{n}', ch, norm(' '.join(L))))
def proseok(s):
    w = s.split()
    if len(w) < 6 or not s.rstrip().endswith(('.', ':')): return False
    low = sum(1 for x in w if re.fullmatch(r"[a-z][a-z'’,;()-]*\.?", x))
    return low / len(w) > 0.55
def sentences(text):
    return [s.strip() for s in re.split(r'(?<=[.:])\s+(?=[A-Z•])', text) if 20 < len(s) < 420 and proseok(s.strip())]
# ---- NP preflight lines and MEL paragraphs ----
fl = open(f'{SRC}/MAX_FCOM.txt', encoding='utf-8', errors='ignore').read()
np_lines = []
for pg in fl.split('\f'):
    r = re.findall(r'(NP\.\d{1,2}\.\d{1,3})', pg)
    if not r: continue
    for l in pg.split('\n'):
        if re.search(r'Verify that the .+ (is|are) (extinguished|illuminated)', l): np_lines.append((r[-1], norm(l)))
mel = open(f'{SRC}/MAX_MEL.txt', encoding='utf-8', errors='ignore').read().split('\n')
HDR = re.compile(r'^\s*(\d{2}-\d{2}-\d{2}(?:-\d{2})?[A-Z]?)\s{2,}(\S.*?)\s*$')
blocks = []; cur = None
for l in mel:
    m = HDR.match(l)
    if m:
        if cur: blocks.append(cur)
        cur = {'code': m.group(1), 'title': m.group(2), 'lines': []}; continue
    if cur is not None: cur['lines'].append(l)
if cur: blocks.append(cur)
def mel_quotes(b):
    keep = [l for l in b['lines'] if l.strip() and not re.search(r'Interval|Installed|Required|Procedure|Page:|Docusign|BOEING 737|MINIMUM EQUIPMENT|IX-ENG|DISPATCH DEVIATIONS|Issue \d|ATA-\d|Continued', l) and not EFF.search(l) and not re.fullmatch(r'\s*[A-D]\s+\d+\s+\d+.*', l)]
    t = norm(' '.join(keep))
    parts = [x.strip() for x in re.split(r'(?=MAINTENANCE \(M\)|OPERATIONS \(O\))', t) if x.strip()]
    out = [p for p in parts if not p.startswith('MAINTENANCE')]
    return [x[:900] for x in out if len(x) > 15]
# ---- QRH pages ----
qtxt = subprocess.run(['pdftotext', '-layout', QPDF, '-'], capture_output=True, text=True).stdout.split('\f')
def qpref(p):
    L = [l.strip() for l in p.split('\n') if l.strip()]
    for l in L[:4] + L[-4:]:
        m = re.search(r'(?:^|\s)(\d{1,2}\.\d{1,3})$', l)
        if m: return m.group(1)
qrefs = [qpref(p) for p in qtxt]
os.makedirs(f'{ROOT}/flight-deck/assets/qrh', exist_ok=True)
def qrh_pages(ref, title):
    start = [i for i, r in enumerate(qrefs) if r == ref and 'Condition' in qtxt[i]]
    if not start: return []
    i = start[0]; out = [i]
    first = title.split(' or ')[0].strip()
    while i + 1 < len(qtxt) and re.search(re.escape(first[:18]) + r'.*\n?.*continued|continued▼', qtxt[i + 1][:600]) and 'Condition:' not in qtxt[i + 1]:
        i += 1; out.append(i)
    return out
def render(i):
    f = f'{ROOT}/flight-deck/assets/qrh/max_{i + 1}'
    if os.path.exists(f + '.jpg'): return f'assets/qrh/max_{i + 1}.jpg'
    subprocess.run(['pdftoppm', '-f', str(i + 1), '-l', str(i + 1), '-r', '130', '-jpeg', '-jpegopt', 'quality=70', '-singlefile', '-gray', QPDF, f], check=True)
    from PIL import Image, ImageDraw
    h = subprocess.run(['pdftotext', '-f', str(i + 1), '-l', str(i + 1), '-bbox-layout', QPDF, '-'], capture_output=True, text=True).stdout
    im = Image.open(f + '.jpg'); dr = ImageDraw.Draw(im); s = 130 / 72
    for line in re.findall(r'<line [^>]*>(.*?)</line>', h, re.S):
        ws = re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>', line)
        if ws and any(re.match(r'^(VT-[A-Z]{3}|\d{5})', w[4]) for w in ws) and all(re.match(r'^(VT-[A-Z]{3},?|\d{5},?|-|–)$', w[4]) for w in ws):
            dr.rectangle([min(float(w[0]) for w in ws) * s - 2, min(float(w[1]) for w in ws) * s - 2, max(float(w[2]) for w in ws) * s + 2, max(float(w[3]) for w in ws) * s + 2], fill=255)
    im.save(f + '.jpg', quality=70)
    return f'assets/qrh/max_{i + 1}.jpg'
def cond_obj(i):
    t = norm(qtxt[i]); out = []
    for key in ('Condition:', 'Objective:'):
        m = re.search(re.escape(key) + r'\s(.+?)(?=\s(?:Objective:|1 |Note:|Condition:)|$)', t)
        if m: out.append((key[:-1], m.group(1).strip()))
    return out

# ---- names ----
def names(it):
    ns = set()
    for t in ties:
        if t['from'] == it['id'] and t['type'] == 'qrh' and t.get('variant') == V:
            for ti in qrhref[t['to']]['titles']: ns.add(re.sub(r'^(L|R|LEFT|RIGHT)\s+|\s+(L|R)$', '', ti))
    caps = re.findall(r'\b[A-Z][A-Z0-9/–-]+(?:\s+[A-Z][A-Z0-9/–-]+)*\b', it['title'].replace('(', ' ').replace(')', ' '))
    caps = [c for c in caps if len(c) >= 4 and c not in ('FCOM',)]
    if caps: ns.add(max(caps, key=len))
    return [n for n in ns if len(n) >= 3]

F = lambda t, r: {'text': t, 'src': {'manual': 'FCOM', 'variant': V, 'ref': r}}
SRCF = {'FCOM': ['MAX_FCOM_sys_raw.txt', 'MAX_FCOM.txt'], 'QRH': ['MAX_QRH.txt'], 'MEL': ['MAX_MEL.txt']}
_sc = {}
def found(q):
    m = q['src']['manual']
    if m not in _sc:
        r = ''.join(open(os.path.join(SRC, f), encoding='utf-8', errors='ignore').read() + '\n' for f in SRCF[m])
        r = re.sub(r'(Boeing Proprietary\. Copyright © Boeing\. ECCN: 9E991\. See title page for details\.|D6-27370-\S+|[A-Z][a-z]+ \d{1,2}, \d{4}|737 Flight Crew Operations Manual|^\s*\d{1,2}\.\d{2}\.\d{1,3}\s*$)', ' ', r, flags=re.M)
        st = '\n'.join(l for l in r.split('\n') if not re.search(r'VT-[A-Z]{3}|\b\d{5}\b', l))
        _sc[m] = norm(r) + ' ' + norm(st)
    return norm(q['text']) in _sc[m]
dropped = 0
out = []
for it in items:
    if it['chapter'] not in CHS or not it.get(V): continue
    if ONLY and not any(it['id'].startswith(p) for p in ONLY): continue
    ns = names(it)
    if not ns: continue
    alt = '|'.join(re.escape(n) for n in sorted(ns, key=len, reverse=True))
    pat = re.compile(r'\b(' + alt + r')\b')
    patL = re.compile(r'\b(' + alt + r')\b(\s+[\w,]+){0,6}\s+(light|lights|alert|alerts|indication|annunciation|message)\b', re.I)
    why, sysq = [], []
    for ref, ch, text in desc:
        if ch != it['chapter'] and not (it['chapter'] in (7, 8) and ch in (7, 8)): continue
        for s in sentences(text):
            if patL.search(s):
                (why if re.search(r'illuminat|displayed|indicat|activates|occurs', s) else sysq).append(F(s, ref))
    seen = set(); why = [q for q in why if not (q['text'] in seen or seen.add(q['text']))][:14]
    sysq = [q for q in sysq if not (q['text'] in seen or seen.add(q['text']))][:10]
    br = []
    if why: br.append({'key': 'why', 'title': 'Why it lights, from the system description', 'quotes': why})
    if sysq: br.append({'key': 'auto', 'title': 'What the system does', 'quotes': sysq})
    tl = [t['to'] for t in ties if t['from'] == it['id'] and t['type'] == 'annunciator' and t.get('variant') == V]
    br.append({'key': 'see', 'title': 'What you see', 'items': [it['id']], 'tiles': tl})
    for t in ties:
        if t['from'] == it['id'] and t['type'] == 'qrh' and t.get('variant') == V:
            q = qrhref[t['to']]; pgs = qrh_pages(q['ref'], q['titles'][0])
            b = {'key': 'do', 'title': 'What you do', 'qrh': q['id'], 'checklist': ' / '.join(q['titles'])}
            if pgs:
                b['steps'] = [{'n': k, 'text': v, 'src': {'manual': 'QRH', 'variant': V, 'ref': q['ref']}} for k, v in cond_obj(pgs[0])]
                b['pages'] = [{'ref': q['ref'], 'img': render(i)} for i in pgs]
            br.append(b)
    gq = [F(l, r) for r, l in np_lines if pat.search(l)]
    if gq: br.append({'key': 'ground', 'title': 'On the ground', 'quotes': gq[:6]})
    mq = []
    for b in blocks:
        if len(mq) >= 8: break
        if patL.search(b['title'] + ' light') and pat.search(b['title']) or patL.search(' '.join(b['lines'][:12])):
            qs = mel_quotes(b)
            if qs: mq += [{'text': f"{b['code']} {b['title']}", 'src': {'manual': 'MEL', 'variant': V, 'ref': b['code']}}] + [{'text': x, 'src': {'manual': 'MEL', 'variant': V, 'ref': b['code']}} for x in qs[:2]]
    if mq: br.append({'key': 'dispatch', 'title': 'Dispatch (MEL)', 'quotes': mq[:9]})
    for b in br:
        for k in ('quotes', 'steps'):
            if k in b:
                keep = [q for q in b[k] if found(q)]; dropped += len(b[k]) - len(keep); b[k] = keep
    br = [b for b in br if b.get('quotes') or b.get('steps') or b.get('pages') or b.get('items') or b.get('qrh')]
    if len(br) > 1: out.append({'id': f"story.auto.{it['id']}", 'item': it['id'], 'variant': V, 'auto': True, 'branches': br})
json.dump(out, open(f'{ROOT}/content/verified/stories/z-auto-{SET}.json', 'w'), indent=1, ensure_ascii=False)
# QRH pages for every checklist in these chapters (cycle prep failure inventory)
qp_path = f'{ROOT}/content/verified/refs/qrh_pages.json'
qp = json.load(open(qp_path)) if os.path.exists(qp_path) else {}
extra = A[A.index('--qrh-extra') + 1].split(',') if '--qrh-extra' in A else []
for q in qrhref.values():
    if q['variant'] != V: continue
    ch = int(q['ref'].split('.')[0])
    if (ch in CHS and '--no-qrh-chapters' not in A) or q['ref'] in extra:
        if q['id'] in qp: continue
        pgs = qrh_pages(q['ref'], q['titles'][0])
        if pgs: qp[q['id']] = [{'ref': q['ref'], 'img': render(i)} for i in pgs]
json.dump(qp, open(qp_path, 'w'), indent=1)
print(SET, len(out), 'stories,', dropped, 'unmatched quotes dropped')
