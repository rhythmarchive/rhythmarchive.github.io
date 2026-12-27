import { loadStaticData } from "./static-data";
import { onPageLoad, onPageCleanup, pageSignal } from "./page-lifecycle";
import { sitePath } from "../lib/url";
import { GAME_CONFIG, isKnownGame } from "../lib/game-config";
import { matchSearchSuggestions } from "../lib/search-suggestions";
import { identityForScope, readSearchIdentity } from "../lib/search-criteria";
import { clearSearches, recentSearches, rememberSearch } from "../lib/search-history";
import type { SearchIdentity } from "../lib/search";
import type { PublicSearchSuggestions } from "../lib/types";
import { setSurfaceVisible } from "./motion";

const searchDataUrl = "data/search-suggestions-v1.json";
type Choice = { name: string; selection?: SearchIdentity };

// A page opened before a game was added reads the newer names file; skip what it cannot label.
let loaded: PublicSearchSuggestions | undefined;
let known: PublicSearchSuggestions | undefined;
function knownSuggestions(data: PublicSearchSuggestions): PublicSearchSuggestions {
  if (known && loaded === data) return known;
  loaded = data;
  return known = { ...data, songs: data.songs.filter(song => isKnownGame(song.game)),
    artists: data.artists.map(artist => ({ ...artist, games: artist.games.filter(isKnownGame) })).filter(artist => artist.games.length) };
}

onPageLoad(() => {
  for (const form of document.querySelectorAll<HTMLFormElement>("[data-search-entry]")) {
    setupSearchEntry(form);
  }
});

function searchElements(form: HTMLFormElement) {
  const root = form.closest<HTMLElement>("[data-search-entry-root]");
  if (!root) return;
  const input = form.querySelector<HTMLInputElement>("input[name=q]");
  const field = form.querySelector<HTMLInputElement>("[data-search-field]");
  const songGame = form.querySelector<HTMLInputElement>("[name=songGame]");
  const credit = form.querySelector<HTMLInputElement>("[name=credit]");
  const historyList = root.querySelector<HTMLElement>("[data-search-history]");
  const clearHistory = root.querySelector<HTMLButtonElement>("[data-search-history-clear]");
  if (!songGame || !credit || !historyList || !clearHistory) return;
  const panel = root.querySelector<HTMLElement>("[data-search-suggestions]");
  const groups = root.querySelector<HTMLElement>("[data-search-suggestion-groups]");
  const status = root.querySelector<HTMLElement>("[data-search-suggestion-status]");
  const songList = root.querySelector<HTMLElement>("[data-search-songs]");
  const artistList = root.querySelector<HTMLElement>("[data-search-artists]");
  const identity = root.querySelector<HTMLElement>("[data-search-identity]");
  const identityLabel = root.querySelector<HTMLElement>("[data-search-identity-label]");
  const clear = root.querySelector<HTMLButtonElement>("[data-search-identity-clear]");
  if (!input || !field || !panel || !groups || !status || !songList || !artistList || !identity || !identityLabel || !clear) return;
  return { root, input, field, songGame, credit, historyList, clearHistory, panel, groups, status, songList, artistList, identity, identityLabel, clear };
}

