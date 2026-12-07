"""Draws Lodestar's app icon and saves it as .icns: the app's mark, a faceted eight-point compass rose set in halftone
(each ray split down its spine into a lit facet of large cells and a shadowed facet of small ones), set on the site
hero's flat black (#0a0a0a) tile cut to macOS's rounded-square shape. The rose is web/src/art/mark.ts's compassStar
and markSVG, so it reads as one mark from the Dock down to the menu bar.

  uv run --with pillow python scripts/make_icon.py out.icns
  uv run --with pillow python scripts/make_icon.py preview.png 512     # one size, as a png
  uv run --with pillow python scripts/make_icon.py --favicons site/public   # the site's favicons
"""
import math
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

INK = (195, 207, 245)  # --ascii
BG = (10, 10, 10)  # the tile: the site hero's flat --bg (#0a0a0a, site/src/style.css)


def hash01(*v):
    h = 0.0
    for x in v:
        h = math.sin(h * 1.7 + x * 12.9898 + 78.233) * 43758.5453
    return h - math.floor(h)


def squircle(size, inset):
    """macOS's tile as a mask: a rounded square inset from the canvas edge, corners about 22% of its side."""
    m = Image.new("L", (size, size), 0)
    side = size - 2 * inset
    ImageDraw.Draw(m).rounded_rectangle([inset, inset, size - inset, size - inset], radius=side * 0.225, fill=255)
    return m


SPAN = 31  # the rose is designed on a 31×31 grid, centre at 15 (web/src/art/mark.ts)
Q = math.pi / 2
TIP, VALLEY = 15.5, 15.5 * 0.26  # the cardinal star: tip radius, and the radius of the valleys between its rays
MINOR_TIP, MINOR_VALLEY = 15.5 * 0.6, 15.5 * 0.2  # the diagonal star behind it
CELL = {1: (0.74, 1.0), 0.7: (0.5, 0.8), 0.5: (0.3, 0.75), 0.36: (0.2, 0.55)}  # side as a fraction of the cell, opacity


def _in_star(x, y, off, tip, valley):
    rel = (math.atan2(y, x) - off) % Q
    th = min(rel, Q - rel)  # 0 on a spine, π/4 in a valley
    vx, vy = valley * math.sqrt(0.5) - tip, valley * math.sqrt(0.5)
    u = tip * math.sin(th) / (vy * math.cos(th) - vx * math.sin(th))
    return math.hypot(x, y) <= math.hypot(tip + vx * u, vy * u)


def compass_star(x, y):
    """Brightness of the mark at (x, y), both in -15..15: the same function as compassStar in mark.ts."""
    a = math.atan2(y, x)
    if _in_star(x, y, -Q, TIP, VALLEY):
        return 1 if math.sin(a - (round((a + Q) / Q) * Q - Q)) > -1e-9 else 0.5
    if _in_star(x, y, -Q / 2, MINOR_TIP, MINOR_VALLEY):
        return 0.7 if math.sin(a - (round((a + Q / 2) / Q) * Q - Q / 2)) > -1e-9 else 0.36
    return 0


def rose_cells(n, weight=1.0):
    """The halftone cells of the mark on an n×n grid: (i, j, side, opacity), side as a fraction of the cell, thinning
    toward the tips; weight grows them for small sizes (roseCell and markWeight in mark.ts)."""
    k = SPAN / n
    for j in range(n):
        for i in range(n):
            x, y = (i + 0.5) * k - SPAN / 2, (j + 0.5) * k - SPAN / 2
            b = compass_star(x, y)
            if b:
                side, o = CELL[b]
                yield i, j, min(1.0, side * weight * (0.45 + 0.55 * math.sqrt(max(0.0, 1 - math.hypot(x, y) / TIP)))), o


