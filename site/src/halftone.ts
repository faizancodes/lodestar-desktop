import { drawMarks } from "../../web/src/art/glyphs";
import { compassStar, roseCell } from "../../web/src/art/mark";

// The landing page's instrument: every scene is a field of square cells on a fixed grid, each square sized and lit by
// how bright its cell is, so a scene reads like the mark itself: large cells where it's lit, small ones in shadow.
// Over the cells go a few hairlines (rings, ticks, brackets, readouts), engraved like an avionics dial.

export const TAU = Math.PI * 2;
/** The tones a cell can take: the cool silver ink, white for what's lit, coral for a failure, green for a pass, amber
 * for a cost. */
export const INK = 0, WHITE = 1, CORAL = 2, GOOD = 3, AMBER = 4;

export const hash = (...v: number[]) => { let h = 0; for (const x of v) h = Math.sin(h * 1.7 + x * 12.9898 + 78.233) * 43758.5453; return h - Math.floor(h); };
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const ease = (x: number) => { x = clamp(x); return x * x * (3 - 2 * x); };
/** The signed angle from a to b, in -π..π. */
export const turn = (a: number, b: number) => ((((b - a) % TAU) + TAU * 1.5) % TAU) - Math.PI;

/** Writes brightness b (0..1) at cell (x, y) in a tone, keeping the brighter of what's there. */
export type Put = (x: number, y: number, b: number, tone?: number) => void;

type Label = { a: number; tone?: number; align?: CanvasTextAlign; px?: number; sans?: boolean };

/** Hairlines over the cells, in cell coordinates: a is opacity, dash a dash length in cells (0 for solid). */
export interface Ink {
  line(x0: number, y0: number, x1: number, y1: number, a: number, tone?: number, dash?: number): void;
  arc(x: number, y: number, r: number, a: number, tone?: number, from?: number, to?: number, dash?: number): void;
  text(x: number, y: number, s: string, o: Label): void;
}

/** One frame of a scroll-sequence scene: u is how far through its story the reader has scrolled, t the clock. */
export type Frame = { put: Put; g: Ink; cols: number; rows: number; t: number; u: number; pointer: { x: number; y: number } | null };

type Op =
  | { k: "line"; v: [number, number, number, number]; a: number; tone: number; dash: number }
  | { k: "arc"; v: [number, number, number, number, number]; a: number; tone: number; dash: number }
  | { k: "text"; x: number; y: number; s: string; o: Label };

/** A canvas as a grid of cells. Scenes put into it each frame; render() draws the frame and clears the hairlines. With
 * marks, it draws the Mac page's ASCII marks instead (glyphs.ts), for the scenes written in those. */
export class Field implements Ink {
  cols = 0;
  rows = 0;
  /** multiplies everything drawn, so two scenes can cross-fade */
  weight = 1;
  lum = new Float32Array(0);
  tone = new Uint8Array(0);
  readonly canvas: HTMLCanvasElement;
  readonly cell: number;
  private marks: boolean;
  private ctx: CanvasRenderingContext2D | null = null;
  private dpr = 1;
  private ops: Op[] = [];
  private palette = ["#c3cff5", "#f5f7ff", "#ff6b57", "#3ddc84", "#f0b45a"];
  private mono = "ui-monospace, monospace";
  private sans = "system-ui, sans-serif";

  constructor(canvas: HTMLCanvasElement, cell: number, marks = false) {
    this.canvas = canvas;
    this.cell = cell;
    this.marks = marks;
  }

  /** Fits the grid to the canvas's box; true when it changed (and the scene should redraw). */
  size() {
    const { canvas } = this, w = canvas.clientWidth, h = canvas.clientHeight, dpr = devicePixelRatio || 1;
    if (!w || !h) return false;
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (this.ctx && canvas.width === W && canvas.height === H) return false;
    canvas.width = W;
    canvas.height = H;
    this.ctx = canvas.getContext("2d")!;
    this.dpr = dpr;
    this.cols = Math.ceil(w / this.cell);
    this.rows = Math.ceil(h / this.cell);
    this.lum = new Float32Array(this.cols * this.rows);
    this.tone = new Uint8Array(this.cols * this.rows);
    const cs = getComputedStyle(canvas), v = (name: string, or: string) => cs.getPropertyValue(name).trim() || or;
    this.palette = [cs.color, "#f5f7ff", v("--coral", "#ff6b57"), v("--good", "#3ddc84"), v("--g-pos", "#f0b45a")];
    this.mono = v("--mono", this.mono);
    this.sans = getComputedStyle(document.body).fontFamily || this.sans;
    return true;
  }

