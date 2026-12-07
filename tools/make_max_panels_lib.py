import cv2, numpy as np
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

