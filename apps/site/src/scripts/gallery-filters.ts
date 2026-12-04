import { onPageCleanup, pageSignal } from "./page-lifecycle";
import { setSurfaceVisible } from "./motion";

export function moveFocusFromFilterButton(button: HTMLButtonElement, root: HTMLElement, search: HTMLInputElement | null): void {
  if (document.activeElement !== button) return;
  const filterToggle = root.querySelector<HTMLButtonElement>("[data-filter-open]");
  const fallback = filterToggle?.getClientRects().length ? filterToggle : search;
  const target = button.hasAttribute("data-remove-filter")
    ? button.nextElementSibling ?? button.previousElementSibling ?? fallback
    : fallback;
  if (target instanceof HTMLElement) target.focus({ preventScroll: true });
}

export function setupGalleryFilterControls(root: HTMLElement, facets: HTMLSelectElement[], sort: HTMLSelectElement | null) {
  const clear = root.querySelector<HTMLButtonElement>("[data-filter-clear]");
  const draftClear = root.querySelector<HTMLButtonElement>("[data-filter-draft-clear]");
  const chart = facets.find((facet) => (facet.dataset.browseFilterSelect ?? facet.dataset.galleryFacet) === "chart");
  const segments = root.querySelector<HTMLFieldSetElement>("[data-browse-difficulty]");
  const radios = segments?.querySelectorAll<HTMLInputElement>('input[type="radio"]');
  const combinedLane = segments?.querySelector<HTMLElement>("[data-difficulty-combined]");
  const combinedRadio = combinedLane?.querySelector<HTMLInputElement>("input");
  const combinedLabel = combinedLane?.querySelector("span");

  function mount(): void {
    if (!segments || !chart?.parentElement) return;
    segments.addEventListener("change", (event) => {
      const radio = event.target;
      if (!(radio instanceof HTMLInputElement) || !radio.checked) return;
      chart.value = radio.value;
      chart.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  function sync(canClear: boolean, canClearDraft = canClear): void {
    if (segments && chart?.parentElement) {
      chart.parentElement.hidden = true;
      segments.hidden = false;
      // Keep old multi-value links editable alongside the ordinary single-choice buttons.
      if (combinedLane && combinedRadio && combinedLabel) {
        const selected = chart.selectedOptions[0];
        const combined = selected?.hasAttribute("data-combined") ? selected : undefined;
        combinedLane.hidden = !combined;
        combinedRadio.disabled = !combined;
        combinedRadio.value = combined?.value ?? "";
        combinedLabel.textContent = combined?.label ?? "";
      }
    }
    radios?.forEach((radio) => { radio.checked = !radio.disabled && radio.value === chart?.value; });
    for (const facet of facets) facet.toggleAttribute("data-picked", Boolean(facet.value));
    sort?.toggleAttribute("data-picked", Boolean(sort.value && sort.value !== sort.options[0]?.value));
    if (clear) clear.disabled = !canClear;
    if (draftClear) draftClear.disabled = !canClearDraft;
  }
  return { mount, sync };
}

// One set of controls moves between sidebar and native modal. Only applied
// conditions affect the list/URL; closing a compact panel discards its draft.
export function setupGalleryFilters(root: HTMLElement, options: { apply(): void; reset(): void; count(): number; restore(): void; beforeOpen?(): void; cancelPending(): void }) {
  const content = root.querySelector<HTMLElement>("[data-filter-content]");
  const inline = root.querySelector<HTMLElement>("[data-filters-inline]");
  const dialog = root.querySelector<HTMLDialogElement>("[data-filters-dialog]");
  const mount = root.querySelector<HTMLElement>("[data-filter-mount]");
  const trigger = root.querySelector<HTMLButtonElement>("[data-filter-open]");
  const apply = root.querySelector<HTMLButtonElement>("[data-filter-apply]");
  if (!content || !inline || !dialog || !mount || !trigger || !apply) return { draft: () => false, preview: () => undefined, discard: () => undefined };
  const wide = matchMedia("(min-width: 1200px)");
  const signal = pageSignal();
  let closing = false;
  let applying = false;
  let snapshot: Array<{ node: HTMLInputElement | HTMLSelectElement; value: string; checked: boolean }> = [];
  let overflow = "";
  const focusInline = () => [...content.querySelectorAll<HTMLElement>('input:not([disabled]), select:not([disabled]), button:not([disabled])')]
    .find((control) => control.getClientRects().length > 0);
  const restoreFocus = () => (wide.matches ? focusInline() : trigger)?.focus({ preventScroll: true });
  const preview = () => { apply.textContent = `查看 ${options.count().toLocaleString("zh-CN")} 项结果`; };
  const restore = () => {
    for (const { node, value, checked } of snapshot) { node.value = value; if (node instanceof HTMLInputElement) node.checked = checked; }
    options.restore();
  };
  const close = async (committed = false) => {
    if (!dialog.open || closing) return;
    options.cancelPending();
    closing = true;
    if (!committed) restore();
    const settled = await setSurfaceVisible(dialog, false, "fade");
    if (!settled || signal.aborted) return;
    dialog.close(); dialog.hidden = false; closing = false;
    document.documentElement.style.overflow = overflow;
    restoreFocus();
  };
  const place = () => {
    const active = document.activeElement;
    const moveFocus = dialog.open || active === trigger || content.contains(active);
    if (dialog.open) options.cancelPending();
    if (dialog.open) { if (!closing) restore(); void setSurfaceVisible(dialog, false, "instant"); dialog.close(); dialog.hidden = false; closing = false; document.documentElement.style.overflow = overflow; }
    (wide.matches ? inline : mount).append(content);
    if (moveFocus) restoreFocus();
  };
  place();
  wide.addEventListener("change", place, { signal });
  trigger.addEventListener("click", () => {
    if (dialog.open || closing) return;
    options.beforeOpen?.();
    snapshot = [...content.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select")].map((node) => ({ node, value: node.value, checked: node instanceof HTMLInputElement && node.checked }));
    overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    dialog.showModal(); void setSurfaceVisible(dialog, true, "fade");
    preview(); dialog.querySelector<HTMLButtonElement>("[data-filter-close]")?.focus({ preventScroll: true });
  });
  dialog.addEventListener("cancel", (event) => { event.preventDefault(); void close(); });
  dialog.querySelector("[data-filter-close]")?.addEventListener("click", () => void close());
  let outsidePress = false;
  const outside = (event: MouseEvent) => { const r = dialog.getBoundingClientRect(); return event.target === dialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom); };
  dialog.addEventListener("pointerdown", (event) => { outsidePress = outside(event); });
  dialog.addEventListener("click", (event) => { if (outsidePress && outside(event)) void close(); outsidePress = false; });
  apply.addEventListener("click", () => { options.cancelPending(); applying = true; options.apply(); applying = false; void close(true); });
  root.querySelector("[data-filter-clear]")?.addEventListener("click", () => options.reset());
  root.querySelector("[data-filter-draft-clear]")?.addEventListener("click", () => options.reset());
  onPageCleanup(() => { if (dialog.open) document.documentElement.style.overflow = overflow; void setSurfaceVisible(dialog, false, "instant"); dialog.close(); });
  return { draft: () => dialog.open && !closing && !applying, preview, discard: () => { if (dialog.open) void close(true); } };
}
