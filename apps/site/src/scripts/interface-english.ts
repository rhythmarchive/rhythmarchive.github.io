import { englishControlLabel } from "../lib/interface-english";

// Explicit control boundaries. Read only direct text nodes, never descend into
// user values, cards, titles, story content, form values or nested icons.
const controls = [
  "#site-primary-nav", "#site-primary-nav > a", ".nav-library-trigger", ".nav-library-heading a",
  ".nav-search", ".announcements-toggle", "[data-announcements-notice-open]", "[data-announcements-notice-dismiss]",
  "[data-announcements-close]", "[data-settings-toggle]", "#site-settings-title", ".settings-group legend",
  ".settings-group .segmented label > span:not([lang])", ".settings-group p.settings-hint:not([data-motion-hint])", ".settings-shortcut",
  "#home-heading", ".home-hero-lead", ".home-discovery-link", ".home-apk-entry > span", ".home-resume > span",
  "#games-heading", ".home-games .section-link", "#recent-updates-heading", ".recent-updates-entry", "#apk-heading",
  "[data-follow-open]", "[data-following] nav", "[data-following] nav span", "#following-heading", "[data-following] p", "[data-following] button",
  "#home-stats-heading", "#home-ranking-heading", "[data-ranking-period]", "[data-ranking-period-link]",
  "#games-library-heading", ".games-sort > span", ".games-sort > button", ".catalog-games-tools > a", ".games-back-link",
  ".catalog-game-overview > span:first-child", ".catalog-game-popover li > a", ".catalog-game-popover header button",
  ".game-card-recent", ".game-card-count", ".catalog-game-category-count", ".game-card-version", ".game-card-meta time",
  ".home-category-trigger", ".catalog-game-overview", ".catalog-game-popover h2 small",
  "[data-search-entry] > label", "[data-search-entry] input[type=search]", "[data-search-entry] > button",
  ".search-group-title", "[data-search-history-clear]", "[data-search-identity-clear]", "#discovery-heading",
  "[data-discovery-view]", "[data-discovery-scope-trigger]", "[data-discovery-apply]", "[data-discovery-reset]",
  "#shared-type-heading", "#exclusive-type-heading", ".discovery-game-categories li > a", ".discovery-type-section a > strong",
  ".search-filters > label", "[data-search-game] option[value='']", "[data-search-category] option",
  "[data-search-sort] option", "[data-search-shape] option", "[data-search-size] option[value='']",
  "[data-color-open]", "#color-heading", "[data-color-dialog] header button",
  "[data-search-clear-category]", "[data-search-clear-filters]", "[data-search-retry]", "[data-search-empty] .button",
  ".category-nav > a", ".category-hero h1", ".category-hero > a", ".category-nav-label", ".gallery-search > .sr-only",
  ".gallery-search input", "[data-filter-open]", "[data-filters-inline]",
  ".gallery-filter-heading h2", "[data-filters-dialog] header h2", "[data-filter-close]", "[data-filter-clear]",
  "[data-filter-draft-clear]", ".active-filter-label", "[data-gallery-reset]", ".gallery-more button",
  ".sort-control > span", "[data-gallery-sort]", "[data-browse-sort]", "[data-gallery-sort] option", "[data-browse-sort] option",
  ".gallery-filter-row .filter-control > span", ".filter-range-label", ".gallery-filter-row select option[value='']",
  "[data-image-filters-toggle]", "[data-result-download] > span",
  "[data-result-cancel]", "[data-result-dialog] header h2", "[data-result-dialog] .filter-control > span",
  "[data-result-version]", "[data-result-version] option", "[data-result-close]", "[data-result-confirm]",
  "#batch-line-heading", "[data-batch-line-dialog] button[value=cancel]", "[data-batch-cancel]",
  "[data-video-gallery] [data-source-label]", "[data-video-gallery] [data-source]", "[data-video-gallery] [data-download]",
  ".detail-breadcrumb > a:first-child", ".detail-breadcrumb > span:last-of-type", "[data-detail-source-select]",
  "[data-detail-download-entry]", "[data-feedback-open]", "[data-detail-previous]",
  "[data-detail-next]", "[data-detail-return]", "[data-detail-download-heading]", ".download-file-info > strong",
  ".detail-file-download", ".detail-file-download > span", "#detail-facts-title", "#detail-chart-heading",
  "[data-image-tools] > label", "[data-image-mat]", "[data-image-mat] option", "[data-image-step]", "[data-image-choose]",
  "[data-image-compare]", "[data-image-copy]", "#picker-heading", "#compare-heading", ".compare-slider span",
  "[data-picker] [data-dialog-close]", "[data-picker-line]", "[data-picker-source]", "[data-picker] footer option",
  "[data-pick-clear]", "[data-pick-zip]", "[data-pick-cancel]", ".library-heading h1", "[data-download-history-open]",
  ".library-tabs", "[data-library-tab] > span:first-child", "[data-library-reset]",
  ".library-options label > span", "[data-library-retry]", "[data-library-export]",
  "[data-library-import]", "[data-history-tools-toggle]", "[data-history-tools-close]",
  "[data-history-tools]", "[data-history-tools] h2", ".library-history-fields label > span", ".library-clear-history > span",
  "#library-history-note", "[data-history-retention]",
  "[data-library-cancel]",
  "[data-clear-history]", "[data-library-view-history]", "[data-library-empty-games]", "#library-group-title",
  "[data-library-group-editor] label > span", "[data-library-group-editor] button", "#library-download-title",
  "[data-download-history-clear]", "[data-library-offline]",
].join(",");

