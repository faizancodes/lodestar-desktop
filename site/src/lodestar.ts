import { inStar, STARS } from "../../web/src/art/mark";
import { animate, clamp, CORAL, ease, Field, hash, INK, TAU, turn, WHITE } from "./halftone";

// The hero: a model as a living instrument. At its centre burns the lodestar, the faceted compass rose, raised off the
// page and lit like a solid: each cell is resampled from the tilting rose, its facets swelling as they turn to face a
// slowly wheeling light and glinting white as it passes. Round it turn six rings of halftone cells, one per layer
// Lodestar reads in the forward pass, each a beveled band lit on the side facing that light. Signals run in along the
// rose's bearings, through the rings, into the core. Every cycle a coral anomaly flares on the outermost ring; a
// bracket catches it, a scan runs inward and pins it to one layer's arc, and the fix is folded in along that bearing:
// the rose flares and lies flat for a beat, a telemetry ring goes out, and the rose is left a little sharper than
// before. Scrolling quickens it all; the pointer shifts the rings in parallax and leans the rose.
const CELL = 3;
const K = 5 / CELL; // lengths below were set on a 5px grid; K keeps them the same size on screen at this finer pitch
const LAYERS = [61, 52, 50, 32, 25, 2]; // the union of layers read in one pass, inner ring to outer
const CYCLE = 6.4;  // seconds per self-improvement cycle
const SIGNALS = 26; // signals running inward at once
const Q = TAU / 4;
const SUB = 3; // samples a side when a cell is resampled from the rose
const SLOPE = 0.8; // how steeply each facet falls away from its ray's spine
const ELEVATION = 0.62; // how high the light stands over the page
const DEPTH = 0.08; // how far the diagonal star stands behind the cardinal one, as a fraction of the rose's radius
const [[C_OFF, C_TIP, C_VALLEY], [D_OFF, D_TIP, D_VALLEY]] = STARS;

type Opts = {
  /** where the rose stands, as fractions of the canvas */
  at?: () => [number, number];
  /** extra speed, multiplying the clock (scrolling, the showcase turning) */
  boost?: () => number;
  /** called as each cycle begins, with its count and the layer its anomaly will be pinned to */
  depth?: (cycle: number, layer: number) => void;
  /** called a few times a second with the outer ring's anomaly score, about −0.1..1 */
  signal?: (score: number) => void;
};

