import { CELL, inStar, markGrid, markWeight, SPAN, STARS, taper } from "./mark";

// The brand mark, spun on hover like the gyroscope at the heart of assemble.ts, at icon size. The cardinal star turns
// clockwise and the diagonal one, set a little behind it, turns back the other way, each resampled every frame onto the
// mark's own fixed halftone grid so its cells stay square and crisp. As it gathers speed the rose leans on a precessing
// axis and its facets catch a fixed light, swelling as they turn to face it and glinting white as they pass. Let go, it
// slows into the nearest quarter turn ahead, where both stars stand canonical again, and hands back to the static SVG.
// Nothing runs at rest: the canvas exists only mid-spin, and reduced motion never starts one.
// Ported to platform/src/components/ui/LodestarMark.tsx: keep the two in step.
const Q = Math.PI / 2;
const [[C_OFF, C_TIP, C_VALLEY], [D_OFF, D_TIP, D_VALLEY]] = STARS;
const TOP = 5.4; // full speed, radians a second: a little under a turn
const DRIVE = 3.2; // how quickly hovering builds the spin, 1/s; in two stages, so it starts without a jolt
const LAND = 5.5; // the landing's critically damped spring, 1/s: it eases into the quarter turn and never swings back
const SUB = 3; // samples a side per cell while it turns; odd, so the middle one is the cell's centre, where the SVG samples
const SLOPE = 0.6; // how steeply each facet falls away from its ray's spine
const TILT = 0.28, PRECESS = 2.4; // the lean at full speed, and how fast its axis wheels round, radians a second
const DEPTH = 1.8; // how far the diagonal star stands behind the cardinal one, in the rose's units
// the light: fixed, high on the upper left; and the half-vector a facet glints along
const LX = Math.cos(-2.35) * Math.cos(0.62), LY = Math.sin(-2.35) * Math.cos(0.62), LZ = Math.sin(0.62), HN = Math.hypot(LX, LY, LZ + 1);
// each star's facets as the static mark shades them, shadowed then lit: their brightness, which picks their cell
const SHADE = [[0.5, 1], [0.36, 0.7]];
const GLINT = "#fff";

/** Draws the rose px wide on an n×n grid, its cardinal star turned `spin` clockwise and its diagonal one as far back;
 * `motion` (0..1, how fast it's going) sets its lean, lighting and sampling. At rest, with `spin` a whole number of
 * quarter turns and `motion` 0, it draws the very cells markSVG does. */
