import { archiveDate, archiveTime } from "../lib/format-date";
import { abortScope } from "../lib/abort";
import type { TransitionBeforeSwapEvent } from "astro:transitions/client";
import { beginButtonTask } from "./button-task";
import { getBrowserStatsClient } from "../lib/stats-client";
import { onPageLoad, pageSignal } from "./page-lifecycle";
import { revealContent } from "./motion";
import { apkDownloadLinks, formatPublicApkBytes, parsePublicArcaeaApkManifest, type PublicArcaeaApkEntry } from "../lib/apk";

let restoringAnchor = performance.getEntriesByType("navigation").some(entry =>
  (entry as PerformanceNavigationTiming).type === "back_forward"
);
document.addEventListener("astro:before-swap", event => {
  restoringAnchor = (event as TransitionBeforeSwapEvent).navigationType === "traverse";
});

onPageLoad(() => {
  const card = document.querySelector<HTMLElement>("[data-arcaea-apk-card]");
  const state = card?.querySelector<HTMLElement>("[data-arcaea-apk-state]");
  const manifestUrl = card?.dataset.manifestUrl;

  if (card && state && manifestUrl) void loadManifest(card, state, manifestUrl);
  if (!card) return;
  const ranking = document.querySelector("[data-ranking-list]");
  if (!ranking || ranking.closest("[hidden]")) return;
  const signal = pageSignal();
  if (!restoringAnchor && location.hash === "#arcaea-apk") keepApkHeadingReachable(card, ranking, signal, true);
  document.querySelector<HTMLAnchorElement>(".home-apk-entry")?.addEventListener("click", event => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    keepApkHeadingReachable(card, ranking, signal);
  }, { signal });
});

function keepApkHeadingReachable(target: HTMLElement, ranking: Element, signal: AbortSignal, initialFragment = false): void {
  const input = new AbortController();
  const stop = () => {
    observer.disconnect();
    input.abort();
  };
  const observer = new MutationObserver(() => {
    if (ranking.getAttribute("aria-busy") === "true" || location.hash !== "#arcaea-apk") return;
    // Lazy ranking can shrink above the completed anchor jump on a phone.
    const active = document.activeElement;
    if ((active === target || (initialFragment && active === document.body)) &&
        target.getBoundingClientRect().top < 0) {
      target.scrollIntoView({ block: "start", behavior: "instant" });
    }
    stop();
  });
  observer.observe(ranking, { attributes: true, attributeFilter: ["aria-busy"] });
  for (const name of ["wheel", "touchstart", "keydown", "pointerdown"]) {
    window.addEventListener(name, stop, { passive: true, once: true, signal: input.signal });
  }
  window.addEventListener("hashchange", () => {
    if (location.hash !== "#arcaea-apk") stop();
  }, { signal: input.signal });
  signal.addEventListener("abort", stop, { once: true, signal: input.signal });
}

async function loadManifest(cardElement: HTMLElement, stateElement: HTMLElement, url: string, retry?: HTMLButtonElement): Promise<void> {
  const finish = retry && beginButtonTask(retry);
  if (retry && !finish) return;
  stateElement.setAttribute("aria-busy", "true");
  const signal = pageSignal();
  const request = abortScope([signal], 10_000);
  try {
    const response = await fetch(url, { credentials: "omit", signal: request.signal, headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error("manifest unavailable");
    const manifest = parsePublicArcaeaApkManifest(await response.json(), { publicBaseUrl: import.meta.env.PUBLIC_ARCAEA_R2_BASE_URL });
    if (!manifest?.latest.downloads.r2) throw new Error("manifest invalid");
    if (signal.aborted) return;
    if (finish) finish(() => renderManifest(cardElement, stateElement, manifest.latest));
    else renderManifest(cardElement, stateElement, manifest.latest);
  } catch {
    if (signal.aborted) return;
    stateElement.removeAttribute("aria-busy");
    finish?.();
    if (retry) return;
    const button = document.createElement("button");
    button.className = "button apk-download-button";
    button.textContent = "重新获取版本";
    button.onclick = () => void loadManifest(cardElement, stateElement, url, button);
    stateElement.replaceChildren("版本信息暂时无法获取。", button);
  } finally {
    request.dispose();
  }
}

function renderManifest(cardElement: HTMLElement, stateElement: HTMLElement, latest: PublicArcaeaApkEntry): HTMLAnchorElement | null {
  stateElement.removeAttribute("aria-busy");
  cardElement.classList.add("is-ready");
  stateElement.replaceChildren();

  const main = document.createElement("div");
  main.className = "apk-card-main";
  const identity = document.createElement("div");
  identity.className = "apk-card-identity";
  const product = document.createElement("span");
  product.className = "apk-card-product";
  product.textContent = "Arcaea · Android";
  const version = document.createElement("strong");
  version.textContent = latest.version;
  const tag = document.createElement("span");
  tag.className = "apk-version-tag";
  tag.textContent = "收录版本";
  identity.append(product, version, tag);

  const metadata = document.createElement("dl");
  metadata.className = "apk-card-meta";
  metadata.append(
    createMetaItem("文件大小", formatPublicApkBytes(latest.fileSize)),
    createMetaItem("更新时间", formatDate(latest.publishedAt)),
  );
  main.append(identity, metadata);

  const actions = document.createElement("div");
  actions.className = "apk-download-actions";
  for (const source of apkDownloadLinks(latest)) {
    const link = createDownloadLink(source.href, latest.fileName, source.primary ? "button apk-download-button" : "button apk-official-button", source.label);
    link.addEventListener("click", () => { void getBrowserStatsClient().trackApkDownload(source.href === latest.downloads.r2 ? "r2" : "github"); });
    actions.append(link);
  }

  stateElement.append(main, actions);
  revealContent(stateElement);
  // The hero entry points here; it shows the version once this one request has it.
  const entryVersion = document.querySelector<HTMLElement>("[data-apk-entry-version]");
  if (entryVersion) {
    entryVersion.textContent = latest.version;
    entryVersion.hidden = false;
  }
  return actions.querySelector("a");
}

function createMetaItem(label: string, value: string): HTMLDivElement {
  const item = document.createElement("div");
  const term = document.createElement("dt");
  term.textContent = label;
  const description = document.createElement("dd");
  description.textContent = value;
  item.append(term, description);
  return item;
}

function createDownloadLink(href: string, fileName: string, className: string, label: string): HTMLAnchorElement {
  const link = document.createElement("a");
  if (className) link.className = className;
  link.href = href;
  link.setAttribute("download", fileName);
  link.textContent = label;
  return link;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "发布时间未知";
  return `${archiveDate.format(date)} ${archiveTime.format(date)}`;
}
