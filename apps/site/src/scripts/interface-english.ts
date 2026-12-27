import { englishCardLabel, englishControlLabel, englishGameName, englishGamePrefix, englishPageTitle, englishResourceLabel } from "../lib/interface-english";
import * as site from "../lib/english-site";
import * as awards from "../lib/english-awards";

// Explicit control boundaries. Read only direct text nodes, never descend into
// user values, cards, titles, story content, form values or nested icons.
const common = [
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
];

// Only direct text in these elements is a game name. Never translate option
// values or the data attributes used for sorting, filtering and routing.
const gameFields = [
  ".nav-game-list a > span", ".game-card-heading h3", ".catalog-game-popover h2",
  "[data-follow-game] bdi", "[data-following] .game-options label", ".discovery-game-row > strong",
  ".discovery-exclusive-group h3", ".category-hero .archive-kicker", ".category-hero h1 .sr-only",
  "[data-gallery-root][data-category=all] .section-kicker", ".detail-breadcrumb > a:last-of-type",
  "[data-update-batch-link]", "#update-detail-heading", "[data-ui-key^='info.gamesBefore'] > span",
  ":is([data-search-game],[data-update-game],[data-update-reminder-game],[data-library-game],[data-history-game]) option:not([value=''])",
].join(",");

function resumeLabel(value: string) {
  const split = value.lastIndexOf(" · ");
  if (split > 0) return value.slice(0, split + 3) + englishGameName(value.slice(split + 3));
}

// These specific controls rewrite their own label during an interaction.
const changing = [
  "[data-menu-toggle]", "[data-motion-hint]", "[data-check-download-lines]", "[data-download-line-current]",
  "[data-download-line-results]", "[data-batch-pick-line]", "[data-batch-line-note]", "[data-video-gallery] [data-source] option",
  "[data-batch-status]", "[data-result-status]", "[data-picker-status]",
  "[data-filter-apply]", "[data-search-status]", "[data-gallery-result-count]", "[data-library-count]", "[data-favorite-toggle]",
  "[data-library-empty-copy]", "[data-result-limit]", "[data-library-filter-toggle]", "[data-history-delete]", "[data-history-match]",
  "#library-confirm-title", "#library-confirm-scope", "#library-confirm-note", "[data-library-accept]",
];

interface Messages {
  formatPreview?: (value: string, label: typeof englishControlLabel) => string | undefined;
  labels: Record<string, string>;
  keys: Record<string, string>;
  controls: readonly string[];
  format: (value: string, label: typeof englishControlLabel) => string | undefined;
}

// Keep the larger sets of strings off unrelated pages and the default Chinese path.
export async function pageMessages(): Promise<Messages[]> {
  const modules: Promise<Messages>[] = [];
  if (document.querySelector(".home-page, .library-page, .search-page, .gallery-page, .detail-page, [data-credits-status], [data-batch-tray]")) {
    modules.push(import("../lib/english-browse"));
  }
  if (document.querySelector(".home-page, .updates-page, .update-detail-page, .feedback-page, .error-page, [data-ui-key^='info.']")) {
    modules.push(import("../lib/english-info"));
  }
  if (document.querySelector(".achievement-book")) modules.push(import("../lib/english-album"));
  if (document.querySelector("[data-library-root]")) modules.push(import("../lib/english-library"));
  return [site, awards, ...await Promise.all(modules)];
}

const attributes = ["aria-label", "aria-valuetext", "title", "placeholder", "alt"];
interface Change { source: string; translation: string }

