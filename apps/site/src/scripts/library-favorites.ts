import { GAME_CONFIG, CATEGORY_LABELS, type GameId, type ResourceTypeId } from "../lib/game-config";
import { validGroupName, type LibraryEntry, type LibraryTab, type createLocalLibrary } from "../lib/local-library";
import { BACKUP_BYTES_LIMIT, favoriteBackup, readFavoriteBackup, planFavoriteMerge } from "../lib/library-backup";
import { filterFavorites, type FavoriteFilters } from "../lib/library-view";
import { offlineFavorites } from "../lib/library-offline";
import { galleryInputUpdates } from "./gallery-input";
import { setSurfaceVisible } from "./motion";
import { pageSignal } from "./page-lifecycle";
import { saveDownloadBlob } from "./save-download";
import { confirmLibraryChange } from "./library-confirm";

export function setupFavoriteTools(
  root: HTMLElement, library: ReturnType<typeof createLocalLibrary>, saved: FavoriteFilters | undefined,
  refresh: (message?: string, focusGroup?: string) => void, refilter: () => void,
) {
  const signal = pageSignal();
  const filters = root.querySelector<HTMLElement>("[data-library-filters]")!;
  const query = filters.querySelector<HTMLInputElement>("[data-library-query]")!;
  const game = filters.querySelector<HTMLSelectElement>("[data-library-game]")!;
  const category = filters.querySelector<HTMLSelectElement>("[data-library-category]")!;
  const group = filters.querySelector<HTMLSelectElement>("[data-library-group]")!;
  const reset = filters.querySelector<HTMLButtonElement>("[data-library-reset]")!;
  const toggle = root.querySelector<HTMLButtonElement>("[data-library-filter-toggle]")!;
  const toolbar = toggle.parentElement!;
  const backupActions = filters.querySelector<HTMLElement>("[data-library-backup-actions]")!;
  const exportButton = root.querySelector<HTMLButtonElement>("[data-library-export]")!;
  const offline = root.querySelector<HTMLButtonElement>("[data-library-offline]")!;
  const importButton = root.querySelector<HTMLButtonElement>("[data-library-import]")!;
  const file = root.querySelector<HTMLInputElement>("[data-library-file]")!;
  const warning = root.querySelector<HTMLElement>("[data-library-warning]")!;
  const dialog = root.querySelector<HTMLDialogElement>("[data-library-group-editor]")!;
  const choice = dialog.querySelector<HTMLSelectElement>("[data-library-group-choice]")!;
  const name = dialog.querySelector<HTMLInputElement>("[data-library-group-name]")!;
  const error = dialog.querySelector<HTMLElement>("[data-library-group-error]")!;
  const updates = galleryInputUpdates(refilter);
  updates.text(query);
  for (const field of [game, category, group]) field.addEventListener("change", updates.now);
  reset.addEventListener("click", () => {
    query.value = game.value = category.value = group.value = "";
    query.focus();
    updates.now();
  });
  if (typeof saved?.query === "string") query.value = saved.query;
  let expanded = saved?.expanded === true;
  function showTools(interactive = false) {
    const visible = expanded && !toggle.hidden;
    const count = [query, game, category, group].filter((field) => field.value.trim()).length;
    toggle.setAttribute("aria-expanded", String(visible));
    toggle.textContent = visible ? "收起" : count ? `管理收藏 · ${count}` : "管理收藏";
    root.toggleAttribute("data-library-managing", visible);
    if (interactive || filters.hidden === visible) void setSurfaceVisible(filters, visible, interactive ? "fade" : "instant");
  }
  toggle.addEventListener("click", (event) => {
    expanded = !expanded;
    showTools(true);
    // A tap may be heading for backup or grouping. Avoid opening the phone
    // keyboard until the search field itself is touched.
    if (expanded && event.detail === 0) query.focus();
  });
  filters.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.isComposing || event.defaultPrevented || toggle.disabled) return;
    if (event.target === query && query.value) return;
    event.preventDefault();
    expanded = false;
    showTools(true);
    toggle.focus();
  });
  const snapshot = (): FavoriteFilters => ({
    query: query.value, game: game.value, category: category.value, group: group.value, expanded,
  });
  let restore = saved;
  let editingId = "";
  const groupNames = (entries: LibraryEntry[]) => [...new Set(entries.flatMap((entry) => entry.group ? [entry.group] : []))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  const groupOptions = (entries: LibraryEntry[]) => groupNames(entries).map((value) => new Option(value, value));
  function update(entries: LibraryEntry[], tab: LibraryTab): LibraryEntry[] {
    toggle.hidden = tab !== "favorites" || !entries.length;
    importButton.hidden = tab !== "favorites";
    if (tab !== "favorites") { updates.cancel(); showTools(); return entries; }
    // Import stays directly available when there are no favorites to manage.
    const destination = entries.length ? backupActions : toolbar;
    if (destination !== importButton.parentElement) {
      const focused = document.activeElement === importButton;
      destination.append(importButton);
      if (focused && entries.length && !expanded) toggle.focus();
    }
    const active = restore ?? snapshot();
    restore = undefined;
    const games = new Set(entries.map((entry) => entry.game));
    const types = new Set(entries.map((entry) => entry.category));
    game.replaceChildren(new Option("全部游戏", ""), ...[...games].map((id) => new Option(GAME_CONFIG[id as GameId]?.displayName ?? id, id)));
    category.replaceChildren(new Option("全部类型", ""), ...[...types].map((id) => new Option(Object.hasOwn(CATEGORY_LABELS, id) ? CATEGORY_LABELS[id as ResourceTypeId] : id, id)));
    group.replaceChildren(new Option("全部分组", ""), new Option("未分组", "未分组"), ...groupOptions(entries));
    if (games.has(active.game)) game.value = active.game;
    if (types.has(active.category)) category.value = active.category;
    if (active.group && [...group.options].some((item) => item.value === active.group)) group.value = active.group;
    if (!entries.length) {
      query.value = "";
      expanded = false;
      if (filters.contains(document.activeElement)) importButton.focus();
    }
    showTools();
    return filterFavorites(entries, snapshot());
  }

  function updateGroupChoice() {
    const creating = choice.selectedOptions[0]?.dataset.create !== undefined;
    dialog.querySelector<HTMLElement>("[data-library-new-group]")!.hidden = !creating;
    name.disabled = !creating;
    name.required = creating;
    error.textContent = "";
    if (creating && dialog.open) name.focus();
  }
  choice.addEventListener("change", updateGroupChoice);
  dialog.querySelector("[data-library-group-cancel]")!.addEventListener("click", () => dialog.close());
  dialog.querySelector("form")!.addEventListener("submit", (event) => {
    event.preventDefault();
    const value = name.disabled ? choice.value : name.value.trim();
    if (!name.disabled && !validGroupName(value)) {
      error.textContent = "请填写有效名称，避开「未分组」和「全部分组」。";
      name.focus();
      return;
    }
    const message = library.setFavoriteGroup(editingId, value);
    if (message) { error.textContent = message; return; }
    dialog.close();
    refresh("", editingId);
  });
  function editGroup(id: string) {
    const { favorites } = library.read().data;
    const entry = favorites.find((item) => item.id === id);
    if (!entry) return;
    editingId = id;
    dialog.querySelector<HTMLElement>("[data-library-group-title]")!.textContent = entry.title;
    const create = new Option("新建分组…", "");
    create.dataset.create = "";
    choice.replaceChildren(new Option("未分组", ""), ...groupOptions(favorites), create);
    choice.value = entry.group ?? "";
    name.value = "";
    if (choice.options.length === 2) choice.selectedIndex = 1;
    updateGroupChoice();
    dialog.showModal();
    (name.disabled ? choice : name).focus();
  }

  async function saveFavorites(asPage: boolean) {
    const state = library.read();
    if (!state.data.favorites.length || state.warning) { warning.textContent = state.warning || "暂无可导出的收藏。"; return; }
    if (typeof URL.createObjectURL !== "function" || !("download" in document.createElement("a"))) {
      warning.textContent = "当前浏览器不支持保存文件，请尝试使用系统打印功能保存此页。";
      return;
    }
    try {
      const { favorites } = state.data;
      if (asPage) {
        const locale = document.documentElement.dataset.uiLanguage;
        const translate = locale === "ja" ? (await import("../lib/interface-japanese")).controlLabel : locale === "en"
          ? (await import("../lib/english-site")).offlineLabel : undefined;
        if (signal.aborted) return;
        const html = offlineFavorites(favorites, offline.dataset.resourceRoot!, translate, locale === "ja" ? "ja" : "en");
        saveDownloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), "rhythm-archive-favorites.html");
        warning.textContent = "离线清单包含全部收藏的标题、分组和详情链接。收藏有变化时请重新保存。";
      } else {
        saveDownloadBlob(new Blob([favoriteBackup(favorites)], { type: "application/json" }), "rhythm-archive-favorites.json");
      }
    } catch { warning.textContent = "导出失败，请检查浏览器下载设置后重试。"; }
  }
  exportButton.addEventListener("click", () => saveFavorites(false));
  offline.addEventListener("click", () => saveFavorites(true));
  importButton.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const backup = file.files?.[0];
    file.value = "";
    if (!backup) return;
    if (backup.size > BACKUP_BYTES_LIMIT) { warning.textContent = "文件过大，请选择本站导出的收藏备份。"; return; }
    let text: string;
    try { text = await backup.text(); }
    catch { if (!signal.aborted) warning.textContent = "无法读取文件，请重新选择备份。"; return; }
    if (signal.aborted || importButton.disabled || importButton.hidden) return;
    let incoming: LibraryEntry[];
    try { incoming = readFavoriteBackup(text); }
    catch (err) { warning.textContent = (err as Error).message; return; }
    const state = library.read();
    if (state.warning) { warning.textContent = state.warning; return; }
    const { additions, duplicates, overflow } = planFavoriteMerge(state.data.favorites, incoming);
    const skipped = [duplicates ? `重复 ${duplicates} 项，保留原有收藏和分组。` : "", overflow ? `超出收藏上限，跳过 ${overflow} 项。` : ""].join("");
    if (!additions.length) { warning.textContent = skipped || "备份中没有收藏。"; return; }
    confirmLibraryChange(root, {
      title: "导入收藏",
      scope: skipped,
      note: "不会覆盖现有收藏或浏览历史。",
      action: `导入 ${additions.length} 项收藏`,
    }, () => {
      const result = library.addFavorites(additions);
      refresh(result || `已导入 ${additions.length} 项收藏。${skipped}`);
    });
  });
  function setBusy(busy: boolean, writable: boolean) {
    importButton.disabled = busy || !writable;
    offline.disabled = exportButton.disabled = busy || !writable;
    for (const control of [query, game, category, group, toggle]) control.disabled = busy;
    reset.disabled = busy || ![query, game, category, group].some((field) => field.value);
    for (const edit of root.querySelectorAll<HTMLButtonElement>("[data-library-set-group]")) edit.disabled = busy || !writable;
  }
  return { snapshot, update, setBusy, editGroup };
}
