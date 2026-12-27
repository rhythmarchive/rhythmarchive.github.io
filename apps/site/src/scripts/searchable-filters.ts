import { pageSignal, onPageCleanup } from "./page-lifecycle";

// Keep the native select as the value source. The browse console also uses
// the search popover in its compact filter sheet.
export function setupSearchableFilters(root: HTMLElement, { compact = false }: { compact?: boolean } = {}) {
  const entries: Array<{ select: HTMLSelectElement; trigger: HTMLButtonElement; panel: HTMLElement; sync(): void }> = [];
  if (typeof HTMLElement.prototype.showPopover !== "function") return { sync: () => undefined };
  const wide = matchMedia("(min-width: 1200px) and (hover: hover) and (pointer: fine)");
  for (const select of root.querySelectorAll<HTMLSelectElement>("[data-filter-content] select")) {
    const key = select.dataset.browseFilterSelect ?? select.dataset.galleryFacet;
    if (!key || !(compact ? ["pack", "version", "genre", "series", "path", "chapter"] : ["pack", "version"]).includes(key)) continue;
    if (select.options.length <= 12 && !(compact && key === "pack" && select.options.length > 1)) continue;
    // These controls can be created after a language switch. Always build from source labels.
    const label = select.dataset.filterLabel ?? select.getAttribute("aria-label") ?? "筛选";
    const optionText = (option?: HTMLOptionElement) => option?.value ? option.textContent ?? option.value : "全部";
    const parent = select.parentElement!;
    const group = document.createElement("div"); group.className = parent.className;
    group.append(...parent.childNodes); parent.replaceWith(group);
    const trigger = document.createElement("button"); trigger.type = "button"; trigger.className = "searchable-filter-trigger";
    const panel = document.createElement("div"); panel.className = "searchable-filter-panel"; panel.setAttribute("popover", "auto");
    panel.id = `filter-options-${root.dataset.game}-${root.dataset.category}-${key}`;
    // A native invoker stays inside the popover's light-dismiss boundary, so
    // clicking it again closes once instead of dismissing then reopening.
    trigger.popoverTargetElement = panel; trigger.popoverTargetAction = "toggle";
    trigger.setAttribute("aria-haspopup", "listbox"); trigger.setAttribute("aria-controls", panel.id); trigger.setAttribute("aria-expanded", "false");
    const search = document.createElement("input"); search.type = "search"; search.className = "popover-search"; search.placeholder = `查找${label}`; search.setAttribute("aria-label", `查找${label}`); search.autocomplete = "off";
    search.autofocus = true;
    const list = document.createElement("div"); list.className = "searchable-filter-options"; list.setAttribute("role", "listbox"); list.setAttribute("aria-label", label);
    const empty = document.createElement("p"); empty.className = "detail-note"; empty.textContent = "没有匹配的选项"; empty.hidden = true;
    const close = () => { if (panel.matches(":popover-open")) panel.hidePopover(); };
    const buttons = [...select.options].map((option) => {
      const button = document.createElement("button"); button.type = "button"; button.textContent = optionText(option); button.dataset.value = option.value; button.setAttribute("role", "option"); button.tabIndex = -1;
      button.addEventListener("click", () => {
        const changed = select.value !== option.value; select.value = option.value;
        close(); trigger.focus({ preventScroll: true });
        if (changed) select.dispatchEvent(new Event("change", { bubbles: true }));
        sync();
      });
      return button;
    });
    list.append(...buttons); panel.append(search, list, empty); group.append(trigger, panel);
    const sync = () => {
      const text = optionText(select.selectedOptions[0]);
      if (select.value) trigger.dataset.uiKey = "-";
      else delete trigger.dataset.uiKey;
      trigger.textContent = text; trigger.setAttribute("aria-label", `${label}：${text}`);
      if (compact) trigger.toggleAttribute("data-picked", Boolean(select.value));
      for (const button of buttons) button.setAttribute("aria-selected", String(button.dataset.value === select.value));
    };
    const filter = () => {
      const query = search.value.trim().toLocaleLowerCase("zh-CN");
      for (const button of buttons) button.hidden = Boolean(query) && !button.textContent?.toLocaleLowerCase("zh-CN").includes(query);
      empty.hidden = buttons.some((button) => !button.hidden);
    };
    panel.addEventListener("beforetoggle", (event) => {
      if (event.newState !== "open") return;
      if (!compact && !wide.matches) { event.preventDefault(); return; }
      search.autofocus = !compact || wide.matches;
      search.value = ""; filter(); sync();
      const rect = trigger.getBoundingClientRect();
      const below = innerHeight - rect.bottom - 12, above = rect.top - 12;
      const useAbove = below < 250 && above > below;
      const width = Math.min(Math.max(rect.width, 260), innerWidth - 24);
      if (compact) panel.dataset.placement = useAbove ? "above" : "below";
      panel.style.width = `${width}px`;
      panel.style.left = `${Math.max(12, Math.min(rect.left, innerWidth - (compact ? width + 12 : 284)))}px`;
      panel.style.maxHeight = `${Math.max(80, Math.min(360, useAbove ? above : below))}px`;
      panel.style.top = useAbove ? "auto" : `${rect.bottom + 6}px`;
      panel.style.bottom = useAbove ? `${innerHeight - rect.top + 6}px` : "auto";
    });
    trigger.addEventListener("keydown", (event) => { if (event.key === "ArrowDown") { event.preventDefault(); if (!panel.matches(":popover-open")) trigger.click(); buttons.find((button) => button.dataset.value === select.value)?.focus(); } });
    if (compact) {
      trigger.addEventListener("click", (event) => panel.toggleAttribute("data-pointer-open", event.detail > 0));
      group.addEventListener("keydown", (event) => {
        if (event.key === "Escape" || event.key === "Tab") panel.removeAttribute("data-pointer-open");
      }, { capture: true });
    }
    panel.addEventListener("toggle", () => trigger.setAttribute("aria-expanded", String(panel.matches(":popover-open"))));
    search.addEventListener("input", filter);
    panel.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (compact) event.stopPropagation();
        close(); trigger.focus({ preventScroll: true }); return;
      }
      const visible = buttons.filter((button) => !button.hidden);
      let index = visible.findIndex((button) => button === document.activeElement);
      if (event.key === "ArrowDown") index = Math.min(visible.length - 1, index + 1);
      else if (event.key === "ArrowUp") index = index < 0 ? visible.length - 1 : Math.max(0, index - 1);
      else if (event.key === "Home" && document.activeElement !== search) index = 0;
      else if (event.key === "End" && document.activeElement !== search) index = visible.length - 1;
      else return;
      event.preventDefault(); visible[index]?.focus();
    });
    panel.addEventListener("focusout", (event) => { if (event.relatedTarget instanceof Node && !panel.contains(event.relatedTarget) && event.relatedTarget !== trigger) close(); });
    entries.push({ select, trigger, panel, sync });
  }
  const place = () => {
    for (const entry of entries) {
      const focused = entry.panel.contains(document.activeElement) || document.activeElement === entry.trigger || document.activeElement === entry.select;
      if (entry.panel.matches(":popover-open")) entry.panel.hidePopover();
      const enhanced = compact || wide.matches;
      entry.select.hidden = enhanced; entry.trigger.hidden = !enhanced; entry.sync();
      if (focused) (enhanced ? entry.trigger : entry.select).focus({ preventScroll: true });
    }
  };
  if (entries.length === 0) return { sync: () => undefined };
  place(); wide.addEventListener("change", place, { signal: pageSignal() });
  onPageCleanup(() => { for (const entry of entries) if (entry.panel.matches(":popover-open")) entry.panel.hidePopover(); });
  return { sync: () => { for (const entry of entries) entry.sync(); } };
}
