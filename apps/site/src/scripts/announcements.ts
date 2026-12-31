import { beginButtonTask } from "./button-task";
import type { Announcement } from "../data/announcements";
import { ANNOUNCEMENT_READ_KEY, createAnnouncementReadState } from "../lib/announcement-read-state";
import { setSurfaceVisible, revealContent } from "./motion";
import { motionLevel } from "./motion-preference";
import { loadStaticData } from "./static-data";

// Owned by the persistent header, just like settings and the game menu.
export function setupAnnouncements(beforeOpen: () => void) {
  const root = document.querySelector<HTMLDetailsElement>("[data-announcements]");
  if (!root) return;
  const trigger = root.querySelector<HTMLElement>("summary");
  const panel = root.querySelector<HTMLElement>("[data-announcements-panel]");
  const closeButton = root.querySelector<HTMLButtonElement>("[data-announcements-close]");
  const dot = root.querySelector<HTMLElement>(".announcement-unread");
  if (!trigger || !panel || !closeButton || !dot) return;
  const latest = root.dataset.latestId;
  const reminder = document.querySelector<HTMLElement>("[data-announcements-notice]");
  const reminderOpen = reminder?.querySelector<HTMLButtonElement>("[data-announcements-notice-open]");
  const reminderDismiss = reminder?.querySelector<HTMLButtonElement>("[data-announcements-notice-dismiss]");
  const stores: Storage[] = [];
  for (const name of ["localStorage", "sessionStorage"] as const) {
    try { stores.push(window[name]); } catch { /* Storage can be disabled. */ }
  }
  const read = createAnnouncementReadState(stores);
  let opened = false;
  panel.hidden = true;
  panel.inert = true;
  trigger.setAttribute("aria-expanded", "false");
  const syncUnread = () => {
    dot.hidden = !latest || read.has(latest);
    if (dot.hidden && reminder && !reminder.hidden) {
      if (reminder.contains(document.activeElement)) trigger.focus({ preventScroll: true });
      reminder.hidden = true;
    }
  };
  const close = (returnFocus = false) => {
    if (!opened) return;
    opened = false;
    trigger.setAttribute("aria-expanded", "false");
    void setSurfaceVisible(panel, false).then((settled) => { if (settled) root.open = false; });
    if (returnFocus) trigger.focus({ preventScroll: true });
  };
  const open = () => {
    if (opened) return;
    beforeOpen();
    opened = true;
    root.open = true;
    trigger.setAttribute("aria-expanded", "true");
    void setSurfaceVisible(panel, true);
    if (latest) read.mark(latest);
    closeButton.focus({ preventScroll: true });
    syncUnread();
  };
  trigger.addEventListener("click", (event) => { event.preventDefault(); if (opened) close(); else open(); });
  reminderOpen?.addEventListener("click", open);
  reminderDismiss?.addEventListener("click", () => {
    if (latest) read.mark(latest);
    syncUnread();
  });
  closeButton.addEventListener("click", () => close(true));
  document.addEventListener("pointerdown", (event) => {
    if (event.target instanceof Node && !root.contains(event.target)) close();
  });
  root.addEventListener("focusout", (event) => {
    if (event.relatedTarget instanceof Node && !root.contains(event.relatedTarget)) close();
  });
  window.addEventListener("storage", (event) => {
    if (event.key === ANNOUNCEMENT_READ_KEY || event.key === null) syncUnread();
  });

  const history = root.querySelector<HTMLDetailsElement>("[data-announcements-history]")!;
  const content = history.querySelector<HTMLElement>("[data-announcements-history-content]")!;
  let loading = false, loaded = false;
  const loadHistory = async (retry?: HTMLButtonElement) => {
    if (loading || loaded) return;
    const finish = retry && beginButtonTask(retry);
    if (retry && !finish) return;
    loading = true;
    if (!retry) content.textContent = "正在获取历史公告…";
    content.setAttribute("aria-busy", "true");
    try {
      const entries = await loadStaticData<Announcement[]>(history.dataset.url!);
      const render = () => {
        content.replaceChildren();
        for (const entry of entries) {
          const article = document.createElement("article");
          article.className = "announcement-entry";
          if (entry.date) {
            const date = document.createElement("time");
            date.dateTime = entry.date;
            date.textContent = entry.date.replaceAll("-", ".");
            article.append(date);
          }
          const title = document.createElement("h3");
          title.textContent = entry.title;
          title.tabIndex = -1;
          article.append(title);
          for (const text of entry.paragraphs) {
            const paragraph = document.createElement("p");
            paragraph.textContent = text;
            article.append(paragraph);
          }
          if (entry.changelogAnchor) {
            const paragraph = document.createElement("p");
            const strong = document.createElement("strong");
            const link = document.createElement("a");
            link.className = "section-link announcement-changelog-link";
            link.href = `${history.dataset.changelogUrl}#${entry.changelogAnchor}`;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = "「版本更新日志」";
            strong.append(link);
            paragraph.append("完整改动见", strong, "。");
            article.append(paragraph);
          }
          content.append(article);
        }
        if (!entries.length) content.textContent = "暂无更早的公告";
        loaded = true;
        revealContent(content);
        return content.querySelector("h3") ?? content;
      };
      if (finish) finish(render); else render();
    } catch {
      finish?.();
      if (retry) return;
      content.textContent = "历史公告加载失败。";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "text-link";
      button.textContent = "重试";
      button.addEventListener("click", () => void loadHistory(button));
      content.append(button);
    } finally {
      loading = false;
      content.removeAttribute("aria-busy");
    }
  };
  history.addEventListener("toggle", () => { if (history.open) void loadHistory(); });
  syncUnread();
  if (latest === "website-v5-1-0" && reminder && !reminder.hidden) {
    const inHoliday = () => Date.now() >= Date.parse("2027-01-01T00:00:00+08:00")
      && Date.now() < Date.parse("2027-01-04T00:00:00+08:00");
    const welcome = async () => {
      if (!inHoliday() || reminder.hidden || motionLevel() === "reduced") return;
      const key = `rhythm-archive-salute-${latest}`;
      try {
        if (localStorage.getItem(key)) return;
      } catch { return; }
      const { newYearSalute } = await import("./confetti");
      if (inHoliday() && !reminder.hidden) newYearSalute(key);
    };
    // Wait for the header to finish applying motion preferences on first load.
    document.addEventListener("astro:page-load", () => requestAnimationFrame(welcome), { once: true });
  }
  return { close, isOpen: () => opened };
}