function setupSearchEntry(form: HTMLFormElement): void {
  const elements = searchElements(form);
  if (!elements) return; // Keep the native search form usable without suggestions.
  const { root, input, field, panel, groups, status, songList, artistList, identity, identityLabel, clear } = elements;
  const { songGame, credit, historyList, clearHistory } = elements;
  const game = document.querySelector<HTMLSelectElement>("[data-search-game]");
  const category = document.querySelector<HTMLSelectElement>("[data-search-category]");
  const signal = pageSignal();
  let token = 0;
  let timer: number | undefined;
  let composing = false;
  let failed = false;
  let active = -1;
  let choices: Choice[] = [];
  let selectedQuery: string | undefined;
  let selectedIdentity: SearchIdentity | undefined;
  const params = new URLSearchParams(location.search);
  input.value = params.get("q") ?? input.value;
  function setIdentity(selection?: SearchIdentity): void {
    selectedIdentity = selection;
    selectedQuery = selection ? input.value : undefined;
    field.disabled = identity.hidden = !selection;
    field.value = selection?.field ?? "";
    const song = selection?.field === "song" ? selection : undefined;
    songGame.disabled = credit.disabled = !song;
    songGame.value = song?.songGame ?? "";
    credit.value = song?.credit ?? "";
    identityLabel.textContent = song ? ["曲目", GAME_CONFIG[song.songGame].displayName, song.credit].filter(Boolean).join(" · ")
      : selection ? `曲师：${input.value}` : "";
  }
  setIdentity(readSearchIdentity(params));
  for (const select of [game, category]) select?.addEventListener("change", () => {
    if (selectedIdentity && !identityForScope(selectedIdentity, game?.value, category?.value)) setIdentity();
    close();
  }, { capture: true, signal });
  function setActive(index: number): void {
    active = index;
    const options = [...panel.querySelectorAll<HTMLElement>('[role="option"]')];
    for (const [i, option] of options.entries()) option.setAttribute("aria-selected", String(i === active));
    const option = options[active];
    if (option) {
      input.setAttribute("aria-activedescendant", option.id);
      option.scrollIntoView({ block: "nearest" });
    } else input.removeAttribute("aria-activedescendant");
  }
  function close(): void {
    ++token;
    window.clearTimeout(timer);
    choices = [];
    input.setAttribute("aria-expanded", "false");
    setActive(-1);
    void setSurfaceVisible(panel, false, "fade");
  }
  function choose(index: number): void {
    const choice = choices[index];
    if (!choice) return;
    input.value = choice.name;
    setIdentity(choice.selection);
    close();
    form.requestSubmit();
  }
  function fillList(target: HTMLElement, items: Array<Choice & { context?: string }>): void {
    const nodes = items.map(item => {
      const index = choices.push(item) - 1;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "search-suggestion";
      button.id = `${input.id}-suggestion-${index}`;
      button.dataset.suggestionIndex = String(index);
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", "false");
      button.tabIndex = -1;
      const name = document.createElement("span");
      name.textContent = item.name;
      button.append(name);
      if (item.context) {
        const context = document.createElement("small");
        context.textContent = item.context;
        button.append(context);
      }
      return button;
    });
    target.replaceChildren(...nodes);
    const group = target.closest<HTMLElement>('[role="group"]');
    if (group) group.hidden = !nodes.length;
  }
  async function update(direction?: 1 | -1): Promise<void> {
    // Focusing or using an arrow key flushes the pending text update. A later
    // timer must not reset an option the user has just selected.
    window.clearTimeout(timer);
    const query = input.value.trim();
    if (composing || signal.aborted || document.activeElement !== input) { close(); return; }
    const current = ++token;
    choices = [];
    setActive(-1);
    const recent = query ? [] : recentSearches();
    clearHistory.hidden = recent.length === 0;
    fillList(historyList, recent.map(name => ({ name })));
    if (!query && !recent.length || query && (failed || category?.value && category.value !== "jacket")) { close(); return; }
    if (recent.length) {
      fillList(songList, []);
      fillList(artistList, []);
      status.hidden = true;
      groups.hidden = false;
      input.setAttribute("aria-expanded", "true");
      void setSurfaceVisible(panel, true, "fade");
      if (direction) setActive(direction === 1 ? 0 : choices.length - 1);
      return;
    }
    status.hidden = false;
    status.textContent = "加载联想…";
    groups.hidden = true;
    input.setAttribute("aria-expanded", "true");
    void setSurfaceVisible(panel, true, "fade");
    try {
      const data = await loadStaticData<PublicSearchSuggestions>(resolveSitePath(searchDataUrl));
      if (signal.aborted || current !== token || document.activeElement !== input) return;
      if (data.schemaVersion !== 1 || !Array.isArray(data.songs) || !Array.isArray(data.artists)) throw new Error("Invalid suggestions");
      const matches = matchSearchSuggestions(knownSuggestions(data), query, game?.value ?? "");
      choices = [];
      fillList(songList, matches.songs.map(song => ({ name: song.title,
        context: [GAME_CONFIG[song.game].displayName, song.artist].filter(Boolean).join(" · "),
        selection: { field: "song", songGame: song.game, credit: song.artist ?? "" } })));
      fillList(artistList, matches.artists.map(artist => ({ name: artist.name,
        context: artist.games.map(id => GAME_CONFIG[id].displayName).join(" · "), selection: { field: "artist" } })));
      status.hidden = choices.length > 0;
      groups.hidden = choices.length === 0;
      input.setAttribute("aria-expanded", String(choices.length > 0));
      if (!choices.length) status.textContent = "没有匹配的曲名或曲师，可直接搜索。";
      else if (direction) setActive(direction === 1 ? 0 : choices.length - 1);
    } catch {
      if (signal.aborted || current !== token) return;
      failed = true;
      input.setAttribute("aria-expanded", "false");
      status.textContent = "联想暂不可用，可直接搜索。";
    }
  }
  const schedule = (): void => {
    // Retire both the old options and their in-flight request immediately.
    // Only looking up the next query is debounced.
    close();
    if (!composing) timer = window.setTimeout(() => void update(), 100);
  };
  input.addEventListener("focus", () => { failed = false; void update(); }, { signal });
  input.addEventListener("input", () => {
    if (input.value !== selectedQuery) setIdentity();
    if (!input.value.trim()) void update(); else schedule();
  }, { signal });
  input.addEventListener("compositionstart", () => { composing = true; close(); }, { signal });
  input.addEventListener("compositionend", () => { composing = false; schedule(); }, { signal });
  input.addEventListener("keydown", event => {
    if (composing || event.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") { event.preventDefault(); close(); return; }
    if (event.key === "Tab") { if (clearHistory.hidden) close(); return; }
    if (event.key === "Enter" && input.getAttribute("aria-expanded") === "true" && active >= 0) { event.preventDefault(); choose(active); return; }
    if (!["ArrowDown", "ArrowUp"].includes(event.key) || !input.value.trim() && !recentSearches().length) return;
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    if (!choices.length) void update(step);
    else setActive(active < 0 ? step > 0 ? 0 : choices.length - 1 : (active + step + choices.length) % choices.length);
  }, { signal });
  panel.addEventListener("pointerdown", event => event.preventDefault(), { signal });
  panel.addEventListener("click", event => {
    const option = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-suggestion-index]") : null;
    if (option) choose(Number(option.dataset.suggestionIndex));
  }, { signal });
  form.addEventListener("submit", event => {
    if (composing) { event.preventDefault(); return; }
    rememberSearch(input.value);
    close();
  }, { signal });
  root.addEventListener("focusout", event => {
    // Keep recent searches available while tabbing through to their clear button.
    if (!clearHistory.hidden && event.relatedTarget instanceof Node && root.contains(event.relatedTarget)) return;
    close();
  }, { signal });
  document.addEventListener("pointerdown", event => { if (event.target instanceof Node && !root.contains(event.target)) close(); }, { signal });
  clear.addEventListener("click", () => {
    setIdentity();
    input.focus();
    form.requestSubmit();
  }, { signal });
  clearHistory.addEventListener("click", () => {
    clearSearches();
    close();
    input.focus();
  }, { signal });
  onPageCleanup(() => { ++token; window.clearTimeout(timer); });
}

function resolveSitePath(path: string): string {
  const base = document.documentElement.dataset.basePath ?? document.querySelector<HTMLElement>("[data-site-base]")?.dataset.siteBaseValue ?? "/";
  return sitePath(path, base);
}
