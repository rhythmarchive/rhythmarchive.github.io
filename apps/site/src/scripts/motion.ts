import { motionLevel } from "./motion-preference";

// Only active animations are retained; navigation and preference changes settle them.
const active = new Set<Animation>();
export function track(animation: Animation): Animation {
  active.add(animation);
  void animation.finished.then(() => active.delete(animation), () => active.delete(animation));
  return animation;
}
export function finishMotion(): void {
  for (const animation of active) animation.finish();
  active.clear();
}

// Shared by real surfaces and client-rendered lists. No observers or image requests.
const surfaces = new WeakMap<HTMLElement, { visible: boolean; animation?: Animation; finished: Promise<boolean> }>();
const feedback = new WeakMap<HTMLElement, Animation>();

function currentFrame(node: HTMLElement, animation?: Animation): Keyframe | undefined {
  if (animation?.playState !== "running") return undefined;
  const style = getComputedStyle(node);
  return { opacity: style.opacity, transform: style.transform };
}

export function duration(node: HTMLElement, token: string, fallback: number): number {
  // Production CSS can serialize 280ms as .28s; WAAPI takes milliseconds.
  const raw = getComputedStyle(node).getPropertyValue(token).trim();
  const match = /^(\d+(?:\.\d+)?|\.\d+)(ms|s)$/iu.exec(raw);
  if (!match) return fallback;
  const value = Number(match[1]) * (match[2]?.toLowerCase() === "s" ? 1000 : 1);
  return Number.isFinite(value) ? value : fallback;
}

function enabled(node: HTMLElement): boolean {
  return typeof window !== "undefined" && typeof node.animate === "function";
}

export function revealContent(node: HTMLElement): void {
  const current = currentFrame(node, feedback.get(node));
  feedback.get(node)?.cancel();
  if (!enabled(node) || node.hidden) return;
  // Avoid promoting a long image list to an animated surface on touch devices.
  if (window.matchMedia("(pointer: coarse)").matches && node.scrollHeight > window.innerHeight) return;
  const animation = track(node.animate([{ opacity: current?.opacity ?? .65 }, { opacity: 1 }], {
    duration: duration(node, "--motion-fast", 140),
    easing: getComputedStyle(node).getPropertyValue("--motion-ease").trim() || "ease-out",
  }));
  feedback.set(node, animation);
  void animation.finished.catch(() => undefined);
}

// Latest action wins: closing surfaces become inert immediately, but stay painted
// through the exit. Reopening cancels that exit without a stale hidden write.
export function setSurfaceVisible(node: HTMLElement, visible: boolean, mode: "surface" | "fade" | "instant" = "surface"): Promise<boolean> {
  const previous = surfaces.get(node);
  if (previous?.visible === visible && mode !== "instant") return previous.finished;
  const current = currentFrame(node, previous?.animation);
  previous?.animation?.cancel();
  const wasHidden = node.hidden;
  node.inert = !visible;
  if (visible) node.hidden = false;
  if (mode === "instant" || !enabled(node) || (!visible && wasHidden)) {
    node.hidden = !visible;
    const state = { visible, finished: Promise.resolve(true) };
    surfaces.set(node, state);
    return state.finished;
  }
  const level = motionLevel();
  // A surface may author its own geometry (sheet, dropdown, tray) in CSS;
  // otherwise touch and plain fades stay opacity-only.
  const authored = getComputedStyle(node).getPropertyValue("--surface-enter").trim();
  const compact = level === "reduced" || (!authored && ((mode === "fade" && node.tagName !== "DIALOG") || (level !== "rich" && window.matchMedia("(pointer: coarse)").matches)));
  const from = { opacity: 0, transform: compact ? "none" : authored || (level === "rich" ? "translateY(12px) scale(.97)" : "translateY(6px) scale(.985)") };
  const to = { opacity: 1, transform: "none" };
  const animation = track(node.animate([current ?? (visible ? from : to), visible ? to : from], {
    duration: duration(node, visible ? "--motion-surface" : "--motion-fast", visible ? 220 : 140),
    easing: getComputedStyle(node).getPropertyValue(visible ? "--motion-ease" : "--motion-exit-ease").trim() || "ease-out",
  }));
  const state = { visible, animation, finished: Promise.resolve(false) };
  state.finished = animation.finished.then(() => {
    if (surfaces.get(node) !== state) return false;
    node.hidden = !visible;
    return true;
  }, () => false);
  surfaces.set(node, state);
  return state.finished;
}

