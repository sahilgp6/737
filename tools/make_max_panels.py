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

def erase_needles(bg, sp):
    """Remove the needle printed on a gauge face (a moving 3D needle replaces it): bright pixels near the pivot, in the upper half."""
    for n in sp.get('needles', {}).values():
        e = n['erase']; cx, cy, r = n['x'], n['y'], e['r']
        yy, xx = np.mgrid[0:bg.shape[0], 0:bg.shape[1]]; d = np.hypot(xx - cx, yy - cy); a = np.degrees(np.arctan2(xx - cx, cy - yy))
        sel = (d < r) & (d > 2) & (yy <= cy + 1)
        if 'near' in e: sel &= np.abs(a - e['near']) < e['span']
        ring = (d < r) & (yy <= cy - 3) & ~sel if 'near' in e else (d < r * .9) & (d > r * .55) & (yy <= cy - 3)
        px = bg[ring]; br = px.mean(axis=1); face = np.median(px[br <= np.percentile(br, 50)], axis=0)
        g = bg.mean(axis=2); bright = sel & (g > face.mean() + 45)
        bright = cv2.dilate(bright.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & sel
        bg[bright] = face.astype(np.uint8)
    return bg

for name, sp in SPEC.items():
    if not sp.get('vector'): continue
    full = cv2.imread(os.path.join(T, 'maxsrc', name + '.png')); clean = cv2.imread(os.path.join(T, 'maxsrc', name + '-clean.png'))
    H, W = full.shape[:2]
    # switch areas: a disc round each toggle (the bat can be drawn in any direction), each knob with its lever
    sw = np.zeros((H, W), np.uint8)
    for t in sp.get('toggles', {}).values(): cv2.circle(sw, (t['x'], t['y']), 68, 255, -1)
    for k in sp.get('knobs', {}).values(): sw |= knob_mask(full.shape, k, 14)
    if sp.get('handleSprites'):
        for x, y, w, h in sp['handles'].values(): cv2.rectangle(sw, (x - 6, y - 6), (x + w + 6, y + h + 6), 255, -1)
    # but never over a light or a push button: those stay exactly as printed
    keep = np.zeros((H, W), np.uint8)
    for l in sp.get('lights', {}).values(): x, y, w, h = l[:4]; cv2.rectangle(keep, (x + 2, y + 2), (x + w - 3, y + h - 3), 255, -1)
    for b in sp.get('buttons', {}).values(): cv2.circle(keep, (b['x'], b['y']), b['r'] + 12, 255, -1)
    sw &= ~keep
    if sp.get('handleSprites'):  # a handle drawn under the edge of a light: the handle goes, the light face stays
        for x, y, w, h in sp['handles'].values(): sw[y - 6:y + h + 6, x - 6:x + w + 6] = 255
        for l in sp.get('lights', {}).values(): x, y, w, h = l[:4]; sw[y + 4:y + h - 4, x + 4:x + w - 4] = 0
    bg = full.copy(); bg[sw > 0] = clean[sw > 0]
    # paint out the thin bat outlines (0.25 pt strokes, mask from the vector paths) on the flat plate
    stk = cv2.resize(cv2.imread(os.path.join(T, 'maxsrc', name + '-strokes.png'), 0), (W, H), interpolation=cv2.INTER_NEAREST); stk = cv2.dilate(stk, np.ones((3, 3), np.uint8)) & sw
    # only where the stroke crosses the plate: over a printed label the label stays as drawn
    q = clean.reshape(-1, 3)[(sw > 0).ravel() & (stk == 0).ravel()]
    vals, cnt = np.unique((q // 6) * 6, axis=0, return_counts=True); plate = vals[cnt.argmax()].astype(np.int16) + 3
    near = (np.abs(clean.astype(np.int16) - plate).sum(axis=2) < 40).astype(np.uint8)
    share = cv2.blur(near.astype(np.float32), (11, 11)) / np.maximum(cv2.blur((stk == 0).astype(np.float32), (11, 11)), 1e-3)
    paint = (stk > 0) & (share > .8)
    bg[paint] = plate.astype(np.uint8)
    # legend corrections where the poster differs from the FCOM: redraw the words on the light's own face
    for fx in sp.get('legends', []):
        x, y, w, h = fx['box']; face = bg[y + 6:y + h - 6, x + 6:x + w - 6].reshape(-1, 3)
        br = face.mean(axis=1); dark = np.median(face[br <= np.percentile(br, 50)], axis=0); ink = np.median(face[br >= np.percentile(br, 92)], axis=0)
        cv2.rectangle(bg, (x + 5, y + 5), (x + w - 6, y + h - 6), tuple(int(v) for v in dark), -1)
        from PIL import Image, ImageDraw, ImageFont
        im = Image.fromarray(cv2.cvtColor(bg, cv2.COLOR_BGR2RGB)); dr = ImageDraw.Draw(im)
        fs = int(h * .30); f = ImageFont.truetype('/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf', fs)
        while max(dr.textlength(t, font=f) for t in fx['lines']) > w - 14: fs -= 1; f = ImageFont.truetype('/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf', fs)
        n = len(fx['lines']); lh = fs * 1.08; y0 = y + h / 2 - lh * n / 2
        for i, t in enumerate(fx['lines']): dr.text((x + w / 2, y0 + lh * (i + .5)), t, font=f, fill=tuple(int(v) for v in ink[::-1]), anchor='mm')
        bg = cv2.cvtColor(np.array(im), cv2.COLOR_RGB2BGR)
    bg = erase_needles(bg, sp)
    cv2.imwrite(os.path.join(D, name + '-bg.jpg'), bg, [cv2.IMWRITE_JPEG_QUALITY, 88])
    sprites = {}
    for pid, k in sp.get('knobs', {}).items():
        m = knob_mask(full.shape, k); r = max(k['r'], max(abs(v) for v in k.get('bar', [0]))) + 4
        x0, y0, x1, y1 = max(0, k['x'] - r), max(0, k['y'] - r), min(W, k['x'] + r), min(H, k['y'] + r)
        rgba = cv2.cvtColor(full[y0:y1, x0:x1], cv2.COLOR_BGR2BGRA); rgba[:, :, 3] = cv2.GaussianBlur(m[y0:y1, x0:x1], (3, 3), 0)
        cv2.imwrite(os.path.join(D, f'{name}-{pid}.png'), rgba); sprites[pid] = [x0, y0, x1 - x0, y1 - y0]
    for pid, (x, y, w, h) in (sp['handles'].items() if sp.get('handleSprites') else []):
        x0, y0, x1, y1 = x - 3, y - 3, x + w + 3, y + h + 3
        rgba = cv2.cvtColor(full[y0:y1, x0:x1], cv2.COLOR_BGR2BGRA)
        hsv = cv2.cvtColor(full[y0:y1, x0:x1], cv2.COLOR_BGR2HSV); red = cv2.inRange(hsv, (0, 90, 60), (10, 255, 255)) | cv2.inRange(hsv, (168, 90, 60), (180, 255, 255))
        red = cv2.morphologyEx(red, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)); cs, _ = cv2.findContours(red, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        m = np.zeros(red.shape, np.uint8); cv2.drawContours(m, [max(cs, key=cv2.contourArea)], -1, 255, -1)  # the red handle and the white words on it
        rgba[:, :, 3] = cv2.GaussianBlur(m, (3, 3), 0)
        cv2.imwrite(os.path.join(D, f'{name}-{pid}.png'), rgba); sprites[pid] = [x0, y0, x1 - x0, y1 - y0]
    OUT[name] = {**sp, 'sprites': sprites}
    print(name, 'bg + sprites:', list(sprites))
json.dump(OUT, open(os.path.join(D, 'panels.json'), 'w'), indent=1)
