import { setupCardTools } from "./card-tools";
import { abortScope, throwIfAborted } from "../lib/abort";
import { observeImage } from "./viewport-images";
import { reconcileList, setSurfaceVisible } from "./motion";
import { saveDownloadBlob } from "./save-download";
import { createDownloadHistory } from "../lib/download-history";
import { reportDownloadFailure } from "../lib/resource-reports-client";
import { downloadLineNames, getDownloadLineMode, type DownloadLine, type DownloadLineMode } from "../lib/download-preference";
import { chooseDownloadRoute, lineForTransfer, type DownloadRoute } from "../lib/download-routing";
import { DownloadTimeoutError, monitorDownloadBody, orderDownloadSources, readDownload, readDownloadBlob, readDownloadResponse } from "../lib/download-source";
import { DOWNLOAD_CONCURRENCY, MAX_BATCH_BYTES, MAX_BATCH_FILES, toggleBatchSelection, uniqueZipFilename, type BatchResource } from "../lib/batch";
import { getBrowserStatsClient } from "../lib/stats-client";
import { sitePath } from "../lib/url";
import type { PublicDownload, PublicSearchImage } from "../lib/types";
import { pageSignal } from "./page-lifecycle";

type BatchDownloadPreference = {
  preferUpscaled: boolean;
  keepFailed?: (ids: readonly string[]) => void;
  line?: DownloadLine | undefined;
  chooseLine?: (dual: number, total: number, signal: AbortSignal) => Promise<DownloadLineMode | undefined>;
};

type BatchTrayOptions = {
  root: HTMLElement;
  grid: HTMLElement;
  getResource: (resourceId: string) => BatchResource | undefined;
  onSelectionChange?: (selectedIds: readonly string[]) => void;
  onDetailLink?: (link: HTMLAnchorElement) => void;
  selectionScope?: string;
  onDownload: (preference: BatchDownloadPreference, selectedIds: readonly string[], setStatus: (value: string) => void, signal?: AbortSignal) => Promise<void>;
};

export type BatchTrayController = {
  clearSelection(): void;
  replaceSelection(ids: readonly string[]): void;
  isSelected(resourceId: string): boolean;
  selectedIds(): string[];
  syncCards(): void;
  setBusy(busy: boolean): void;
  setStatus(value: string): void;
  isBusy(): boolean;
  downloadIds(ids: readonly string[], preferUpscaled: boolean, setStatus: (value: string) => void, signal: AbortSignal): Promise<void>;
};

function selectionStorageKey(scope: string): string {
  return "rhythm-archive-selection:" + scope;
}

export function readBatchSelection(scope?: string): string[] {
  if (!scope) return [];
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(selectionStorageKey(scope)) ?? "[]");
    return Array.isArray(saved) ? saved.slice(0, MAX_BATCH_FILES).filter((id): id is string => typeof id === "string") : [];
  } catch { return []; }
}

