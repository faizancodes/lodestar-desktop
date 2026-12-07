import { inStar, STARS } from "../../web/src/art/mark";
import { animate, clamp, CORAL, ease, Field, GOOD, hash, INK, TAU, WHITE } from "./halftone";

// Get Lodestar: the mark as a self-improving engine. At its centre the rose spins like a gyroscope in its gimbal: the
// cardinal star turns clockwise and the diagonal one, set a little behind it, turns back the other way, each resampled
// onto the fixed grid every frame so its cells stay square, and each facet is lit against a fixed light, its cells
// swelling as it turns to face it and glinting white as it passes. Round it a track flows clockwise without end. Every
// period an anomaly rides the track in coral; a bracket catches it, it's routed in along a tangent and lands in the
// core just as the two stars come round into the canonical rose, which flares and lies flat for a beat; a green
// pulse goes through it, and the fix is sent back out along one of its bearings onto the track, to run on round.
const Q = TAU / 4;
const PERIOD = 4; // seconds per fix
const RIDE = 1.4, ROUTE = 1.2, EMIT = 0.9, RETURN = 3.2; // an anomaly on the track, routed in, sent out, carried round
const HEAL = RIDE + ROUTE; // when it lands in the core, and the rose comes round canonical
const LIFE = HEAL + EMIT + RETURN;
const FLOW = 0.42; // the track's speed, radians a second, clockwise
const STREAM = 12; // packets circling at once
const SUB = 3; // samples a side when a cell is resampled from the turning rose
const SLOPE = 0.8; // how steeply each facet falls away from its ray's spine
const DEPTH = 2.4; // how far the diagonal star stands behind the cardinal one, in cells
const [[C_OFF, TIP, C_VALLEY], [D_OFF, D_TIP, D_VALLEY]] = STARS;

// the spin through one period: a surge as the fix lands, easing off into the next landing, never quite stopping
const SURGE = 1 - 8 * Math.exp(-7);
const surge = (f: number) => 0.22 * f + (0.78 * (1 - (1 + 7 * f) * Math.exp(-7 * f))) / SURGE;
/** How far an angle sits from the nearest quarter turn. */
const offQuarter = (a: number) => ((((a % Q) + Q * 1.5) % Q) - Q / 2);

