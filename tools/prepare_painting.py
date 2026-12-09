"""Turn a photo of a painting hanging on a wall into clean web images for the gallery.

Finds the canvas against the wall, straightens it (fixes photos taken at an angle),
trims the wall away, white-balances against the wall, and writes
images/paintings/<slug>.jpg plus a smaller <slug>-sm.jpg.

Needs: opencv-python-headless, numpy, pillow
Usage: python tools/prepare_painting.py PHOTO SLUG [--nudge CORNER DX DY] [--preview OUT.jpg]
  CORNER is tl, tr, br or bl; DX/DY move that corner (in straightened pixels) to trim a wall sliver.
"""
import argparse, json, os
import cv2
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INSET = 0.008      # trim this fraction off every edge after straightening
WB_STRENGTH = 0.8  # how far to pull the wall colour to neutral


def wall_model(lab, border=0.07):
    """Fit a smooth quadratic surface per channel to the outer frame of the photo (the wall)."""
    h, w = lab.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    m = np.zeros((h, w), bool)
    b = int(min(h, w) * border)
    m[:b], m[-b:], m[:, :b], m[:, -b:] = True, True, True, True
    # Only trust frame pixels that look like a pale, colourless wall; the canvas may reach the frame
    L, chroma = lab[..., 0], np.hypot(lab[..., 1] - 128, lab[..., 2] - 128)
    m &= (chroma < 14) & (L > np.percentile(L[m], 60) - 25)
    x, y = xx[m] / w, yy[m] / h
    A = np.stack([np.ones_like(x), x, y, x * x, y * y, x * y], 1)
    Xf, Yf = xx / w, yy / h
    Af = np.stack([np.ones_like(Xf), Xf, Yf, Xf * Xf, Yf * Yf, Xf * Yf], -1)
    bg = np.zeros_like(lab, dtype=np.float32)
    for c in range(3):
        coef, *_ = np.linalg.lstsq(A, lab[..., c][m].astype(np.float32), rcond=None)
        bg[..., c] = Af @ coef
    return bg


def order(pts):
    pts = np.array(pts, np.float32)
    s, d = pts.sum(1), np.diff(pts, axis=1).ravel()
    return np.array([pts[np.argmin(s)], pts[np.argmin(d)], pts[np.argmax(s)], pts[np.argmax(d)]], np.float32)


def find_canvas(img):
    """Return the canvas corners (tl, tr, br, bl) in full-resolution pixels."""
    H, W = img.shape[:2]
    s = 900 / max(H, W)
    small = cv2.resize(img, (int(W * s), int(H * s)), interpolation=cv2.INTER_AREA)
    lab = cv2.cvtColor(cv2.GaussianBlur(small, (5, 5), 0), cv2.COLOR_BGR2LAB).astype(np.float32)
    diff = lab - wall_model(lab)
    # Colour difference counts more than lightness, so soft shadows don't join the canvas
    dev = np.sqrt((0.6 * diff[..., 0]) ** 2 + (1.6 * diff[..., 1]) ** 2 + (1.6 * diff[..., 2]) ** 2)
    mask = (dev > 9).astype(np.uint8) * 255
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8))
    _, lbl, stats, _ = cv2.connectedComponentsWithStats(mask)
    comp = (lbl == 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])).astype(np.uint8) * 255
    cnts, _ = cv2.findContours(comp, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    hull = cv2.convexHull(max(cnts, key=cv2.contourArea))
    peri = cv2.arcLength(hull, True)
    for eps in np.linspace(0.005, 0.08, 60):
        approx = cv2.approxPolyDP(hull, eps * peri, True)
        if len(approx) == 4:
            return order(approx.reshape(4, 2)) / s
    return order(cv2.boxPoints(cv2.minAreaRect(hull))) / s


MAX_SIDE = 2000  # longest side of the published image


def prepare(photo, slug, nudges=(), preview=None):
    """Clean up one photo and write the web images. Returns (width, height)."""
    img = cv2.imread(photo)  # also applies the phone's rotation flag
    if img is None:
        raise SystemExit(f"Could not read the image: {photo}")
    H, W = img.shape[:2]
    q = find_canvas(img)
    area = cv2.contourArea(q.reshape(-1, 1, 2))

    if area > 0.9 * W * H:
        # The canvas fills the photo: it's already cropped, so keep it as it is
        flat = img
    else:
        if preview:
            vis = img.copy()
            cv2.polylines(vis, [q.astype(np.int32)], True, (0, 0, 255), 6)
            cv2.imwrite(preview, cv2.resize(vis, None, fx=0.35, fy=0.35))

        # White balance from a band of wall just outside the canvas (band size follows the photo size)
        mask = np.zeros((H, W), np.uint8)
        cv2.fillConvexPoly(mask, q.astype(np.int32), 255)
        k = max(40, int(max(H, W) * 0.06))
        ring = cv2.dilate(mask, np.ones((k, k), np.uint8)) - cv2.dilate(mask, np.ones((k // 3, k // 3), np.uint8))
        wall = np.median(img[ring > 0].reshape(-1, 3).astype(np.float64), axis=0)
        gains = np.clip(1 + (wall.mean() / wall - 1) * WB_STRENGTH, 0.85, 1.18)

        # Straighten: size from the average opposite side lengths
        tl, tr, br, bl = q
        w = int(round((np.linalg.norm(tr - tl) + np.linalg.norm(br - bl)) / 2))
        h = int(round((np.linalg.norm(bl - tl) + np.linalg.norm(br - tr)) / 2))
        dst = np.array([[0, 0], [w, 0], [w, h], [0, h]], np.float32)
        M = cv2.getPerspectiveTransform(q, dst)
        if nudges:
            moved = dst.copy()
            for corner, dx, dy in nudges:
                moved[["tl", "tr", "br", "bl"].index(corner)] += (float(dx), float(dy))
            q = cv2.perspectiveTransform(moved[None], np.linalg.inv(M))[0].astype(np.float32)
            M = cv2.getPerspectiveTransform(q, dst)
        flat = cv2.warpPerspective(img, M, (w, h), flags=cv2.INTER_LANCZOS4)
        dx, dy = int(w * INSET), int(h * INSET)
        flat = np.clip(flat[dy:h - dy, dx:w - dx].astype(np.float64) * gains, 0, 255).astype(np.uint8)

    out = os.path.join(ROOT, "images", "paintings")
    os.makedirs(out, exist_ok=True)
    rgb = Image.fromarray(cv2.cvtColor(flat, cv2.COLOR_BGR2RGB))
    rgb.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
    rgb.save(os.path.join(out, f"{slug}.jpg"), quality=86, optimize=True, progressive=True)
    thumb = rgb.copy()
    thumb.thumbnail((720, 720), Image.LANCZOS)
    thumb.save(os.path.join(out, f"{slug}-sm.jpg"), quality=80, optimize=True, progressive=True)
    return rgb.width, rgb.height


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("photo")
    ap.add_argument("slug")
    ap.add_argument("--nudge", nargs=3, action="append", default=[], metavar=("CORNER", "DX", "DY"))
    ap.add_argument("--preview", help="save the photo with the detected outline drawn on it")
    a = ap.parse_args()
    w, h = prepare(a.photo, a.slug, a.nudge, a.preview)
    print(json.dumps({"slug": a.slug, "w": w, "h": h}))


if __name__ == "__main__":
    main()
