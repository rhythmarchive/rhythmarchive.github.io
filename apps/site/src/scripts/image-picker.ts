import { MAX_BATCH_FILES, type BatchResource } from "../lib/batch";
import { selectionInfo } from "../lib/image-tools";
import { formatBytes } from "../lib/format";
import type { PublicDownload } from "../lib/types";
import { downloadLineChange, getDownloadLineMode } from "../lib/download-preference";
import { downloadSelectedBatch } from "./batch-tray";
import { observeImage } from "./viewport-images";
import { pageSignal } from "./page-lifecycle";

function fileFrom(button?: HTMLElement | null): PublicDownload | undefined {
  if (!button) return;
  const { downloadUrl, downloadFilename, backupUrl, fileBytes } = button.dataset;
  if (!downloadUrl || !downloadFilename) return;
  return { url: downloadUrl, downloadFilename, sizeBytes: Number(fileBytes), mime: "application/octet-stream",
    ...(backupUrl ? { fallbackUrl: backupUrl } : {}) };
}

// The detail page already carries the public download actions. Do not fetch a second manifest.
export function openPicker(root: HTMLElement, tabs: HTMLButtonElement[], select: (button: HTMLButtonElement) => void) {
  const dialog = root.querySelector<HTMLDialogElement>("[data-picker]")!;
  if (dialog.open) return;
  const grid = dialog.querySelector<HTMLElement>("[data-image-choices]")!;
  const status = dialog.querySelector<HTMLElement>("[data-picker-status]")!;
  const zip = dialog.querySelector<HTMLButtonElement>("[data-pick-zip]")!;
  const clear = dialog.querySelector<HTMLButtonElement>("[data-pick-clear]")!;
  const cancel = dialog.querySelector<HTMLButtonElement>("[data-pick-cancel]")!;
  const version = dialog.querySelector<HTMLSelectElement>("[data-picker-source] select")!;
  const line = dialog.querySelector<HTMLSelectElement>("[data-picker-line] select")!;
  const selected = new Set<string>();
  const items = new Map<string, BatchResource>();
  let active: AbortController | undefined;
  const fileFor = (id: string) => {
    const item = items.get(id);
    return version.value === "upscaled" ? item?.upscaled ?? item?.original : item?.original;
  };
  function update() {
    const files = [...selected].map(fileFor);
    const { bytes, error, canDownload } = selectionInfo(files);
    zip.disabled = !canDownload || Boolean(active);
    clear.disabled = !selected.size || Boolean(active);
    line.parentElement!.hidden = !files.some(file => file?.fallbackUrl);
    status.textContent = error || (files.length ? `已选 ${files.length} 张 · ${formatBytes(bytes)}` : "请勾选需要打包的图片。");
    for (const box of grid.querySelectorAll<HTMLInputElement>("input")) {
      box.checked = selected.has(box.value);
      box.disabled = Boolean(active) || !fileFor(box.value) || (!box.checked && selected.size >= MAX_BATCH_FILES);
    }
  }
  if (!dialog.dataset.initialized) {
    dialog.dataset.initialized = "true";
    const tabsById = new Map(tabs.map(tab => [tab.dataset.variantSelect, tab]));
    for (const panel of root.querySelectorAll<HTMLElement>("[data-download-variant]")) {
      const id = panel.dataset.downloadVariant!;
      const tab = tabsById.get(id);
      const originals = [...panel.querySelectorAll<HTMLElement>('[data-download-kind="original"]')].map(fileFrom);
      const upscaled = fileFrom(panel.querySelector<HTMLElement>('[data-download-kind="upscaled"]'));
      const name = tab?.dataset.imageNumber ?? tab?.textContent?.trim() ?? "";
      const cell = document.createElement("div");
      const view = document.createElement("button");
      view.type = "button";
      view.dataset.imageId = id;
      view.setAttribute("aria-label", "查看" + (name || root.dataset.resourceTitle));
      view.addEventListener("click", () => {
        if (active) return;
        dialog.close();
        if (tab) select(tab);
        // The picker trigger moved to another download panel. Show the requested preview.
        const panel = root.querySelector<HTMLElement>("[data-variant-panel]:not([hidden])");
        const preview = panel?.querySelector<HTMLElement>("[data-lightbox-open]:not([hidden] *)") ?? panel;
        preview?.focus({ preventScroll: true });
        preview?.scrollIntoView({ block: "center", behavior: "instant" });
      });
      const thumb = tab ? tab.dataset.variantThumb ?? tab.querySelector("img")?.src
        : root.querySelector<HTMLImageElement>("[data-variant-panel] [data-detail-image]")?.currentSrc;
      if (thumb) {
        const img = new Image();
        img.alt = name;
        img.dataset.viewportSrc = thumb;
        view.append(img);
      } else view.textContent = "查看";
      // A variant has one shared preview. Only its first original has an upscaled counterpart.
      const choices = document.createElement("div");
      if (!originals.length) originals.push(undefined);
      for (const [index, original] of originals.entries()) {
        const key = `${id}:${index}`;
        const title = originals.length > 1 ? `${name ? name + " · " : ""}原图 ${index + 1}` : name;
        items.set(key, { resourceId: root.dataset.resourceId!, route: location.pathname, displayTitle: `${root.dataset.resourceTitle} · ${title}`,
          preview: { small: null, medium: null, large: null }, ...(original ? { original } : {}), ...(index === 0 && upscaled ? { upscaled } : {}) });
        const label = document.createElement("label");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.value = key;
        box.addEventListener("change", () => {
          if (box.checked) selected.add(key); else selected.delete(key);
          update();
        });
        if (tab?.dataset.imageNumber || !name) label.dataset.imageNumber = "";
        label.append(box, title);
        choices.append(label);
      }
      cell.append(view, choices);
      grid.append(cell);
    }
    version.parentElement!.hidden = ![...items.values()].some(item => item.upscaled);
    version.addEventListener("change", update);
    clear.addEventListener("click", () => { selected.clear(); update(); });
    cancel.addEventListener("click", () => active?.abort());
    const close = dialog.querySelector<HTMLButtonElement>("[data-dialog-close]")!;
    dialog.addEventListener("cancel", event => {
      if (active) { event.preventDefault(); active.abort(); }
    });
    const busy = (value: boolean) => {
      version.disabled = line.disabled = close.disabled = value;
      for (const button of grid.querySelectorAll("button")) button.disabled = value;
      zip.hidden = value;
      cancel.hidden = !value;
      update();
    };
    const syncLine = () => {
      const mode = getDownloadLineMode();
      const automatic = line.querySelector<HTMLOptionElement>('option[value="auto"]')!;
      // Omitting a line follows the global mode. Only offer Auto when it can take effect.
      automatic.hidden = automatic.disabled = mode !== "auto";
      line.value = mode;
    };
    window.addEventListener(downloadLineChange, syncLine, { signal: pageSignal() });
    dialog.addEventListener("picker:show", () => {
      syncLine();
      const current = root.querySelector<HTMLElement>("[data-download-variant]:not([hidden])")?.dataset.downloadVariant;
      for (const button of grid.querySelectorAll<HTMLButtonElement>("button")) {
        button.setAttribute("aria-current", String(button.dataset.imageId === current));
      }
      update();
      grid.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest", behavior: "instant" });
    });
    zip.addEventListener("click", async () => {
      if (active || zip.disabled) return;
      active = new AbortController();
      busy(true);
      cancel.focus({ preventScroll: true });
      let feedback = "";
      try {
        await downloadSelectedBatch({
          selectedIds: [...selected], getResource: id => items.get(id), preferUpscaled: version.value === "upscaled",
          filename: "rhythm-archive-images.zip", signal: active.signal,
          ...(line.value === "ros" || line.value === "r2" ? { line: line.value } : {}),
          setStatus(value) { status.textContent = feedback = value; },
          keepFailed(ids) { selected.clear(); for (const id of ids) selected.add(id); },
        });
      } finally {
        active = undefined;
        busy(false);
        if (feedback) status.textContent = feedback;
        if (dialog.open) zip.focus({ preventScroll: true });
      }
    });
    pageSignal().addEventListener("abort", () => active?.abort(), { once: true });
  }
  dialog.showModal();
  dialog.dispatchEvent(new Event("picker:show"));
  for (const image of grid.querySelectorAll<HTMLImageElement>("[data-viewport-src]")) observeImage(image);
}