  get ready() { return !!this.ctx; }

  clear() {
    this.lum.fill(0);
    this.ops.length = 0;
  }

  put: Put = (x, y, b, tone = INK) => {
    b *= this.weight;
    if (b <= 0.03) return;
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return;
    const i = y * this.cols + x;
    if (b > this.lum[i]) (this.lum[i] = b), (this.tone[i] = tone);
  };

  line(x0: number, y0: number, x1: number, y1: number, a: number, tone = INK, dash = 0) {
    if ((a *= this.weight) > 0.01) this.ops.push({ k: "line", v: [x0, y0, x1, y1], a, tone, dash });
  }

  arc(x: number, y: number, r: number, a: number, tone = INK, from = 0, to = TAU, dash = 0) {
    if ((a *= this.weight) > 0.01 && r > 0) this.ops.push({ k: "arc", v: [x, y, r, from, to], a, tone, dash });
  }

  text(x: number, y: number, s: string, o: Label) {
    if (o.a * this.weight > 0.01) this.ops.push({ k: "text", x, y, s, o: { ...o, a: o.a * this.weight } });
  }

  render() {
    const { ctx, cols, rows, lum, tone, dpr, palette } = this;
    if (!ctx) return;
    if (this.marks) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = palette[0];
      drawMarks(ctx, lum, cols, rows, this.cell);
      this.ops.length = 0;
      return;
    }

    const cd = this.cell * dpr, gap = Math.max(1, Math.round(dpr * 0.9)), max = Math.max(1, Math.round(cd) - gap);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // the cells, one tone at a time: a square per cell, its side (and a little of its opacity) set by its brightness,
    // snapped to whole device pixels so every square stays crisp
    let used = 0;
    for (let i = 0; i < lum.length; i++) if (lum[i] > 0.03) used |= 1 << tone[i];
    for (let k = 0; k < palette.length; k++) {
      if (!(used & (1 << k))) continue;
      ctx.fillStyle = palette[k];
      let alpha = -1;
      for (let y = 0, i = 0; y < rows; y++)
        for (let x = 0; x < cols; x++, i++) {
          const b = lum[i];
          if (b <= 0.03 || tone[i] !== k) continue;
          const v = b > 1 ? 1 : b, a = v < 0.2 ? 0.55 : v < 0.45 ? 0.72 : v < 0.7 ? 0.88 : 1;
          if (a !== alpha) ctx.globalAlpha = alpha = a;
          const s = Math.min(max, Math.max(1, Math.round(cd * (0.14 + 0.8 * v))));
          ctx.fillRect(Math.round((x + 0.5) * cd - s / 2), Math.round((y + 0.5) * cd - s / 2), s, s);
        }
    }

