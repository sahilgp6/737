#!/usr/bin/env python3
"""Parse QRH non-normal checklists into steps, keeping the printed wording.

Writes content/verified/refs/qrh_checklists.json. Each line is checked against the
QRH text again by build_content.py. Immediate action items are the steps before the
dashed line (QRH CI.2.1: "The last immediate action item is followed by a dashed
horizontal line.").
Usage: python3 tools/parse_qrh.py --src DIR --pdf QRH.pdf --variant max
"""
import re, json, os, sys, subprocess
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = sys.argv; SRC = A[A.index('--src') + 1]; PDF = A[A.index('--pdf') + 1]; V = A[A.index('--variant') + 1]
norm = lambda s: re.sub(r'\s+', ' ', s).strip()
slug = lambda t: re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')
lay = open(os.path.join(SRC, f'{V.upper()}_QRH.txt'), encoding='utf-8', errors='ignore').read()
layraw = open(os.path.join(SRC, f'{V.upper()}_QRH_raw.txt'), encoding='utf-8', errors='ignore').read() if os.path.exists(os.path.join(SRC, f'{V.upper()}_QRH_raw.txt')) else ''
EFF = re.compile(r'VT-[A-Z]{3}|\b\d{5}\b')
# ---- checklist list from chapter tables of contents ----
toc = []
for pg in lay.split('\f'):
    if 'Table of Contents' not in pg or 'Non-Normal Checklists' not in pg: continue
    buf = ''
    for l in pg.split('\n'):
        s = l.strip()
        if not s or s.startswith(('Boeing', 'D6-', 'NNC.', '737 ', 'Table of', 'Non-Normal', 'Chapter', 'Section')) or re.fullmatch(r'[A-Z][a-z]+ \d{1,2}, \d{4}|\d+|\d+\.TOC\.\d+', s): buf = ''; continue
        m = re.match(r'(.+?)\s*(?:\.\s?){3,}\s*(►►)?\s*(\d{1,2}\.\d{1,3})$', s)
        if not m: m = re.match(r'([A-Za-z].*[A-Za-z)])\s+(►►)?\s*(\d{1,2}\.\d{1,3})$', s)
        if m:
            t = norm((buf + ' ' + m.group(1)).strip()); buf = ''
            if not m.group(2): toc.append((t, m.group(3)))
        elif not re.search(r'\d$', s): buf = (buf + ' ' + s).strip()
seen = set(); TOC = []
for t, r in toc:
    if (t, r) not in seen: seen.add((t, r)); TOC.append((t, r))
# ---- raw page text ----
raw = subprocess.run(['pdftotext', PDF, '-'], capture_output=True, text=True).stdout.split('\f')
laypg = subprocess.run(['pdftotext', '-layout', PDF, '-'], capture_output=True, text=True).stdout.split('\f')
def pref(p):
    L = [l.strip() for l in p.split('\n') if l.strip()]
    for l in L[:4] + L[-4:]:
        m = re.search(r'(?:^|\s)(\d{1,2}\.\d{1,3})$', l)
        if m: return m.group(1)
refs = [pref(p) for p in laypg]
JUNK = re.compile(r'^(737 Flight Crew Operations Manual|Boeing Proprietary.*|D6-27370.*|[A-Z][a-z]+ \d{1,2}, \d{4}|\d{1,2}\.\d{1,3}|.*Continued on next page.*|.*continued\s*▼|File|Highlight|Revision \d+)$')
DASH = re.compile(r'^[-‐‑–—_ ]{10,}$')
def pages_for(title, ref):
    key = norm(title.split(' or ')[0])[:20].lower()
    start = [i for i, r in enumerate(refs) if r == ref and key in norm(raw[i]).lower() and 'Condition:' in raw[i]]
    if not start: return [], key
    out = [start[0]]; i = start[0]
    while i + 1 < len(raw) and re.search(r'continued\s*▼', raw[i + 1]) and key[:12] in norm(raw[i + 1]).lower():
        i += 1; out.append(i)
    return out, key
