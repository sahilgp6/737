import cv2, numpy as np
def recolor(img, target, region=None, protect=()):
    out = img.copy(); H, W = img.shape[:2]
    reg = np.zeros((H, W), np.uint8)
    if region: x0, y0, x1, y1 = region; reg[y0:y1, x0:x1] = 1
    else: reg[:] = 1
    for p in protect:
        if len(p) == 3: cv2.circle(reg, (p[0], p[1]), p[2], 0, -1)
        else: x, y, w, h = p; reg[y - 3:y + h + 3, x - 3:x + w + 3] = 0
    reg = reg.astype(bool)
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV); L = hsv[:, :, 2].astype(int); S = hsv[:, :, 1].astype(int); g = S < 40
    mid = (L > 110) & (L <= 205) & g & reg
    broad = cv2.morphologyEx(mid.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    cl = cv2.morphologyEx(mid.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    cl = cv2.morphologyEx(cl, cv2.MORPH_OPEN, np.ones((11, 11), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(cl, 8)
    boxes = cv2.dilate(cl, np.ones((5, 5), np.uint8)).astype(bool); inner = cv2.erode(cl, np.ones((5, 5), np.uint8)).astype(bool)
    text = np.zeros((H, W), bool)
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if a < 150: boxes[lab == i] = False; continue
        comp = lab[y:y + h, x:x + w] == i; sub = L[y:y + h, x:x + w]; m = comp & mid[y:y + h, x:x + w]
        med = np.median(sub[m]) if m.any() else 160
        text[y:y + h, x:x + w] |= comp & inner[y:y + h, x:x + w] & (sub > med + 32)
    boxes &= reg; text &= reg
    white = (L > 195) & (S < 75) & reg
    tgt = np.array(target, float)
    bg = white & ~boxes
    out[bg] = np.clip(tgt * (L[bg] / 238.0)[:, None], 0, 255).astype(np.uint8)
    bx = boxes & ~text
    mb = np.median(L[bx]) if bx.any() else 165
    out[bx] = np.clip(tgt * np.clip(L[bx] / mb, .9, 1.06)[:, None], 0, 255).astype(np.uint8)
    out[text & boxes] = np.clip(np.array([240, 241, 239]) * np.clip(L[text & boxes] / 235.0, .8, 1.04)[:, None], 0, 255).astype(np.uint8)
    thin = mid & ~cv2.dilate(boxes.astype(np.uint8), np.ones((11, 11), np.uint8)).astype(bool)
    n, lab, st, _ = cv2.connectedComponentsWithStats(thin.astype(np.uint8), 8)
    keep = np.zeros(n, bool)
    for i in range(1, n): keep[i] = max(st[i, 2], st[i, 3]) > 60
    ln = keep[lab] & thin
    out[ln] = np.clip(np.array([236, 237, 235]) * np.clip(L[ln] / 175.0, .85, 1.03)[:, None], 0, 255).astype(np.uint8)
    return out
if __name__ == '__main__':
    import json
    D = '/home/claude/737/flight-deck/assets/panels/'; S = json.load(open('/home/claude/737/tools/panels.json'))
    st = cv2.imread(D + 'start.jpg'); tgt = np.median(st[150:200, 150:250].reshape(-1, 3), axis=0)
    for n, r, extra in [('fuel', (0, 293, 505, 850), [(265, 128, 100)]), ('bleed', None, [(252, 232, 84)])]:
        sp = S[n]; prot = [tuple(v[:4]) for v in sp.get('lights', {}).values()] + extra + [(t["x"], t["y"], 13) for t in sp.get('toggles', {}).values()]
        im = cv2.imread(D + n + '.jpg'); o = recolor(im, tgt, r, prot); cv2.imwrite(f'/tmp/rc/{n}.png', np.concatenate([im, o], axis=1))