def draw(px, margin=0.1, corner=True):
    """The icon at px square. margin: the empty edge round the tile (Apple's grid is 10%); corner=False gives a square
    tile to the edge, for platforms that cut their own shape (iOS home screens)."""
    ss = 2 if px >= 256 else 4
    s = px * ss
    small = px <= 64
    inset = s * margin
    tile = s - 2 * inset

    # the tile: the hero's flat black, so the icon sits on the same night as the site
    sky = Image.new("RGB", (s, s), BG)
    cx, cy = s / 2, s / 2

    # the mark, in halftone cells across most of the tile, and a few faint stars in the sky around it
    n = 31 if px >= 128 else 39  # markGrid: finer at small sizes, where the cells blend into shaded facets
    design = tile * 0.8
    cell = design / n
    ox, oy = cx - design / 2, cy - design / 2
    art = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    ad = ImageDraw.Draw(art)
    if not small:
        for q in range(40):
            a, r = hash01(q, 1) * math.tau, tile * (0.36 + 0.16 * hash01(q, 2))
            x, y, h = cx + math.cos(a) * r, cy + math.sin(a) * r, cell * (0.12 + 0.12 * hash01(q, 3))
            on_rose = compass_star((x - cx) / cell * SPAN / n, (y - cy) / cell * SPAN / n) or (abs(x - cx) < cell * 1.5 or abs(y - cy) < cell * 1.5)
            if not on_rose and abs(x - cx) < tile / 2 - cell and abs(y - cy) < tile / 2 - cell:
                ad.rectangle([x - h, y - h, x + h, y + h], fill=INK + (int(255 * (0.25 + 0.3 * hash01(q, 4))),))
    for i, j, side, o in rose_cells(n, 1.3 if px < 48 else 1.0):
        x, y, h = ox + (i + 0.5) * cell, oy + (j + 0.5) * cell, cell * side / 2
        ad.rectangle([x - h, y - h, x + h, y + h], fill=INK + (round(255 * o),))

    out = sky.convert("RGBA")
    out.alpha_composite(art)

    mask = squircle(s, inset)
    if corner:  # a fine highlight along the tile's top edge, as on a lit glass rim (none on full-bleed squares)
        rim = ImageChops.subtract(mask, squircle(s, inset + max(1, s // 400)))
        edge = Image.new("RGBA", (s, s), (255, 255, 255, 0))
        fade = Image.linear_gradient("L").resize((s, s)).point(lambda v: int(70 * (1 - v / 255) ** 2))
        edge.putalpha(ImageChops.multiply(rim, fade))
        out.alpha_composite(edge)

    if corner:
        out.putalpha(mask)
    return out.resize((px, px), Image.Resampling.LANCZOS)


def favicon_svg(n=31):
    """The tab icon as SVG: the mark's halftone cells on a dark rounded tile, so browsers draw it sharp at any size."""
    out = []
    for i, j, side, o in rose_cells(n, 1.3):  # tab icons show at 16–32px
        h = side / 2
        op = "" if o >= 1 else f' opacity="{o}"'
        out.append(f'<rect x="{i + 0.5 - h:.3f}" y="{j + 0.5 - h:.3f}" width="{2 * h:.3f}" height="{2 * h:.3f}"{op}/>')
    ink = "#%02x%02x%02x" % INK
    pad = n * 0.1  # tile edge to the rose's tips
    w = n + 2 * pad
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-pad:.2f} {-pad:.2f} {w:.2f} {w:.2f}">'
            f'<rect x="{-pad:.2f}" y="{-pad:.2f}" width="{w:.2f}" height="{w:.2f}" rx="{w * 0.22:.2f}" fill="#0a0a0a"/>'
            f'<g fill="{ink}">{"".join(out)}</g></svg>\n')


def favicons(d):
    """The site's icons: an SVG for browsers that take one, a .ico for those that don't, a full-bleed tile for iOS home
    screens, and two sizes for the web manifest."""
    d = Path(d)
    (d / "favicon.svg").write_text(favicon_svg())
    ico = [draw(px, margin=0.02) for px in (48, 32, 16)]  # each size drawn for itself, not shrunk from the largest
    ico[0].save(d / "favicon.ico", sizes=[im.size for im in ico], append_images=ico[1:])
    draw(180, margin=0, corner=False).convert("RGB").save(d / "apple-touch-icon.png")
    for px in (192, 512):
        draw(px, margin=0, corner=False).convert("RGB").save(d / f"icon-{px}.png")


def main(out):
    out = Path(out)
    with tempfile.TemporaryDirectory() as tmp:
        iconset = Path(tmp) / "icon.iconset"
        iconset.mkdir()

        for px in (16, 32, 64, 128, 256, 512, 1024):
            img = draw(px)
            if px <= 512:
                img.save(iconset / f"icon_{px}x{px}.png")
            if px >= 32:
                img.save(iconset / f"icon_{px // 2}x{px // 2}@2x.png")

        subprocess.run(["iconutil", "-c", "icns", str(iconset), "-o", str(out)], check=True)


if __name__ == "__main__":
    if sys.argv[1] == "--favicons":
        favicons(sys.argv[2])
    elif len(sys.argv) > 2:
        draw(int(sys.argv[2])).save(sys.argv[1])
    else:
        main(sys.argv[1])