export function startLodestar(canvas: HTMLCanvasElement, opts: Opts = {}) {
  const { at = () => [0.5, 0.5], boost = () => 0, depth, signal } = opts;
  const field = new Field(canvas, CELL), { put } = field;

  // a moving cell, spread over the four round it so it glides between them rather than hopping
  const dot = (x: number, y: number, b: number, tone: number) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    put(x0, y0, b * Math.sqrt((1 - fx) * (1 - fy)), tone);
    put(x0 + 1, y0, b * Math.sqrt(fx * (1 - fy)), tone);
    put(x0, y0 + 1, b * Math.sqrt((1 - fx) * fy), tone);
    put(x0 + 1, y0 + 1, b * Math.sqrt(fx * fy), tone);
  };

  // per star, each frame: the map from a cell back onto the star's plane, and how lit each of its 8 facets is
  const plane = [new Float64Array(6), new Float64Array(6)];
  const lit = [new Float32Array(8), new Float32Array(8)], gleam = [new Float32Array(8), new Float32Array(8)];

  /** The rose at (cx, cy), R cells to its tips, tilted by `tilt` about the in-plane axis at angle `axis` and lit from
   * azimuth `light`; focus/flare: a burst of light along one bearing (a fix folding in). */
  const rose = (cx: number, cy: number, R: number, o: { gain: number; light: number; tilt: number; axis: number; focus: number; flare: number }) => {
    const { gain, light, tilt, axis, focus, flare } = o;
    const c = Math.cos(tilt), s = Math.sin(tilt), kx = Math.cos(axis), ky = Math.sin(axis);
    const r00 = c + (1 - c) * kx * kx, r01 = (1 - c) * kx * ky, r11 = c + (1 - c) * ky * ky;
    const r02 = s * ky, r12 = -s * kx, r20 = -s * ky, r21 = s * kx;
    const Lx = Math.cos(light) * Math.cos(ELEVATION), Ly = Math.sin(light) * Math.cos(ELEVATION), Lz = Math.sin(ELEVATION);
    const hn = Math.hypot(Lx, Ly, Lz + 1), sl = Math.sin(SLOPE), cl = Math.cos(SLOPE);
    const det = r00 * r11 - r01 * r01, scale = C_TIP / R, back = R * DEPTH;
    for (let p = 0; p < 2; p++) {
      const m = plane[p], off = p ? D_OFF : C_OFF, base = p ? 0.76 : 0.94;
      m[0] = (r11 / det) * scale, m[1] = (-r01 / det) * scale, m[2] = (-r01 / det) * scale, m[3] = (r00 / det) * scale;
      m[4] = p ? -back * r02 : 0, m[5] = p ? -back * r12 : 0; // the diagonal star's plane, set back, shifts as it tilts
      for (let j = 0; j < 8; j++) { // facet j: ray j >> 1, on the side the mark lights if j is odd
        const na = off + (j >> 1) * Q + (j & 1 ? Q : -Q), nx = Math.cos(na) * sl, ny = Math.sin(na) * sl;
        const Nx = r00 * nx + r01 * ny + r02 * cl, Ny = r01 * nx + r11 * ny + r12 * cl, Nz = r20 * nx + r21 * ny + c * cl;
        const d = Math.max(0, Nx * Lx + Ny * Ly + Nz * Lz), g = Math.max(0, (Nx * Lx + Ny * Ly + Nz * (Lz + 1)) / hn) ** 28;
        // the mark's own shading underneath, so it reads as the rose wherever the light stands
        lit[p][j] = base * (0.12 + (j & 1 ? 0.55 : 0.16) + 0.62 * d + 0.45 * g);
        gleam[p][j] = g;
      }
    }

    const N = Math.ceil(R + back) + 2, area = SUB * SUB;
    for (let dy = -N; dy <= N; dy++)
      for (let dx = -N; dx <= N; dx++) {
        const d = Math.hypot(dx, dy);
        if (d > N) continue;
        let sum = 0, hot = 0, warm = 0;
        for (let sy = 0; sy < SUB; sy++)
          for (let sx = 0; sx < SUB; sx++)
            for (let p = 0; p < 2; p++) { // the cardinal star first: it hides the diagonal one behind it
              const m = plane[p], X = dx + (sx + 0.5) / SUB - 0.5 - m[4], Y = dy + (sy + 0.5) / SUB - 0.5 - m[5];
              const u = m[0] * X + m[1] * Y, v = m[2] * X + m[3] * Y, r = Math.hypot(u, v), off = p ? D_OFF : C_OFF;
              if (r > (p ? D_TIP : C_TIP) || !inStar(u, v, off, p ? D_TIP : C_TIP, p ? D_VALLEY : C_VALLEY)) continue;
              const a = Math.atan2(v, u), ray = Math.round((a - off) / Q), j = (((ray % 4) + 4) % 4) * 2 + (Math.sin(a - off - ray * Q) > 0 ? 1 : 0);
              sum += lit[p][j] * (0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - r / C_TIP))); // thinning toward the tips
              hot = Math.max(hot, gleam[p][j]);
              warm += j & 1 ? 0.7 : 0.35;
              break;
            }
        if (!sum) continue;
        let b = (gain * sum) / area;
        if (flare) b += flare * Math.exp(-((turn(Math.atan2(dy, dx), focus) / 0.42) ** 2)) * (warm / area) * (1 - 0.4 * Math.min(1, d / R));
        put(cx + dx, cy + dy, b, hot > 0.4 || b > 0.95 ? WHITE : INK);
      }
  };

  // the pointer, as -1..1 across the canvas, eased
  let px = 0, py = 0, tx = 0, ty = 0;
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    tx = clamp((e.clientX - r.left) / r.width) * 2 - 1;
    ty = clamp((e.clientY - r.top) / r.height) * 2 - 1;
  };
  addEventListener("pointermove", onMove, { passive: true });

  let T = CYCLE * 0.36, lastCycle = -1, lastSignal = 0;
  const draw = (t: number, dt: number) => {
    field.clear();
    T += dt * (1 + boost() * 0.55);
    px += (tx - px) * 0.05;
    py += (ty - py) * 0.05;
    const { cols, rows } = field, [fx, fy] = at(), cx = Math.round(cols * fx), cy = Math.round(rows * fy);
    const Ro = Math.min(rows * 0.43, cols * 0.33), Rr = Ro * 0.24;
    const ringR = (k: number) => Rr * 1.55 + ((Ro * 0.9 - Rr * 1.55) * k) / (LAYERS.length - 1);
    const light = -2.3 + T * 0.12; // the light the bands and facets are lit by, wheeling slowly
    const shift = (k: number) => [px * k * 0.45 * K, py * k * 0.35 * K]; // outer rings shift further with the pointer

    // this cycle: where its anomaly flares, which layer it's pinned to, and how far along it is
    const n = Math.floor(T / CYCLE), p = (T % CYCLE) / CYCLE;
    const th = hash(n, 1) * TAU, kt = 1 + Math.floor(hash(n, 2) * 4), clarity = 1 - 0.55 * Math.exp(-n / 3);
    const spike = ease(p / 0.06) * (1 - ease((p - 0.34) / 0.12)); // the flare on the outer ring
    const caught = ease((p - 0.1) / 0.08) * (1 - ease((p - 0.5) / 0.1));
    const scan = clamp((p - 0.24) / 0.2); // the scan running inward to the layer
    const pinned = ease((p - 0.42) / 0.05) * (1 - ease((p - 0.6) / 0.14)); // the layer's arc, coral
    const fold = clamp((p - 0.5) / 0.2); // the fix travelling in along the bearing
    const flash = Math.exp(-(((p - 0.72) / 0.07) ** 2)); // and the rose taking it
    if (n !== lastCycle) ((lastCycle = n), depth?.(n, LAYERS[kt]));
    if (t - lastSignal > 0.12 || t < lastSignal) {
      lastSignal = t;
      signal?.(spike * (0.82 + 0.14 * hash(n, Math.floor(t * 8))) + (1 - spike) * 0.06 * Math.sin(t * 1.7 + Math.sin(t * 0.6) * 2));
    }

    // a faint lattice round the instrument, breathing outward
    const pitch = Math.round(3 * K);
    for (let y = cy % pitch; y < rows; y += pitch)
      for (let x = cx % pitch; x < cols; x += pitch) {
        const d = Math.hypot(x - cx, y - cy) / Ro;
        if (d > 1.08 && d < 2) put(x, y, (0.12 - 0.11 * (d - 1.08)) * (0.55 + 0.45 * Math.sin(d * 9 - T * 1.4)));
      }

    // the layer rings: beveled bands of cells, segmented, each turning its own way; three rows across each band, the
    // outer face lit toward the light, the inner one away from it, the crest between
    const sweep = T * 0.42; // a radar sweep brightening what it has just passed
    for (let k = 0; k < LAYERS.length; k++) {
      const r = ringR(k), segs = 14 + k * 5, rot = T * (0.05 + 0.018 * k) * (k % 2 ? -1 : 1) + k;
      const [ox, oy] = shift(k), ccx = cx + ox, ccy = cy + oy;
      let seg = NaN, act = 0;
      for (let a = 0; a < TAU; a += 0.8 / r) {
        const w = ((a - rot) / TAU) * segs, s = Math.floor(w), q = w - s;
        if (q > 0.84) continue; // the gaps that show it turning
        if (s !== seg) (seg = s), (act = 0.3 + 0.32 * (0.5 + 0.5 * Math.sin(T * (0.6 + hash(s, k) * 1.4) + hash(s, k, 1) * 6.3)));
        const edge = Math.min(1, q / 0.05, (0.84 - q) / 0.05); // each segment's ends feathered
        const behind = turn(a, sweep), swept = behind > 0 ? Math.exp(-behind / 0.5) * 0.28 : 0;
        const face = Math.cos(a - light);
        // this cycle's layer: coral while pinned, then left brighter, patched
        const pin = k === kt ? clamp((0.24 - Math.abs(turn(a, th))) / 0.03) : 0;
        const heal = pin > 0.5 && p > 0.6 ? 0.25 * (1 - clamp((p - 0.9) / 0.1)) : 0;
        const outer = (act + swept + heal) * (0.62 + 0.38 * Math.max(0, face)) * edge;
        const inner = (act * 0.55 + swept * 0.5) * (0.5 + 0.4 * Math.max(0, -face)) * edge;
        const tone = pin > 0.5 && pinned > 0.5 ? CORAL : heal > 0.1 ? WHITE : INK, ca = Math.cos(a), sa = Math.sin(a);
        const band = [inner, (inner + outer) * 0.5, outer], hold = [0.7, 0.85, 0.95];
        for (let i = 0; i < 3; i++) {
          const ri = r + i * K * 0.5;
          dot(ccx + ca * ri, ccy + sa * ri, Math.max(band[i], pin * pinned * hold[i] * edge), tone);
        }
      }
    }

    // signals running in along bearings, a bloom where each crosses a ring
    let feed = 0;
    for (let j = 0; j < SIGNALS; j++) {
      const P = 2.2 + hash(j) * 1.6, c = T + hash(j, 1) * P, s = (c % P) / P, trip = Math.floor(c / P);
      const a = hash(j, trip) < 0.6 ? (Math.floor(hash(j, trip, 2) * 8) * TAU) / 8 : hash(j, trip, 3) * TAU;
      const r0 = Ro * 0.95, r1 = Rr * 1.05, r = r0 - (r0 - r1) * s ** 1.5, fade = ease(s / 0.12) * (1 - ease((s - 0.9) / 0.1));
      feed += Math.exp(-(((1 - s) / 0.05) ** 2));
      if (fade <= 0) continue;
      const ca = Math.cos(a), sa = Math.sin(a);
      for (let q = 0; q < 10; q++) dot(cx + ca * (r + q * 1.1), cy + sa * (r + q * 1.1), (0.95 - q * 0.083) * fade, q ? INK : WHITE);
      for (let k = 0; k < LAYERS.length; k++) {
        const near = 1 - Math.abs(r - ringR(k) - K * 0.5) / (1.5 * K);
        if (near > 0)
          for (const e of [-2, -1, 1, 2]) {
            const b = a + (e * 0.9 * K) / r;
            dot(cx + Math.cos(b) * r, cy + Math.sin(b) * r, 0.75 * fade * near * (Math.abs(e) === 1 ? 1 : 0.55), WHITE);
          }
      }
    }

    // the anomaly: a coral spike out of the outer ring, jittering
    const R5 = ringR(LAYERS.length - 1), jit = Math.floor(T * 14);
    if (spike > 0)
      for (let a = th - 0.22; a <= th + 0.22; a += 0.7 / R5) {
        const len = spike * (1.5 + hash(Math.round(a * 80), jit) * 6) * K * Math.exp(-(((a - th) / 0.14) ** 2));
        const ca = Math.cos(a), sa = Math.sin(a);
        for (let q = 0; q <= len; q += 0.7) dot(cx + ca * (R5 + 2 * K + q), cy + sa * (R5 + 2 * K + q), spike * (1 - (q / (len + K)) * 0.6), CORAL);
      }

    // caught: brackets round it, and a scan line running inward to the layer that caused it
    if (caught > 0) {
      for (const dr of [-3.5 * K, 10 * K]) field.arc(cx, cy, R5 + dr, 0.65 * caught, CORAL, th - 0.28, th + 0.28);
      for (const e of [-0.28, 0.28]) field.line(cx + Math.cos(th + e) * (R5 - 3.5 * K), cy + Math.sin(th + e) * (R5 - 3.5 * K), cx + Math.cos(th + e) * (R5 + 10 * K), cy + Math.sin(th + e) * (R5 + 10 * K), 0.5 * caught, CORAL);
    }
    const [kx, ky] = shift(kt);
    if (scan > 0 && scan < 1) {
      const rs = R5 + (ringR(kt) - R5) * ease(scan);
      field.arc(cx + kx * scan, cy + ky * scan, rs, 0.8, CORAL, th - 0.3, th + 0.3);
    }
    if (pinned > 0.05) {
      const rk = ringR(kt), lx = cx + kx + Math.cos(th) * (rk + 5 * K), ly = cy + ky + Math.sin(th) * (rk + 5 * K);
      field.arc(cx + kx, cy + ky, rk + 2.5 * K, 0.75 * pinned, CORAL, th - 0.26, th + 0.26);
      field.arc(cx + kx, cy + ky, rk - 1.5 * K, 0.45 * pinned, CORAL, th - 0.26, th + 0.26);
      field.text(lx + Math.cos(th) * 3 * K, ly + Math.sin(th) * 3 * K, `L${LAYERS[kt]}`, { a: pinned, tone: CORAL, align: Math.cos(th) < -0.3 ? "right" : Math.cos(th) > 0.3 ? "left" : "center" });
    }

    // the fix, folding in along the bearing: coral cells lifting off the arc and whitening as they reach the rose
    if (fold > 0 && fold < 1) {
      const rk = ringR(kt) + K * 0.5, r1 = Rr * 0.7;
      for (let j = 0; j < 24; j++) {
        const s = clamp(fold * 1.6 - (j / 24) * 0.6), r = rk - (rk - r1) * ease(s), a = th + (hash(j, n) - 0.5) * 0.3 * (1 - s);
        if (s <= 0 || s >= 1) continue;
        const ca = Math.cos(a), sa = Math.sin(a), warm = s < 0.5;
        for (let m = 0; m < 4; m++) dot(cx + ca * (r + m * 0.7), cy + sa * (r + m * 0.7), 0.95 - m * 0.16, warm ? CORAL : m ? INK : WHITE);
      }
    }

    // the rose: a little sharper with every fix, leaning on a slowly precessing axis and toward the pointer, flaring
    // along the bearing and lying flat for a beat as one lands
    const wx = 0.1 * Math.cos(T * 0.23) + py * 0.12, wy = 0.1 * Math.sin(T * 0.23) - px * 0.12;
    rose(cx, cy, Rr, {
      gain: 0.62 + 0.3 * clarity + 0.04 * Math.min(1, feed) + 0.12 * flash, light,
      tilt: Math.hypot(wx, wy) * (1 - 0.75 * flash), axis: Math.atan2(wy, wx), focus: th, flare: flash * 0.9,
    });

    // the engraving: a ticked bezel, the cardinal hairlines, the sweep, and the ring a fix sends out
    field.arc(cx, cy, Ro, 0.22);
    field.arc(cx, cy, Ro * 1.035, 0.1);
    for (let d = 0; d < 360; d += 5) {
      const a = (d * Math.PI) / 180, len = (d % 45 === 0 ? 2.6 : d % 15 === 0 ? 1.4 : 0.7) * K;
      field.line(cx + Math.cos(a) * Ro, cy + Math.sin(a) * Ro, cx + Math.cos(a) * (Ro + len), cy + Math.sin(a) * (Ro + len), d % 45 === 0 ? 0.5 : 0.22);
    }
    for (let k = 0; k < 4; k++) {
      const a = (k * TAU) / 4;
      field.line(cx + Math.cos(a) * Rr * 1.2, cy + Math.sin(a) * Rr * 1.2, cx + Math.cos(a) * Ro * 0.97, cy + Math.sin(a) * Ro * 0.97, 0.1, INK, 1.2 * K);
    }
    field.line(cx + Math.cos(sweep) * Rr * 1.3, cy + Math.sin(sweep) * Rr * 1.3, cx + Math.cos(sweep) * Ro, cy + Math.sin(sweep) * Ro, 0.22);
    // the telemetry ring: a hairline with a band of cells behind it, brightest along the bearing the fix came in on
    const wave = clamp((p - 0.72) / 0.26);
    if (wave > 0 && wave < 1) {
      const rw = Rr + (Ro * 1.04 - Rr) * ease(wave), fade = 1 - wave;
      field.arc(cx, cy, rw, 0.6 * fade, WHITE);
      for (let a = 0; a < TAU; a += 0.8 / rw) {
        const b = fade * (0.3 + 0.55 * Math.exp(-((turn(a, th) / 0.5) ** 2))), ca = Math.cos(a), sa = Math.sin(a);
        dot(cx + ca * rw, cy + sa * rw, b, b > 0.45 ? WHITE : INK);
        dot(cx + ca * (rw - 1.2 * K), cy + sa * (rw - 1.2 * K), b * 0.45, INK);
      }
    }

    field.render();
  };

  const stop = animate(canvas, { size: () => field.size(), draw, still: CYCLE * 0.4 });
  return () => {
    stop();
    removeEventListener("pointermove", onMove);
  };
}