function roseRenderer(px: number, n: number) {
  const S = px / n, k = SPAN / n, weight = markWeight(px), reach = (C_TIP + k) ** 2;
  // per star, each frame: the map from the screen back onto its plane (and where its centre sits), and its 8 facets'
  // cells: side, opacity and glint
  const plane = [new Float64Array(6), new Float64Array(6)];
  const side = [new Float32Array(8), new Float32Array(8)], alpha = [new Float32Array(8), new Float32Array(8)], glint = [new Float32Array(8), new Float32Array(8)];
  const glints: number[] = [];

  return (ctx: CanvasRenderingContext2D, color: string, spin: number, t: number, motion: number) => {
    const tilt = TILT * motion, axis = -t * PRECESS, mix = Math.min(1, motion * 3);
    const c = Math.cos(tilt), s = Math.sin(tilt), kx = Math.cos(axis), ky = Math.sin(axis);
    const r00 = c + (1 - c) * kx * kx, r01 = (1 - c) * kx * ky, r11 = c + (1 - c) * ky * ky;
    const r02 = s * ky, r12 = -s * kx, r20 = -s * ky, r21 = s * kx;
    const sl = Math.sin(SLOPE), cl = Math.cos(SLOPE);

    for (let p = 0; p < 2; p++) {
      const th = p ? -spin : spin, ct = Math.cos(th), st = Math.sin(th), m = plane[p];
      const a00 = r00 * ct + r01 * st, a01 = r01 * ct - r00 * st, a10 = r01 * ct + r11 * st, a11 = r11 * ct - r01 * st;
      const det = a00 * a11 - a01 * a10;
      m[0] = a11 / det, m[1] = -a01 / det, m[2] = -a10 / det, m[3] = a00 / det;
      m[4] = p ? -DEPTH * r02 : 0, m[5] = p ? -DEPTH * r12 : 0; // the diagonal star's plane, set back, shifts as it leans
      const off = p ? D_OFF : C_OFF;
      for (let j = 0; j < 8; j++) { // facet j: ray j >> 1, on the side the mark lights if j is odd
        const na = off + (j >> 1) * Q + (j & 1 ? Q : -Q) + th, nx = Math.cos(na) * sl, ny = Math.sin(na) * sl;
        const Nx = r00 * nx + r01 * ny + r02 * cl, Ny = r01 * nx + r11 * ny + r12 * cl, Nz = r20 * nx + r21 * ny + c * cl;
        const d = Math.max(0, Nx * LX + Ny * LY + Nz * LZ), g = motion * Math.max(0, (Nx * LX + Ny * LY + Nz * (LZ + 1)) / HN) ** 20;
        const light = 1 + (0.38 * motion * (d - 0.48)) / 0.46, [w, o] = CELL[SHADE[p][j & 1]];
        side[p][j] = w * light * (1 + 0.3 * g);
        alpha[p][j] = Math.min(1, o * light + 0.45 * g);
        glint[p][j] = g;
      }
    }

    ctx.clearRect(0, 0, px, px);
    ctx.fillStyle = color;
    glints.length = 0;
    const N = mix ? SUB : 1;
    for (let gy = 0; gy < n; gy++)
      for (let gx = 0; gx < n; gx++) {
        const x = (gx + 0.5) * k - SPAN / 2, y = (gy + 0.5) * k - SPAN / 2;
        if (x * x + y * y > reach) continue;
        let sum = 0, hits = 0, op = 0, hot = 0, mid = 0, midOp = -1;
        for (let sy = 0; sy < N; sy++)
          for (let sx = 0; sx < N; sx++) {
            const X = x + ((sx + 0.5) / N - 0.5) * k, Y = y + ((sy + 0.5) / N - 0.5) * k;
            for (let p = 0; p < 2; p++) { // the cardinal star first: it hides the diagonal one behind it
              const m = plane[p], u = m[0] * (X - m[4]) + m[1] * (Y - m[5]), v = m[2] * (X - m[4]) + m[3] * (Y - m[5]);
              const off = p ? D_OFF : C_OFF, tip = p ? D_TIP : C_TIP, r = Math.hypot(u, v);
              if (r > tip || !inStar(u, v, off, tip, p ? D_VALLEY : C_VALLEY)) continue;
              const a = Math.atan2(v, u), ray = Math.round((a - off) / Q);
              const f = (((ray % 4) + 4) % 4) * 2 + (Math.sin(a - off - ray * Q) > -1e-9 ? 1 : 0);
              const cell = Math.min(1, side[p][f] * weight * taper(r));
              sum += cell, hits++, op += alpha[p][f], hot += glint[p][f];
              if (sx * 2 + 1 === N && sy * 2 + 1 === N) (mid = cell), (midOp = alpha[p][f]);
              break;
            }
          }
        if (!hits) continue;
        // moving, a cell takes the star's coverage of it, so edges glide across the grid rather than crawl; at rest,
        // its centre alone, as the SVG has it
        const w = S * (mid + (sum / (N * N) - mid) * mix), o = midOp < 0 ? op / hits : midOp + (op / hits - midOp) * mix;
        if (w < 0.02) continue;
        const left = (gx + 0.5) * S - w / 2, top = (gy + 0.5) * S - w / 2;
        ctx.globalAlpha = o;
        ctx.fillRect(left, top, w, w);
        if (hot > 0.05 * hits) glints.push(left, top, w, Math.min(1, (0.9 * hot) / hits));
      }

    ctx.fillStyle = GLINT;
    for (let i = 0; i < glints.length; i += 4) {
      ctx.globalAlpha = glints[i + 3];
      ctx.fillRect(glints[i], glints[i + 1], glints[i + 2], glints[i + 2]);
    }
    ctx.globalAlpha = 1;
  };
}