LEAD = re.compile(r'^(.*?\S)\s*(?:\.\s?){2,}\s*(\S.*)$')
def caps_strip(t):
    w = t.split(); i = 0
    while i < len(w) and re.fullmatch(r"[A-Z0-9/&().,'-]+", w[i]) and not re.fullmatch(r'(A|I)', w[i]): i += 1
    return ' '.join(w[i:]) if i < len(w) else t
def lay_index(title, ref, p):
    """Which Condition: on layout page p (0, 1, ...) belongs to this title: the title is printed just above its label."""
    L = [l for l in laypg[p].split('\n') if not re.search(r'continued\s*▼', l)]
    conds = [j for j, l in enumerate(L) if l.strip().startswith('Condition:')]
    here = [t for t, r in TOC if r == ref]
    def dist(t, c):
        # title words in order; the annunciator legend can print between them when the title wraps
        rx = re.compile(r'\b' + r'\b.{0,40}?\b'.join(map(re.escape, re.findall(r'[a-z0-9]+', t.lower())[:4])) + r'\b')
        d = [c - j for j in range(max(0, c - 20), c + 1) if rx.search(norm(' '.join(L[j:j + 3])).lower()) and 'go to the' not in L[j].lower()]
        return min(d) if d else 10 ** 6
    got, used = {}, set()
    for d, _, t, c in sorted((dist(t, c), -len(t), t, c) for t in here for c in conds):
        if t in got or c in used or d >= 10 ** 6: continue
        got[t] = c; used.add(c)
    return conds.index(got[title]) if title in got else None
def lay_cond(title, ref, pgs):
    """Condition and objective as printed, from the layout text (the label and its text share a line there)."""
    p = pgs[0]
    L = [l for l in laypg[p].split('\n') if not re.search(r'continued\s*▼', l)]
    conds = [j for j, l in enumerate(L) if l.strip().startswith('Condition:')]
    j = lay_index(title, ref, p)
    if j is None:
        if len(conds) != 1: return None
        j = 0
    rest = L[conds[j]:] + sum((laypg[q].split('\n') for q in pgs[1:]), [])
    cond, obj, mode, gap = [], [], 'cond', False
    for l in rest:
        x = l.strip()
        if not x: gap = True; continue
        if JUNK.match(x) or EFF.search(x): continue
        # after a blank line only a Note, Caution or Objective still belongs to this block
        if gap and (cond or obj) and not x.startswith(('Note:', 'Caution!', 'Warning!', 'Objective:')) and not (x[:1].islower() and (cond or obj)): break
        gap = False
        if JUNK.match(x) or EFF.search(x): continue
        if re.match(r'^1(\s|$)', x) or x.startswith('►►') or DASH.match(x) or re.fullmatch(r'(■\s?){4}', x) or re.search(r'(■\s?){4}\s*$', x) and not cond: break
        if x.startswith('Condition:'): x = x[10:].strip()
        if x.startswith('Objective:'): mode = 'obj'; x = x[10:].strip()
        if x: (cond if mode == 'cond' else obj).append(x)
        if re.search(r'(■\s?){4}\s*$', x): break
    c = re.sub(r'\s*(?:■\s?){4}.*$', '', norm(' '.join(cond))).strip()
    return c or None, norm(' '.join(obj)) or None
