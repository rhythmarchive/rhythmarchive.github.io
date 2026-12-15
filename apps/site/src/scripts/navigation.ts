import type { TransitionBeforePreparationEvent, TransitionBeforeSwapEvent } from "astro:transitions/client";
import { onPageLoad } from "./page-lifecycle";
import { observeImages, resetImageObserver, settleImage } from "./viewport-images";
import { finishMotion } from "./motion";

document.addEventListener("load", (event) => {
  if (event.target instanceof HTMLImageElement) settleImage(event.target, true);
}, true);
document.addEventListener("error", (event) => {
  if (event.target instanceof HTMLImageElement) settleImage(event.target, false);
}, true);

let loadingTimer: number | undefined;
let loadingSignal: AbortSignal | undefined;
const finishLoading = () => {
  window.clearTimeout(loadingTimer);
  document.documentElement.removeAttribute("data-navigating");
  document.querySelector("main")?.removeAttribute("aria-busy");
};
document.addEventListener("astro:before-preparation", (event) => {
  const navigation = event as TransitionBeforePreparationEvent;
  finishLoading();
  loadingSignal = navigation.signal;
  const finishCurrent = () => { if (loadingSignal === navigation.signal) finishLoading(); };
  loadingTimer = window.setTimeout(() => {
    document.documentElement.dataset.navigating = "true";
    document.querySelector("main")?.setAttribute("aria-busy", "true");
  }, 150);
  navigation.signal.addEventListener("abort", finishCurrent, { once: true });
  const loader = navigation.loader;
  navigation.loader = async () => {
    try { await loader(); }
    finally { finishCurrent(); }
  };
});
document.addEventListener("astro:before-swap", (event) => {
  const next = (event as TransitionBeforeSwapEvent).newDocument;
  // Keep the real header, updating route-dependent marks from Astro's HTML.
  const header = document.querySelector(".site-header");
  const incoming = next.querySelector(".site-header");
  if (header && incoming) {
    const selector = ".site-nav a[href], .nav-game-library, .nav-library-trigger";
    const key = (node: Element) => node.getAttribute("href") ?? node.tagName;
    const targets = new Map([...incoming.querySelectorAll(selector)].map(node => [key(node), node]));
    for (const node of header.querySelectorAll(selector)) {
      const target = targets.get(key(node));
      node.classList.toggle("is-active", target?.classList.contains("is-active") ?? false);
      const current = target?.getAttribute("aria-current");
      if (current) node.setAttribute("aria-current", current);
      else node.removeAttribute("aria-current");
    }
  }
  next.documentElement.dataset.theme = document.documentElement.dataset.theme ?? "system";
  next.documentElement.dataset.resolvedTheme = document.documentElement.dataset.resolvedTheme ?? "light";
  next.documentElement.dataset.motion = document.documentElement.dataset.motion ?? "system";
  next.documentElement.dataset.motionLevel = document.documentElement.dataset.motionLevel ?? "standard";
  finishMotion();
  next.documentElement.classList.add("has-js");
  next.documentElement.dataset.clientNavigation = "true";
  for (const root of next.querySelectorAll<HTMLElement>('[data-browse-gallery-root], [data-gallery-root]:not([data-gallery-defer="true"])')) {
    root.inert = true;
    root.setAttribute("aria-busy", "true");
  }
  // Paint the viewer as part of the incoming page; avoid briefly exposing the
  // underlying detail between consecutive images or a history restoration.
  const transition = event as TransitionBeforeSwapEvent;
  const viewer = transition.navigationType === "traverse" ? history.state?.detailViewer : transition.info?.detailViewer;
  if (viewer) {
    next.documentElement.dataset.viewerNavigation = "true";
    const trigger = [...next.querySelectorAll<HTMLElement>("[data-lightbox-open]")].find((node) => !node.closest("[hidden]"));
    const lightbox = next.querySelector<HTMLElement>("[data-detail-lightbox]");
    const image = next.querySelector<HTMLImageElement>("[data-lightbox-image]");
    if (trigger?.dataset.lightboxPreviewUrl && lightbox && image) {
      lightbox.hidden = false;
      lightbox.inert = true;
      image.src = trigger.dataset.lightboxPreviewUrl;
      image.alt = trigger.dataset.lightboxPreviewAlt ?? "资源大图";
      next.body.classList.add("detail-lightbox-open");
    }
  }
  resetImageObserver();
});
onPageLoad(() => {
  finishLoading();
  observeImages(document);
  const active = document.querySelector<HTMLElement>(".category-nav [aria-current='page']");
  const nav = active?.closest<HTMLElement>(".category-nav");
  // Reveal the active category horizontally without moving a restored page.
  if (active && nav && nav.scrollWidth > nav.clientWidth) {
    const item = active.getBoundingClientRect(), strip = nav.getBoundingClientRect();
    const delta = item.left + item.width / 2 - (strip.left + strip.width / 2);
    if (Math.abs(delta) > 1) nav.scrollBy({ left: delta, behavior: "instant" });
  }
});
