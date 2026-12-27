import { createDownloadHistory, DOWNLOAD_HISTORY_KEY, DOWNLOAD_HISTORY_LIMIT } from "../lib/download-history";
import { archiveDate, archiveTime } from "../lib/format-date";
import { sitePath } from "../lib/url";
import { pageSignal } from "./page-lifecycle";

export function setupDownloadHistory(root: HTMLElement, base: string): void {
  const dialog = root.querySelector<HTMLDialogElement>("[data-download-history]")!;
  const open = root.querySelector<HTMLButtonElement>("[data-download-history-open]")!;
  const close = dialog.querySelector<HTMLButtonElement>("[data-download-history-close]")!;
  const clear = dialog.querySelector<HTMLButtonElement>("[data-download-history-clear]")!;
  const list = dialog.querySelector<HTMLOListElement>("ol")!;
  const status = dialog.querySelector<HTMLElement>("[role=status]")!;
  const history = createDownloadHistory();
  function render() {
    const entries = history.read();
    clear.disabled = entries?.length === 0;
    status.textContent = !entries ? "无法读取下载记录。" : !entries.length ? "暂无下载记录。"
      : `最近 ${entries.length} 项，最多保留 ${DOWNLOAD_HISTORY_LIMIT} 项。`;
    list.replaceChildren();
    for (const { id, title, at, zip } of entries ?? []) {
      const row = document.createElement("li");
      const link = document.createElement("a");
      link.href = sitePath("/r/" + encodeURIComponent(id) + "/", base);
      link.textContent = title;
      const time = document.createElement("time");
      time.dateTime = new Date(at).toISOString();
      time.textContent = (zip ? "ZIP · " : "") + archiveDate.format(at) + " " + archiveTime.format(at);
      row.append(link, time);
      list.append(row);
    }
  }
  open.hidden = false;
  open.addEventListener("click", () => { render(); dialog.showModal(); });
  close.addEventListener("click", () => dialog.close());
  clear.addEventListener("click", () => {
    const lang = document.documentElement.dataset.uiLanguage;
    const question = lang === "ja" ? "このブラウザのダウンロード履歴を消去しますか？保存済みのファイル、お気に入り、閲覧履歴は残ります。" : lang === "en"
      ? "Clear download history in this browser? Downloaded files, saved items and browsing history will be kept."
      : "清空此浏览器中的下载记录？已下载的文件、收藏和浏览历史会保留。";
    if (!confirm(question)) return;
    if (!history.clear()) { status.textContent = "清空失败，请检查浏览器的存储设置。"; return; }
    close.focus();
    render();
  });
  // Storage events reach other tabs only. A ZIP can finish while this
  // dialog is already open in the tab that wrote the history.
  root.addEventListener("batch:busy-change", () => {
    if (dialog.open) render();
  }, { signal: pageSignal() });
  window.addEventListener("storage", (event) => {
    if (dialog.open && (event.key === DOWNLOAD_HISTORY_KEY || event.key === null)) render();
  }, { signal: pageSignal() });
}