def parse(title, ref):
    pgs, key = pages_for(title, ref)
    if not pgs: return None
    text = '\n'.join(raw[i] for i in pgs)
    conds = [m.start() for m in re.finditer(r'Condition:', text)]
    k = next((c for c in conds if key[:14] in norm(text[max(0, c - 400):c]).lower()), None)
    first = len(raw[pgs[0]])
    if k is None or k >= first:
        # no title printed before the label, or the match is a "continued" header on a later page:
        # take the Condition: of this checklist from the layout text, where each title prints just above its label
        j = lay_index(title, ref, pgs[0])
        fc = [c for c in conds if c < first]
        k = fc[j] if j is not None and j < len(fc) else (fc[0] if len(fc) == 1 else -1)
    if k < 0: return None
    body = text[k:]
    nxt = body.find('Condition:', 12)
    if nxt > 0:
        cut = max(body.rfind('■ ■ ■ ■', 0, nxt), body.rfind('■■■■', 0, nxt))
        body = body[:cut + 7] if cut > 0 else body[:nxt]
    lines = [l.strip() for l in body.split('\n')]
    sp = []
    for l in lines:
        m = re.match(r'^([-‐‑–—_]{10,})\s*(\S.*)$', l)
        if m: sp += ['-' * 12, m.group(2)]
        else: sp.append(l)
    lines = [l for l in sp if l and not JUNK.match(l) and not EFF.search(l) and not l.startswith('▼')]
    # condition and objective from filtered lines
    cond, obj, i, mode = [], [], 0, 'cond'
    while i < len(lines) and not re.match(r'^1(\s|$)', lines[i]) and not lines[i].startswith('►►') and not re.fullmatch(r'(■\s?){4}', lines[i]):
        l = lines[i]
        if l.startswith('Condition:'): l = l[10:].strip()
        if l.startswith('Objective:'): mode = 'obj'; l = l[10:].strip()
        if l: (cond if mode == 'cond' else obj).append(l)
        i += 1
    ct = norm(' '.join(cond)); tt = norm(title)
    for cand in (tt, tt.upper(), tt.split(' or ')[0].upper()):
        if ct.upper().startswith(cand.upper() + ' '): ct = ct[len(cand) + 1:]; break
    ct = caps_strip(ct)
    ct = re.sub(r'\s*(?:■\s?){4}.*$', '', ct).strip()
    lc = lay_cond(title, ref, pgs)
    ob = norm(' '.join(obj)) or None
    rest_txt = None
    if lc:
        # text the raw order put in the condition area that the layout shows outside the condition (a limit printed above step 1)
        if lc[0] and ct and ct != lc[0] and ct.startswith(lc[0]) and not (ob and ct[len(lc[0]):].strip() in ob):
            rest_txt = ct[len(lc[0]):].strip() or None
        ct = lc[0]
        lo = re.sub(r'([a-z])- ([a-z])', r'\1\2', lc[1] or '')
        if lo and (not ob or (ob in lo and len(lo) > len(ob))): ob = lo
    only = i < len(lines) and re.fullmatch(r'(■\s?){4}', lines[i]) is not None
    out = {'conditionOnly': only, 'condition': ct or None, 'objective': ob, 'lines': [], 'pdfPages': [j + 1 for j in pgs]}
    step = None; immediate = True; L = []
    for l in lines[i:]:
        if DASH.match(l):
            for x in L: x['immediate'] = immediate
            L.append({'t': 'divider'}); immediate = False; continue
        if re.fullmatch(r'(■\s?){4}', l): L.append({'t': 'end'}); continue
        m = re.match(r'^(\d{1,2})(?:\s+(.*))?$', l)
        if m and int(m.group(1)) <= 40 and (step is None and m.group(1) == '1' or step is not None and int(m.group(1)) == step + 1):
            step = int(m.group(1)); rest = m.group(2) or ''
            L.append({'t': 'step', 'n': step})
            if not rest: continue
            l = rest
        lm = LEAD.match(l)
        if l.startswith('►►'): L.append({'t': 'goto', 'text': l[2:].strip()}); continue
        if lm and not l.endswith(':'):
            ctl = lm.group(1).strip(); prev = L[-1] if L else None
            if ctl.startswith('(') and prev and prev['t'] == 'text' and not re.search(r'[.:]$', prev['text']):
                ctl = prev['text'] + ' ' + ctl; L.pop()
            L.append({'t': 'item', 'control': ctl, 'action': lm.group(2).strip()}); continue
        prev = L[-1] if L else None
        if prev and l[:1].islower() and prev['t'] in ('item', 'text', 'goto'):
            if prev['t'] == 'item': prev['action'] += ' ' + l
            else: prev['text'] += ' ' + l
            continue
        if prev and prev['t'] == 'text' and not re.search(r'[.:]$', prev['text']) and not l.startswith(('Note:', '•')) and (l[:1].islower() or re.search(r'(,|\b(and|or|the|to|of|a|an|with|if|is|are|for|on|in|at|by|be|when|that|than|from))$', prev['text'])):
            prev['text'] += ' ' + l; continue
        if prev and prev['t'] == 'goto' and not re.search(r'[.:\d]$', prev['text']):
            prev['text'] += ' ' + l; continue
        L.append({'t': 'text', 'text': l})
    if not any(x['t'] == 'divider' for x in L):
        for x in L: x['immediate'] = False
    n = None
    for x in L:
        if x['t'] == 'step': n = x['n']
        elif x['t'] not in ('divider', 'end'): x['step'] = n
    out['lines'] = [x for x in L if x['t'] != 'step']
    if rest_txt and not rest_txt.startswith(('Note:', 'Caution!')) and not any(rest_txt in (x.get('text') or '') for x in out['lines']):
        out['lines'].insert(0, {'t': 'text', 'text': rest_txt, 'immediate': False, 'step': out['lines'][0].get('step') if out['lines'] else None})
    # a checklist that is only a condition ends at its end box: what follows on the page is the next checklist
    if out.get('conditionOnly'): out['lines'] = []
    # after the last end box, drop fragments of the next checklist's legend and table-of-contents cross-references
    while out['lines'] and out['lines'][-1]['t'] == 'text' and (len(out['lines'][-1]['text']) <= 3 or re.search(r'►►\s*\d{1,2}\.\d{1,3}$', out['lines'][-1]['text'])) and any(x['t'] == 'end' for x in out['lines']):
        out['lines'].pop()
    return out
