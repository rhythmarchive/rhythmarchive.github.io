export const FOLLOWING_KEY = "rhythm-archive-following-v1";

export function createFollowedGames(games: readonly string[], access: () => Pick<Storage, "getItem" | "setItem"> = () => localStorage) {
  let stored = new Set<string>();
  // Failed saves belong to this page. Only the current dialog's edits can
  // be discarded by Cancel, even if another tab briefly agrees with them.
  const pending = new Map<string, boolean>();
  const draft = new Map<string, boolean>();
  const follows = (game: string) => pending.get(game) ?? stored.has(game);

  function sync() {
    try {
      const data: unknown = JSON.parse(access().getItem(FOLLOWING_KEY) ?? "[]");
      if (Array.isArray(data)) stored = new Set(games.filter(game => data.includes(game)));
    } catch { /* Keep the last readable selection. */ }
  }
  sync();
  return {
    sync, follows,
    checked: (game: string) => draft.get(game) ?? follows(game),
    edit(game: string, checked: boolean) {
      if (checked === follows(game)) draft.delete(game);
      else draft.set(game, checked);
    },
    discard() { draft.clear(); },
    save(): boolean {
      sync();
      for (const [game, checked] of draft) pending.set(game, checked);
      draft.clear();
      const selection = games.filter(follows);
      try {
        access().setItem(FOLLOWING_KEY, JSON.stringify(selection));
        stored = new Set(selection);
        pending.clear();
        return true;
      } catch { return false; }
    },
  };
}
