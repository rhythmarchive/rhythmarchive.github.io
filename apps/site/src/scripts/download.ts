import { abortScope, throwIfAborted } from "../lib/abort";
import { beginButtonTask } from "./button-task";
import { saveDownloadBlob } from "./save-download";
import { createDownloadHistory } from "../lib/download-history";
import { pageSignal } from "./page-lifecycle";
import { getDownloadLine, getDownloadLineMode } from "../lib/download-preference";
import { chooseAutomaticLine } from "../lib/download-routing";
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
  if (showErrors) status?.classList.remove("sr-only");
  if (status) status.textContent = "正在连接…";
  const page = pageSignal();
  const controller = new AbortController();
  const { signal, dispose } = abortScope([page, controller.signal]);
  // A panel has one live region. Avoid competing progress reports, but leave
  // other panels (and the user's chosen line for the next attempt) alone.
  const siblings = [...(panel?.querySelectorAll?.<HTMLButtonElement>("button[data-download-url]:not(:disabled)") ?? [])]
    .filter(other => other !== button);
  for (const other of siblings) other.disabled = true;
  const cancel = status?.parentElement ? document.createElement("button") : undefined;
  if (cancel && status) {
    cancel.type = "button";
    cancel.className = "text-link download-cancel";
    cancel.textContent = "取消下载";
    cancel.addEventListener("click", () => controller.abort(), { once: true });
    status.after(cancel);
  }
  const override = button.dataset.downloadLine;
  const mirror = button.dataset.backupUrl;
  const dual = mirror && mirror !== url;
  const explicitBackup = detailAction && button.dataset.downloadKind === "backup";
  const manual = button.dataset.downloadKind === "backup" || override === "ros";
  let fetched = false;
  try {
    const localLine = override === "r2" || override === "ros" ? override : undefined;
    let line = localLine ?? getDownloadLine();
    if (dual && !localLine && !explicitBackup && getDownloadLineMode() === "auto") {
      const raw = button.dataset.fileBytes ?? "";
      const bytes = Number(raw);
      if (/^[1-9]\d*$/.test(raw) && Number.isSafeInteger(bytes)) {
        line = await chooseAutomaticLine(bytes, signal);
        throwIfAborted(signal);
      }
    }
    if (detailAction && dual && !explicitBackup) {
      // Each rendition may get a different first choice. A settings change resets all rows.
      const alternate = button.parentElement?.querySelector<HTMLButtonElement>('[data-download-kind="backup"]');
      if (alternate) alternate.dataset.downloadLine = line === "r2" ? "ros" : "r2";
    }
    const [primary, fallback] = orderDownloadSources(url, mirror, line);
    const backup = explicitBackup ? undefined : fallback;
    const { data: blob, source, automatic } = await readDownload(primary, backup, signal, (attemptUrl, attemptSignal) => {
      if (status && attemptUrl !== primary) status.textContent = "正在切换线路…";
      let received = 0, total = 0, lastStep = -1;
      return readDownloadBlob(attemptUrl, attemptSignal, (size) => {
        received += size;
        // Bound live-region updates and restart the counter for a new line.
        const step = total > 0 ? Math.min(100, Math.floor(received / total * 10) * 10) : 0;
        if (status && step !== lastStep) {
          status.textContent = step ? `正在下载 ${step}%` : "正在下载…";
          lastStep = step;
        }
      }, length => { total = length; });
    });
    throwIfAborted(signal);
    fetched = true;
    saveDownloadBlob(blob, filename);
    if (resourceId) createDownloadHistory().record([{
      id: resourceId, title: button.closest<HTMLElement>("[data-detail-root]")?.dataset?.resourceTitle || filename,
    }], false);
    if (resourceId) void getBrowserStatsClient().trackResourceDownload(resourceId, { source, bytes: blob.size, automatic, manual: manual && !automatic });
    if (status) status.textContent = automatic && detailAction ? "已通过备用线路开始下载" : "已开始下载";
  } catch (error) {
    if (signal.aborted) {
      if (!page.aborted && status) status.textContent = "下载已取消";
      return;
    }
    if (resourceId && !fetched) reportDownloadFailure(resourceId, error);
    console.error("Resource download failed", error);
    const canOpenDirectly = !fetched && !explicitBackup && !dual && error instanceof TypeError && !(error instanceof DownloadTimeoutError);
    if (canOpenDirectly) triggerDirectDownload(url, filename);
    if (status) status.textContent = canOpenDirectly
      ? "下载失败，已尝试打开文件链接。如未开始下载，请重试。"
      : error instanceof DownloadTimeoutError ? "下载超时，请重试。" : "下载失败，请稍后重试。";
  } finally {
    dispose();
    const restore = cancel && document.activeElement === cancel;
    cancel?.remove();
    for (const other of siblings) other.disabled = false;
    finish();
    if (restore && button.isConnected && !page.aborted) button.focus({ preventScroll: true });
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
