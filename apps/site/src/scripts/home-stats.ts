import { onPageCleanup, onPageLoad, pageSignal } from "./page-lifecycle";

onPageLoad(() => {
  const panel = document.querySelector<HTMLElement>(".home-stats-inner");
  if (!panel || !("IntersectionObserver" in window)) return;
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry || entry.intersectionRatio < .28) return;
    observer.disconnect();
    const level = document.documentElement.dataset.motionLevel;
    if (level === "reduced") return;
    panel.dataset.beat = level ?? "standard";
  }, { threshold: .28 });
  const clearBeat = (event: AnimationEvent) => {
    if (event.pseudoElement === "::before" && event.animationName.startsWith("home-stats-")) delete panel.dataset.beat;
  };
  panel.addEventListener("animationend", clearBeat, { signal: pageSignal() });
  panel.addEventListener("animationcancel", clearBeat, { signal: pageSignal() });
  observer.observe(panel);
  onPageCleanup(() => observer.disconnect());
});