// Animate the image already displayed; the trigger is only a geometry reference.
export function animateLightboxImage(image: HTMLImageElement, trigger: HTMLElement, opening: boolean): void {
  const current = currentFrame(image, feedback.get(image));
  feedback.get(image)?.cancel();
  if (!enabled(image) || motionLevel() === "reduced") return;
  if (motionLevel() !== "rich" && window.matchMedia("(pointer: coarse)").matches) {
    return;
  }
  const source = trigger.querySelector("img")?.getBoundingClientRect();
  const target = image.getBoundingClientRect();
  if (!source?.width || !source.height || !target.width || !target.height) return;
  const x = source.x + source.width / 2 - target.x - target.width / 2;
  const y = source.y + source.height / 2 - target.y - target.height / 2;
  // Preserve aspect ratio; do not stretch an original to fit its card thumbnail.
  const scale = Math.min(source.width / target.width, source.height / target.height);
  // The viewer surface owns opacity. Geometry must not fade the image again.
  const from = { opacity: 1, transform: `translate(${x}px, ${y}px) scale(${scale})` };
  const to = { opacity: 1, transform: "none" };
  const animation = track(image.animate([current ?? (opening ? from : to), opening ? to : from], {
    duration: duration(image, opening ? "--motion-surface" : "--motion-fast", opening ? 220 : 140),
    easing: getComputedStyle(image).getPropertyValue("--motion-ease").trim() || "ease-out",
  }));
  feedback.set(image, animation);
  void animation.finished.catch(() => undefined);
}

// Called only for user-driven reconciliations, never initial SSR or restoration.
// Read geometry in batches and animate at most the on-screen cards. Existing
// image nodes/URLs survive sorting; no large list surface becomes a GPU layer.
export function captureCards(grid: HTMLElement): Map<HTMLElement, DOMRect> {
  const positions = new Map<HTMLElement, DOMRect>();
  if (typeof window === "undefined" || motionLevel() !== "rich") return positions;
  const nodes = [...grid.querySelectorAll<HTMLElement>(":scope > :is([data-resource-card], [data-game-card])")];
  for (const node of nodes) feedback.get(node)?.finish();
  for (const node of nodes) {
    const rect = node.getBoundingClientRect();
    if (rect.bottom > 0 && rect.top < window.innerHeight) positions.set(node, rect);
  }
  return positions;
}

export function animateCards(grid: HTMLElement, before: Map<HTMLElement, DOMRect>, added: Set<HTMLElement>): void {
  if (typeof window === "undefined" || motionLevel() === "reduced") return;
  const rich = motionLevel() === "rich";
  const changes: Array<{ node: HTMLElement; from: Keyframe }> = [];
  for (const node of grid.querySelectorAll<HTMLElement>(":scope > :is([data-resource-card], [data-game-card])")) {
    if (!enabled(node)) continue;
    const old = before.get(node);
    if (!added.has(node) && !old) continue;
    const rect = node.getBoundingClientRect();
    if (rect.bottom <= 0 || rect.top >= window.innerHeight) continue;
    const x = old ? old.left - rect.left : 0;
    const y = old ? old.top - rect.top : rich ? 12 : 0;
    if (old && (!rich || Math.abs(x) + Math.abs(y) < 1 || Math.abs(y) > window.innerHeight / 3)) continue;
    changes.push({ node, from: { opacity: old ? 1 : .35, transform: `translate(${x}px, ${y}px)` } });
    if (changes.length >= 12) break;
  }
  const timing = { duration: duration(grid, "--motion-surface", 260), easing: getComputedStyle(grid).getPropertyValue("--motion-ease").trim() || "ease-out" };
  changes.forEach(({ node, from }, index) => {
    feedback.get(node)?.cancel();
    const animation = track(node.animate([from, { opacity: 1, transform: "none" }], { ...timing, delay: rich && added.has(node) ? Math.min(index * 24, 144) : 0, fill: "backwards" }));
    feedback.set(node, animation);
  });
}