// These specific controls rewrite their own label during an interaction.
const changing = [
  "[data-menu-toggle]", "[data-motion-hint]", "[data-check-download-lines]", "[data-download-line-current]",
  "[data-download-line-results]", "[data-batch-pick-line]", "[data-batch-line-note]", "[data-video-gallery] [data-source] option",
  "[data-batch-status]", "[data-result-status]", "[data-picker-status]",
  "[data-filter-apply]", "[data-search-status]", "[data-gallery-result-count]", "[data-library-count]", "[data-favorite-toggle]",
  "[data-library-empty-copy]", "[data-result-limit]", "[data-library-filter-toggle]", "[data-history-delete]", "[data-history-match]",
  "#library-confirm-title", "#library-confirm-scope", "#library-confirm-note", "[data-library-accept]",
].join(",");

const changingSelects = "[data-library-game], [data-history-game], [data-library-category], [data-library-group], [data-library-group-choice]";

export function localizeControls(): () => void {
  const originals = new WeakMap<Text, string>();
  const attributes = new Map<HTMLElement, Map<string, string>>();
  const localized = new Set<HTMLElement>();
  function localize(control: HTMLElement) {
    let changed = false;
    for (const node of control.childNodes) {
      if (!(node instanceof Text)) continue;
      const text = node.data.trim();
      if (!text) continue;
      const english = englishControlLabel(control.matches(".game-card-recent") && text === "最近更新" ? "已更新" : text);
      if (!english) continue;
      originals.set(node, node.data);
      node.data = node.data.replace(text, () => english);
      changed = true;
    }
    for (const name of ["aria-label", "title", "placeholder"]) {
      const value = control.getAttribute(name);
      if (!value) continue;
      const english = englishControlLabel(value);
      if (!english) continue;
      if (!attributes.has(control)) attributes.set(control, new Map());
      attributes.get(control)!.set(name, value);
      control.setAttribute(name, english);
      changed = true;
    }
    if (changed && !control.lang) {
      control.lang = "en";
      localized.add(control);
    }
  }

  for (const control of document.querySelectorAll<HTMLElement>(controls)) localize(control);
  const updates = new MutationObserver((records) => {
    for (const { target, removedNodes } of records) {
      if (target instanceof HTMLSelectElement) {
        for (const node of removedNodes) if (node instanceof HTMLOptionElement) localized.delete(node);
        localizeOptions(target);
      } else if (target instanceof HTMLElement) localize(target);
    }
  });
  // The library rebuilds these options as its contents change. Only translate
  // type labels and reserved choices, never a user's group name or a game.
  function localizeOptions(select: HTMLSelectElement) {
    for (const option of select.options) {
      if (!option.value || option.value === "未分组" || select.hasAttribute("data-library-category")) localize(option);
    }
  }
  for (const select of document.querySelectorAll<HTMLSelectElement>(changingSelects)) {
    localizeOptions(select);
    updates.observe(select, { childList: true });
  }
  for (const control of document.querySelectorAll<HTMLElement>(changing)) {
    localize(control);
    updates.observe(control, { childList: true, attributeFilter: ["aria-label"] });
  }

  return () => {
    updates.disconnect();
    for (const control of localized) {
      control.removeAttribute("lang");
      for (const node of control.childNodes) {
        if (!(node instanceof Text)) continue;
        const text = originals.get(node);
        if (text !== undefined) node.data = text;
      }
    }
    for (const [control, values] of attributes) {
      for (const [name, value] of values) {
        if (control.getAttribute(name) === englishControlLabel(value)) control.setAttribute(name, value);
      }
    }
  };
}
