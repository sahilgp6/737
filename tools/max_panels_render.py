"""Render the 737 MAX overhead panels from the vector poster: the full artwork, and a clean layer
with the gradient-drawn switch bats, shadows and nuts removed (used under the moving 3D switches).
Usage: python3 tools/max_panels_render.py POSTER.pdf  -> tools/maxsrc/<name>_max.png, <name>_max-clean.png, <name>_max-strokes.png"""
import pymupdf as fitz, re, sys, os, json
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1]; DPI = 180; S = 72 / DPI
# panel boxes in page pixels at 180 dpi
BOX = {'fuel_max': (1950, 2580, 2470, 3340), 'bleed_max': (3665, 2000, 4162, 2708), 'press_max': (3665, 2708, 4162, 3360), 'start_max': (2916, 3336, 3426, 3564), 'fire_max': (2650, 6620, 3567, 6858), 'probe_max': (3207, 1590, 3650, 1872)}
DPIS = {'fire_max': 250, 'probe_max': 300}  # the fire panel is drawn small on the poster
def clip(b): return fitz.Rect(b[0] * S, b[1] * S, b[2] * S, b[3] * S)
full = fitz.open(SRC)
for n, b in BOX.items():
    full[0].get_pixmap(clip=clip(b), dpi=DPIS.get(n, DPI)).save(f'{ROOT}/tools/maxsrc/{n}.png')
# clean layer: no shadings (switch bats, knob gradients), no raster shadows
cl = fitz.open(SRC); pg = cl[0]
strip = lambda s: re.sub(rb'(?s)\nBI\b.*?\bID\s.*?\sEI\b', b'\n', re.sub(rb'/[A-Za-z0-9_]+ sh\b', b'', s))  # shadings and inline images (soft shadows)
for x in pg.get_contents(): cl.update_stream(x, strip(cl.xref_stream(x)))
for x in range(1, cl.xref_length()):
    try:
        if cl.xref_get_key(x, 'Subtype')[1] == '/Form': cl.update_stream(x, strip(cl.xref_stream(x)))
    except Exception: pass
# soft shadows are dark fills under luminosity masks drawn from grey images: make every mask image black (fully transparent)
for x in range(1, cl.xref_length()):
    try:
        if cl.xref_get_key(x, 'Subtype')[1] == '/Image' and cl.xref_get_key(x, 'Decode')[1].replace(' ', '') == '[10]':
            w = int(cl.xref_get_key(x, 'Width')[1]); h = int(cl.xref_get_key(x, 'Height')[1])
            for k in ('Filter', 'DecodeParms'): cl.xref_set_key(x, k, 'null')
            cl.xref_set_key(x, 'BitsPerComponent', '8'); cl.update_stream(x, bytes(w * h), new=False)
    except Exception as e: print('skip', x, e)
pg.add_redact_annot(pg.rect, fill=False)
pg.apply_redactions(images=fitz.PDF_REDACT_IMAGE_REMOVE, graphics=fitz.PDF_REDACT_LINE_ART_NONE, text=fitz.PDF_REDACT_TEXT_NONE)
os.makedirs(f'{ROOT}/tools/maxsrc', exist_ok=True)
for n, b in BOX.items():
    pg.get_pixmap(clip=clip(b), dpi=DPIS.get(n, DPI)).save(f'{ROOT}/tools/maxsrc/{n}-clean.png')
print('ok', list(BOX))
# thin outline strokes of the switch bats (0.25 pt, small): a mask per panel, painted out by make_max_panels.py
import numpy as np, cv2
D0 = fitz.open(SRC)[0].get_drawings()
for n, b in BOX.items():
    k_ = DPIS.get(n, DPI) / DPI; W, H = round((b[2] - b[0]) * k_), round((b[3] - b[1]) * k_); m = np.zeros((H, W), np.uint8)
    for d in D0:
        r = d['rect']
        if d['type'] != 's' or (d.get('width') or 1) > .35 or max(r.width, r.height) > 40: continue
        if not r.intersects(clip(b)): continue
        P = lambda p, k_=k_: (int(round((p.x / S - b[0]) * k_)), int(round((p.y / S - b[1]) * k_)))
        for it in d['items']:
            if it[0] == 'l': cv2.line(m, P(it[1]), P(it[2]), 255, 3)
            elif it[0] == 'c':
                p0, p1, p2, p3 = it[1:5]; pts = []
                for k in range(13):
                    t = k / 12; x = (1 - t) ** 3 * p0.x + 3 * (1 - t) ** 2 * t * p1.x + 3 * (1 - t) * t * t * p2.x + t ** 3 * p3.x; y = (1 - t) ** 3 * p0.y + 3 * (1 - t) ** 2 * t * p1.y + 3 * (1 - t) * t * t * p2.y + t ** 3 * p3.y
                    pts.append(P(fitz.Point(x, y)))
                cv2.polylines(m, [np.array(pts, np.int32)], False, 255, 3)
            elif it[0] == 're': x0, y0 = P(it[1].tl); x1, y1 = P(it[1].br); cv2.rectangle(m, (x0, y0), (x1, y1), 255, 3)
    cv2.imwrite(f'{ROOT}/tools/maxsrc/{n}-strokes.png', m)
print('stroke masks done')