# ---- verify against layout text ----
lay_norm = norm(re.sub(r'(?m)^.*(VT-[A-Z]{3}|\b\d{5}\b).*$', '', lay)) + ' ' + norm(lay) + ' ' + norm(re.sub(r'(?m)^.*(VT-[A-Z]{3}|\b\d{5}\b).*$', '', layraw))
def ok(s):
    if norm(s) in lay_norm: return True
    parts = [x for x in re.split(r'(?<=[.:])\s+', norm(s)) if x]
    return len(parts) > 1 and all(norm(x) in lay_norm for x in parts)
OVR = {('12.6', 'FUEL FLOW'): {'condition': 'Engine fuel flow is abnormally high.', 'lines': [{'t': 'goto', 'text': 'Go to the Fuel Leak Engine checklist on page 12.8', 'immediate': False, 'step': None}, {'t': 'end', 'immediate': False}]}}
res = {}; good = bad = 0
for title, ref in TOC:
    c = parse(title, ref)
    if not c: continue
    c.update(OVR.get((ref, title), {}))
    pieces = [x for x in [c['condition'], c['objective']] if x] + [v for ln in c['lines'] for k, v in ln.items() if k in ('text', 'control', 'action')]
    fails = [p for p in pieces if not ok(p)]
    c['title'] = title; c['ref'] = ref; c['variant'] = V; c['verified'] = not fails
    if fails: c['unverified'] = fails[:5]; bad += 1
    else: good += 1
    res[f'qrhc.{V}.{ref}.{slug(title)[:40]}'] = c
# two checklists with one title (versions for different tail groups, e.g. One Engine Inoperative Landing 7.36 and 7.40):
# name each by its QRH page, never by tail number
from collections import Counter
dup = Counter(c['title'] for c in res.values())
for c in res.values():
    if dup[c['title']] > 1: c['title'] = f"{c['title']} (QRH {c['ref']} version)"
p = f'{ROOT}/content/verified/refs/qrh_checklists.json'
allc = json.load(open(p)) if os.path.exists(p) else {}
allc = {k: v for k, v in allc.items() if v['variant'] != V}; allc.update(res)
json.dump(allc, open(p, 'w'), indent=1, ensure_ascii=False)
print(V, 'checklists', len(TOC), 'parsed', len(res), 'verified', good, 'with unmatched lines', bad)
