import { finishMotion, setSurfaceVisible } from "./motion";
import { setupAnnouncements } from "./announcements";
import { motionLevel, motionStorageKey, normalizeMotion, resolveMotion } from "./motion-preference";
import { downloadLineChange, downloadLineNames, downloadLineStorageKey, getDownloadLineMode, setDownloadLine } from "../lib/download-preference";
import { checkDownloadLines } from "../lib/download-line-check";
import { reportProbeResult } from "../lib/download-routing";

const root = document.documentElement;
const motionQuery = matchMedia("(prefers-reduced-motion: reduce)");
const motionHints = {
  reduced: "只保留简短的淡入淡出与状态反馈。",
  standard: "自然的过渡与轻微位移。",
  rich: "更有层次的位移、列表编排与图片过渡。",
};
const motionNames = { reduced: "精简", standard: "标准", rich: "丰富" };
const applyMotion = (value: unknown) => {
  finishMotion();
  const preference = normalizeMotion(value);
  const level = resolveMotion(preference, motionQuery.matches);
  root.dataset.motion = preference;
  root.dataset.motionLevel = level;
  for (const input of document.querySelectorAll<HTMLInputElement>("[data-motion-option]")) input.checked = input.value === preference;
  const hint = document.querySelector<HTMLElement>("[data-motion-hint]");
  if (hint) hint.textContent = preference === "system" ? `跟随系统：当前为${motionNames[level]}。${motionHints[level]}` : motionHints[level];
};
motionQuery.addEventListener("change", () => applyMotion(root.dataset.motion));
window.addEventListener("storage", (event) => {
  if (event.key === motionStorageKey || event.key === null) applyMotion(event.newValue);
  if (event.key === themeKey || event.key === null) applyTheme(event.newValue ?? "system");
  if (event.key === downloadLineStorageKey || event.key === null) {
    setDownloadLine(event.newValue, false);
  }
});

const themeKey = "rhythm-archive-theme";
type Theme = "system" | "light" | "dark";
const themeColor = { light: "#f3f7fb", dark: "#0d1725" };
const darkQuery = matchMedia("(prefers-color-scheme: dark)");
const applyTheme = (value: string) => {
  const theme: Theme = value === "light" || value === "dark" ? value : "system";
  root.dataset.theme = theme;
  root.style.colorScheme = theme === "system" ? "light dark" : theme;
  for (const input of document.querySelectorAll<HTMLInputElement>("[data-theme-option]")) input.checked = input.value === theme;
  const resolved = theme === "system" ? darkQuery.matches ? "dark" : "light" : theme;
  root.dataset.resolvedTheme = resolved;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themeColor[resolved]);
  window.dispatchEvent(new CustomEvent("rhythm-theme-change", { detail: theme }));
};
darkQuery.addEventListener("change", () => applyTheme(root.dataset.theme ?? "system"));
// A theme change is one composited cross-fade, not a per-node color transition
// across thousands of gallery elements. Reduced motion swaps immediately.
const switchTheme = (theme: string) => {
  try { localStorage.setItem(themeKey, theme); } catch { /* Session theme still works. */ }
  if (motionLevel() === "reduced" || typeof document.startViewTransition !== "function" || root.dataset.navigating) {
    applyTheme(theme);
    return;
  }
  finishMotion();
  root.dataset.themeTransition = "true";
  const transition = document.startViewTransition(() => applyTheme(theme));
  void transition.finished.finally(() => { delete root.dataset.themeTransition; });
};

