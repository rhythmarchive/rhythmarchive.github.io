import { registerAchievements, unlock } from "./achievements";
import { onPageLoad, pageSignal } from "./page-lifecycle";
import { motionLevel } from "./motion-preference";

// Short-lived trails only. Never store query strings or send browsing paths to Stats.
function remember(key: string, value?: string) {
  try {
    const name = "ra-" + key;
    const previous = sessionStorage.getItem(name);
    if (value === "") sessionStorage.removeItem(name);
    else if (value) sessionStorage.setItem(name, value);
    return previous;
  } catch {
    return null;
  }
}

function collect(id: number, group: string, item: string, target: number) {
  const key = "trail-" + id + "-" + group;
  const values = new Set(remember(key)?.split("|") ?? []);
  if (!item || values.has(item) || values.size >= target) return;
  values.add(item);
  remember(key, [...values].join("|"));
  if (values.size === target) unlock(id);
}

registerAchievements();
onPageLoad(() => {
  const signal = pageSignal();
  const gallery = document.querySelector<HTMLElement>("[data-gallery-root],[data-browse-gallery-root]");
  if (gallery) collect(4, gallery.dataset.game!, gallery.dataset.category!, 3);
  const detail = document.querySelector<HTMLElement>("[data-detail-root]");
  if (detail) {
    if (remember("lost", "")) unlock(16);
    const { resourceId, resourceTitle, category } = detail.dataset;
    if (resourceId && category === "jacket" && resourceTitle) {
      const letters = resourceTitle.toLowerCase().match(/[\p{L}\p{N}]/gu);
      if (letters?.length) {
        const [id, last] = remember("chain", resourceId + "|" + letters.at(-1))?.split("|") ?? [];
        if (id && id !== resourceId && last === letters[0]) unlock(5);
      }
    } else remember("chain", "");
  }
  const game = new URLSearchParams(location.search).get("from-game");
  const date = document.querySelector<HTMLTimeElement>(".update-detail-head time")?.dateTime;
  if (game && date && /^[\w-]{1,40}$/.test(game)) {
    const previous = remember("update-" + game, date);
    if (previous && Date.parse(previous) > Date.parse(date)) unlock(12);
  }
  document.querySelector<HTMLDetailsElement>("[data-font-license]")?.addEventListener(
    "toggle",
    (event) => {
      if ((event.target as HTMLDetailsElement).open) unlock(15);
    },
    { signal },
  );
  const plane = document.querySelector<HTMLElement>("[data-paper-plane]");
  plane?.addEventListener(
    "click",
    () => {
      const target = document.querySelector("#feedback-links-title");
      if (target && motionLevel() !== "reduced") {
        const start = plane.getBoundingClientRect(),
          end = target.getBoundingClientRect();
        plane.animate(
          [
            { transform: "none" },
            { transform: `translate(${end.left - start.left}px,${end.top - start.top}px)`, opacity: 0 },
          ],
          { duration: 600, easing: "ease-in-out" },
        );
      }
      unlock(14);
    },
    { signal },
  );
  document.addEventListener(
    "click",
    (event) => {
      if (!(event.target instanceof Element)) return;
      const hit = event.target.closest<HTMLElement>("button,a");
      if (!hit) return;
      if (hit.matches(".error-card-actions .button")) remember("lost", "1");
      if (hit.matches("[data-story-map-entry]")) collect(6, "story", hit.dataset.storyPathId!, 2);
      if (hit.matches(".media-playlist-item")) collect(7, location.pathname, hit.dataset.item!, 2);
      if (hit.matches(".catalog-game-overview[popovertarget]"))
        collect(1, "games", hit.getAttribute("popovertarget")!, 3);
      if (hit.matches(".discovery-shared-types a"))
        remember("shared", new URL((hit as HTMLAnchorElement).href).searchParams.get("category") ?? "");
      if (hit.dataset.rankingResourceId) {
        const period = hit
          .closest("[data-ranking-root]")
          ?.querySelector<HTMLElement>("[data-ranking-period][aria-pressed=true]")?.dataset.rankingPeriod;
        if (period) collect(9, hit.dataset.rankingResourceId, period, 2);
      }
      if (!hit.matches(".resource-card-link")) return;
      const card = hit.closest<HTMLElement>("[data-resource-id]");
      if (!card) return;
      if (hit.closest("[data-search-page]")) {
        if (remember("empty-search", "")) unlock(3);
        if (remember("shared", "") === card.dataset.resourceType) unlock(2);
      }
      if (
        hit.closest("[data-library-root]") &&
        document.querySelector('[data-library-tab="history"][aria-selected=true]')
      )
        remember("history-pick", card.dataset.resourceId);
      else remember("history-pick", "");
      const batch = hit.closest<HTMLElement>("[data-update-detail-root]");
      if (batch) collect(13, batch.dataset.updateId!, card.dataset.resourceType!, 2);
    },
    { capture: true, signal },
  );
});
