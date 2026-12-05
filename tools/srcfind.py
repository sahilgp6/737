import re, bisect
SRC = '/home/claude/src'
norm = lambda s: re.sub(r'\s+', ' ', s.replace('\f', ' ')).strip()
REF = re.compile(r'(?<![\w.])((?:[A-Z]{1,4}\.)?(?:[A-Z]{1,4}\.)?\d{1,2}(?:\.\d{1,3}){1,2})(?![\w.])')
_cache = {}
def load(fn):
    if fn in _cache: return _cache[fn]
    L = open(f'{SRC}/{fn}', errors='ignore').read().split('\n')
    buf, owners, offs, s = [], [], [], ''
    for i, l in enumerate(L):
        t = norm(l)
        if not t: continue
        offs.append(len(s)); owners.append(i); s += t + ' '
    foot = [i for i, l in enumerate(L) if ('D6-' in l or 'FCT 737' in l) and REF.search(re.sub(r'D6-\S+|FCT 737 NG/MAX \(TM\)|\d{4}', '', l))]
    _cache[fn] = (L, s, offs, owners, foot); return _cache[fn]
def find(fn, text, anchor=None):
    L, s, offs, owners, foot = load(fn)
    a = s.find(norm(anchor)) if anchor else 0
    assert a >= 0, ('anchor', anchor)
    p = s.find(norm(text), a); assert p >= 0, ('NOT FOUND', fn, text)
    line = owners[bisect.bisect_right(offs, p) - 1]
    k = bisect.bisect_left(foot, line)
    fl = L[foot[k]]
    fl2 = re.sub(r'D6-\S+|FCT 737 NG/MAX \(TM\)|\b\d{4}\b', '', fl)
    m = REF.findall(fl2); m = [x for x in m if not re.fullmatch(r'\d{1,2}\.\d{1,2}\.\d{4}', x)]
    return m[-1] if m else None, line
if __name__ == '__main__':
    print(find('NG_FCOM.txt', 'Each start attempt is limited to 2 minutes of starter usage.'))
    print(find('MAX_FCOM.txt', 'Each start attempt is limited to 3 minutes of starter usage.'))
    print(find('NG_FCOM.txt', 'The N1 and N2 rotors are mechanically independent.'))
