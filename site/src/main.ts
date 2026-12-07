import { startAssembly } from "./assemble";
import { createDecoder } from "../../web/src/art/decode";
import { markSVG } from "../../web/src/art/mark";
import { spinOnHover } from "../../web/src/art/mark-spin";
import { startCtas } from "./cta";
import { startFooter } from "./footer";
import { startLodestar } from "./lodestar";
import { api, chat, erase, layers, steer } from "./scenes";
import { startSequence } from "./sequence";

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

// ---------------------------------------------------------------- the mark
for (const el of document.querySelectorAll<HTMLElement>("[data-mark]")) {
  const px = +el.dataset.mark!;
  el.innerHTML = markSVG(px);
  spinOnHover(el, px, { trigger: el.closest<HTMLElement>(".brand") ?? el });
}

// ---------------------------------------------------------------- hero: falling through sphere after sphere, forever
function hero() {
  const readout = $("#hero-depth"), act = $("#hero-act"), wide = matchMedia("(min-width: 901px)");

  // scrolling quickens the fall, easing back when the page stops
  let boost = 0, lastY = scrollY;
  addEventListener("scroll", () => { boost = Math.min(8, boost + Math.abs(scrollY - lastY) / 30); lastY = scrollY; }, { passive: true });
  startLodestar($<HTMLCanvasElement>("#hero-art"), {
    at: () => (wide.matches ? [0.7, 0.5] : [0.5, 0.5]),
    boost: () => (boost *= 0.9),
    depth: (cycle, layer) => {
      const neuron = 100 + Math.floor(Math.abs(Math.sin(cycle * 91.7)) * 14000);
      readout.textContent = `L${layer} · n${neuron}`;
    },
    signal: (v) => {
      act.textContent = (v < 0 ? "−" : "+") + Math.abs(v).toFixed(3);
    },
  });

  // the title types in, each letter decoding through the marks
  const title = $("#hero-title"), text = title.textContent!, dec = createDecoder();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  title.style.minHeight = `${title.offsetHeight}px`;
  let n = 0;
  const type = () => {
    title.textContent = text.slice(0, ++n);
    dec.update(title);
    if (n < text.length) setTimeout(type, 38);
    else title.style.minHeight = "";
  };
  title.textContent = "";
  setTimeout(type, 250);
}

// ---------------------------------------------------------------- the rest
function copyInstall() {
  // the whole row copies; its button is there for the eye and the keyboard (its click bubbles up to the row)
  for (const row of document.querySelectorAll<HTMLLIElement>(".term li")) {
    const btn = row.querySelector<HTMLButtonElement>(".cp")!, code = row.querySelector("code")!.textContent!;
    row.addEventListener("click", async () => {
      if (getSelection()?.toString()) return; // they were selecting it by hand
      try { await navigator.clipboard.writeText(code); } catch { return; }
      btn.classList.add("done");
      btn.setAttribute("aria-label", "Copied");
      setTimeout(() => (btn.classList.remove("done"), btn.setAttribute("aria-label", "Copy")), 1400);
    });
  }
}

function reveal() {
  const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))), { rootMargin: "0px 0px -8% 0px" });
  document.querySelectorAll(".reveal").forEach((el) => io.observe(el));
}

function get() {
  const model = $("#get-model");
  startAssembly($<HTMLCanvasElement>("#get-art"), { status: (text) => { model.textContent = text; } });
}

reveal();
hero();
startSequence($("#features"), [erase, layers, steer, chat, api]);
get();
copyInstall();
startCtas(document.querySelectorAll<HTMLElement>(".btn.go"));
startFooter($<HTMLCanvasElement>("#foot-art"));

