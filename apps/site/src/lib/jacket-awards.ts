// Only the last three matching steps are needed. No titles, searches or routes leave this tab.
const sequences: [number, string, ...string[]][] = [
  [36, "phigros", "もぺもぺ"],
  [38, "phigros", "重生", "望影の方舟Six", "Igallta"],
  [39, "phigros", "Clock Paradox", "Chronostasis", "Glaciaxion", "Rrhar'il"],
  [40, "phigros", "Retribution", "DESTRUCTION 3,2,1"],
  [41, "arcaea", "Axium Crisis", "Grievous Lady"],
  [42, "arcaea", "Ether Strike", "Fracture Ray"],
  [43, "arcaea", "Red and Blue", "Red and Blue and Green"],
  [45, "arcaea", "MEGALOVANIA", "MEGALOVANIA (Camellia Remix)"],
];
const good = new Set(["GOODTEK", "GOODBOUNCE", "GOODFORTUNE", "GOODRAGE", "GOODWORLD"]);

export function jacketAwards(game: string, title: string, storage: Pick<Storage, "getItem" | "setItem">): number[] {
  const awards: number[] = [];
  const key = "ra-jacket-run";
  const [previousGame, ...previous] = (storage.getItem(key) ?? "").split("|");
  const run = previousGame === game ? [...previous, title] : [title];
  let keep = false;
  for (const [id, source, ...songs] of sequences) {
    if (game !== source || !songs.includes(title)) continue;
    keep = true;
    if (songs.every((song, i) => run[run.length - songs.length + i] === song)) awards.push(id);
  }
  if (game === "phigros" && good.has(title)) {
    keep = true;
    const last = run.slice(-3);
    if (new Set(last).size === 3 && last.every((song) => good.has(song))) awards.push(37);
  }
  storage.setItem(key, keep ? [game, ...run.slice(-3)].join("|") : "");
  if (title === "conflict" && (game === "arcaea" || game === "rizline")) {
    const other = storage.getItem("ra-conflict");
    if (other && other !== game) awards.push(44);
    storage.setItem("ra-conflict", game);
  }
  return awards;
}