/** status: called with the HUD's readout as each cycle begins. */
export function startAssembly(canvas: HTMLCanvasElement, opts: { status?: (text: string) => void } = {}) {
  const field = new Field(canvas, clamp(Math.round((Math.min(canvas.clientWidth, canvas.clientHeight) || 560) / 95), 4, 7));
  const { put } = field;

  // the pointer, as -1..1 across the canvas, eased: it leans the light
  let px = 0, tx = 0;
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    tx = clamp((e.clientX - r.left) / r.width) * 2 - 1;
  };
  addEventListener("pointermove", onMove, { passive: true });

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

  let shown = -2;
  const draw = (T: number) => {
    field.clear();
    px += (tx - px) * 0.05;
    const { cols, rows } = field, cx = Math.round(cols / 2), cy = Math.round(rows / 2);
    const Rm = Math.max(12, Math.min(cols, rows) / 2 - 8.5), Rs = Rm * 0.56, Rb = Rm + 5;
    const at = (r: number, a: number): [number, number] => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];

    // the fixes: which one is coming, and the seconds since (or, if negative, until) the nearest landed
    const k = (T - HEAL) / PERIOD, n = Math.floor(k), f = k - n, since = (f < 0.5 ? f : f - 1) * PERIOD;
    const flash = since < 0 ? Math.exp(-((since / 0.1) ** 2)) : Math.exp(-since / 0.4);
    const settle = Math.exp(-((since / 0.5) ** 2));
    if (n !== shown) ((shown = n), opts.status?.(`Lodestar · cycle ${String(n + 2).padStart(3, "0")}`));

    // ---------------------------------------------------------------- the rose
    // each period the cardinal star turns a quarter clockwise and the diagonal one a quarter back, so the two meet in
    // the canonical rose exactly as each fix lands; it tilts on a precessing axis, lying flat as they meet
    const turns = n + surge(f), spin = [turns * Q, -turns * Q];
    const tilt = (0.3 + 0.08 * Math.sin(T * 0.47)) * (1 - 0.9 * settle), axis = -T * 0.29;
    const c = Math.cos(tilt), s = Math.sin(tilt), kx = Math.cos(axis), ky = Math.sin(axis);
    const r00 = c + (1 - c) * kx * kx, r01 = (1 - c) * kx * ky, r11 = c + (1 - c) * ky * ky;
    const r02 = s * ky, r12 = -s * kx, r20 = -s * ky, r21 = s * kx;
    // the light: fixed, high on the upper left, leaning with the pointer; and the half-vector a facet glints along
    const la = -2.35 + px * 0.7, le = 0.62;
    const Lx = Math.cos(la) * Math.cos(le), Ly = Math.sin(la) * Math.cos(le), Lz = Math.sin(le), hn = Math.hypot(Lx, Ly, Lz + 1);
    const sl = Math.sin(SLOPE), cl = Math.cos(SLOPE), scale = TIP / Rs;
    for (let p = 0; p < 2; p++) {
      const th = spin[p], ct = Math.cos(th), st = Math.sin(th), m = plane[p];
      const a00 = r00 * ct + r01 * st, a01 = r01 * ct - r00 * st, a10 = r01 * ct + r11 * st, a11 = r11 * ct - r01 * st;
      const det = a00 * a11 - a01 * a10;
      m[0] = (a11 / det) * scale, m[1] = (-a01 / det) * scale, m[2] = (-a10 / det) * scale, m[3] = (a00 / det) * scale;
      m[4] = p ? -DEPTH * r02 : 0, m[5] = p ? -DEPTH * r12 : 0; // the diagonal star's plane, set back, shifts as it tilts
      const off = p ? D_OFF : C_OFF, base = p ? 0.76 : 0.94;
      for (let j = 0; j < 8; j++) { // facet j: ray j >> 1, on the side the mark lights if j is odd
        const na = off + (j >> 1) * Q + (j & 1 ? Q : -Q) + th, nx = Math.cos(na) * sl, ny = Math.sin(na) * sl;
        const Nx = r00 * nx + r01 * ny + r02 * cl, Ny = r01 * nx + r11 * ny + r12 * cl, Nz = r20 * nx + r21 * ny + c * cl;
        const d = Math.max(0, Nx * Lx + Ny * Ly + Nz * Lz), g = Math.max(0, (Nx * Lx + Ny * Ly + Nz * (Lz + 1)) / hn) ** 28;
        // as it lands canonical it takes the mark's own shading for a beat, every lit facet burning
        lit[p][j] = base * ((0.3 + 0.85 * d + 0.45 * g) * (1 - 0.8 * flash) + (j & 1 ? 1.2 : 0.42) * 0.8 * flash);
        gleam[p][j] = Math.max(g, (j & 1) * flash);
      }
    }

    // a green pulse running out through the rose from the core as a fix lands
    const wave = since >= 0 && since < 0.9 ? 1 - since / 0.9 : 0, waveR = Math.max(0, since) * Rs * 1.5;
    const R = Math.ceil(Rs) + 2;
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        const d = Math.hypot(dx, dy);
        if (d > R) continue;
        let sum = 0, hot = 0;
        for (let sy = 0; sy < SUB; sy++)
          for (let sx = 0; sx < SUB; sx++)
            for (let p = 0; p < 2; p++) { // the cardinal star first: it hides the diagonal one behind it
              const m = plane[p], X = dx + (sx + 0.5) / SUB - 0.5 - m[4], Y = dy + (sy + 0.5) / SUB - 0.5 - m[5];
              const u = m[0] * X + m[1] * Y, v = m[2] * X + m[3] * Y, r = Math.hypot(u, v), off = p ? D_OFF : C_OFF;
              if (r > (p ? D_TIP : TIP) || !inStar(u, v, off, p ? D_TIP : TIP, p ? D_VALLEY : C_VALLEY)) continue;
              const a = Math.atan2(v, u), ray = Math.round((a - off) / Q), j = (((ray % 4) + 4) % 4) * 2 + (Math.sin(a - off - ray * Q) > 0 ? 1 : 0);
              sum += lit[p][j] * (0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - r / TIP))); // thinning toward the tips
              hot = Math.max(hot, gleam[p][j]);
              break;
            }
        let b = sum / (SUB * SUB), tone = hot > 0.4 || b > 0.95 ? WHITE : INK;
        const w = wave * Math.exp(-(((d - waveR) / 1.1) ** 2)) + (since >= 0 && d < 1.6 ? Math.exp(-since / 0.18) : 0);
        if (w > 0.3) (tone = GOOD), (b = sum ? b + 0.25 * w : 0.3 * w);
        if (b) put(cx + dx, cy + dy, b, tone);
      }

    // the gimbal: the eight bearings the rose comes round to, lighting as its tips meet them
    for (let j = 0; j < 8; j++) {
      const a = -Q + (j * Q) / 2, al = Math.exp(-((offQuarter(spin[j % 2]) / 0.07) ** 2));
      field.line(...at(Rs * 1.1, a), ...at(Rs * (j % 2 ? 1.17 : 1.24), a), 0.16 + 0.6 * al, al > 0.5 ? WHITE : INK);
    }
    const rete = -T * 0.06;
    field.arc(cx, cy, Rs * 1.32, 0.12, INK, rete, rete + TAU, 0.6);

    // ---------------------------------------------------------------- the track
    const ring = since >= 0 && since < 1.2 ? since / 1.2 : -1, ringR = Rs * 1.05 + (Rb - Rs * 1.05) * ring;
    const hit = ring >= 0 ? Math.exp(-(((ringR - Rm) / 1.6) ** 2)) * (1 - ring) : 0;
    for (let a = 0; a < TAU; a += 1 / Rm) // the band, dashes flowing round
      put(...at(Rm, a), 0.1 + 0.16 * (0.5 + 0.5 * Math.cos(36 * (a - FLOW * 0.7 * T))) ** 4 + 0.45 * hit);
    for (let j = 0; j < STREAM; j++) { // the packets running on it
      const a = (j * TAU) / STREAM + hash(j) * 0.4 + FLOW * T;
      for (let m = 0; m < 6; m++) dot(...at(Rm, a - (m * 0.9) / Rm), 0.85 * (1 - m / 6), m ? INK : WHITE);
    }

    // the anomalies: each rides the track in coral, is caught, routed in along a tangent to the core, and the fix sent
    // back out along one of the rose's bearings to merge onto the track and run on round, fading into the stream
    const wIn = (2 * FLOW * ROUTE) / Math.PI, wOut = (2 * FLOW * EMIT) / Math.PI, span = Rm * 1.15;
    for (let i = Math.floor((T - LIFE) / PERIOD) + 1; i <= Math.floor(T / PERIOD); i++) {
      const s = T - i * PERIOD, a0 = hash(i, 7) * TAU, ac = a0 + FLOW * RIDE;
      const ae0 = Math.round((ac + wIn + 2.2) / (Q / 2)) * (Q / 2), ae = ae0 + wOut;
      const inward = (u: number) => at(Rm * (1 - ease(u)), ac + wIn * Math.sin((u * Math.PI) / 2));
      const outward = (u: number) => at(Rm * ease(u), ae0 + wOut * (1 - Math.cos((u * Math.PI) / 2)));
      const path = (fn: (u: number) => [number, number], u: number, b: number, head: number, tail: number) => {
        for (let m = 0; m < 6; m++) if (u - (m * 0.9) / span > 0) dot(...fn(u - (m * 0.9) / span), b * (1 - m / 6), m ? tail : head);
      };
      const guide = (fn: (u: number) => [number, number], a: number, tone: number) => {
        if (a < 0.02) return;
        for (let q = 0; q < 24; q++) field.line(...fn(q / 24), ...fn((q + 1) / 24), a, tone, 0.7);
      };

      if (s < RIDE) { // riding the track, flaring
        const a = a0 + FLOW * s, fade = ease(s / 0.4), jit = Math.floor(T * 14);
        for (let m = 0; m < 6; m++) dot(...at(Rm, a - (m * 0.9) / Rm), 1.05 * fade * (1 - m / 7), CORAL);
        for (const e of [-1, 1]) put(...at(Rm + e * (1.2 + hash(i, jit, e) * 1.6), a), 0.75 * fade, CORAL);
      }
      const cap = ease((s - RIDE + 0.5) / 0.3) * (1 - ease((s - RIDE - 0.3) / 0.3));
      if (cap > 0.01) { // caught: a bracket closing round it
        const w = (3.2 / Rm) * (1.8 - 0.8 * cap);
        for (const e of [-3, 3]) field.arc(cx, cy, Rm + e, 0.7 * cap, CORAL, ac - w, ac + w);
        for (const e of [-w, w]) field.line(...at(Rm - 3, ac + e), ...at(Rm + 3, ac + e), 0.7 * cap, CORAL);
      }
      guide(inward, 0.32 * ease((s - RIDE + 0.4) / 0.3) * (1 - ease((s - HEAL + 0.1) / 0.5)), CORAL);
      if (s >= RIDE && s < HEAL) path(inward, (s - RIDE) / ROUTE, 1.15, CORAL, CORAL);
      guide(outward, 0.32 * ease((s - HEAL) / 0.2) * (1 - ease((s - HEAL - EMIT) / 0.6)), GOOD);
      if (s >= HEAL && s < HEAL + EMIT) path(outward, (s - HEAL) / EMIT, 1.1, WHITE, GOOD);
      if (s >= HEAL + EMIT) { // back on the track, green, then white, then one of the stream
        const v = s - HEAL - EMIT, a = ae + FLOW * v, fade = 1 - ease((v - RETURN * 0.55) / (RETURN * 0.45));
        for (let m = 0; m < 6; m++) dot(...at(Rm, a - (m * 0.9) / Rm), fade * (1 - m / 7), v < RETURN * 0.5 ? GOOD : m ? INK : WHITE);
      }
    }

    // ---------------------------------------------------------------- the engraving
    // the track's rails, chevrons drifting round between them and the rose, and a ticked bezel turning with the flow
    field.arc(cx, cy, Rm - 1.8, 0.26 + 0.3 * hit);
    field.arc(cx, cy, Rm + 1.8, 0.26 + 0.3 * hit);
    const Rc = Rm - 4, cw = 0.8 / Rc;
    for (let j = 0; j < 16; j++) {
      const a = (j * TAU) / 16 + FLOW * 0.6 * T, tip = at(Rc, a + cw);
      field.line(...at(Rc - 0.8, a - cw), ...tip, 0.28);
      field.line(...tip, ...at(Rc + 0.8, a - cw), 0.28);
    }
    field.arc(cx, cy, Rb, 0.14);
    for (let d = 0; d < 120; d++) {
      const a = (d * TAU) / 120 + FLOW * 0.12 * T, len = d % 15 === 0 ? 2.2 : d % 5 === 0 ? 1.3 : 0.6;
      field.line(...at(Rb, a), ...at(Rb - len, a), d % 15 === 0 ? 0.45 : 0.2);
    }
    field.line(...at(Rb + 0.6, la), ...at(Rb + 2.8, la), 0.75, WHITE); // where the light falls from
    if (ring >= 0) field.arc(cx, cy, ringR, 0.55 * (1 - ring), WHITE); // the ring a fix sends out

    field.render();
  };

  // under reduced motion: the moment before a fix lands, the rose all but canonical and the anomaly almost home
  const stop = animate(canvas, { size: () => field.size(), draw, still: HEAL + 2.96 * PERIOD });
  return () => {
    stop();
    removeEventListener("pointermove", onMove);
  };
}