// Keyed reconciliation for small, user-edited lists (filter chips, selections).
// Unchanged items keep their node and never replay; new items enter, removed
// items leave from where they were, and the rest glide into their new slots.
export function reconcileList(container: HTMLElement, next: HTMLElement[], key: (node: HTMLElement) => string | undefined, resize = false): void {
  const current = [...container.children].filter((node): node is HTMLElement => node instanceof HTMLElement && !node.hasAttribute("data-motion-ghost"));
  const byKey = new Map(current.map((node) => [key(node), node]));
  const nodes = next.map((node) => {
    const existing = byKey.get(key(node));
    if (!existing) return node;
    byKey.delete(key(node));
    return existing;
  });
  const removed = [...byKey.values()];
  const level = typeof window === "undefined" ? "reduced" : motionLevel();
  const animated = level !== "reduced" && enabled(container) && container.isConnected && !container.closest("[hidden]") && nodes.length + removed.length <= 40;
  // Interrupted items continue from where they visually are (center + scale).
  const before = new Map<HTMLElement, { x: number; y: number; width: number; height: number }>();
  const ghosts: Array<{ node: HTMLElement; left: number; top: number; width: number; height?: number; opacity?: string }> = [];
  if (animated) {
    for (const node of current) {
      const rect = node.getBoundingClientRect();
      before.set(node, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, width: rect.width, height: rect.height });
    }
    for (const node of removed) {
      const old = before.get(node)!;
      const rect = container.getBoundingClientRect();
      ghosts.push(resize
        ? { node, left: old.x - old.width / 2 - rect.left, top: old.y - old.height / 2 - rect.top, width: old.width, height: old.height, opacity: getComputedStyle(node).opacity }
        : { node, left: node.offsetLeft, top: node.offsetTop, width: node.offsetWidth });
    }
  }
  nodes.forEach((existing, index) => {
    const node = next[index]!;
    if (existing !== node && !existing.isEqualNode(node)) {
      for (const { name, value } of node.attributes) existing.setAttribute(name, value);
      existing.replaceChildren(...node.childNodes);
    }
  });
  for (const node of removed) node.remove();
  nodes.forEach((node, index) => { if (container.children[index] !== node) container.insertBefore(node, container.children[index] ?? null); });
  if (!animated) return;
  const timing = { duration: duration(container, "--motion-ui", 180), easing: getComputedStyle(container).getPropertyValue("--motion-ease").trim() || "ease-out" };
  for (const { node, left, top, width, height, opacity } of ghosts) {
    if (resize) feedback.get(node)?.cancel();
    Object.assign(node.style, { position: "absolute", left: `${left}px`, top: `${top}px`, width: `${width}px`, margin: "0", pointerEvents: "none" });
    if (height !== undefined) node.style.height = `${height}px`;
    node.setAttribute("data-motion-ghost", "");
    node.setAttribute("aria-hidden", "true");
    node.inert = true;
    container.append(node);
    const exit = track(node.animate([{ opacity: opacity ?? 1, transform: "none" }, { opacity: 0, transform: "scale(.86)" }], { duration: duration(container, "--motion-fast", 140), easing: "ease-in" }));
    void exit.finished.finally(() => node.remove()).catch(() => undefined);
  }
  for (const node of nodes) {
    const old = before.get(node);
    const running = feedback.get(node);
    const frame = currentFrame(node, running);
    running?.cancel();
    if (!old) {
      const enter = track(node.animate([{ opacity: 0, transform: "scale(.86)" }, { opacity: 1, transform: "none" }], timing));
      feedback.set(node, enter);
      continue;
    }
    const rect = node.getBoundingClientRect();
    const x = old.x - rect.left - rect.width / 2, y = old.y - rect.top - rect.height / 2;
    const scale = frame?.transform && frame.transform !== "none" ? new DOMMatrix(String(frame.transform)).a : 1;
    const sx = resize ? old.width / (rect.width || 1) : scale;
    const sy = resize ? old.height / (rect.height || 1) : scale;
    if (Math.abs(x) + Math.abs(y) < 1 && Math.abs(sx - 1) + Math.abs(sy - 1) < .01 && !frame) continue;
    feedback.set(node, track(node.animate([{ opacity: frame?.opacity ?? 1, transform: `translate(${x}px, ${y}px) scale(${sx}, ${sy})` }, { opacity: 1, transform: "none" }], timing)));
  }
}

// Search chips keep one identity while their text is typed; facet chips are per value.
export const chipKey = (node: HTMLElement): string => node.dataset.removeFilter === "q" ? "q" : `${node.dataset.removeFilter}\u0000${node.dataset.removeValue ?? ""}`;