export function localizeControls(modules: Messages[]): () => void {
  const metadata = ".resource-card-variant, [data-resource-type]:not([data-resource-type=jacket], [data-resource-type=track-series]) .resource-card-subtitle";
  const selector = [
    "[data-ui-key]", "[data-poster]", "[data-english-initial]", ".discovery-exclusive-group", ".home-resume", ".home-resume bdi",
    "[data-search-songs] small", "[data-search-artists] small", gameFields, metadata, ...common, ...changing, ...modules.flatMap(m => m.controls),
  ].join(",");
  const preview = modules.find(m => m.formatPreview)?.formatPreview;
  const keys = new Map(modules.flatMap(m => Object.entries(m.keys)));
  const labels = new Map(modules.flatMap(m => Object.entries(m.labels)));
  function translate(value: string) {
    const exact = labels.get(value);
    if (exact !== undefined) return exact;
    for (const messages of modules) {
      const formatted = messages.format(value, englishControlLabel);
      if (formatted !== undefined) return formatted;
    }
    return englishControlLabel(value);
  }

  // Keep the source for each node, not the parent HTML. Components can replace
  // labels, move controls or change attributes while the English UI is active.
  const originals = new WeakMap<Text, Change>();
  const props = new WeakMap<Element, Map<string, Change>>();
  const edited = new Set<Element>();
  const multiple = !!document.querySelector("[data-variant-panel] ~ [data-variant-panel]");
  function localize(control: Element) {
    const card = control.matches(metadata);
    const chip = control.matches("[data-remove-filter=kind], [data-remove-filter=contentKind], [data-remove-filter=locale], [data-remove-filter=chart]");
    const ids = control.getAttribute("data-ui-key")?.split(/\s+/);
    let index = 0;
    for (const node of control.childNodes) {
      if (!(node instanceof Text)) continue;
      const last = originals.get(node);
      const source = last && last.translation === node.data ? last.source : node.data;
      const text = source.trim();
      if (!text) continue;
      const id = ids?.[index++];
      if (ids && (!id || id === "-")) continue;
      const english = id ? keys.get(id)
        : card ? englishCardLabel(text)
        : control.matches(gameFields) ? englishGameName(text)
        : control.hasAttribute("data-english-initial") ? control.getAttribute("data-english-initial")!
        : control.matches(".home-resume bdi") ? resumeLabel(text)
        : control.matches("[data-search-songs] small") ? englishGamePrefix(text, " · ")
        : control.matches("[data-search-artists] small") ? text.split(" · ").map(englishGameName).join(" · ")
        : control.matches(".discovery-shared-types a > span") && text.includes("、") ? text.split("、").map(englishGameName).join(", ")
        : chip && text.endsWith(" ×") ? (translate(text.slice(0, -2)) ?? text.slice(0, -2)) + " ×"
        : control.matches(".resource-card-context, .ranking-context") ? englishResourceLabel(text)
        : translate(control.matches(".game-card-recent") && text === "最近更新" ? "已更新" : text);
      if (english === undefined) continue;
      const translation = source.replace(text, () => english);
      if (translation === node.data) continue;
      if (card || control.matches(".resource-card-context")) control.setAttribute("data-card-source", source);
      originals.set(node, { source, translation });
      edited.add(control);
      node.data = translation;
    }
    for (const name of attributes) {
      const source = control.getAttribute(name);
      if (!source || props.get(control)?.get(name)?.translation === source) continue;
      let translation: string | undefined;
      if (name === "title" && control.matches(".home-resume")) {
        translation = resumeLabel(source);
      } else if (name === "aria-label" && control.matches(".discovery-exclusive-group")) {
        translation = englishGameName(source);
      } else if (name === "alt" && control.hasAttribute("data-poster")) {
        translation = source.replace(/ 演出封面$/u, " video cover").replace(/ · 默认封面$/u, " · Default cover")
          .replace(/ · ([^·]+)封面$/u, " · $1 cover");
      } else if (chip && name === "aria-label" && source.startsWith("移除筛选：")) {
        const value = source.slice("移除筛选：".length);
        translation = "Remove filter: " + (translate(value) ?? value);
      } else if (name === "aria-label" && control.hasAttribute("data-update-preview")) {
        translation = preview?.(source, englishControlLabel);
      } else if (name === "alt" || name === "aria-label" && control.matches("[data-variant-panel], [data-lightbox-open]")) {
        const alt = control.getAttribute("data-lightbox-preview-alt");
        if (alt && source.startsWith(alt)) {
          const content = englishResourceLabel(alt, multiple) ?? alt;
          translation = translate(content + source.slice(alt.length));
        } else {
          translation = englishResourceLabel(source, multiple && !control.closest(".resource-card"));
        }
      } else {
        translation = translate(source);
      }
      if (translation === undefined || translation === source) continue;
      // The retry path must restore the latest untranslated action even after a language switch.
      if (name === "aria-label" && control.hasAttribute("data-lightbox-open") && !control.hasAttribute("data-retry-label")) {
        control.setAttribute("data-preview-action", source);
      }
      if (!props.has(control)) props.set(control, new Map());
      props.get(control)!.set(name, { source, translation });
      edited.add(control);
      control.setAttribute(name, translation);
    }
  }
  function restore(control: Element) {
    for (const node of control.childNodes) {
      if (!(node instanceof Text)) continue;
      const last = originals.get(node);
      if (last && last.translation === node.data) node.data = last.source;
      originals.delete(node);
    }
    for (const [name, last] of props.get(control) ?? []) {
      if (control.getAttribute(name) === last.translation) control.setAttribute(name, last.source);
    }
    if (control.hasAttribute("data-lightbox-open")) control.removeAttribute("data-preview-action");
    control.removeAttribute("data-card-source");
    props.delete(control);
    edited.delete(control);
  }
  const originalLanguage = document.documentElement.lang;
  document.documentElement.lang = "en";
  let title = document.title;
  let englishTitle: string | undefined;
  function updateTitle() {
    if (document.title === englishTitle) return;
    title = document.title;
    englishTitle = englishPageTitle(title, translate);
    if (englishTitle && englishTitle !== title) document.title = englishTitle;
  }
  updateTitle();
  // Credits set their title after the artist or song index has loaded.
  const titleElement = document.querySelector("title");
  const titles = new MutationObserver(updateTitle);
  if (titleElement && document.querySelector("[data-credits-page]")) titles.observe(titleElement, { childList: true });
  for (const control of document.querySelectorAll(selector)) localize(control);

  // A gallery can mount a whole fragment after initial load. Only inspect the
  // inserted subtrees and the controls whose own text or attributes changed.
  const updates = new MutationObserver(records => {
    const pending = new Set<Element>();
    let removed = false;
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      if (target?.matches(selector)) pending.add(target);
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches(selector)) pending.add(node);
        if (node.childElementCount) for (const child of node.querySelectorAll(selector)) pending.add(child);
      }
      if (!removed) removed = Array.from(record.removedNodes).some(node => node instanceof Element);
    }
    // Restore detached controls that a page may cache and reuse in Chinese.
    if (removed) for (const control of edited) if (!control.isConnected) restore(control);
    for (const control of pending) if (control.isConnected) localize(control);
    updates.takeRecords();
  });
  updates.observe(document.body, { subtree: true, childList: true, characterData: true, attributeFilter: [...attributes, "data-ui-key"] });

  return () => {
    updates.disconnect();
    titles.disconnect();
    for (const control of edited) restore(control);
    document.documentElement.lang = originalLanguage;
    if (document.title === englishTitle) document.title = title;
  };
}
