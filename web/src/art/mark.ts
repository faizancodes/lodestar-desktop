// Lodestar's mark: a faceted eight-point compass rose set in halftone. Four long cardinal rays and four short diagonal
// ones, each split down its spine into a lit facet (large cells) and a shadowed one (small cells), the light wheeling
// round so the star reads as raised. scripts/make_icon.py draws the same rose for the app icon and favicons.
export const SPAN = 31; // the rose is designed on a 31×31 grid, centre at 15
const Q = Math.PI / 2;
const TIP = 15.5, VALLEY = TIP * 0.26; // the cardinal star: tip radius, and the radius of the valleys between its rays
const MINOR_TIP = TIP * 0.6, MINOR_VALLEY = TIP * 0.2; // the diagonal star behind it

/** The rose's two four-point stars, cardinal then diagonal: the angle of a tip, the tips' radius and the valleys'. */
export const STARS = [[-Q, TIP, VALLEY], [-Q / 2, MINOR_TIP, MINOR_VALLEY]] as const;

/** Is (x, y) inside a four-point star with tips at angle `off` + k·90°? */
export function inStar(x: number, y: number, off: number, tip: number, valley: number) {
  const rel = ((Math.atan2(y, x) - off) % Q + Q) % Q, th = Math.min(rel, Q - rel); // 0 on a spine, π/4 in a valley
  const vx = valley * Math.SQRT1_2 - tip, vy = valley * Math.SQRT1_2; // the edge from the tip to the valley
  const u = (tip * Math.sin(th)) / (vy * Math.cos(th) - vx * Math.sin(th));
  return Math.hypot(x, y) <= Math.hypot(tip + vx * u, vy * u);
}

/** Brightness of the mark at (x, y), both in -15..15: a cardinal ray's lit facet 1 and its shadow .5, a diagonal ray's
 * lit facet .7 and its shadow .36, outside 0. Scenes draw it through their own marks; markSVG draws it in halftone. */
export function compassStar(x: number, y: number) {
  const a = Math.atan2(y, x);
  if (inStar(x, y, -Q, TIP, VALLEY)) return Math.sin(a - (Math.round((a + Q) / Q) * Q - Q)) > -1e-9 ? 1 : 0.5;
  if (inStar(x, y, -Q / 2, MINOR_TIP, MINOR_VALLEY)) return Math.sin(a - (Math.round((a + Q / 2) / Q) * Q - Q / 2)) > -1e-9 ? 0.7 : 0.36;
  return 0;
}

/** Each facet's halftone cell, keyed by its brightness from compassStar: the square's side and its opacity. */
export const CELL: Record<number, [number, number]> = { 1: [0.74, 1], 0.7: [0.5, 0.8], 0.5: [0.3, 0.75], 0.36: [0.2, 0.55] };

/** How much a cell thins at radius r from the centre: 1 there, .45 out at a cardinal tip. */
export const taper = (r: number) => 0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - r / TIP));

/** The halftone cell at (x, y) in -15..15: its square's side as a fraction of the cell (thinning toward the tips), and
 * its opacity; null outside the rose. `weight` scales the cells (see markWeight). */
export function roseCell(x: number, y: number, weight = 1): [number, number] | null {
  const b = compassStar(x, y);
  if (!b) return null;
  const [side, opacity] = CELL[b];
  return [Math.min(1, side * weight * taper(Math.hypot(x, y))), opacity];
}

/** Cells grow at small sizes so the facets read as solid, bright planes beside a wordmark rather than a grey haze. */
export const markWeight = (px: number) => (px < 48 ? 1.3 : 1);

/** Cells across the mark at px: a fine 39 at icon sizes, where the cells blend into shaded facets; 31 when large. */
export const markGrid = (px: number) => (px >= 100 ? 31 : 39);

/** The mark as an inline SVG string, px wide, on an n×n grid. */
export function markSVG(px: number, n = markGrid(px), color = "currentColor") {
  const S = px / n, k = SPAN / n, f = (v: number) => +v.toFixed(2);
  let out = "";

  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const c = roseCell((i + 0.5) * k - SPAN / 2, (j + 0.5) * k - SPAN / 2, markWeight(px));
      if (!c) continue;
      const w = S * c[0];
      out += `<rect x="${f((i + 0.5) * S - w / 2)}" y="${f((j + 0.5) * S - w / 2)}" width="${f(w)}" height="${f(w)}"${c[1] < 1 ? ` opacity="${c[1]}"` : ""}/>`;
    }

  return `<svg width="${px}" height="${px}" viewBox="0 0 ${px} ${px}" fill="${color}" aria-hidden="true">${out}</svg>`;
}
