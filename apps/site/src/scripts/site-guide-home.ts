import {
  dismissGuide, eligibleGuide, exposureDwell, exposureRatio, recordGuideExposure, type GuideKind,
} from "../lib/site-guide-policy";
import { onGuideStorageChange, readGuideState, updateGuideState } from "../lib/site-guide-state";

const higherPriority = [
  "dialog[open]", "[data-announcements][open]", "[data-announcements-notice]:not([hidden])",
  "[data-settings-toggle][aria-expanded='true']", "[data-mobile-open='true']",
  "[role='dialog'][aria-modal='true']:not([hidden])", "button[aria-busy='true']",
  "[role='combobox'][aria-expanded='true']", "html[data-navigating]",
].join(",");

function hasQuietFocus(): boolean {
  const active = document.activeElement;
  // Astro keeps the header node and its focused Home link across navigation.
  return active === document.body || active === document.documentElement ||
    (active instanceof HTMLAnchorElement && !!active.closest(".site-header") &&
      active.origin === location.origin && active.pathname === location.pathname && !active.hash);
}

function canPresent(): boolean {
  return !location.hash && document.visibilityState === "visible" && document.hasFocus() &&
    !document.querySelector(higherPriority);
}

export function setupHomeGuide(
  slot: HTMLElement, signal: AbortSignal, started: number, usedControl: () => boolean, syncFooter: () => void,
): void {
  const panel = slot.querySelector<HTMLElement>("[data-guide-invitation]");
  if (!panel) return;
  const invitation = panel;
  let presentation: { kind: GuideKind; visit: number; confirmed: boolean } | undefined;
  let stopDwell: (() => void) | undefined;
  let interacted = usedControl();
  let waitForRanking: MutationObserver | undefined;
  let giveUp: number | undefined;
  const pending = new AbortController();
  const cancel = () => {
    interacted = true;
    stopWaiting();
  };
  for (const event of ["pointerdown", "keydown", "focusin", "hashchange", "pagehide"]) {
    window.addEventListener(event, cancel, { once: true, passive: true, signal: pending.signal });
  }
  const ranking = document.querySelector("[data-ranking-list]");
  const timer = window.setTimeout(maybeInsert, Math.max(0, 800 - (performance.now() - started)));

  function stopWaiting() {
    pending.abort();
    clearTimeout(timer);
    clearTimeout(giveUp);
    waitForRanking?.disconnect();
  }

  function maybeInsert() {
    if (signal.aborted || interacted || !canPresent() ||
        !hasQuietFocus() ||
        slot.getBoundingClientRect().top <= window.innerHeight + 24) {
      stopWaiting();
      return;
    }
    // Rank placeholders can shrink when data fails or returns fewer rows.
    if (ranking?.getAttribute("aria-busy") === "true") {
      if (!waitForRanking) {
        waitForRanking = new MutationObserver(maybeInsert);
        waitForRanking.observe(ranking, { attributes: true, attributeFilter: ["aria-busy"] });
        giveUp = window.setTimeout(stopWaiting, 1700);
      }
      return;
    }
    stopWaiting();
    const state = readGuideState();
    const kind = state && eligibleGuide(state, Date.now());
    if (!state || !kind) return;
    presentation = { kind, visit: state.visit, confirmed: false };
    invitation.dataset.kind = kind;
    if (kind === "star") {
      invitation.querySelector("[data-guide-title]")!.textContent = "给项目点个 Star";
      invitation.querySelector<HTMLElement>("[data-bookmark-help]")!.hidden = true;
      invitation.querySelector("[data-guide-symbol='bookmark']")!.setAttribute("data-guide-symbol-hidden", "");
      invitation.querySelector("[data-guide-symbol='star']")!.removeAttribute("data-guide-symbol-hidden");
      invitation.querySelector<HTMLElement>("[data-guide-star]")!.hidden = false;
    }
    invitation.hidden = false;
    stopDwell = observeExposure(invitation, signal, confirm);
  }

  function hide(restoreFocus = true) {
    if (!invitation || invitation.hidden) return;
    const restore = restoreFocus && invitation.contains(document.activeElement);
    invitation.hidden = true;
    stopDwell?.();
    if (!restore) return;
    const target = document.querySelector<HTMLElement>("#apk-heading");
    if (target) {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
  }

  async function confirm(ready: () => boolean): Promise<boolean> {
    const current = presentation;
    if (!current) return false;
    let deferred = false;
    const saved = await updateGuideState(shared => {
      if (!ready() || invitation.hidden) {
        deferred = true;
        return false;
      }
      return recordGuideExposure(shared, current.visit, current.kind, Date.now());
    }, signal);
    if (signal.aborted || invitation.hidden) return false;
    if (saved) {
      current.confirmed = true;
      stopDwell?.();
    } else if (!deferred) {
      hide();
    }
    return deferred;
  }

  function syncPresentation() {
    if (!presentation) return;
    const state = readGuideState();
    if (!state || state.muted || (!presentation.confirmed &&
        (state.visit !== presentation.visit || eligibleGuide(state, Date.now()) !== presentation.kind))) {
      hide();
    }
  }

  onGuideStorageChange(syncPresentation, signal);
  document.querySelector<HTMLDetailsElement>("[data-guide-footer-details]")?.addEventListener("toggle", event => {
    if ((event.currentTarget as HTMLDetailsElement).open && presentation?.kind === "bookmark") hide();
  }, { signal });
  invitation.addEventListener("click", event => {
    const control = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-guide-dismiss]");
    if (!control || !presentation) return;
    const { kind } = presentation;
    hide();
    void updateGuideState(state => {
      dismissGuide(state, kind, control.dataset.guideDismiss === "mute", Date.now());
      return true;
    }).then(() => { if (!signal.aborted) syncFooter(); });
  }, { signal });
  document.addEventListener("click", event => {
    if (!(event.target instanceof Element) || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey) return;
    const anchor = event.target.closest<HTMLAnchorElement>("a[href^='#']");
    if (!anchor?.hash || anchor.target === "_blank" || invitation.hidden) return;
    hide(false);
    if (anchor.hash === "#arcaea-apk" && ranking) keepApkHeadingReachable(ranking, signal);
  }, { capture: true, signal });
  signal.addEventListener("abort", () => { stopWaiting(); stopDwell?.(); }, { once: true });
  window.addEventListener("pagehide", () => {
    stopWaiting();
    stopDwell?.();
    // Keep an already seen row in a restored native history snapshot.
    if (!presentation?.confirmed) hide(false);
  }, { signal });
  window.addEventListener("pageshow", event => { if (event.persisted) syncPresentation(); }, { signal });
}

