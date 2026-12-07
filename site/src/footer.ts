import { animate, clamp, Field, hash, INK, roseStamp, TAU, turn, WHITE } from "./halftone";

// The foot of the page: the lodestar standing on the horizon at the centre of a great astrolabe, its rings turning at
// their own rates, meridians fanning out from it, and the sky round it scattered with stars that slowly wheel about it,
// as the sky does about the pole star, a few joined into constellations. Below the horizon stands the name, a slow
// light passing along it. The pointer is a lens: it pushes the sky aside, lights the meridian it lies along, and
// magnifies the name beneath it. All of it is set in the page's halftone (halftone.ts).
const NAME = "Lodestar";
const STARS = 420;
const RINGS = [0.3, 0.48, 0.7, 0.95];
const DEG = Math.PI / 180;
const cellFor = (w: number) => (w < 640 ? 3 : w < 1600 ? 4 : 5); // finer on a phone, so the name keeps its letterforms

// the stars' places on the sky, fixed: radius (a share of the sky's), bearing, twinkle rate and phase, brightness
const starR = Float32Array.from({ length: STARS }, (_, i) => 0.12 + 0.95 * Math.sqrt(hash(i, 1)));
const starA = Float32Array.from({ length: STARS }, (_, i) => hash(i, 2) * TAU);
const starF = Float32Array.from({ length: STARS }, (_, i) => 0.6 + hash(i, 3) * 1.8);
const starP = Float32Array.from({ length: STARS }, (_, i) => hash(i, 4) * 6.3);
const starB = Float32Array.from({ length: STARS }, (_, i) => 0.12 + hash(i, 5) ** 4 * 0.6);

type Word = { cov: Float32Array; grain: Float32Array; top: number; bottom: number };

/** The name in the page's face as coverage per cell (supersampled, so its edges come out as smaller squares), as wide
 * as the canvas allows, centred a little high in the band from `from` down to near the canvas's foot. */
function spell(cols: number, rows: number, from: number): Word {
  const S = 3, W = cols * S, H = rows * S, family = getComputedStyle(document.body).fontFamily;
  const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true })!;
  c.width = W;
  c.height = H;
  const set = (px: number) => {
    g.font = `600 ${px}px ${family}`;
    g.letterSpacing = `${-px * 0.03}px`;
    return g.measureText(NAME);
  };
  const room = rows - from - rows * 0.06, m100 = set(100);
  const px = Math.min((cols * 0.88) / (m100.actualBoundingBoxLeft + m100.actualBoundingBoxRight), room / m100.actualBoundingBoxAscent) * 100;
  const m = set(px * S), h = m.actualBoundingBoxAscent / S, base = (from + (room - h) * 0.4 + h) * S;
  g.fillStyle = "#fff";
  g.fillText(NAME, (W - m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2 + m.actualBoundingBoxLeft, base);

  const d = g.getImageData(0, 0, W, H).data, cov = new Float32Array(cols * rows), grain = new Float32Array(cols * rows);
  const top = Math.max(0, Math.floor((base - m.actualBoundingBoxAscent) / S)), bottom = Math.min(rows - 1, Math.ceil((base + m.actualBoundingBoxDescent) / S));
  for (let y = top; y <= bottom; y++)
    for (let x = 0; x < cols; x++) {
      let a = 0;
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) a += d[((y * S + j) * W + x * S + i) * 4 + 3];
      if (!a) continue;
      cov[y * cols + x] = a / (255 * S * S);
      grain[y * cols + x] = 0.16 * hash(x, y);
    }
  return { cov, grain, top, bottom };
}

