// Capture the rendered list, never reconstruct its order from catalog data.
import { pageSignal } from "./page-lifecycle";
import type { TransitionBeforePreparationEvent } from "astro:transitions/client";
const CONTEXT_KEY = "rhythm-archive-list-contexts";
const CONTEXT_PARAM = "list";
const RETURN_PARAM = "list-return";

type ListPosition = { url: string; key: string; count: number; scrollY: number; focusId?: string; snapshot?: unknown };
type ListContext = { position: ListPosition; items: Array<{ id: string; href: string }> };

function readContexts(): Record<string, ListContext> {
  try {
    const value = JSON.parse(sessionStorage.getItem(CONTEXT_KEY) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }
  catch { return {}; }
}

function currentUrl(): string {
  const url = new URL(location.href);
  url.searchParams.delete(RETURN_PARAM);
  return url.pathname + url.search + url.hash;
}

export function renderedListItems(grid: HTMLElement): ListContext["items"] {
  return [...grid.querySelectorAll<HTMLAnchorElement>(".resource-card-link")]
    .filter((anchor) => !anchor.closest("[hidden]") && anchor.getClientRects().length > 0)
    .map((anchor) => ({ anchor, card: anchor.closest<HTMLElement>("[data-resource-card]")! }))
    // Layout offsets ignore the card's hover transform, which must not change
    // which item comes first within a row. CSS columns can differ from DOM order.
    .sort((left, right) => left.card.offsetTop - right.card.offsetTop || left.card.offsetLeft - right.card.offsetLeft)
    .map(({ anchor, card }) => {
      const href = new URL(anchor.href);
      href.searchParams.delete(CONTEXT_PARAM);
      return { id: card.dataset.resourceId ?? "", href: href.pathname + href.search + href.hash };
    });
}

export function setupListNavigation(
  grid: HTMLElement,
  key: string,
  focusLink?: (id: string) => HTMLAnchorElement | null | undefined,
  itemCount = () => grid.childElementCount,
  captureSnapshot?: () => unknown,
) {
  const signal = pageSignal();
  const url = new URL(location.href);
  const returnToken = url.searchParams.get(RETURN_PARAM);
  const saved = returnToken ? readContexts()[returnToken]?.position : history.state?.resourceListPosition as ListPosition | undefined;
  const position = saved?.url === currentUrl() && saved.key === key ? saved : undefined;
  if (returnToken) {
    url.searchParams.delete(RETURN_PARAM);
    history.replaceState({ ...history.state, resourceListPosition: position }, "", url);
  }
  const capturePosition = (link: HTMLAnchorElement, focusId?: string, items: ListContext["items"] = []): void => {
    const position: ListPosition = { url: currentUrl(), key, count: itemCount(), scrollY: window.scrollY, ...(focusId ? { focusId } : {}), snapshot: captureSnapshot?.() };
    history.replaceState({ ...history.state, resourceListPosition: position }, "");
    try {
      const contexts = readContexts();
      const token = crypto.randomUUID();
      // Bound per-tab snapshots while retaining earlier lists in browser history.
      const retained = Object.entries(contexts).slice(-19);
      sessionStorage.setItem(CONTEXT_KEY, JSON.stringify(Object.fromEntries([...retained, [token, { position, items }]])));
      const href = new URL(link.href);
      href.searchParams.set(CONTEXT_PARAM, token);
      link.href = href.href;
    } catch { /* Navigation still works when browser storage is unavailable. */ }
  };
  const captureLink = (link: HTMLAnchorElement): void => {
    const items = renderedListItems(grid);
    const focusId = link.closest<HTMLElement>("[data-resource-id]")?.dataset.resourceId;
    if (focusId && !items.some((item) => item.id === focusId)) {
      const href = new URL(link.href);
      href.searchParams.delete(CONTEXT_PARAM);
      items.push({ id: focusId, href: href.pathname + href.search });
    }
    if (items.length) capturePosition(link, focusId, items);
  };
  const capture = (event: MouseEvent): void => {
    if (event.defaultPrevented || (event.button !== 0 && event.button !== 1)) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>(".resource-card-link") : null;
    if (link && grid.contains(link)) captureLink(link);
  };
  grid.addEventListener("click", capture);
  grid.addEventListener("auxclick", capture);
  document.addEventListener("astro:before-preparation", (event) => {
    if ((event as TransitionBeforePreparationEvent).navigationType === "traverse") return;
    const current = history.state?.resourceListPosition as ListPosition | undefined;
    if (current?.key === key && current.url === currentUrl()) {
      history.replaceState({ ...history.state, resourceListPosition: { ...current, scrollY: window.scrollY } }, "");
    }
  }, { signal });
  function currentPosition(): ListPosition | undefined {
    const current = history.state?.resourceListPosition as ListPosition | undefined;
    return current?.key === key && current.url === currentUrl() ? current : undefined;
  }
  let restored = false;
  return {
    captureLink,
    returnPosition: position,
    capturePosition,
    currentPosition,
    visibleCount: (fallback: number) => Math.max(fallback, position?.count ?? 0),
    remember: (count: number) => {
      const saved = currentPosition();
      // Rendering a returning list precedes scroll/focus restoration. Keep the
      // detail snapshot on this entry so a later Forward/Back can use it again.
      const position = saved?.focusId
        ? { ...saved, count, scrollY: count > saved.count ? window.scrollY : saved.scrollY }
        : { url: currentUrl(), key, count, scrollY: window.scrollY };
      history.replaceState({ ...history.state, resourceListPosition: position }, "");
    },
    restore: () => {
      if (!position || restored) return;
      const focus = document.activeElement;
      restored = true;
      const scrollY = position.scrollY;
      requestAnimationFrame(() => {
        if (signal.aborted || !grid.isConnected || currentUrl() !== position.url || document.activeElement !== focus) return;
        window.scrollTo({ top: scrollY, behavior: "instant" });
        if (position.focusId) {
          const link = focusLink ? focusLink(position.focusId) :
            [...grid.querySelectorAll<HTMLElement>("[data-resource-card]")].find((node) => node.dataset.resourceId === position.focusId)
              ?.querySelector<HTMLAnchorElement>(".resource-card-link");
          link?.focus({ preventScroll: true });
        }
      });
    },
  };
}

export function setListReturnLink(link: HTMLAnchorElement, key: string): void {
  const token = new URL(location.href).searchParams.get(CONTEXT_PARAM);
  const position = token ? readContexts()[token]?.position : undefined;
  if (!token || position?.key !== key || typeof position.url !== "string") return;
  const fallback = new URL(link.href);
  const href = new URL(position.url, location.origin);
  if (href.origin !== fallback.origin || href.pathname !== fallback.pathname || href.search !== fallback.search) return;
  href.searchParams.set(RETURN_PARAM, token);
  link.href = href.href;
}

export function setupDetailNavigation(root: HTMLElement): void {
  const token = new URL(location.href).searchParams.get(CONTEXT_PARAM);
  const context = token ? readContexts()[token] : undefined;
  if (!Array.isArray(context?.items) || !context.position || typeof context.position.url !== "string") return;
  const index = context.items.findIndex((item) => item.id === root.dataset.resourceId);
  const nav = root.querySelector<HTMLElement>("[data-detail-navigation]");
  if (!context || index < 0 || !nav || !token) return;
  const links = [nav.querySelector<HTMLAnchorElement>("[data-detail-previous]"), nav.querySelector<HTMLAnchorElement>("[data-detail-next]")];
  for (const [offset, link] of links.entries()) {
    if (!link) continue;
    const item = context.items[index + (offset === 0 ? -1 : 1)];
    if (!item) {
      link.removeAttribute("href");
      link.setAttribute("aria-disabled", "true");
      continue;
    }
    const href = new URL(item.href, location.origin);
    if (href.origin !== location.origin) return;
    href.searchParams.set(CONTEXT_PARAM, token);
    link.href = href.href;
  }
  const back = nav.querySelector<HTMLAnchorElement>("[data-detail-return]");
  if (back) {
    const href = new URL(context.position.url, location.origin);
    if (href.origin !== location.origin) return;
    href.searchParams.set(RETURN_PARAM, token);
    back.href = href.href;
  }
  const count = nav.querySelector<HTMLElement>("[data-detail-position]");
  if (count) count.textContent = `${index + 1} / ${context.items.length}`;
  nav.hidden = false;
  // Astro intercepts normal anchors; consecutive details replace their history
  // entry, so Back still leads to the exact originating list.
  for (const link of links) link?.setAttribute("data-astro-history", "replace");
}
