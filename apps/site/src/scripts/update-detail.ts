import { onPageLoad } from "./page-lifecycle";
import { createBatchTray, downloadSelectedBatchFromManifest } from "./batch-tray";
import { setListReturnLink, setupListNavigation } from "./list-navigation";
import type { BatchResource } from "../lib/batch";
onPageLoad(() => {
  const root = document.querySelector<HTMLElement>("[data-update-detail-root]");
  const grid = document.querySelector<HTMLElement>("[data-update-detail-grid]");
  const status = document.querySelector<HTMLElement>("[data-update-detail-status]");
  if (root && grid && status) {
    const navigation = setupListNavigation(grid, "update-" + root.dataset.updateId);
    const cards = JSON.parse(root.querySelector("[data-update-batch-cards]")?.textContent ?? "[]") as Array<BatchResource & { manifestUrl: string }>;
    const resources = new Map(cards.map((card) => [card.resourceId, card]));
    createBatchTray({
      root,
      grid,
      onDetailLink: navigation.captureLink,
      getResource: (id) => resources.get(id),
      onDownload: (preference, selectedIds, setStatus, taskSignal) => downloadSelectedBatchFromManifest({
        manifestUrl: [...new Set(selectedIds.map((id) => resources.get(id)!.manifestUrl))],
        selectedIds,
        getResource: (id) => resources.get(id),
        ...preference,
        filename: "rhythm-archive-update-" + root.dataset.updateId + ".zip",
        setStatus,
        ...(taskSignal ? { signal: taskSignal } : {}),
      }),
    });
    const items = [...grid.querySelectorAll<HTMLElement>("[data-update-detail-item]")];
    const params = new URLSearchParams(location.search);
    const type = params.get("type") || "";
    const back = document.querySelector<HTMLAnchorElement>("[data-update-return]");
    if (back) {
      const href = new URL(back.href);
      const game = params.get("from-game");
      const listType = params.get("from-type");
      if (game) href.searchParams.set("game", game);
      if (listType) href.searchParams.set("type", listType);
      back.href = href.href;
      setListReturnLink(back, "updates");
    }
    const valid = new Set(items.map((item) => item.dataset.updateDetailCategory || ""));
    const activeType = valid.has(type) ? type : "";
    const categoryLinks = [...document.querySelectorAll<HTMLAnchorElement>(".update-detail-categories a")];
    for (const link of categoryLinks) {
      const href = new URL(link.href);
      const linkType = href.searchParams.get("type") || "";
      for (const key of ["from-game", "from-type", "list"]) {
        const value = params.get(key);
        if (value) href.searchParams.set(key, value);
      }
      link.href = href.href;
      link.classList.toggle("is-active", linkType === activeType);
      if (linkType === activeType) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
    for (const item of items) item.hidden = Boolean(activeType && item.dataset.updateDetailCategory !== activeType);
    const visibleCount = items.filter((item) => !item.hidden).length;
    status.textContent = visibleCount + " 项资源";
    navigation.restore();
  }
});
