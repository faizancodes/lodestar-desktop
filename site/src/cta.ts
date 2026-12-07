import { clamp, ease } from "./halftone";

// The primary call to action shifts from white to neutral graphite on hover (style.css), and while hovered or focused
// a continuous DPI-snapped halftone square-cell wave glides across its surface—matching the exact halftone visual
// system of the hero, scroll sequence, and footer—with a smooth concentric ripple following the pointer.
const CELL = 4;
const FADE_IN = 260;  // ms
const FADE_OUT = 320; // ms
const QUIET = 0.18;   // attenuation directly behind "Start Free →"
const EDGE = 12;      // px feather out of the quiet zone

export function startCtas(buttons: Iterable<HTMLElement>): () => void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  const stops = Array.from(buttons, (btn) => cta(btn));
  return () => {
    for (const stop of stops) stop();
  };
}

function cta(btn: HTMLElement) {
  const label = btn.querySelector<HTMLElement>(".btn-l")!, arrow = btn.querySelector<HTMLElement>(".btn-a")!;
  const canvas = document.createElement("canvas");
  canvas.className = "btn-fx";
  canvas.setAttribute("aria-hidden", "true");
  btn.prepend(canvas);
  const ctx = canvas.getContext("2d")!;

  let w = 0, h = 0, dpr = 1, raf = 0, on = false, p = 0, last = 0;
  let gx = 0, gy = 0, tx = 0, ty = 0;
  let quiet = { l: 0, r: 0, t: 0, b: 0 };

  const local = (r: DOMRect) => ({ x: r.left + btn.clientLeft, y: r.top + btn.clientTop });

  const size = () => {
    dpr = devicePixelRatio || 1;
    w = btn.clientWidth;
    h = btn.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    const o = local(btn.getBoundingClientRect()), a = label.getBoundingClientRect(), z = arrow.getBoundingClientRect();
    quiet = { l: a.left - o.x - 3, r: z.right - o.x + 6, t: a.top - o.y - 1, b: a.bottom - o.y + 1 };
  };

  const frame = (now: number) => {
    const dt = clamp(now - last, 0, 50);
    last = now;
    p = clamp(p + (on ? dt / FADE_IN : -dt / FADE_OUT));
    const k = 1 - Math.exp(-dt / 85);
    gx += (tx - gx) * k;
    gy += (ty - gy) * k;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!on && p === 0) {
      raf = 0;
      return;
    }

    const level = ease(p);
    const t = now * 0.001;
    const cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL);
    const ox = (w - cols * CELL) / 2, oy = (h - rows * CELL) / 2;

    // DPI-snapped square halftone cells: diagonal wave flowing right + live concentric pointer ripple
    for (let j = 0; j < rows; j++) {
      const y = oy + (j + 0.5) * CELL;
      for (let i = 0; i < cols; i++) {
        const x = ox + (i + 0.5) * CELL;
        const dx = x - gx, dy = y - gy, dist = Math.hypot(dx, dy);

        const wave = 0.5 + 0.5 * Math.sin(x * 0.075 - t * 2.6 + y * 0.09);
        const ripple = Math.sin(dist * 0.22 - t * 4.8) * Math.exp(-dist / 38);
        const spot = Math.exp(-(dist * dist) / 1400);
        const energy = clamp(0.16 + 0.48 * wave * wave + 0.34 * ripple + 0.4 * spot);

        const qx = Math.max(quiet.l - x, 0, x - quiet.r), qy = Math.max(quiet.t - y, 0, y - quiet.b);
        const mask = QUIET + (1 - QUIET) * ease(Math.hypot(qx, qy) / EDGE);
        const b = energy * mask * level;
        if (b < 0.05) continue;

        const side = Math.max(1, Math.round(CELL * (0.22 + 0.62 * b) * dpr));
        const px = Math.round(x * dpr - side / 2);
        const py = Math.round(y * dpr - side / 2);
        ctx.fillStyle = b > 0.62 ? "#ffffff" : "#c3cff5";
        ctx.globalAlpha = Math.min(0.9, 0.25 + 0.7 * b) * level;
        ctx.fillRect(px, py, side, side);
      }
    }

    raf = requestAnimationFrame(frame);
  };

  const enter = (at?: { x: number; y: number }) => {
    size();
    if (p === 0) ({ x: gx, y: gy } = at ?? { x: w / 2, y: h / 2 });
    ({ x: tx, y: ty } = at ?? { x: w / 2, y: h / 2 });
    on = true;
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };
  const leave = () => (on = false);
  const at = (e: PointerEvent) => { const o = local(btn.getBoundingClientRect()); return { x: e.clientX - o.x, y: e.clientY - o.y }; };

  const onEnter = (e: PointerEvent) => e.pointerType !== "touch" && enter(at(e));
  const onMove = (e: PointerEvent) => { if (on) ({ x: tx, y: ty } = at(e)); };
  const onLeave = () => { if (!btn.matches(":focus-visible")) leave(); };
  const onFocus = () => btn.matches(":focus-visible") && enter();
  const onBlur = () => { if (!btn.matches(":hover")) leave(); };

  btn.addEventListener("pointerenter", onEnter);
  btn.addEventListener("pointermove", onMove);
  btn.addEventListener("pointerleave", onLeave);
  btn.addEventListener("focus", onFocus);
  btn.addEventListener("blur", onBlur);

  return () => {
    cancelAnimationFrame(raf);
    raf = 0;
    btn.removeEventListener("pointerenter", onEnter);
    btn.removeEventListener("pointermove", onMove);
    btn.removeEventListener("pointerleave", onLeave);
    btn.removeEventListener("focus", onFocus);
    btn.removeEventListener("blur", onBlur);
    canvas.remove();
  };
}