/** Spins the mark in `slot` (its static SVG, px wide) while `trigger` is hovered or keyboard-focused, on a canvas laid
 * over the SVG only while it turns. Returns a function that stops it and lets go of `trigger`. */
export function spinOnHover(slot: HTMLElement, px: number, { trigger = slot, grid = markGrid(px) }: { trigger?: HTMLElement; grid?: number } = {}) {
  const draw = roseRenderer(px, grid);
  let canvas: HTMLCanvasElement | null = null, ctx: CanvasRenderingContext2D | null = null, color = "";
  let raf = 0, hot = false, last = 0, t = 0, spin = 0, speed = 0, drive = 0;
  // the landing: the quarter turn it's slowing into, and where it stood (x0 short of it, at v0) when let go at `at`
  let land: { target: number; x0: number; v0: number; at: number } | null = null;

  const rest = () => {
    cancelAnimationFrame(raf);
    raf = 0, land = null, spin = speed = drive = 0; // a whole number of quarter turns on is the same rose
    canvas?.remove();
    canvas = ctx = null;
    slot.classList.remove("mark-spinning");
  };

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now, t += dt;
    if (hot) {
      const e = 1 - Math.exp(-dt * DRIVE);
      drive += (1 - drive) * e;
      speed += (TOP * drive - speed) * e;
      spin += speed * dt;
    } else if (land) {
      const s = t - land.at, decay = Math.exp(-LAND * s), C = land.v0 + LAND * land.x0;
      spin = land.target + (land.x0 + C * s) * decay;
      speed = (land.v0 - LAND * C * s) * decay;
      if (land.target - spin < 1e-3 && speed < 0.01) return rest();
    }
    draw(ctx!, color, spin, t, Math.min(1, speed / TOP));
    raf = requestAnimationFrame(frame);
  };

  const enter = () => {
    if (hot || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    hot = true, land = null, drive = speed / TOP; // caught mid-landing, it picks up from the speed it had
    if (raf) return;

    const style = getComputedStyle(slot), dpr = devicePixelRatio || 1;
    if (style.position === "static") slot.style.position = "relative";
    color = style.color;
    canvas = document.createElement("canvas");
    canvas.className = "mark-spin";
    canvas.setAttribute("aria-hidden", "true");
    canvas.width = canvas.height = Math.round(px * dpr);
    canvas.style.width = canvas.style.height = `${px}px`;
    ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(ctx, color, 0, t, 0); // its first frame is the mark at rest, so the hand-over from the SVG can't be seen
    slot.append(canvas);
    slot.classList.add("mark-spinning");
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  const leave = () => {
    if (!hot) return;
    hot = false;
    // the nearest quarter turn it can reach without swinging back: far enough ahead for the spring to slow into
    const target = Q * Math.ceil((spin + speed / LAND) / Q);
    land = { target, x0: spin - target, v0: speed, at: t };
  };

  const onEnter = (e: PointerEvent) => e.pointerType !== "touch" && enter();
  const onFocus = () => trigger.matches(":focus-visible") && enter();
  trigger.addEventListener("pointerenter", onEnter);
  trigger.addEventListener("pointerleave", leave);
  trigger.addEventListener("focus", onFocus);
  trigger.addEventListener("blur", leave);

  return () => {
    rest();
    trigger.removeEventListener("pointerenter", onEnter);
    trigger.removeEventListener("pointerleave", leave);
    trigger.removeEventListener("focus", onFocus);
    trigger.removeEventListener("blur", leave);
  };
}
