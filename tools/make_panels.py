"""Build panel backgrounds (moving parts removed) and moving-part sprites from the poster crops.
Usage: python3 tools/make_panels.py  (reads flight-deck/assets/panels/<name>.jpg, writes <name>-bg.jpg and <name>-<part>.png)"""
import cv2, numpy as np, json, math, os, sys
sys.path.insert(0, os.path.dirname(__file__)); from recolor import recolor
D = os.path.join(os.path.dirname(__file__), '..', 'flight-deck', 'assets', 'panels')
SPEC = json.load(open(os.path.join(os.path.dirname(__file__), 'panels.json')))

def tog_mask(shape, t):
    m = np.zeros(shape[:2], np.uint8); cx, cy, base = t['x'], t['y'], t['base']
    if t.get('drawn') == 'down':  # centre-position switch drawn with the bat toward the viewer, slightly down
        hw = t.get('hw', 17); cv2.rectangle(m, (cx - hw, cy + t.get('from', 4)), (cx + hw, cy + t.get('len', 42)), 255, -1)
        return m
    if t.get('h'):
        s = -1 if base == 'left' else 1
        x0, x1 = sorted([cx + s * t.get('from', 12), cx + s * t.get('len', 39)])
        cv2.rectangle(m, (x0, cy - t.get('up', 17)), (x1, cy + t.get('down', 33)), 255, -1)
        return m
    s = -1 if base == 'up' else 1
    y0, y1 = sorted([cy + s * 9, cy + s * 41])
    cv2.rectangle(m, (cx - 15, y0), (cx + 16, y1), 255, -1)
    return m
def knob_mask(shape, k):
    m = np.zeros(shape[:2], np.uint8); cx, cy = k['x'], k['y']
    cv2.circle(m, (cx, cy), k['r'], 255, -1)
    if 'bar' in k:
        x0, y0, x1, y1 = k['bar']; a = math.radians(k.get('barRot', 0))
        pts = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
        P = [(cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a)) for x, y in pts]
        cv2.fillPoly(m, [np.array(P, np.int32)], 255)
    return m

