import { duration, track } from "./motion";
import { unlock } from "./achievements";
import { onPageCleanup, onPageLoad, pageSignal } from "./page-lifecycle";
import { motionLevel } from "./motion-preference";

function roll(field: HTMLElement, column: number) {
  const value = field.textContent ?? "";
  if (!/^[\d,]+$/.test(value)) return;
  const unit = duration(field, "--motion-ui", 200);
  const options: KeyframeAnimationOptions = {
    delay: column * unit * .3, easing: "cubic-bezier(.22,.58,.24,1)", fill: "both",
  };
  // Keep the live region's original text node in place, even on cancellation.
  const digits = document.createElement("span");
  digits.className = "home-stats-roll";
  digits.setAttribute("aria-hidden", "true");
  digits.style.color = getComputedStyle(field).color;
  const animations: Animation[] = [];
  let index = 0;
  for (const char of value) {
    if (char === ",") { digits.append(char); continue; }
    const slot = document.createElement("span");
    slot.className = "home-stats-reel";
    const strip = document.createElement("span");
    const steps = 3 + index++;
    strip.textContent = Array.from({ length: steps + 1 }, (_, i) =>
      i ? (Number(char) + i - steps + 20) % 10 : "\u00a0").join("\n");
    slot.append(strip);
    digits.append(slot);
    animations.push(track(strip.animate({ transform: ["none", `translateY(-${steps * 1.2}em)`] },
      { ...options, duration: unit * (3 + index * .3) })));
  }
  field.classList.add("is-rolling");
  field.append(digits);
  void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
    digits.remove();
    field.classList.remove("is-rolling");
  });
}

function celebrate(panel: HTMLElement) {
  const layer = document.createElement("div");
  layer.className = "home-stats-party";
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  const palette = ["var(--accent)", "var(--cyan)", "var(--accent-warm)", "var(--accent-strong)"];
  const unit = duration(panel, "--motion-ui", 200);
  panel.querySelectorAll("strong").forEach((field, column) => {
    const delay = column * unit * .45;
    track(field.animate({ transform: ["none", "translateY(-10px)", "none", "translateY(-2px)", "none"] },
      { delay, duration: unit * 2.5 }));
    const box = field.getBoundingClientRect();
    for (let j = 0; j < 15; j++) {
      const bit = document.createElement("i");
      bit.style.left = `${box.left + box.width / 2}px`;
      bit.style.top = `${box.top}px`;
      bit.style.background = palette[j % palette.length] ?? "var(--accent)";
      layer.append(bit);
      const dx = (Math.random() - .5) * Math.min(400, innerWidth * .55);
      const speed = 340 + Math.random() * 330;
      const spin = (Math.random() - .5) * 1600;
      const frames = Array.from({ length: 21 }, (_, k) => {
        const t = k / 20;
        return {
          opacity: Math.min(1, t * 20, (1 - t) * 4),
          transform: `translate(${dx * t}px, ${780 * t * t - speed * t}px) rotate(${spin * t}deg) rotateX(${t * 760}deg)`,
        };
      });
      track(bit.animate(frames, { delay, duration: unit * 6.75, fill: "both" })).onfinish = () => bit.remove();
    }
  });
  return layer;
}

onPageLoad(() => {
  const panel = document.querySelector<HTMLElement>(".home-stats-panel");
  const heading = document.querySelector("#home-stats-heading");
  if (!panel || !heading) return;

  let hits = 0;
  let last = 0;
  let timer: number;
  let party: HTMLElement | undefined;
  function clearParty() {
    clearTimeout(timer);
    party?.remove();
  }
  onPageCleanup(clearParty);
  heading.addEventListener("click", () => {
    const now = performance.now();
    hits = now - last < 850 ? hits + 1 : 1;
    last = now;
    if (hits < 5) return;
    hits = 0;
    clearParty();
    unlock(0);
    if (motionLevel() !== "reduced" && typeof panel.animate === "function") party = celebrate(panel);
    timer = window.setTimeout(clearParty, duration(panel, "--motion-ui", 200) * 10);
  }, { signal: pageSignal() });

  if (typeof panel.animate !== "function" || !("IntersectionObserver" in window) || motionLevel() === "reduced") return;
  let visible = false;
  const ready = new MutationObserver(start);
  const viewport = new IntersectionObserver(([entry]) => {
    visible = !!entry && entry.intersectionRatio >= .28;
    start();
  }, { threshold: .28 });
  function disconnect() {
    ready.disconnect();
    viewport.disconnect();
  }
  function start() {
    if (!panel || panel.dataset.statsState === "loading" || !visible) return;
    disconnect();
    if (motionLevel() !== "reduced") panel.querySelectorAll("strong").forEach(roll);
  }
  ready.observe(panel, { attributes: true, attributeFilter: ["data-stats-state"] });
  viewport.observe(panel);
  onPageCleanup(disconnect);
});