    // the hairlines, a device pixel or so wide
    ctx.lineWidth = Math.max(1, Math.round(dpr * 0.8));
    const at = (v: number) => (v + 0.5) * cd;
    for (const op of this.ops) {
      if (op.k === "text") {
        const { a, tone: tn = INK, align = "left", px = 10, sans = false } = op.o;
        ctx.globalAlpha = Math.min(1, a);
        ctx.fillStyle = palette[tn];
        ctx.font = `500 ${px * dpr}px ${sans ? this.sans : this.mono}`;
        ctx.textAlign = align;
        ctx.textBaseline = "middle";
        ctx.fillText(op.s, at(op.x), at(op.y));
        continue;
      }
      ctx.globalAlpha = Math.min(1, op.a);
      ctx.strokeStyle = palette[op.tone];
      ctx.setLineDash(op.dash ? [op.dash * cd * 0.55, op.dash * cd * 0.45] : []);
      ctx.beginPath();
      if (op.k === "line") ctx.moveTo(at(op.v[0]), at(op.v[1])), ctx.lineTo(at(op.v[2]), at(op.v[3]));
      else ctx.arc(at(op.v[0]), at(op.v[1]), op.v[2] * cd, op.v[3], op.v[4]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    this.ops.length = 0;
  }
}

// ---------------------------------------------------------------- the rose on the grid
/** The mark sampled on a scene's grid at radius R cells: each cell's offset, brightness, facet (0 a cardinal ray's lit
 * facet, 1 its shadow, 2 a diagonal's lit facet, 3 its shadow), the way its facet faces, its angle and radius (0..1). */
export type Stamp = { n: number; dx: Int16Array; dy: Int16Array; b: Float32Array; facet: Uint8Array; normal: Float32Array; ang: Float32Array; rad: Float32Array };
const stamps = new Map<number, Stamp>();
const FACETS: Record<number, number> = { 1: 0, 0.5: 1, 0.7: 2, 0.36: 3 };
const Q = Math.PI / 2;

/** Which facet of the mark (x, y) lies on, in the mark's -15..15, and the way that facet faces: a lit facet turns
 * a quarter-turn ahead of its ray's spine, a shadowed one a quarter-turn behind. Null outside the rose. */
export function facet(x: number, y: number): [facet: number, normal: number] | null {
  const f = FACETS[compassStar(x, y)];
  if (f === undefined) return null;
  const a = Math.atan2(y, x), spine = f < 2 ? Math.round(a / Q) * Q : Math.round((a - Q / 2) / Q) * Q + Q / 2;
  return [f, spine + (f % 2 ? -Q : Q)];
}

export function roseStamp(R: number): Stamp {
  const key = Math.max(2, Math.round(R * 2) / 2), hit = stamps.get(key);
  if (hit) return hit;
  const N = Math.ceil(key), k = 15.5 / key, list: number[][] = [];
  for (let dy = -N; dy <= N; dy++)
    for (let dx = -N; dx <= N; dx++) {
      const x = dx * k, y = dy * k, c = roseCell(x, y), f = facet(x, y);
      if (!c || !f) continue;
      list.push([dx, dy, Math.min(1, c[0] * c[1] * 1.25), f[0], f[1], Math.atan2(y, x), Math.hypot(x, y) / 15.5]);
    }
  const s: Stamp = {
    n: list.length,
    dx: Int16Array.from(list, (c) => c[0]), dy: Int16Array.from(list, (c) => c[1]), b: Float32Array.from(list, (c) => c[2]),
    facet: Uint8Array.from(list, (c) => c[3]), normal: Float32Array.from(list, (c) => c[4]), ang: Float32Array.from(list, (c) => c[5]), rad: Float32Array.from(list, (c) => c[6]),
  };
  stamps.set(key, s);
  return s;
}

/** The rose at (x, y), R cells to its tips. light: the angle a light falls from, raising the facets that face it;
 * focus/flare: a burst of light along one bearing (a fix folding in); lit facets at full strength burn white. */
export function rose(put: Put, x: number, y: number, R: number, o: { gain?: number; light?: number; focus?: number; flare?: number; tone?: number } = {}) {
  const { gain = 1, light, focus = 0, flare = 0, tone } = o, s = roseStamp(R);
  x = Math.round(x);
  y = Math.round(y);
  for (let i = 0; i < s.n; i++) {
    const lit = s.facet[i] % 2 === 0;
    let b = s.b[i] * gain;
    if (light !== undefined) b *= 0.72 + 0.5 * Math.max(0, Math.cos(s.normal[i] - light)) ** 3;
    if (flare) b += flare * Math.exp(-((turn(s.ang[i], focus) / 0.42) ** 2)) * (lit ? 0.7 : 0.35) * (1 - 0.4 * s.rad[i]);
    put(x + s.dx[i], y + s.dy[i], b, tone ?? (lit && b > 0.72 ? WHITE : INK));
  }
}

// ---------------------------------------------------------------- the clock
/** Runs draw(t, dt) every frame while `watch` is on screen and the tab is visible. t is the scene's own clock, which
 * only moves while it plays, so a reader arriving finds it where it left off. Under reduced motion it draws one still
 * frame at t = still. size() fits the canvas, and is called again whenever its box changes. */
export function animate(canvas: HTMLElement, o: { size: () => boolean; draw: (t: number, dt: number) => void; still?: number; watch?: Element }): () => void {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches, still = o.still ?? 4;
  let raf = 0, last = 0, t = reduced ? still : 0, seen = false, alive = true;
  const tick = (now: number) => {
    raf = 0;
    if (!alive || !seen || document.hidden) return void (last = 0);
    raf = requestAnimationFrame(tick);
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    t += dt;
    o.draw(t, dt);
  };
  const run = () => {
    if (!alive) return;
    if (reduced) o.draw(still, 0);
    else if (!raf) raf = requestAnimationFrame(tick);
  };

  if (o.size()) o.draw(t, 0);
  const io = new IntersectionObserver(([e]) => ((seen = e.isIntersecting), seen && run()));
  io.observe(o.watch ?? canvas);
  const onVis = () => !document.hidden && seen && run();
  document.addEventListener("visibilitychange", onVis);
  // refit whenever the box changes, not just on a window resize: on a phone it settles after the first frame
  const ro = new ResizeObserver(() => alive && o.size() && o.draw(t, 0));
  ro.observe(canvas);

  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    raf = 0;
    io.disconnect();
    ro.disconnect();
    document.removeEventListener("visibilitychange", onVis);
  };
}