for name, sp in SPEC.items():
    if sp.get('vector'): continue  # MAX panels come from the vector poster: tools/make_max_panels.py
    img = cv2.imread(os.path.join(D, name + '.jpg')); H, W = img.shape[:2]
    for f in sp.get('fix', []):  # legend corrections where the poster is wrong
        if 'append' in f:
            a, b, c, d = f['append']; src = img.copy(); strip = src[b:d, a:c]; ga, gb = f['glyph']; glyph = src[b:d, ga:gb]
            x0, y0, x1, y1 = f['clear']; ring = src[y0 - 2:y1 + 2, x0:x1].reshape(-1, 3); br = ring.mean(axis=1); bgc = np.median(ring[br < np.percentile(br, 40)], axis=0)
            gap = np.zeros((d - b, 3, 3), np.uint8); gap[:] = bgc
            new = np.concatenate([strip, gap, glyph], axis=1); new = cv2.resize(new, (f['w'], d - b), interpolation=cv2.INTER_AREA)
            img[y0:y1, x0:x1] = bgc; X = f['cx'] - f['w'] // 2; img[b:d, X:X + f['w']] = new
            continue
        x0, y0, x1, y1 = f['clear']; ring = img[y0 - 3:y1 + 3, x0 - 3:x1 + 3].reshape(-1, 3); br = ring.mean(axis=1)
        img[y0:y1, x0:x1] = np.median(ring[br < np.percentile(br, 40)], axis=0)
        a, b, c, d = f['copy']; X0, Y0, X1, Y1 = f['to']
        img[Y0:Y1, X0:X1] = cv2.resize(cv2.imread(os.path.join(D, name + '.jpg'))[b:d, a:c], (X1 - X0, Y1 - Y0), interpolation=cv2.INTER_AREA)
    orig = img.copy()
    if 'recolor' in sp:  # poster draws these panels near-white; the aircraft panel is grey with white legends and lines
        st = cv2.imread(os.path.join(D, 'start.jpg')); tgt = np.median(st[150:200, 150:250].reshape(-1, 3), axis=0)
        rc = sp['recolor']; prot = [tuple(v[:4]) for v in sp.get('lights', {}).values()] + [tuple(c) for c in rc.get('protect', [])] + [(t['x'], t['y'], 13) for t in sp.get('toggles', {}).values()]
        img = recolor(img, tgt, tuple(rc['region']) if 'region' in rc else None, prot)
    remove = np.zeros((H, W), np.uint8); sprites = {}
    for pid, t in sp.get('toggles', {}).items():
        m = tog_mask(img.shape, t); remove |= m
        # sprite: bat plus nut, as a box around the nut
        box = (t['x'] - 54, t['y'] - 22, 108, 44) if t.get('h') else (t['x'] - 22, t['y'] - 54, 44, 108)
        sm = m.copy(); cv2.circle(sm, (t['x'], t['y']), 17, 255, -1); sprites[pid] = (box, sm)
    for pid, k in sp.get('knobs', {}).items():
        m = knob_mask(img.shape, k); remove |= m
        r = max(k['r'], max(abs(v) for v in k.get('bar', [0]))) + 4
        sprites[pid] = ((k['x'] - r, k['y'] - r, 2 * r, 2 * r), m)
    rem = cv2.dilate(remove, np.ones((5, 5), np.uint8))
    bg = cv2.inpaint(img, rem, 5, cv2.INPAINT_TELEA)
    # toggle bats sit on flat plates: fill each with the plate colour around it instead of smearing nearby labels
    for pid, t in sp.get('toggles', {}).items():
        m = cv2.dilate(tog_mask(img.shape, t), np.ones((5, 5), np.uint8)); ring = cv2.dilate(m, np.ones((15, 15), np.uint8)) & ~m
        px = img[ring > 0]; br = px.mean(axis=1); keep = px[br >= np.percentile(br, 60)]
        col = np.median(keep, axis=0)
        if t.get('drawn') == 'down':
            cx, cy = t['x'], t['y']; ys, xs = np.nonzero(m)
            k = ((xs - cx) ** 2 + (ys - cy) ** 2 <= t.get('ring', 0) ** 2) & (2 * cy - ys >= 0)
            bg[ys[k], xs[k]] = img[2 * cy - ys[k], xs[k]]
        elif t.get('h') and t.get('fill') != 'flat':  # round guard ring is symmetric: fill from the mirror image of the clean side
            cx = t['x']; ys, xs = np.nonzero(m); mx = 2 * cx - xs; ok = (mx >= 0) & (mx < W)
            bg[ys[ok], xs[ok]] = img[ys[ok], mx[ok]]
        else:
            bg[m > 0] = col
            if t.get('ring'):  # rebuild a round bezel inside radius 'ring' from its clean mirror half
                cx, cy = t['x'], t['y']; ys, xs = np.nonzero(m); k = (xs - cx) ** 2 + (ys - cy) ** 2 <= t['ring'] ** 2
                bg[ys[k], xs[k]] = img[ys[k], 2 * cx - xs[k]]
    if sp.get('needles'):
        from make_max_panels_lib import erase_needles; bg = erase_needles(bg, sp)
    cv2.imwrite(os.path.join(D, name + '-bg.jpg'), bg, [cv2.IMWRITE_JPEG_QUALITY, 86])
    out = {}
    for pid, ((x, y, w, h), m) in sprites.items():
        x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h)
        rgba = cv2.cvtColor(orig[y0:y1, x0:x1], cv2.COLOR_BGR2BGRA)
        a = cv2.GaussianBlur(m[y0:y1, x0:x1], (3, 3), 0); rgba[:, :, 3] = a
        cv2.imwrite(os.path.join(D, f'{name}-{pid}.png'), rgba)
        out[pid] = [x0, y0, x1 - x0, y1 - y0]
    sp['sprites'] = out
    print(name, 'bg + sprites:', list(out))
json.dump(SPEC, open(os.path.join(D, 'panels.json'), 'w'), indent=1)
