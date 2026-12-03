import { pageSignal } from "./page-lifecycle";
import { orderDownloadSources, readDownload } from "../lib/download-source";
import { getBrowserStatsClient } from "../lib/stats-client";
import { DownloadHttpError, reportDownloadFailure } from "../lib/resource-reports-client";

export async function downloadRendition(button: HTMLButtonElement): Promise<void> {
  const url = button.dataset.downloadUrl;
  const filename = button.dataset.downloadFilename;
  const panel = button.closest<HTMLElement>("[data-download-panel]");
  const status = panel?.querySelector<HTMLElement>("[data-download-status]");
  if (!url || !filename || button.disabled || button.ariaBusy === "true") return;
  const resourceId = button.dataset.resourceId ?? button.closest<HTMLElement>("[data-detail-root]")?.dataset.resourceId;

  const keepFocus = button.classList?.contains("detail-file-download");
  const originalLabel = keepFocus ? "" : button.innerHTML;
  if (keepFocus) button.ariaDisabled = "true";
  else {
    button.disabled = true;
    button.innerHTML = "<span>下载中…</span>";
  }
  button.ariaBusy = "true";
  if (status) status.textContent = "下载中…";
  const signal = pageSignal();
  const override = button.dataset.downloadLine;
  const [primary, fallback] = orderDownloadSources(url, button.dataset.backupUrl, override === "r2" || override === "ros" ? override : undefined);
  const explicitBackup = keepFocus && button.dataset.downloadKind === "backup";
  const backup = explicitBackup ? undefined : fallback;
  const manual = button.dataset.downloadKind === "backup" || override === "ros";
  let fetched = false;
  try {
    const { data: blob, source, automatic } = await readDownload(primary, backup, signal, response => response.blob());
    signal.throwIfAborted();
    fetched = true;
    const objectUrl = URL.createObjectURL(blob);
    triggerDownload(objectUrl, filename);
    if (resourceId) void getBrowserStatsClient().trackResourceDownload(resourceId, { source, bytes: blob.size, automatic, manual: manual && !automatic });
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    if (status) status.textContent = automatic && keepFocus ? "已通过备用线路开始下载" : "已开始下载";
  } catch (error) {
    if (signal.aborted) return;
    if (resourceId && !fetched) reportDownloadFailure(resourceId, error);
    console.error("Resource download failed", error);
    const canOpenDirectly = !explicitBackup && !backup && !(error instanceof DownloadHttpError);
    if (canOpenDirectly) triggerDirectDownload(url, filename);
    if (status) status.textContent = canOpenDirectly
      ? "下载失败，已尝试打开文件链接。如未开始下载，请重试。"
      : "下载失败，请稍后重试。";
  } finally {
    button.ariaBusy = null;
    if (keepFocus) button.ariaDisabled = null;
    else {
      button.disabled = false;
      button.innerHTML = originalLabel;
    }
  }
}

function triggerDownload(url: string, filename: string): void {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}

function triggerDirectDownload(url: string, filename: string): void {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.target = "_blank";
  anchor.rel = "noopener";
  anchor.referrerPolicy = "strict-origin-when-cross-origin";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}
