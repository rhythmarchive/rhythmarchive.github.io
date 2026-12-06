import type { TransitionBeforeSwapEvent } from "astro:transitions/client";
import { bookmarkMethod } from "../lib/bookmark-guide";
import { eligibleGuide, guideCooldown, recordGuidePage } from "../lib/site-guide-policy";
import { onGuideStorageChange, readGuideState, updateGuideState } from "../lib/site-guide-state";
import { onPageLoad, pageSignal } from "./page-lifecycle";

let restoring = performance.getEntriesByType("navigation").some(entry =>
  (entry as PerformanceNavigationTiming).type === "back_forward"
);
document.addEventListener("astro:before-swap", event => {
  restoring = (event as TransitionBeforeSwapEvent).navigationType === "traverse";
});

onPageLoad(() => {
  const footer = document.querySelector<HTMLElement>("[data-guide-footer]");
  if (!footer) return;
  const signal = pageSignal();
  const details = footer.querySelector<HTMLDetailsElement>("[data-guide-footer-details]")!;
  const resume = footer.querySelector<HTMLButtonElement>("[data-guide-resume]")!;
  const home = document.querySelector<HTMLElement>("[data-guide-slot]");
  const setupTime = performance.now();
  const canInvite = home && !restoring && !location.hash && document.visibilityState === "visible";
  renderBookmarkHelp();

  const sync = () => { resume.hidden = !readGuideState()?.muted; };
  sync();
  onGuideStorageChange(sync, signal);
  window.addEventListener("pageshow", event => { if (event.persisted) sync(); }, { signal });
  details.addEventListener("toggle", () => {
    if (details.open) void updateGuideState(state => {
      if (state.openedHelp) return false;
      state.openedHelp = true;
      return true;
    });
  }, { signal });

  const rememberRepository = (event: MouseEvent) => {
    if (event.type === "auxclick" && event.button !== 1) return;
    if (!(event.target instanceof Element) || !event.target.closest("[data-guide-star]")) return;
    void updateGuideState(state => {
      if (state.openedGitHub) return false;
      state.openedGitHub = true;
      return true;
    });
  };
  document.addEventListener("click", rememberRepository, { signal });
  document.addEventListener("auxclick", rememberRepository, { signal });
  resume.addEventListener("click", () => {
    void updateGuideState(state => {
      if (!state.muted) return false;
      state.muted = false;
      state.nextPrompt = Math.max(state.nextPrompt, Date.now() + guideCooldown);
      return true;
    }).then(state => {
      if (!state || signal.aborted) return;
      details.querySelector("summary")?.focus({ preventScroll: true });
      sync();
    });
  }, { signal });

  const detail = document.querySelector<HTMLElement>("[data-detail-root]");
  const detailId = detail?.querySelector("[data-video-gallery]") ? undefined : detail?.dataset.resourceId;
  const register = () => updateGuideState(state => {
    recordGuidePage(state, Date.now(), detailId);
    return true;
  }, signal);
  if (document.visibilityState !== "visible") {
    const whenVisible = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", whenVisible);
      void register();
    };
    document.addEventListener("visibilitychange", whenVisible, { signal });
    return;
  }
  const registered = register();
  if (!canInvite || !home || !window.IntersectionObserver) return;
  const early = new AbortController();
  let interacted = false;
  const cancel = () => { interacted = true; };
  for (const name of ["pointerdown", "keydown", "focusin", "hashchange", "pagehide"]) {
    window.addEventListener(name, cancel, { once: true, passive: true, signal: early.signal });
  }
  signal.addEventListener("abort", () => early.abort(), { once: true });
  void registered.then(async state => {
    if (!state || signal.aborted || interacted) return;
    if (!eligibleGuide(state, Date.now())) return;
    const { setupHomeGuide } = await import("./site-guide-home");
    if (signal.aborted || interacted) return;
    setupHomeGuide(home, signal, setupTime, () => interacted, sync);
  }).catch(() => { /* The manual links still work if the optional client module cannot load. */ })
    .finally(() => early.abort());
});

function renderBookmarkHelp() {
  const agent = navigator as Navigator & { userAgentData?: { platform?: string } };
  const method = bookmarkMethod(agent.userAgent, agent.maxTouchPoints, agent.userAgentData?.platform);
  for (const help of document.querySelectorAll<HTMLElement>("[data-bookmark-help]")) {
    help.querySelector("[data-guide-method-text]")!.textContent = method.text;
    if (method.keys) {
      const keys = help.querySelector<HTMLElement>("[data-guide-keys]")!;
      keys.querySelector("[data-guide-modifier]")!.textContent = method.keys[0];
      keys.hidden = false;
      help.querySelector<HTMLElement>("[data-guide-key-action]")!.hidden = false;
    }
    const home = help.querySelector<HTMLAnchorElement>("[data-guide-home-step] a")!;
    if (location.pathname === home.pathname && (location.search || location.hash)) home.parentElement!.hidden = false;
  }
}