export function createBatchTray(options: BatchTrayOptions): BatchTrayController {
  const signal = pageSignal();
  const tray = options.root.querySelector<HTMLElement>("[data-batch-tray]");
  const panel = options.root.querySelector<HTMLElement>("[data-batch-selected-panel]");
  const viewButton = options.root.querySelector<HTMLButtonElement>("[data-batch-view]");
  const closeButton = options.root.querySelector<HTMLButtonElement>("[data-batch-close]");
  const list = options.root.querySelector<HTMLElement>("[data-batch-selected-list]");
  const thumbs = options.root.querySelector<HTMLElement>("[data-batch-thumbs]");
  const count = options.root.querySelector<HTMLElement>("[data-batch-count]");
  const status = options.root.querySelector<HTMLElement>("[data-batch-status]");
  const downloadButton = tray?.querySelector<HTMLButtonElement>("[data-batch-download]");
  const cancelButton = tray?.querySelector<HTMLButtonElement>("[data-batch-cancel]");
  let selectionTask: AbortController | undefined;
  const lineDialog = options.root.querySelector<HTMLDialogElement>("[data-batch-line-dialog]");
  const versionControl = tray?.querySelector<HTMLLabelElement>("[data-batch-version-control]");
  const version = versionControl?.querySelector("select");
  const selectionKey = options.selectionScope ? selectionStorageKey(options.selectionScope) : undefined;
  const selected = new Set(readBatchSelection(options.selectionScope).filter((id) => options.getResource(id)));
  let panelOpen = false;
  let lastTrigger: HTMLButtonElement | null = null;
  let busy = false;

  if (!tray || !panel || !list || !thumbs || !count) {
    return {
      clearSelection: () => undefined,
      replaceSelection: () => undefined,
      isSelected: () => false,
      selectedIds: () => [],
      syncCards: () => undefined,
      setBusy: () => undefined,
      setStatus: () => undefined,
      isBusy: () => false,
      downloadIds: async () => undefined,
    };
  }

  const cardTools = setupCardTools(options.root, options.grid, options.getResource, signal);
  const controller: BatchTrayController = {
    clearSelection,
    replaceSelection(ids) {
      if (busy) return;
      const next = [...new Set(ids)].filter(id => options.getResource(id)).slice(0, MAX_BATCH_FILES);
      if (!next.length) { clearSelection(); return; }
      selected.clear();
      for (const id of next) selected.add(id);
      controller.setStatus("");
      renderTray();
      options.onSelectionChange?.(next);
    },
    isSelected: (resourceId) => selected.has(resourceId),
    selectedIds: () => [...selected],
    syncCards,
    setBusy,
    setStatus: (value) => { if (status) status.textContent = value; },
    isBusy: () => busy,
    downloadIds: (ids, preferUpscaled, setStatus, taskSignal) => startDownload({ preferUpscaled }, ids, setStatus, taskSignal),
  };

  options.grid.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>("[data-select-resource]");
    const resourceId = button?.dataset.selectResource;
    if (!button || !resourceId) return;
    event.preventDefault();
    event.stopPropagation();
    toggle(resourceId);
  });

  cancelButton?.addEventListener("click", () => {
    if (!selectionTask || selectionTask.signal.aborted) return;
    cancelButton.ariaDisabled = "true";
    controller.setStatus("正在取消…");
    selectionTask.abort();
  });
  tray.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const clear = target.closest<HTMLButtonElement>("[data-batch-clear]");
    if (clear) {
      event.preventDefault();
      clearSelection();
      return;
    }
    const view = target.closest<HTMLButtonElement>("[data-batch-view]");
    if (view) {
      event.preventDefault();
      if (panelOpen) closePanel(true); else openPanel(view);
      return;
    }
    const close = target.closest<HTMLButtonElement>("[data-batch-close]");
    if (close) {
      event.preventDefault();
      closePanel(true);
      return;
    }
    const remove = target.closest<HTMLButtonElement>("[data-batch-remove]");
    const removeId = remove?.dataset.batchRemove;
    if (remove && removeId) {
      event.preventDefault();
      removeSelection(removeId);
      return;
    }
    const download = target.closest<HTMLButtonElement>("[data-batch-download]");
    if (download && !busy) {
      event.preventDefault();
      void downloadSelection();
    }
  });
  list.addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>(".batch-selected-link") : null;
    if (link && !event.defaultPrevented) options.onDetailLink?.(link);
  });

  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closePanel(true);
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = getFocusable(panel);
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  renderTray();
  return controller;

  function toggle(resourceId: string): void {
    if (busy) return;
    const result = toggleBatchSelection([...selected], resourceId, MAX_BATCH_FILES);
    if (result.limited) {
      controller.setStatus("最多选择 " + MAX_BATCH_FILES + " 项。");
      return;
    }
    selected.clear();
    for (const id of result.selected) selected.add(id);
    controller.setStatus("");
    renderTray();
    options.onSelectionChange?.([...selected]);
  }

  function removeSelection(resourceId: string): void {
    const removeControls = ":scope > :not([data-motion-ghost]) [data-batch-remove]";
    const buttons = [...list!.querySelectorAll<HTMLButtonElement>(removeControls)];
    const focusedIndex = buttons.findIndex((button) => button === document.activeElement && button.dataset.batchRemove === resourceId);
    if (busy || !selected.delete(resourceId)) return;
    controller.setStatus("");
    renderTray();
    if (focusedIndex >= 0) {
      const remaining = [...list!.querySelectorAll<HTMLButtonElement>(removeControls)];
      const next = remaining[Math.min(focusedIndex, remaining.length - 1)];
      if (next) next.focus();
      else restoreGridFocus(resourceId);
    }
    options.onSelectionChange?.([...selected]);
  }

  function clearSelection(): void {
    if (busy) return;
    const restoreFocus = tray!.contains(document.activeElement);
    const lastSelected = [...selected].at(-1);
    selected.clear();
    controller.setStatus("");
    renderTray();
    if (restoreFocus) restoreGridFocus(lastSelected);
    options.onSelectionChange?.([]);
  }

  function restoreGridFocus(resourceId?: string): void {
    // Stop an in-flight smooth scroll before measuring where focus will land.
    window.scrollTo({ top: window.scrollY, behavior: "instant" });
    const top = Math.max(0, document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0);
    const isRendered = (control: HTMLElement) => control.offsetWidth > 0 && !control.closest("[inert]")
      && getComputedStyle(control).visibility === "visible";
    const inViewport = (control: HTMLElement) => {
      const rect = control.getBoundingClientRect();
      return rect.top >= top && rect.bottom <= window.innerHeight;
    };
    const controls = [...options.grid.querySelectorAll<HTMLButtonElement>("[data-select-resource]:enabled")];
    const preferred = controls.find((button) => button.dataset.selectResource === resourceId);
    const local = [preferred, ...controls].find((button) => button && inViewport(button) && isRendered(button));
    if (local) {
      local.focus({ preventScroll: true });
      return;
    }
    // Empty results should return to the controls that can change the current list.
    const target = [...options.root.querySelectorAll<HTMLElement>('input[type="search"]:enabled, [role="tab"][aria-selected="true"]')]
      .find(isRendered) ?? controls.find(isRendered) ?? options.root;
    if (target === options.root && !target.hasAttribute("tabindex")) target.tabIndex = -1;
    if (!inViewport(target)) target.scrollIntoView({ block: target === options.root ? "start" : "center", behavior: "instant" });
    target.focus({ preventScroll: true });
  }

  function openPanel(trigger: HTMLButtonElement): void {
    if (selected.size === 0 || busy) return;
    lastTrigger = trigger;
    panelOpen = true;
    void setSurfaceVisible(panel!, true);
    viewButton?.setAttribute("aria-expanded", "true");
    renderSelectedList();
    closeButton?.focus();
  }

  function closePanel(returnFocus: boolean): void {
    panelOpen = false;
    // The list stays painted through the exit; it is emptied only once hidden.
    void setSurfaceVisible(panel!, false).then((settled) => { if (settled && !panelOpen) list!.replaceChildren(); });
    viewButton?.setAttribute("aria-expanded", "false");
    const trigger = lastTrigger;
    lastTrigger = null;
    if (returnFocus && trigger?.isConnected) trigger.focus();
  }

  function renderTray(): void {
    try {
      if (selectionKey) {
        if (selected.size) sessionStorage.setItem(selectionKey, JSON.stringify([...selected]));
        else sessionStorage.removeItem(selectionKey);
      }
    } catch { /* Selection remains usable in this page. */ }
    void setSurfaceVisible(tray!, selected.size > 0);
    if (versionControl && version) {
      versionControl.hidden = ![...selected].some((resourceId) => {
        const resource = options.getResource(resourceId);
        return Boolean(resource?.upscaled || resource?.hasUpscaled);
      });
      if (versionControl.hidden) version.value = "original";
    }
    options.root.classList.toggle("has-selection", selected.size > 0);
    count!.textContent = "已选择 " + selected.size.toLocaleString("zh-CN") + " / " + MAX_BATCH_FILES + " 项";
    renderThumbnails();
    if (panelOpen || selected.size === 0) renderSelectedList();
    syncCards();
    if (selected.size === 0 && panelOpen) closePanel(false);
  }

  function renderThumbnails(): void {
    const resources = [...selected]
      .map((resourceId) => options.getResource(resourceId))
      .filter((resource): resource is BatchResource => Boolean(resource));
    const visible = resources.slice(0, 2);
    const existing = new Map([...thumbs!.querySelectorAll<HTMLImageElement>("img[data-resource-id]:not([data-motion-ghost])")].map((image) => [image.dataset.resourceId, image]));
    const next: HTMLElement[] = visible.map((resource) => existing.get(resource.resourceId) ?? createThumbnail(resource));
    const remaining = selected.size - visible.length;
    if (remaining > 0) {
      const more = thumbs!.querySelector<HTMLSpanElement>(".batch-tray-thumb-more:not([data-motion-ghost])") ?? document.createElement("span");
      more.className = "batch-tray-thumb-more";
      more.textContent = "+" + remaining;
      next.push(more);
    }
    reconcileList(thumbs!, next, (node) => node.dataset.resourceId ?? "more");
  }

  function renderSelectedList(): void {
    const resources = [...selected]
      .map((resourceId) => ({ resourceId, resource: options.getResource(resourceId) }))
      .filter((entry): entry is { resourceId: string; resource: BatchResource } => Boolean(entry.resource));
    const rows = new Map([...list!.children].filter((row) => !row.hasAttribute("data-motion-ghost")).map((row) => [(row as HTMLElement).dataset.resourceId, row]));
    const next = resources.map(({ resourceId, resource }) => {
      const existing = rows.get(resourceId);
      if (existing) return existing;
      const row = document.createElement("div");
      row.className = "batch-selected-item";
      row.dataset.resourceId = resourceId;
      const link = document.createElement("a");
      link.className = "batch-selected-link";
      link.dataset.resourceId = resourceId;
      link.href = resolveSitePath(options.root, resource.route);
      const image = createThumbnail(resource, "batch-selected-image");
      image.alt = "";
      const title = document.createElement("span");
      title.textContent = resource.displayTitle;
      if (resource.batchNote) {
        const note = document.createElement("span");
        note.dataset.batchNote = "";
        note.textContent = resource.batchNote;
        title.append(" · ", note);
      }
      link.append(image, title);
      const remove = document.createElement("button");
      remove.className = "batch-selected-remove";
      remove.type = "button";
      remove.dataset.batchRemove = resourceId;
      remove.setAttribute("aria-label", "取消选择 " + resource.displayTitle);
      remove.textContent = "×";
      remove.disabled = busy;
      row.append(link, remove);
      return row;
    });
    reconcileList(list!, next as HTMLElement[], (row) => row.dataset.resourceId);
  }

  function syncCards(): void {
    cardTools?.sync();
    for (const button of options.grid.querySelectorAll<HTMLButtonElement>("[data-select-resource]")) {
      const resourceId = button.dataset.selectResource;
      if (!resourceId) continue;
      const selectedState = selected.has(resourceId);
      const title = button.closest<HTMLElement>("[data-resource-card]")?.querySelector("h3")?.textContent?.trim() || "资源";
      button.setAttribute("aria-pressed", String(selectedState));
      button.disabled = busy;
      button.setAttribute("aria-label", (selectedState ? "取消选择 " : "选择 ") + title);
      button.closest<HTMLElement>("[data-resource-card]")?.classList.toggle("is-selected", selectedState);
    }
  }

  function chooseLine(dual: number, total: number, signal: AbortSignal): Promise<DownloadLineMode | undefined> {
    if (!lineDialog || signal.aborted) return Promise.resolve(undefined);
    const dialog = lineDialog;
    const mode = getDownloadLineMode();
    const lines: DownloadLineMode[] = mode === "auto" ? ["auto", "r2", "ros"] : [mode, mode === "r2" ? "ros" : "r2"];
    const buttons = [...dialog.querySelectorAll<HTMLButtonElement>("[data-batch-pick-line]")];
    for (const [index, button] of buttons.entries()) {
      const line = lines[index];
      button.hidden = !line;
      button.value = line ?? "";
      if (line) button.textContent = line === "auto" ? "自动选择" : downloadLineNames[line] + (line === mode ? "（首选）" : "");
    }
    dialog.querySelector<HTMLElement>("[data-batch-line-note]")!.textContent = dual < total
      ? `${dual} 项可选择线路，其余 ${total - dual} 项使用各自可用的线路。`
      : "优先使用所选线路，失败时自动切换。";
    dialog.returnValue = "";
    dialog.showModal();
    return new Promise((resolve) => {
      const abort = () => dialog.close();
      signal.addEventListener("abort", abort, { once: true });
      dialog.addEventListener("close", () => {
        signal.removeEventListener("abort", abort);
        resolve(signal.aborted ? undefined : lines.find(line => line === dialog.returnValue));
      }, { once: true });
    });
  }

  function setBusy(value: boolean): void {
    busy = value;
    if (version) version.disabled = value;
    if (downloadButton) downloadButton.ariaBusy = value ? "true" : null;
    for (const button of tray!.querySelectorAll<HTMLButtonElement>("[data-batch-clear], [data-batch-view], [data-batch-remove]")) button.disabled = value;
    if (downloadButton) downloadButton.ariaDisabled = value ? "true" : null;
    syncCards();
    options.root.dispatchEvent(new Event("batch:busy-change"));
  }

  async function downloadSelection(): Promise<void> {
    const task = new AbortController();
    selectionTask = task;
    const moveFocus = document.activeElement === downloadButton;
    if (downloadButton && cancelButton) {
      cancelButton.hidden = false;
      cancelButton.ariaDisabled = null;
      if (moveFocus) cancelButton.focus({ preventScroll: true });
      downloadButton.hidden = true;
    }
    try {
      await startDownload({
        preferUpscaled: version?.value === "upscaled",
        ...(lineDialog ? { chooseLine } : {}),
        // Only a download of the current selection may narrow it for a retry.
        keepFailed(ids) {
          selected.clear();
          for (const id of ids) selected.add(id);
          renderTray();
          options.onSelectionChange?.([...selected]);
        },
      }, [...selected], controller.setStatus, task.signal);
    } finally {
      selectionTask = undefined;
      if (!signal.aborted && downloadButton && cancelButton) {
        const restoreFocus = document.activeElement === cancelButton;
        downloadButton.hidden = false;
        if (restoreFocus) downloadButton.focus({ preventScroll: true });
        cancelButton.hidden = true;
      }
    }
  }

  async function startDownload(preference: BatchDownloadPreference, ids: readonly string[] = [...selected], setStatus = controller.setStatus, taskSignal?: AbortSignal): Promise<void> {
    if (busy) return;
    const snapshot = Object.freeze([...new Set(ids)]);
    if (snapshot.length === 0 || snapshot.length > MAX_BATCH_FILES) {
      setStatus(snapshot.length ? `最多选择 ${MAX_BATCH_FILES} 项，请减少选择。` : "没有符合条件的资源。");
      return;
    }
    setBusy(true);
    setStatus("正在读取下载信息…");
    try {
      await options.onDownload(preference, snapshot, setStatus, taskSignal);
    } catch (error) {
      if (signal.aborted) return;
      if (taskSignal?.aborted) { setStatus("下载已取消"); return; }
      console.error("Batch download failed", error);
      setStatus("下载失败，请重试");
    } finally {
      if (!signal.aborted && options.root.isConnected) setBusy(false);
    }
  }
}

