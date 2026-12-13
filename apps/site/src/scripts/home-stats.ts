import { onPageCleanup, onPageLoad, pageSignal } from "./page-lifecycle";
import { motionLevel } from "./motion-preference";

function roll(field: HTMLElement, column: number) {
  const value = field.textContent ?? "";
  if (!/^[\d,]+$/.test(value)) return;
  const options: KeyframeAnimationOptions = {
    delay: column * 65, easing: "cubic-bezier(.22,.58,.24,1)", fill: "backwards",
  };
  field.animate({ opacity: [0, 1], transform: ["translateY(6px)", "none"] }, { ...options, duration: 350 });
  // Keep the final value accessible throughout the animation.
  const label = document.createElement("span");
  label.className = "sr-only";
  label.textContent = value;
  const digits = document.createElement("span");
  digits.setAttribute("aria-hidden", "true");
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
    const animation = strip.animate({ transform: ["none", `translateY(-${steps * 1.2}em)`] },
      { ...options, duration: 630 + index * 65 });
    animation.onfinish = () => {
      slot.replaceWith(char);
      if (!digits.childElementCount) field.textContent = value;
    };
  }
  field.replaceChildren(label, digits);
}

function celebrate(panel: HTMLElement) {
  const layer = document.createElement("div");
  layer.className = "home-stats-party";
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  const palette = ["#348bfa", "#35cecb", "#ffb743", "#a488ff", "#ff7298"];
  panel.querySelectorAll("strong").forEach((field, column) => {
    const delay = column * 95;
    field.animate({ transform: ["none", "translateY(-10px)", "none", "translateY(-2px)", "none"] },
      { delay, duration: 490 });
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
      bit.animate(frames, { delay, duration: 1350, fill: "both" }).onfinish = () => bit.remove();
    }
  });
  return layer;
}

onPageLoad(() => {
  const panel = document.querySelector<HTMLElement>(".home-stats-panel");
  const button = document.querySelector(".home-stats-heading button");
  const status = document.querySelector(".home-stats-heading [role=status]");
  if (!panel || !button || !status) return;

  let hits = 0;
  let last = 0;
  let timer: number;
  let party: HTMLElement | undefined;
  function clearParty() {
    clearTimeout(timer);
    party?.remove();
    if (status) status.textContent = "";
  }
  onPageCleanup(clearParty);
  button.addEventListener("click", () => {
    const now = performance.now();
    hits = now - last < 850 ? hits + 1 : 1;
    last = now;
    if (hits < 5) return;
    hits = 0;
    clearParty();
    status.textContent = "✦ 隐藏成就 · 好奇心满格";
    if (motionLevel() !== "reduced") party = celebrate(panel);
    timer = window.setTimeout(clearParty, 3200);
  }, { signal: pageSignal() });

  if (!("IntersectionObserver" in window) || motionLevel() === "reduced") return;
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
