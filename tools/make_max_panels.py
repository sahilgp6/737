"""Build the 737 MAX panel backgrounds and knob sprites from the vector poster renders
(tools/max_panels_render.py makes <name>.png and the clean layer tools/maxsrc/<name>-clean.png).

Background: the full artwork, with each switch area taken from the clean layer (the vector bats, knob bodies and
their soft shadows removed, the printed labels and lines kept). Thin bat outlines left on the flat plate are
painted out where the neighbourhood is plate colour. Knob sprites come from the full artwork.
Usage: python3 tools/make_max_panels.py   (run after tools/make_panels.py)"""
import cv2, numpy as np, json, math, os
T = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(T, '..', 'flight-deck', 'assets', 'panels')
SPEC = json.load(open(os.path.join(T, 'panels.json')))
OUT = json.load(open(os.path.join(D, 'panels.json')))

def knob_mask(shape, k, grow=0):
    m = np.zeros(shape[:2], np.uint8); cx, cy = k['x'], k['y']
    cv2.circle(m, (cx, cy), k['r'] + grow, 255, -1)
    if 'bar' in k:
        x0, y0, x1, y1 = k['bar']; a = math.radians(k.get('barRot', 0))
        P = [(cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a)) for x, y in [(x0 - grow, y0 - grow), (x1 + grow, y0 - grow), (x1 + grow, y1 + grow), (x0 - grow, y1 + grow)]]
        cv2.fillPoly(m, [np.array(P, np.int32)], 255)
    return m

for name, sp in SPEC.items():
    if not sp.get('vector'): continue
    full = cv2.imread(os.path.join(T, 'maxsrc', name + '.png')); clean = cv2.imread(os.path.join(T, 'maxsrc', name + '-clean.png'))
    H, W = full.shape[:2]
    # switch areas: a disc round each toggle (the bat can be drawn in any direction), each knob with its lever
    sw = np.zeros((H, W), np.uint8)
    for t in sp.get('toggles', {}).values(): cv2.circle(sw, (t['x'], t['y']), 68, 255, -1)
    for k in sp.get('knobs', {}).values(): sw |= knob_mask(full.shape, k, 14)
    # but never over a light or a push button: those stay exactly as printed
    keep = np.zeros((H, W), np.uint8)
    for l in sp.get('lights', {}).values(): x, y, w, h = l[:4]; cv2.rectangle(keep, (x - 2, y - 2), (x + w + 2, y + h + 2), 255, -1)
    for b in sp.get('buttons', {}).values(): cv2.circle(keep, (b['x'], b['y']), b['r'] + 12, 255, -1)
    sw &= ~keep
    bg = full.copy(); bg[sw > 0] = clean[sw > 0]
    # paint out the thin bat outlines (0.25 pt strokes, mask from the vector paths) on the flat plate
    stk = cv2.imread(os.path.join(T, 'maxsrc', name + '-strokes.png'), 0); stk = cv2.dilate(stk, np.ones((3, 3), np.uint8)) & sw
    # only where the stroke crosses the plate: over a printed label the label stays as drawn
    q = clean.reshape(-1, 3)[(sw > 0).ravel() & (stk == 0).ravel()]
    vals, cnt = np.unique((q // 6) * 6, axis=0, return_counts=True); plate = vals[cnt.argmax()].astype(np.int16) + 3
    near = (np.abs(clean.astype(np.int16) - plate).sum(axis=2) < 40).astype(np.uint8)
    share = cv2.blur(near.astype(np.float32), (11, 11)) / np.maximum(cv2.blur((stk == 0).astype(np.float32), (11, 11)), 1e-3)
    paint = (stk > 0) & (share > .8)
    bg[paint] = plate.astype(np.uint8)
    cv2.imwrite(os.path.join(D, name + '-bg.jpg'), bg, [cv2.IMWRITE_JPEG_QUALITY, 88])
    sprites = {}
    for pid, k in sp.get('knobs', {}).items():
        m = knob_mask(full.shape, k); r = max(k['r'], max(abs(v) for v in k.get('bar', [0]))) + 4
        x0, y0, x1, y1 = max(0, k['x'] - r), max(0, k['y'] - r), min(W, k['x'] + r), min(H, k['y'] + r)
        rgba = cv2.cvtColor(full[y0:y1, x0:x1], cv2.COLOR_BGR2BGRA); rgba[:, :, 3] = cv2.GaussianBlur(m[y0:y1, x0:x1], (3, 3), 0)
        cv2.imwrite(os.path.join(D, f'{name}-{pid}.png'), rgba); sprites[pid] = [x0, y0, x1 - x0, y1 - y0]
    OUT[name] = {**sp, 'sprites': sprites}
    print(name, 'bg + sprites:', list(sprites))
json.dump(OUT, open(os.path.join(D, 'panels.json'), 'w'), indent=1)
