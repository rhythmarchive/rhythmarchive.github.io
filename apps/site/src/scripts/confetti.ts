import "../styles/confetti.css";
import { duration, track } from "./motion";
import { motionLevel } from "./motion-preference";
import { onPageCleanup } from "./page-lifecycle";

export function confettiLayer() {
  const layer = document.createElement("div");
  layer.className = "confetti";
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  return layer;
}

function removeParticle(layer: HTMLElement, particle: HTMLElement) {
  particle.remove();
  if (!layer.childElementCount) layer.remove();
}

export function burst(layer: HTMLElement, x: number, y: number, delay: number, unit: number, side = 0) {
  const palette = side
    ? ["#f6b642", "#448bef", "#ffcd69", "#ef6771"]
    : ["var(--accent)", "var(--cyan)", "var(--accent-warm)", "var(--accent-strong)"];
  const count = side ? (innerWidth < 600 ? 20 : 34) : 15;
  const width = innerWidth;
  const height = innerHeight;
  for (let j = 0; j < count; j++) {
    const bit = document.createElement("i");
    bit.style.left = `${x}px`;
    bit.style.top = `${y}px`;
    bit.style.background = palette[j % palette.length] ?? "var(--accent)";
    layer.append(bit);
    if (side) bit.className = j % 6 === 0 ? "star" : "paper";
    const dx = side ? side * (.03 + Math.random() * .33) * width
      : (Math.random() - .5) * Math.min(400, width * .55);
    const speed = 340 + Math.random() * 330;
    const spin = (Math.random() - .5) * 1600;
    const apex = height * (.45 + Math.random() * .54);
    const drift = Math.random() * 42 + 12;
    const frames = Array.from({ length: 21 }, (_, k) => {
      const t = k / 20;
      const travel = side ? 1 - (1 - t) ** 5 : t;
      const flutter = side ? drift * t * Math.sin(t * 16 + j) : 0;
      const rise = side ? -apex * (1 - (1 - t) ** 7) + height * t * t
        : 780 * t * t - speed * t;
      return {
        opacity: Math.min(1, t * 20, (1 - t) * 4),
        transform: `translate(${dx * travel + flutter}px, ${rise}px) rotate(${spin * t}deg) rotateX(${t * 760}deg)`,
      };
    });
    const animation = track(bit.animate(frames, {
      delay: delay + (side ? Math.random() * 130 : 0),
      duration: unit * (side ? 10 + Math.random() * 5 : 6.75), fill: "both",
    }));
    animation.onfinish = () => removeParticle(layer, bit);
  }
}

function firework(layer: HTMLElement, x: number, y: number, delay: number, unit: number) {
  const count = 16;
  const radius = Math.min(innerWidth * .16, innerHeight * .18, 165);
  for (let i = 0; i < count; i++) {
    const ray = document.createElement("span");
    ray.style.left = `${x}%`;
    ray.style.top = `${y}%`;
    const distance = radius * (i % 2 ? .67 : 1) * (.85 + Math.random() * .3);
    const angle = i * 360 / count;
    const frames = Array.from({ length: 16 }, (_, k) => {
      const t = k / 15;
      const r = distance * (1 - (1 - t) ** 3);
      return {
        opacity: Math.min(1, t * 12, (1 - t) * 2),
        transform: `translateY(${t * t * radius * .36}px) rotate(${angle}deg) translateX(${r}px) scaleX(${1 - t * .94})`,
      };
    });
    layer.append(ray);
    track(ray.animate(frames, { delay, duration: unit * 5.5, fill: "both" })).onfinish = () => removeParticle(layer, ray);
  }
}

export function newYearSalute(key: string) {
  if (motionLevel() === "reduced" || !document.body.animate) return;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
  } catch { return; }
  const unit = duration(document.body, "--motion-ui", 200);
  const layer = confettiLayer();
  const y = innerHeight * .91;
  burst(layer, 0, y, unit, unit, 1);
  burst(layer, innerWidth, y, unit, unit, -1);
  firework(layer, 18, 33, unit * 3, unit);
  firework(layer, 82, 30, unit * 4, unit);

  const notice = document.querySelector<HTMLElement>("[data-announcements-notice]");
  if (notice && !notice.hidden) {
    const glow = document.createElement("div");
    glow.className = "new-year-glow";
    notice.prepend(glow);
    track(glow.animate({ opacity: [0, 1, 0] }, {
      delay: unit * 12, duration: unit * 6, fill: "both", easing: "ease-in-out",
    })).onfinish = () => glow.remove();
  }
  onPageCleanup(() => layer.remove());
}