export function startFooter(canvas: HTMLCanvasElement) {
  let field = new Field(canvas, cellFor(canvas.clientWidth));
  let word: Word = { cov: new Float32Array(0), grain: new Float32Array(0), top: 0, bottom: 0 };
  // cx, cy: where the meridians meet on the horizon; R: the sky's radius; star: the rose's, standing at (cx, ry)
  let cx = 0, cy = 0, R = 0, star = 0, ry = 0, sweepCol = new Float32Array(0), last = 0;
  const skyX = new Float32Array(STARS), skyY = new Float32Array(STARS);

  const layout = () => {
    const { cols, rows } = field, sky = rows * 0.58; // the sky's share; the name stands below it
    cx = cols / 2;
    cy = Math.round(sky * 0.78);
    R = Math.max(cols * 0.55, sky);
    star = Math.min(sky * 0.3, cols * 0.12, 36);
    ry = Math.round(cy - star * 0.35);
    // the name's band starts below the rose's lowest point, so the rose is never cut by it
    word = spell(cols, rows, Math.max(cy + rows * 0.09, ry + star + 2));
    sweepCol = new Float32Array(cols);
  };
  const size = () => {
    const c = cellFor(canvas.clientWidth);
    if (c !== field.cell) field = new Field(canvas, c);
    if (!field.size()) return false;
    layout();
    return true;
  };
  // the name is set in Geist, which may still be loading at the first fit
  let alive = true;
  document.fonts.ready.then(() => alive && field.ready && (layout(), draw(last, 0)));

  // the cursor, in cells, eased; on: how present it is
  let mx = 0, my = 0, tmx = 0, tmy = 0, on = 0, here = false;
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    tmx = (e.clientX - r.left) / field.cell;
    tmy = (e.clientY - r.top) / field.cell;
    if (!here) ((mx = tmx), (my = tmy), (here = true));
  };
  const onLeave = () => (here = false);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerleave", onLeave);

  const draw = (t: number, dt: number) => {
    last = t;
    field.clear();
    const { cols, rows, put } = field, { cov, grain, top, bottom } = word;
    const ease = 1 - 0.8 ** (dt * 25);
    mx += (tmx - mx) * ease;
    my += (tmy - my) * ease;
    on += ((here ? 1 : 0) - on) * (1 - 0.88 ** (dt * 25));

    // round the cursor, a lens: what is near it is pushed out and lit
    const L = Math.max(18, rows * 0.24), clear = (star * 1.04) ** 2;
    const near = (x: number, y: number) => (on < 0.01 ? 0 : clamp(1 - Math.hypot(x - mx, y - my) / L) ** 2 * on);
    const lens = (x: number, y: number, b: number, tone = INK) => {
      const k = near(x, y);
      if (k > 0) {
        const d = Math.hypot(x - mx, y - my) || 1;
        x += ((x - mx) / d) * k * L * 0.3;
        y += ((y - my) / d) * k * L * 0.3;
      }
      if ((x - cx) ** 2 + (y - ry) ** 2 < clear) return; // the sky stands back from the rose, so its facets stay clean
      b *= 1 + k * 1.6;
      put(x, y, b, b > 0.75 ? WHITE : tone);
    };
    // things fade toward the page's edges and below the horizon
    const fall = (x: number, y: number) => clamp(1.25 - Math.hypot((x - cx) / (cols * 0.55), (y - cy) / (rows * 0.58 * 0.95))) * (y > cy ? clamp(1 - (y - cy) / (rows * 0.58 * 0.2)) : 1);
    const at = (x: number, y: number, b: number, tone = INK) => lens(x, y, b * fall(x, y), tone);
    const ell = (a: number, r: number): [number, number] => [cx + Math.cos(a) * r * 1.4, cy + Math.sin(a) * r * 0.9];

    // the slow light along the name, and a little along the horizon
    const sx = (((t * 0.08) % 1.6) - 0.3) * cols, sw = cols * 0.1;
    for (let x = 0; x < cols; x++) sweepCol[x] = Math.exp(-(((x - sx) / sw) ** 2));

    // the sky, wheeling slowly about the star
    const n = Math.min(STARS, Math.round(cols * 1.6)); // sparser on a narrow screen
    for (let i = 0; i < n; i++) {
      const r = R * starR[i], a = starA[i] - t * 0.012;
      const x = (skyX[i] = cx + Math.cos(a) * r * 1.4), y = (skyY[i] = cy - Math.abs(Math.sin(a)) * r * 0.9 - 2);
      const b = starB[i] * (0.75 + 0.25 * Math.sin(t * starF[i] + starP[i]));
      at(x, y, b, b > 0.5 ? WHITE : INK);
    }
    // a few constellations among them, joined by dotted lines
    for (let k = 0; k < 7; k++) {
      let p = Math.floor(hash(k, 9) * n);
      for (let s = 0; s < 4; s++) {
        let best = -1, bd = Infinity;
        for (let q = 0; q < n; q += 3) {
          const d = Math.hypot(skyX[q] - skyX[p], skyY[q] - skyY[p]);
          if (q !== p && d > 8 && d < bd) ((bd = d), (best = q));
        }
        if (best < 0 || bd > 34) break;
        const x1 = skyX[p], y1 = skyY[p], x2 = skyX[best], y2 = skyY[best];
        for (let j = 2; j <= bd - 2; j += 2) at(x1 + ((x2 - x1) * j) / bd, y1 + ((y2 - y1) * j) / bd, 0.2);
        at(x2, y2, 0.75, WHITE);
        p = best;
      }
    }

    // meridians, fanning out from the star across the sky, and the one the cursor lies along lights up
    const toward = Math.atan2((my - cy) / 0.9, (mx - cx) / 1.4), aim = my < cy ? on : 0;
    for (let k = 0; k <= 24; k++) {
      const a = Math.PI + (k / 24) * Math.PI, major = k % 6 === 0, lit = aim * Math.exp(-(turn(a, toward) ** 2) / 0.004);
      const b = (major ? 0.24 : 0.12) + lit * 0.55, tone = lit > 0.35 ? WHITE : INK;
      for (let r = 20; r < R * 1.3; r += major || lit > 0.1 ? 1.5 : 3) at(...ell(a, r), b, tone);
    }

    // the astrolabe's rings, each ticked and turning at its own rate, a bead riding each
    RINGS.forEach((f, n) => {
      const r = R * f, odd = n % 2, spin = (t * 0.05 * (odd ? -1 : 1)) / (n + 1), step = 1 / (r * 1.4); // a cell apart
      for (let a = Math.PI; a <= TAU; a += step) at(...ell(a, r), 0.3);
      const every = (odd ? 5 : 10) * DEG, len = odd ? 2 : 4;
      for (let a = Math.PI + ((((spin - Math.PI) % every) + every) % every); a <= TAU; a += every)
        for (let j = 1; j <= len; j++) at(...ell(a, r + j), 0.5);
      const bead = Math.PI + ((t * 0.07 * (n + 1) + n * 0.37) % 1) * Math.PI, [bx, by] = ell(bead, r);
      for (let j = 1; j <= 14 && bead - j * step * 1.2 > Math.PI; j++) at(...ell(bead - j * step * 1.2, r), 0.75 * Math.exp(-j / 5)); // its wake
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          const d = Math.abs(i) + Math.abs(j);
          if (d <= 2) at(bx + i, by + j, 0.95 - d * 0.22, d ? INK : WHITE);
        }
    });

    // the horizon, glowing toward the centre, the light catching it as it passes
    for (let x = 0; x < cols; x++) {
      const g = Math.exp(-(((x - cx) / (cols * 0.12)) ** 2)), b = 0.3 + 0.35 * g + 0.15 * sweepCol[x];
      at(x, cy, b, b > 0.55 ? WHITE : INK);
      if (g > 0.05) (at(x, cy - 1, 0.22 * g), at(x, cy + 1, 0.22 * g));
    }

    // the name, standing in the ground below the horizon; magnified under the cursor, where each cell reads the name
    // from nearer the cursor's centre
    for (let y = 0; y < rows; y++) {
      const lensed = on > 0.01 && Math.abs(y - my) < L;
      if (!lensed && (y < top || y > bottom)) continue;
      const shade = 1 - 0.4 * clamp((y - cy) / (rows - cy));
      for (let x = 0; x < cols; x++) {
        const k = lensed ? near(x, y) : 0;
        let i = y * cols + x;
        if (k > 0) {
          const qx = Math.round(x - (x - mx) * k * 0.45), qy = Math.round(y - (y - my) * k * 0.45);
          if (qx < 0 || qy < 0 || qx >= cols || qy >= rows) continue;
          i = qy * cols + qx;
        }
        const a = cov[i] * (1 + k * 1.4);
        if (a < 0.15) continue;
        const b = a * (0.34 + grain[i] + sweepCol[x] * 0.5) * shade;
        put(x, y, b, b > 0.72 ? WHITE : INK);
      }
    }

    // and the lodestar, whole, on the horizon: its lit facets burn white, a slow pulse running out from its heart
    const s = roseStamp(star), rx = Math.round(cx), pulse = 0.85 + 0.15 * Math.sin(t * 1.1);
    for (let i = 0; i < s.n; i++) {
      const x = rx + s.dx[i], y = ry + s.dy[i];
      const b = s.b[i] * pulse * (0.8 + 0.2 * Math.sin(s.rad[i] * 14 - t * 3.2)) * (1 + near(x, y) * 0.6);
      put(x, y, b, s.facet[i] % 2 === 0 && b > 0.72 ? WHITE : INK);
    }

    field.render();
  };

  // at rest (reduced motion), the light stands under the rose
  const stop = animate(canvas, { size, draw, still: 10 });
  return () => {
    alive = false;
    stop();
    canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerleave", onLeave);
  };
}