function bindHeader() {
  const nav = document.querySelector<HTMLElement>("#site-primary-nav");
  const toggle = document.querySelector<HTMLButtonElement>("[data-menu-toggle]");
  const settings = document.querySelector<HTMLElement>(".site-settings");
  const settingsToggle = settings?.querySelector<HTMLButtonElement>("[data-settings-toggle]");
  const settingsPanel = settings?.querySelector<HTMLElement>("[data-settings-panel]");
  if (!nav || !toggle) return;
  if (settingsPanel) setupInterfaceLanguage(settingsPanel);
  const lineOptions = settingsPanel?.querySelectorAll<HTMLInputElement>("[data-download-line-option]");
  const currentLine = settingsPanel?.querySelector<HTMLElement>("[data-download-line-current]");
  const checkLines = settingsPanel?.querySelector<HTMLButtonElement>("[data-check-download-lines]");
  const lineResults = settingsPanel?.querySelector<HTMLElement>("[data-download-line-results]");
  const lineStatus = { reachable: "可连接", unavailable: "不可用", unknown: "无法确认", timeout: "超时" };

  const renderDownloadLine = () => {
    if (!lineOptions || !currentLine) return;
    const mode = getDownloadLineMode();
    for (const option of lineOptions) option.checked = option.value === mode;
    currentLine.textContent = mode === "auto" ? "下载时自动选择" : `当前首选 ${downloadLineNames[mode]}`;
  };

  window.addEventListener(downloadLineChange, renderDownloadLine);
  renderDownloadLine();
  checkLines?.addEventListener("click", async () => {
    if (!lineResults || !checkLines.dataset.checkDownloadLines) return;
    if (checkLines.getAttribute("aria-disabled") === "true") return;
    checkLines.setAttribute("aria-disabled", "true");
    checkLines.textContent = "检测中…";
    lineResults.textContent = "";
    try {
      const { r2, ros } = await checkDownloadLines(checkLines.dataset.checkDownloadLines);
      reportProbeResult(ros);
      lineResults.textContent = `${downloadLineNames.r2} ${lineStatus[r2]} · ${downloadLineNames.ros} ${lineStatus[ros]}`;
      if (document.activeElement === checkLines) lineResults.scrollIntoView({ block: "nearest", inline: "nearest" });
    } finally {
      checkLines.removeAttribute("aria-disabled");
      checkLines.textContent = "检测线路";
    }
  });
  const mobile = matchMedia("(max-width: 760px)");
  root.classList.add("has-js");
  const library = nav?.querySelector<HTMLDetailsElement>(".nav-game-library");
  const libraryTrigger = library?.querySelector<HTMLElement>("summary");
  const libraryPanel = library?.querySelector<HTMLElement>(".nav-library-popover");
  let libraryOpen = false;
  let settingsOpen = false;
  let announcements: ReturnType<typeof setupAnnouncements> | undefined;
  if (libraryPanel) libraryPanel.hidden = true;
  libraryTrigger?.setAttribute("aria-expanded", "false");
  const setLibraryOpen = (open: boolean) => {
    if (!library || !libraryTrigger || !libraryPanel || open === libraryOpen) return;
    libraryOpen = open;
    libraryTrigger.setAttribute("aria-expanded", String(open));
    if (open) {
      announcements?.close();
      library.open = true;
      setSettingsOpen(false);
    }
    void setSurfaceVisible(libraryPanel, open).then((settled) => {
      if (settled && !open) library.open = false;
    });
  };
  const setSettingsOpen = (open: boolean, returnFocus = false) => {
    if (!settingsToggle || !settingsPanel || open === settingsOpen) return;
    settingsOpen = open;
    settingsToggle.setAttribute("aria-expanded", String(open));
    if (open) {
      announcements?.close();
      setLibraryOpen(false);
      if (mobile.matches) setOpen(false);
    }
    void setSurfaceVisible(settingsPanel, open);
    if (open) settingsPanel.querySelector<HTMLInputElement>("input:checked")?.focus({ preventScroll: true });
    else if (returnFocus) settingsToggle.focus({ preventScroll: true });
  };
  nav.hidden = mobile.matches;
  nav.inert = mobile.matches;
  const setOpen = (open: boolean, instant = false) => {
    nav.dataset.mobileOpen = String(open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "关闭导航菜单" : "打开导航菜单");
    if (open) { setSettingsOpen(false); announcements?.close(); }
    if (mobile.matches) {
      void setSurfaceVisible(nav, open, instant ? "instant" : "surface").then((settled) => {
        if (settled && !open) setLibraryOpen(false);
      });
    } else {
      // Breakpoint changes cancel a pending mobile exit before restoring desktop nav.
      void setSurfaceVisible(nav, true, "instant");
      if (!open) setLibraryOpen(false);
    }
  };
  announcements = setupAnnouncements(() => {
    setLibraryOpen(false);
    setSettingsOpen(false);
    if (mobile.matches) setOpen(false);
  });

  libraryTrigger?.addEventListener("click", (event) => {
    event.preventDefault();
    setLibraryOpen(!libraryOpen);
  });
  settingsToggle?.addEventListener("click", () => setSettingsOpen(!settingsOpen));
  settingsPanel?.addEventListener("change", (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    if (input.matches("[data-theme-option]")) switchTheme(input.value);
    if (input.matches("[data-motion-option]")) {
      applyMotion(input.value);
      try { localStorage.setItem(motionStorageKey, input.value); } catch { /* Session still works. */ }
    }
    if (input.matches("[data-download-line-option]")) {
      setDownloadLine(input.value);
    }
  });
  toggle.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") !== "true";
    setOpen(open);
    if (open) nav.querySelector("a")?.focus();
  });
  nav.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("a")) setOpen(false);
  });
  // A second tap focuses the toggle before its click. Closing here would make
  // that click open the menu again. Treat the trigger and menu as one region.
  const leaveMenu = (event: FocusEvent) => {
    const target = event.relatedTarget;
    if (mobile.matches && target instanceof Node && !nav.contains(target) && !toggle.contains(target)) setOpen(false);
  };
  nav.addEventListener("focusout", leaveMenu);
  toggle.addEventListener("focusout", leaveMenu);
  library?.addEventListener("focusout", (event) => {
    if (!mobile.matches && event.relatedTarget instanceof Node && !library?.contains(event.relatedTarget)) setLibraryOpen(false);
  });
  document.addEventListener("pointerdown", (event) => {
    if (!(event.target instanceof Node)) return;
    if (mobile.matches && !nav.contains(event.target) && !toggle.contains(event.target)) setOpen(false);
    if (!mobile.matches && !library?.contains(event.target)) setLibraryOpen(false);
    if (!settings?.contains(event.target)) setSettingsOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (announcements?.isOpen()) {
      announcements.close(true);
    } else if (settingsOpen) {
      setSettingsOpen(false, true);
    } else if (libraryOpen) {
      setLibraryOpen(false);
      libraryTrigger?.focus();
    } else if (toggle.getAttribute("aria-expanded") === "true") {
      setOpen(false);
      toggle.focus();
    }
  });
  settings?.addEventListener("focusout", (event) => {
    if (settingsOpen && event.relatedTarget instanceof Node && !settings?.contains(event.relatedTarget)) setSettingsOpen(false);
  });
  mobile.addEventListener("change", () => {
    const focusWasInNav = nav.contains(document.activeElement);
    setOpen(false, true);
    if (mobile.matches && focusWasInNav) toggle.focus({ preventScroll: true });
  });
  document.addEventListener("astro:after-swap", () => {
    announcements?.close();
    applyMotion(root.dataset.motion);
    renderDownloadLine();
    setOpen(false);
    setSettingsOpen(false);
    applyTheme(root.dataset.theme ?? "system");
  });
}

