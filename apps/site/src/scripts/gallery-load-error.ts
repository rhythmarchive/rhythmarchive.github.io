import { observeImages } from "./viewport-images";

// A default SSR page already contains usable links. Only gate the entire grid
// when the URL or a return position could make those first 48 results stale.
export function beginGalleryLoad(root: HTMLElement, grid: HTMLElement): () => void {
  const restoring = root.hasAttribute("aria-busy") || location.search || history.state?.resourceListPosition;
  if (restoring) {
    root.inert = true;
    root.setAttribute("aria-busy", "true");
  } else {
    observeImages(grid);
  }
  const controls = [...root.querySelectorAll<HTMLElement>(
    ".gallery-toolbar-controls, [data-filter-content], [data-load-more], [data-select-resource], [data-result-download]",
  )].filter((control) => !control.inert);
  for (const control of controls) control.inert = true;
  return () => {
    for (const control of controls) control.inert = false;
  };
}

export function showGalleryLoadError(root: HTMLElement, count: HTMLElement): void {
  count.textContent = "完整列表加载失败";
  const notice = root.querySelector<HTMLElement>("[data-gallery-load-error]");
  if (!notice) return;
  notice.hidden = false;
  notice.querySelector<HTMLButtonElement>("[data-gallery-retry]")?.addEventListener("click", () => {
    window.location.reload();
  }, { once: true });
}
