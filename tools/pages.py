"""Split a manual text into pages keyed by footer ref; content before a footer belongs to that footer's page."""
import re, sys
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from srcfind import load, REF
def pages(fn):
    L, s, offs, owners, foot = load(fn)
    out = []; prev = -1
    for f in foot:
        fl = re.sub(r'D6-\S+|FCT 737 NG/MAX \(TM\)|\b\d{4}\b', '', L[f]); m = [x for x in REF.findall(fl)]
        ref = m[-1] if m else None
        txt = '\n'.join(L[prev + 1:f]); prev = f
        if ref: out.append((ref, txt))
    return out
if __name__ == '__main__':
    import collections
    for fn in ['NG_FCOM.txt', 'MAX_FCOM.txt']:
        P = pages(fn); c = collections.Counter(r.split('.')[0] if not r[0].isalpha() else '.'.join(r.split('.')[:2]) for r, _ in P)
        print(fn, len(P), sorted(c.items(), key=lambda x: str(x[0]))[:80])