export async function downloadSelectedBatchFromManifest(options: BatchDownloadPreference & {
  selectedIds: readonly string[];
  getResource: (resourceId: string) => BatchResource | undefined;
  manifestUrl: string | string[];
  filename: string;
  setStatus: (value: string) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const page = pageSignal();
  if (options.selectedIds.length === 0 || options.selectedIds.length > MAX_BATCH_FILES) {
    options.setStatus(options.selectedIds.length ? `最多选择 ${MAX_BATCH_FILES} 项，请减少选择。` : "没有符合条件的资源。");
    return;
  }
  const { signal, dispose } = abortScope(options.signal ? [page, options.signal] : [page]);
  try {
    throwIfAborted(signal);
    const urls = typeof options.manifestUrl === "string" ? [options.manifestUrl] : options.manifestUrl;
    const manifests = await Promise.allSettled(urls.map(url => readDownloadResponse(url, signal,
      (response, onActivity) => monitorDownloadBody(response, onActivity).json() as Promise<Record<string, Pick<BatchResource, "original" | "upscaled">>>)));
    throwIfAborted(signal);
    // A category outage must not prevent other categories from being saved.
    if (manifests[0]?.status === "rejected" && manifests.every(result => result.status === "rejected")) {
      options.setStatus(downloadFailureMessage(manifests[0].reason));
      return;
    }
    const downloads: Record<string, Pick<BatchResource, "original" | "upscaled">> = {};
    for (const result of manifests) {
      if (result.status === "fulfilled") Object.assign(downloads, result.value);
    }
    await downloadSelectedBatch({
      ...options,
      getResource: (resourceId) => {
        const card = options.getResource(resourceId);
        return card ? { ...card, ...downloads[resourceId] } : undefined;
      },
    });
  } catch (error) {
    if (signal.aborted) { if (!page.aborted) options.setStatus("下载已取消"); return; }
    console.error("Batch manifest failed", error);
    options.setStatus(downloadFailureMessage(error));
  } finally {
    dispose();
  }
}

export async function downloadSelectedBatch(options: BatchDownloadPreference & {
  selectedIds: readonly string[];
  getResource: (resourceId: string) => BatchResource | undefined;
  filename: string;
  setStatus: (value: string) => void;
  signal?: AbortSignal;
}): Promise<void> {
  if (options.selectedIds.length === 0) return;
  if (options.selectedIds.length > MAX_BATCH_FILES) {
    options.setStatus("最多选择 " + MAX_BATCH_FILES + " 项，请减少选择。");
    return;
  }
  const failed = new Set<string>();
  const items: { id: string; resource: BatchResource; download: PublicDownload }[] = [];
  for (const id of options.selectedIds) {
    const resource = options.getResource(id);
    const download = resource && chooseDownload(resource, options.preferUpscaled);
    if (resource && download) items.push({ id, resource, download });
    else failed.add(id);
  }
  const totalBytes = items.reduce((sum, { download: { sizeBytes } }) =>
    sum + (Number.isSafeInteger(sizeBytes) && sizeBytes > 0 ? sizeBytes : 0), 0);
  if (totalBytes > MAX_BATCH_BYTES) {
    options.setStatus("所选文件总大小超过 " + MAX_BATCH_BYTES / (1024 * 1024) + " MiB，请减少选择。");
    return;
  }

  const multiplicity = new Map<string, number>();
  for (const { download } of items) multiplicity.set(download.url, (multiplicity.get(download.url) ?? 0) + 1);
  let downloadedBytes = 0;
  let completed = failed.size;
  const controller = new AbortController();
  const page = pageSignal();
  const { signal, dispose } = abortScope([controller.signal, page, ...(options.signal ? [options.signal] : [])]);
  const dual = items.filter(({ download }) => download.fallbackUrl && download.fallbackUrl !== download.url);
  type Delivery = Awaited<ReturnType<typeof readDownload<Blob>>>;
  const objects = new Map<string, Promise<Delivery | undefined>>();
  try {
    let chosenLine: DownloadLineMode | undefined = options.line;
    if (dual.length && !chosenLine && options.chooseLine) {
      options.setStatus("");
      chosenLine = await options.chooseLine(dual.length, items.length, signal);
      if (!chosenLine) { if (!page.aborted) options.setStatus("下载已取消"); return; }
    }
    const mode = chosenLine ?? getDownloadLineMode();
    let route: DownloadRoute = mode === "auto" ? "r2" : mode;
    if (dual.length && mode === "auto") {
      const bytes = dualTransferBytes(dual);
      if (bytes > 0) {
        options.setStatus("正在选择下载线路…");
        route = await chooseDownloadRoute(bytes, signal, chosenLine === "auto");
        throwIfAborted(signal);
      }
    }
    options.setStatus("正在下载 " + completed + " / " + options.selectedIds.length);
    await runWithConcurrency(items, DOWNLOAD_CONCURRENCY, async ({ id, download, resource }) => {
      throwIfAborted(signal);
      let delivery = objects.get(download.url);
      if (!delivery) {
        const [primary, backup] = orderDownloadSources(download.url, download.fallbackUrl, lineForTransfer(route));
        const copies = multiplicity.get(download.url)!;
        delivery = readDownload(primary, backup, signal, async (url, attemptSignal) => {
          let received = 0;
          try {
            return await readDownloadBlob(url, attemptSignal, size => {
              const added = size * copies;
              if (downloadedBytes + added > MAX_BATCH_BYTES) throw new BatchSizeError();
              downloadedBytes += added;
              received += added;
            }, declaredLength => {
              if (declaredLength * copies > MAX_BATCH_BYTES - downloadedBytes) throw new BatchSizeError();
            });
          } catch (error) {
            downloadedBytes -= received;
            throw error;
          }
        }).catch(error => {
          if (signal.aborted) throw error;
          // The byte cap applies to the entire archive, not to one failed URL.
          if (error instanceof BatchSizeError) {
            controller.abort(error);
            throw error;
          }
          reportDownloadFailure(resource.resourceId, error);
          return undefined;
        });
        objects.set(download.url, delivery);
      }
      if (!(await delivery)) failed.add(id);
      throwIfAborted(signal);
      options.setStatus("正在下载 " + ++completed + " / " + options.selectedIds.length);
    });
    throwIfAborted(signal);
    if (failed.size === options.selectedIds.length) {
      options.setStatus("全部下载失败，请重试。");
      return;
    }
    options.setStatus("正在打包 ZIP…");
    const { packBatchZip } = await import("../lib/batch-zip");
    const usedNames = new Set<string>();
    const entries: [string, Blob][] = [];
    // Several selected files can belong to one resource. Mixed sources can only
    // be counted, since a single download event cannot divide bytes across lines.
    const stats = new Map<string, { source: DownloadLine; bytes: number; automatic: boolean; manual?: boolean } | undefined>();
    for (const { resource, download } of items) {
      const delivery = await objects.get(download.url)!;
      if (!delivery) continue;
      const { data, source, automatic } = delivery;
      entries.push([uniqueZipFilename(usedNames, download.downloadFilename), data]);
      const manual = chosenLine === "ros" && Boolean(download.fallbackUrl) && !automatic;
      const id = resource.resourceId;
      const previous = stats.get(id);
      if (!stats.has(id)) {
        stats.set(id, { source, automatic, bytes: data.size, ...(manual ? { manual } : {}) });
      } else if (previous?.source === source) {
        previous.bytes += data.size;
        previous.automatic &&= automatic;
        if (!manual) delete previous.manual;
      } else {
        stats.set(id, undefined);
      }
    }
    objects.clear();
    const archive = await packBatchZip(entries, signal);
    throwIfAborted(signal);
    saveDownloadBlob(archive, options.filename);
    createDownloadHistory().record(items.filter(({ id }) => !failed.has(id))
      .map(({ resource }) => ({ id: resource.resourceId, title: resource.displayTitle })), true);
    if (failed.size) {
      const ids = options.selectedIds.filter(id => failed.has(id));
      const names = ids.map(id => options.getResource(id)?.displayTitle || `第 ${options.selectedIds.indexOf(id) + 1} 项`);
      const summary = options.keepFailed && names.length > 2 ? names.slice(0, 2).join("、") + "等" : names.join("、");
      options.keepFailed?.(ids);
      const next = options.keepFailed ? "已保留失败项，可重新下载。" : "请单独重试。";
      options.setStatus(`已打包 ${entries.length} 项，${ids.length} 项失败：${summary}。${next}`);
    } else {
      options.setStatus("已开始下载");
    }
    const statsClient = getBrowserStatsClient();
    for (const [resourceId, delivery] of stats) void statsClient.trackResourceDownload(resourceId, delivery);
  } catch (error) {
    if (page.aborted) return;
    if (options.signal?.aborted) { options.setStatus("下载已取消"); return; }
    const failure = controller.signal.aborted ? controller.signal.reason : error;
    console.error("Batch download failed", failure);
    options.setStatus(downloadFailureMessage(failure));
  } finally {
    dispose();
    objects.clear();
  }
}

class BatchSizeError extends Error {}

// The ZIP size limit counts every entry, but a shared URL is transferred only once.
function dualTransferBytes(items: readonly { download: PublicDownload }[]): number {
  const sizes = new Map<string, number>();
  let bytes = 0;
  for (const { download: { url, sizeBytes } } of items) {
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) return 0;
    const previous = sizes.get(url);
    if (previous !== undefined) {
      if (previous !== sizeBytes) return 0;
      continue;
    }
    sizes.set(url, sizeBytes);
    bytes += sizeBytes;
  }
  return Number.isSafeInteger(bytes) ? bytes : 0;
}

