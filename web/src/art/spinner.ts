import { CELL, compassStar, markGrid, markWeight, SPAN, taper } from "./mark";

// Lodestar's loading mark: the compass rose itself, standing still in halftone on the mark's own grid, read by a beam
// of light that sweeps round it clockwise. The beam lingers on each cardinal ray and hurries through the diagonals, so
// the rose lights point by point like a needle settling on a bearing: N, NE, E, SE and on round. A ray catches the
// beam on both its facets, swelling into a solid bright spike from the centre outward (the beam's front curls like a
// spiral arm), then fades in its wake; the core pulses each time the beam lands on a cardinal point. Between passes
// the rose stays dimly lit, so it always reads as the mark. With reduced motion it is the mark at rest, cell for cell
// as markSVG draws it. The Mac app (web/src/steer/Live.tsx) and the platform's <Spinner> (LodestarMark.tsx) both
// draw through here.
const TURN = 1.8; // seconds a revolution
const DWELL = 0.6; // how long the beam lingers on each cardinal point: 0 sweeps evenly, 1 stops dead
const TRAIL = 1.15; // radians the beam's wake takes to fade to a third
const LEAD = 0.14; // radians the beam's soft front edge reaches ahead of it
const CURL = 0.5; // radians a tip lags its ray's centre, curving the beam's front
const REST = 0.26, REST_SIDE = 0.72; // between passes: the share of its opacity and side a cell keeps
const CORE = 0.2; // the radius of the core that pulses on each cardinal landing, as a share of the rose's
const TAU = Math.PI * 2;

/** The beam's bearing at time t (seconds), clockwise from north: it eases through each quarter turn, slowing onto a
 * cardinal point and speeding through the diagonal; and how near it is to landing on one, 1 right on it. */
function spinnerBeam(t: number) {
  const q = (t / TURN) * 4;
  return { angle: -Math.PI / 2 + (Math.PI / 2) * (q - (DWELL * Math.sin(TAU * q)) / TAU), landed: 0.5 + 0.5 * Math.cos(TAU * q) };
}

/** A renderer for the spinner `px` CSS pixels square, centred in a `width` × `height` box, at `dpr`: `draw(ctx, color,
 * t)` paints the frame at time t (seconds), or the mark at rest when t is null. Its grid and cell weight follow the
 * mark's (markGrid, markWeight), so at rest it is the logo at that size. */
function spinnerRenderer(px: number, dpr: number, width = px, height = px) {
  const n = markGrid(px), k = SPAN / n, S = px / n, weight = markWeight(px), ox = (width - px) / 2, oy = (height - px) / 2;
  // the rose's cells, worked out once: where each sits, its side and opacity at rest and in the beam, its bearing (curled
  // by its radius) and its radius as a share of the rose's
  const cells: { x: number; y: number; side: number; alpha: number; hot: number; hotAlpha: number; bearing: number; r: number }[] = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * k - SPAN / 2, y = (j + 0.5) * k - SPAN / 2, b = compassStar(x, y);
      if (!b) continue;
      const cardinal = b === 1 || b === 0.5, thin = taper(Math.hypot(x, y)), r = Math.hypot(x, y) / (SPAN / 2);
      const [side, alpha] = CELL[b], lit = CELL[cardinal ? 1 : 0.7][0]; // in the beam, both facets light like the lit one
      cells.push({
        x: ox + (i + 0.5) * S, y: oy + (j + 0.5) * S, side: Math.min(1, side * weight * thin), alpha, // as roseCell has it
        hot: Math.min(1, lit * weight * thin * 1.15), hotAlpha: cardinal ? 1 : 0.88, bearing: Math.atan2(y, x) + CURL * r, r,
      });
    }

  const square = (ctx: CanvasRenderingContext2D, x: number, y: number, side: number, alpha: number) => {
    const w = S * side;
    if (w < 0.02) return;
    ctx.globalAlpha = alpha;
    ctx.fillRect(x - w / 2, y - w / 2, w, w);
  };

  return (ctx: CanvasRenderingContext2D, color: string, t: number | null) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = color;

    if (t === null) for (const c of cells) square(ctx, c.x, c.y, c.side, c.alpha);
    else {
      const { angle, landed } = spinnerBeam(t), pulse = landed ** 3;
      for (const c of cells) {
        const behind = (((angle - c.bearing) % TAU) + TAU) % TAU; // 0 at the beam's head, growing round its wake
        let lit = Math.max(Math.exp(-behind / TRAIL), Math.exp(-(TAU - behind) / LEAD));
        if (c.r < CORE) lit = Math.max(lit, pulse * (1 - c.r / CORE));
        const rest = c.side * REST_SIDE;
        square(ctx, c.x, c.y, rest + (c.hot - rest) * lit, c.alpha * REST + (c.hotAlpha - c.alpha * REST) * lit);
      }
    }
    ctx.globalAlpha = 1;
  };
}

/** Lodestar's spinner on `canvas`, sized to its box at the screen's density and inked in its CSS colour. Runs while
 * `live()` says so and the canvas is on screen; call the returned function to start it again after it stops. */
export function startSpinner(canvas: HTMLCanvasElement, live: () => boolean = () => true) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches, t0 = performance.now();
  let raf = 0, fitted = "", draw: ReturnType<typeof spinnerRenderer> | null = null, ctx: CanvasRenderingContext2D | null = null;

  const frame = (t: number | null) => {
    const w = canvas.clientWidth || 36, h = canvas.clientHeight || w, dpr = devicePixelRatio || 1;
    if (`${w}:${h}:${dpr}` !== fitted) { // the first frame, or its box or the screen changed: fit the canvas again
      fitted = `${w}:${h}:${dpr}`;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx = canvas.getContext("2d")!;
      draw = spinnerRenderer(Math.min(w, h), dpr, w, h);
    }
    draw!(ctx!, getComputedStyle(canvas).color, t);
  };

  const tick = (now: number) => {
    raf = 0;
    if (!canvas.isConnected || !canvas.offsetParent || !live()) return;
    raf = requestAnimationFrame(tick);
    frame((now - t0) / 1000);
  };

  const run = () => (still ? frame(null) : raf || (raf = requestAnimationFrame(tick)));
  run();
  return run;
}