function setupInterfaceLanguage(panel: HTMLElement): void {
  const key = "rhythm-archive-ui-language";
  const radios = panel.querySelectorAll<HTMLInputElement>("[data-ui-language-option]");
  const error = panel.querySelector<HTMLElement>("[data-ui-language-error]");
  let preference = "zh-CN";
  try { if (localStorage.getItem(key) === "en") preference = "en"; } catch { /* Session only. */ }
  let reset: (() => void) | undefined;
  let revision = 0;

  const apply = async () => {
    const request = ++revision;
    reset?.();
    reset = undefined;
    delete root.dataset.uiLanguage;
    for (const radio of radios) radio.checked = radio.value === preference;
    if (error) error.hidden = true;
    if (preference !== "en") return;
    try {
      // Default Chinese pages have no dictionary request or translation work.
      const { localizeControls, pageMessages } = await import("./interface-english");
      if (request !== revision) return;
      const messages = await pageMessages();
      if (request !== revision) return;
      reset = localizeControls(messages);
      root.dataset.uiLanguage = "en";
    } catch {
      if (request !== revision) return;
      for (const radio of radios) radio.checked = radio.value === "zh-CN";
      if (error) error.hidden = false;
    }
  };
  for (const radio of radios) radio.addEventListener("change", () => {
    if (!radio.checked) return;
    preference = radio.value;
    try { localStorage.setItem(key, preference); } catch { /* Keep this tab functional. */ }
    void apply();
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== key && event.key !== null) return;
    preference = event.newValue === "en" ? "en" : "zh-CN";
    void apply();
  });
  document.addEventListener("astro:before-swap", () => {
    ++revision;
    reset?.();
    reset = undefined;
  });
  document.addEventListener("astro:page-load", apply);
}

bindHeader();
applyMotion(root.dataset.motion);
applyTheme(root.dataset.theme ?? "system");