function downloadFailureMessage(error: unknown): string {
  if (error instanceof BatchSizeError) return `文件总大小超过 ${MAX_BATCH_BYTES / (1024 * 1024)} MiB，请减少选择。`;
  if (error instanceof DownloadTimeoutError) return "下载超时，请重试";
  return "下载失败，请重试";
}

function chooseDownload(resource: BatchResource, preferUpscaled: boolean): PublicDownload | undefined {
  return preferUpscaled ? resource.upscaled ?? resource.original : resource.original;
}

function createThumbnail(resource: BatchResource, className = "batch-tray-thumb"): HTMLImageElement {
  const image = document.createElement("img");
  image.className = className;
  image.dataset.resourceId = resource.resourceId;
  const preview = pickPreview(resource.preview);
  if (!preview) {
    image.alt = "";
    return image;
  }
  image.dataset.viewportSrc = preview.primary.url;
  if (preview.primary.width) image.width = preview.primary.width;
  if (preview.primary.height) image.height = preview.primary.height;
  image.alt = resource.displayTitle;
  if (preview.fallback) {
    image.dataset.fallbackSrc = preview.fallback.url;
    if (preview.fallback.width) image.dataset.fallbackWidth = String(preview.fallback.width);
    if (preview.fallback.height) image.dataset.fallbackHeight = String(preview.fallback.height);
  }
  image.loading = "lazy";
  image.decoding = "async";
  observeImage(image);
  return image;
}

function pickPreview(preview: BatchResource["preview"]): { primary: PublicSearchImage; fallback?: PublicSearchImage } | undefined {
  const candidates = [preview.small, preview.medium, preview.large].filter((candidate): candidate is PublicSearchImage => Boolean(candidate));
  const primary = candidates[0];
  if (!primary) return undefined;
  return { primary, ...(candidates[1] ? { fallback: candidates[1] } : {}) };
}

function getFocusable(scope: HTMLElement): HTMLElement[] {
  return [...scope.querySelectorAll<HTMLElement>("button:not([disabled]), a[href]")];
}

function resolveSitePath(root: HTMLElement, route: string): string {
  const base = root.dataset.basePath ?? document.documentElement.dataset.basePath ?? "/";
  return sitePath(route, base);
}

async function runWithConcurrency<T>(items: T[], concurrency: number, worker: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      if (item !== undefined) await worker(item);
    }
  });
  const results = await Promise.allSettled(workers);
  const failure = results.find((result) => result.status === "rejected");
  if (failure?.status === "rejected") throw failure.reason;
}
