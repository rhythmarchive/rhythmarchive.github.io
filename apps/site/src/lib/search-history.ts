const historyKey = "ra-search-history";
const limit = 6;

// This tab only. Save explicit form submissions, never keystrokes or incoming URLs.
export function recentSearches(): string[] {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(historyKey) ?? "[]");
    if (Array.isArray(raw)) return raw.filter((item): item is string =>
      typeof item === "string" && Boolean(item.trim()) && item.length <= 120).slice(0, limit);
  } catch { /* Storage may be unavailable. */ }
  return [];
}

export function rememberSearch(value: string): void {
  const query = value.trim();
  if (!query || query.length > 120) return;
  const next = [query, ...recentSearches().filter(item => item !== query)].slice(0, limit);
  try { sessionStorage.setItem(historyKey, JSON.stringify(next)); } catch { /* Search still works. */ }
}

export function clearSearches(): void {
  try { sessionStorage.removeItem(historyKey); } catch { /* Storage may be unavailable. */ }
}
