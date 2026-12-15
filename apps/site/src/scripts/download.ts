import { throwIfAborted } from "../lib/abort";
import { beginButtonTask } from "./button-task";
import { saveDownloadBlob } from "./save-download";
import { pageSignal } from "./page-lifecycle";
import { DownloadTimeoutError, orderDownloadSources, readDownload, readDownloadBlob } from "../lib/download-source";
import { getBrowserStatsClient } from "../lib/stats-client";
import { reportDownloadFailure } from "../lib/resource-reports-client";

export async function downloadRendition(button: HTMLButtonElement): Promise<void> {
  const url = button.dataset.downloadUrl;
  const filename = button.dataset.downloadFilename;
  const panel = button.closest<HTMLElement>("[data-download-panel]");
  const status = panel?.querySelector<HTMLElement>("[data-download-status]");
  if (!url || !filename || button.disabled || button.ariaBusy === "true") return;
  const resourceId = button.dataset.resourceId ?? button.closest<HTMLElement>("[data-detail-root]")?.dataset.resourceId;

  const detailAction = button.classList?.contains("detail-file-download");
  const finish = beginButtonTask(button);
  if (!finish) return;
  const showErrors = status?.hasAttribute?.("data-visible-download-errors");
  if (showErrors) status?.classList.add("sr-only");
  if (status) status.textContent = "正在连接…";
  const signal = pageSignal();
  const override = button.dataset.downloadLine;
  const [primary, fallback] = orderDownloadSources(url, button.dataset.backupUrl, override === "r2" || override === "ros" ? override : undefined);
  const explicitBackup = detailAction && button.dataset.downloadKind === "backup";
  const backup = explicitBackup ? undefined : fallback;
  const manual = button.dataset.downloadKind === "backup" || override === "ros";
  let fetched = false;
  try {
    const { data: blob, source, automatic } = await readDownload(primary, backup, signal, (attemptUrl, attemptSignal) => {
      if (status && attemptUrl !== primary) status.textContent = "正在切换线路…";
      let transferring = false;
      return readDownloadBlob(attemptUrl, attemptSignal, () => {
        if (status && !transferring) status.textContent = "正在下载…";
        transferring = true;
      });
    });
    throwIfAborted(signal);
    fetched = true;
    saveDownloadBlob(blob, filename);
    if (resourceId) void getBrowserStatsClient().trackResourceDownload(resourceId, { source, bytes: blob.size, automatic, manual: manual && !automatic });
    if (status) status.textContent = automatic && detailAction ? "已通过备用线路开始下载" : "已开始下载";
  } catch (error) {
    if (signal.aborted) return;
    if (resourceId && !fetched) reportDownloadFailure(resourceId, error);
    console.error("Resource download failed", error);
    const canOpenDirectly = !fetched && !explicitBackup && !backup && error instanceof TypeError && !(error instanceof DownloadTimeoutError);
    if (canOpenDirectly) triggerDirectDownload(url, filename);
    if (showErrors) status?.classList.remove("sr-only");
    if (status) status.textContent = canOpenDirectly
      ? "下载失败，已尝试打开文件链接。如未开始下载，请重试。"
      : error instanceof DownloadTimeoutError ? "下载超时，请重试。" : "下载失败，请稍后重试。";
  } finally {
    finish();
  }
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