function keepApkHeadingReachable(ranking: Element, signal: AbortSignal): void {
  const target = document.querySelector<HTMLElement>("#arcaea-apk");
  if (!target) return;
  const input = new AbortController();
  const stop = () => {
    observer.disconnect();
    clearTimeout(timeout);
    input.abort();
  };
  const observer = new MutationObserver(() => {
    if (ranking.getAttribute("aria-busy") === "true" || location.hash !== "#arcaea-apk") return;
    // Lazy ranking can shrink above the completed anchor jump on a phone.
    if (document.activeElement === target && target.getBoundingClientRect().top < 0) {
      target.scrollIntoView({ block: "start", behavior: "instant" });
    }
    stop();
  });
  const timeout = window.setTimeout(stop, 2500);
  observer.observe(ranking, { attributes: true, attributeFilter: ["aria-busy"] });
  for (const name of ["wheel", "touchstart", "keydown", "pointerdown"]) {
    window.addEventListener(name, stop, { passive: true, once: true, signal: input.signal });
  }
  signal.addEventListener("abort", stop, { once: true, signal: input.signal });
}

function observeExposure(
  invitation: HTMLElement, signal: AbortSignal, confirm: (ready: () => boolean) => Promise<boolean>,
): () => void {
  const lifecycle = new AbortController();
  const header = document.querySelector<HTMLElement>(".site-header");
  let inRange = false;
  let qualifyingSince: number | undefined;
  let timer: number | undefined;
  let confirming = false;

  function ready() {
    if (lifecycle.signal.aborted || signal.aborted || !inRange || !canPresent()) return false;
    const rect = invitation.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    const ceiling = Math.max(0, header?.getBoundingClientRect().bottom ?? 0);
    const height = Math.max(0, Math.min(rect.bottom, innerHeight) - Math.max(rect.top, ceiling));
    const width = Math.max(0, Math.min(rect.right, innerWidth) - Math.max(rect.left, 0));
    return width * height >= rect.width * rect.height * exposureRatio;
  }

  function reset() {
    qualifyingSince = undefined;
    clearTimeout(timer);
    timer = undefined;
  }

  function reevaluate() {
    if (!ready()) {
      reset();
      return;
    }
    if (confirming || timer !== undefined) return;
    qualifyingSince ??= performance.now();
    timer = window.setTimeout(async () => {
      timer = undefined;
      const stillEligible = () => ready() && qualifyingSince !== undefined &&
        performance.now() - qualifyingSince >= exposureDwell;
      if (!stillEligible()) {
        reevaluate();
        return;
      }
      confirming = true;
      const retry = await confirm(stillEligible);
      confirming = false;
      reset();
      if (retry) reevaluate();
    }, Math.max(0, exposureDwell - (performance.now() - qualifyingSince)));
  }

  const observer = new IntersectionObserver(([entry]) => {
    inRange = !!entry?.isIntersecting && entry.intersectionRatio >= exposureRatio;
    reevaluate();
  }, { threshold: [exposureRatio], rootMargin: `-${header?.offsetHeight ?? 0}px 0px 0px 0px` });
  observer.observe(invitation);
  const priorityObserver = new MutationObserver(reevaluate);
  const options = { attributes: true, subtree: true, attributeFilter: ["open", "hidden", "aria-expanded", "aria-busy"] };
  if (header) priorityObserver.observe(header, options);
  const notice = document.querySelector("[data-announcements-notice]");
  if (notice) priorityObserver.observe(notice, options);
  document.addEventListener("visibilitychange", reevaluate, { signal: lifecycle.signal });
  window.addEventListener("focus", reevaluate, { signal: lifecycle.signal });
  window.addEventListener("blur", reset, { signal: lifecycle.signal });
  window.addEventListener("hashchange", reevaluate, { signal: lifecycle.signal });
  return () => {
    reset();
    observer.disconnect();
    priorityObserver.disconnect();
    lifecycle.abort();
  };
}
