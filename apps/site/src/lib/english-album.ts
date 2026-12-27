// Only the album needs this copy. Keep clues, rules and captions paired by
// permanent ID rather than position in the grid (retired stamps leave gaps).
import type { achievements } from "../data/achievements";

const stamps: Record<(typeof achievements)[number]["id"], [hint: string, rule: string, line: string]> = {
  0: [
    "The numbers have stopped. Who’s still keeping time?",
    "Tap Site stats on the home page five times in quick succession.",
    "On the fifth tap, the archive broke out the fireworks.",
  ],
  1: [
    "So many stops, and all you saw were the maps by the doors.",
    "Open the category lists for three different games in Games.",
    "Three shops, and you never went inside.",
  ],
  2: [
    "Sort the pictures by their frames and old rivals end up side by side.",
    "In Browse, choose Types, pick a category shared by several games and open an item.",
    "Different worlds on the same wall.",
  ],
  3: [
    "The first library slip was blank. The second came with a picture.",
    "After a search returns no results, change the search or filters and open a result.",
    "We’ll pretend we didn’t see that typo.",
  ],
  4: [
    "One name on the front of the ticket, several stamps on the back.",
    "Browse three different categories in the same game.",
    "A side gallery! Your ticket is still good.",
  ],
  5: [
    "Sometimes one character does double duty between two song titles.",
    "Open two covers in a row. The last character of the first title must start the second. Ignore punctuation, spaces and case.",
    "The last song never ended. It just changed covers.",
  ],
  6: [
    "You bookmarked this page, but the other timeline is still glowing.",
    "Open nodes on two different paths in the Arcaea story map.",
    "You left footprints on both paths.",
  ],
  7: [
    "The curtain fell, but the lights stayed down and the program stayed open.",
    "Select two different videos in the list, one after the other.",
    "Two sets down and still no lunch break.",
  ],
  8: [
    "After studying every strand of hair, you miss those first brushstrokes.",
    "Switch from the original to the upscaled image and back on the same artwork.",
    "Did you just lean closer to the screen?",
  ],
  9: [
    "The weekly and the yearbook picked the very same cover.",
    "Open the same item from both the 7-day and all-time rankings.",
    "Two ways to tell time. You tried both.",
  ],
  10: [
    "Sometimes it takes a second look to admit you like something.",
    "Open an unsaved item from History and save it.",
    "This time you saved it a seat.",
  ],
  11: [
    "The pictures on this wall used to be strangers.",
    "Have items from three different games in Saved at the same time.",
    "You’re your own curator.",
  ],
  12: [
    "The further you read in this diary, the smaller the version numbers get.",
    "Filter updates by game. Open a newer update, then an older one for that game.",
    "It was there all along.",
  ],
  13: [
    "Packages of different shapes carry the same postmark.",
    "Open two different types of items from the same update.",
    "They came on the same train.",
  ],
  14: [
    "The letter hasn’t been written, but the wings are already folded.",
    "Tap the paper plane next to the heading on the Feedback page.",
    "No letters. One perfect landing.",
  ],
  15: [
    "Letters wear outfits too. Look for the little tag inside the collar.",
    "Expand the full Outfit font license on the licenses page.",
    "So that’s where all those numbers came from.",
  ],
  16: [
    "You got the address wrong, but you didn’t leave empty-handed.",
    "Starting from the search or games link on the 404 page, find and open an item.",
    "There was nothing here once. Except you.",
  ],
  17: [
    "Even the night sky has a reading order.",
    "Light up the three stars on the album cover in order.",
    "The stars lined up and the album opened.",
  ],
  18: [
    "The sleeve has a space reserved for someone missing from the credits.",
    "Solve the four transfer slips and the record sleeve puzzle, then add the last echo.",
    "Four games ended up on a single track.",
  ],
  21: [
    "The jeweler swapped two labels. No one noticed by name alone.",
    "Put the two tracks named Alexandrite by different artists next to each other.",
    "Two artists under one nameplate.",
  ],
  22: [
    "Even when the lake froze over, several pairs of eyes stayed open below.",
    "Put WATER, Cryogenic and Hydra on the same side.",
    "Water, ice and a serpent that won’t come ashore.",
  ],
  23: [
    "Someone next door to the watchmaker is studying that stubborn hand too.",
    "Put Chronomia and Clock Paradox next to each other.",
    "One clock lost a minute. The other gained one.",
  ],
  24: [
    "Is the record stuck? There’s that opening again.",
    "Fill all four slots with the same track.",
    "Four times now. Still no requests?",
  ],
  25: [
    "I played the tracks in reverse order and couldn’t tell the difference.",
    "Arrange two different tracks in the order A, B, B, A.",
    "In through the door, out through the mirror.",
  ],
  27: [
    "These faces look unfamiliar, yet every résumé lists the same venue.",
    "Pick four different tracks that all appear in the same game.",
    "We’re staying on this station tonight.",
  ],
  28: [
    "The tour is over. No two stamps in your passport match.",
    "Fill the four slots with tracks from four different games.",
    "Four stops, four curtain calls.",
  ],
  29: [
    "Trace each song’s tour. The peak sits just right of center, with a short descent.",
    "Choose four different tracks that appear in 1, 2, 3 and 2 games, in that order.",
    "Side by side on the rack, yet one got three times the pressings.",
  ],
  33: [
    "The last train just arrived. Your ticket is good for the first train too.",
    "Choose four different tracks from four different games. Each track must also appear in the next track’s game, with the last looping back to the first.",
    "Nobody dropped the baton.",
  ],
  34: [
    "There may be another side where the needle can’t reach.",
    "Flip the vinyl record on the album cover.",
    "Zero on the front. Zero on the back.",
  ],
  35: [
    "Someone left an invitation to talk along the left edge of the playlist.",
    "Make the first letters of the four track titles spell CHAT.",
    "Four initials, one chat room.",
  ],
  36: [
    "The florist says a photograph is the safest option.",
    "Open the cover art for もぺもぺ.",
    "Relax. This picture really doesn’t move.",
  ],
  37: [
    "It sounds like praise. So why does your accuracy hurt?",
    "Open covers for three different songs in the Phigros GOOD series in a row.",
    "Full combo. Let’s skip the accuracy question.",
  ],
  38: [
    "That perfect score came too easily. Even the stamp on the ferry ticket was fake.",
    "Open the covers for 重生, 望影の方舟Six and Igallta in order.",
    "I knew there was something odd about that white line.",
  ],
  39: [
    "When the bell rang, an old friend from your first practice sessions turned up.",
    "Open the Phigros covers for Clock Paradox, Chronostasis, Glaciaxion and Rrhar'il in order.",
    "Four covers later, the second hand finally moved.",
  ],
  40: [
    "That closing shot looked a lot like my phone’s home screen.",
    "Open the cover for Retribution, then the one for DESTRUCTION 3,2,1.",
    "Countdown over. Browser still open. Tab still here.",
  ],
  41: [
    "She’s still on stage. Why has the song title changed?",
    "Open the Axium Crisis cover followed by Grievous Lady.",
    "The confirm button took the day off.",
  ],
  42: [
    "For once, turning down the brightness helped more than turning down the volume.",
    "Open the Ether Strike cover followed by Fracture Ray.",
    "The screen is already as dim as it gets.",
  ],
  43: [
    "On April Fools’ Day, the chart designer seems to have miscounted my hands.",
    "Open the cover for Red and Blue, then Red and Blue and Green.",
    "Both hands are up. Who’s taking the other arc?",
  ],
  44: [
    "From sky notes to dots, it’s still that opening no one can spell.",
    "Open the covers for conflict in Arcaea and Rizline, in either order.",
    "Different game, same urge to sing along.",
  ],
  45: [
    "An old joke at the end of the hall. A new voice, and suddenly your hands are full.",
    "Open the cover for MEGALOVANIA, then MEGALOVANIA (Camellia Remix).",
    "First I heard bones. Then I heard my fingers.",
  ],
};

export const keys: Record<string, string> = {
  "awards.title": "Stamp Album",
  "awards.all": "All",
  "awards.earned": "Unlocked",
  "awards.locked": "Locked",
  "awards.case": "CASE 00 / THE MISSING FIFTH COVER",
  "awards.question": "Four games, five covers?",
  "awards.caseNote": "On the night shift, the archivist found four songs that each appeared in two games. The songs formed a loop. But the transfer log listed five covers. All that remained of the fifth was an empty record sleeve.",
  "awards.catalog": "Track index",
  "awards.track": "Track",
  "awards.artist": "Artist",
  "awards.inGames": "Games",
  "awards.slips": "Transfer slips",
  "awards.lookup": "↑ Index",
  "awards.playlist": "My playlist",
  "awards.clear": "Clear playlist",
  "awards.rank": "#",
  "awards.unit": "",
  "awards.slip.0": "They sent back a gem with the same name. I need the track whose two artists signed their names with a plus sign.",
  "awards.slip.1": "The five letters left on the slip are C R N M A. The archivist says only the letters in even-numbered positions were crossed out.",
  "awards.slip.2": "In the mirror, the artist’s signature on the back of the record reads IUQYSP.",
  "awards.slip.3": "Two five-letter titles. The last letter of one is the second letter of the other. Give me the one that ends with that letter.",
  "awards.finalHint": "All four slips are in place. Only an echo remains in the empty sleeve.",
  "awards.echo": "ECHO · An echo has come full circle through four games.",
  "awards.cover": "The fifth cover has no artwork. It’s the path you took. Now the record has a cover.",
};

for (const [id, [hint, rule, line]] of Object.entries(stamps)) {
  keys[`awards.${id}.hint`] = hint;
  keys[`awards.${id}.rule`] = rule;
  keys[`awards.${id}.line`] = line;
}

export const controls = [
  ".achievement-book .vinyl", ".achievement-book .stars button", ".achievement-book progress",
  ".achievement-book #count", ".achievement-book .album-actions button", ".achievement-book .close",
  ".achievement-book .stamp.locked", ".achievement-book .stamp small", ".achievement-book #grid > p",
  ".achievement-book #where", ".achievement-book #detail h2", ".achievement-book .tier-label",
  ".achievement-book .stamp-rule h3", ".achievement-book .stamp-metrics dt", ".achievement-book .stamp-metrics .first",
  ".achievement-book .stamp-date", ".achievement-book .stamp-date time", ".achievement-book #go",
  ".achievement-book #files small", ".achievement-book #case input", ".achievement-book #case button",
  ".achievement-book #case output", ".achievement-book #final", ".achievement-book #final small",
  ".achievement-book #final h2", ".achievement-book button.track",
];

export const labels: Record<string, string> = {
  "隐藏成就册": "Hidden achievements",
  "黑胶唱片": "Vinyl record",
  "第一颗星": "First star",
  "第二颗星": "Second star",
  "第三颗星": "Third star",
  "收集进度": "Stamps collected",
  "调查零号唱片　→": "Case 00 →",
  "查看零号唱片　→": "Record 00 →",
  "唱片架": "Record rack",
  "← 返回成就册": "← Album",
  "未获得": "Locked",
  "暂无邮票": "No stamps yet",
  "全站解锁": "Total unlocks",
  "我的名次": "My rank",
  "全站首位解锁者": "First to unlock",
  "解锁于": "Unlocked on",
  "线索": "Clue",
  "达成条件": "How to unlock",
  "查看唱片 →": "View record →",
  "简单": "Easy",
  "普通": "Normal",
  "困难": "Hard",
  "专家": "Expert",
  "大师": "Master",
  "核对": "Check",
  "填写曲名": "Track title",
  "没对上，再想想。": "No match. Try again.",
  "隐藏成就　/　NO. 00": "Hidden achievement / No. 00",
  "第五张封面，是你": "You’re the Fifth Cover",
  "收下零号邮票": "Collect stamp 00",
  "A 面　ECHO": "Side A · ECHO",
  "B 面曲名": "Side B track title",
  "零号唱片": "Record 00",
  "唱片名": "Record title",
  "关闭": "Close",
};

const sections: Record<(typeof achievements)[number]["section"], string> = {
  "首页": "Home", "游戏库": "Games", "搜索": "Search", "游戏分类": "Categories",
  "曲绘图库": "Covers", "剧情图谱": "Story map", "视频演出": "Videos", "资源详情": "Artwork",
  "热榜": "Rankings", "收藏与历史": "Library", "收藏夹": "Saved", "更新记录": "Updates",
  "更新详情": "Update details", "意见反馈": "Feedback", "源代码与许可": "Code and licenses",
  "404": "404", "成就册": "Album", "零号唱片": "Record 00", "唱片架": "Record rack",
  "Phigros": "Phigros", "Arcaea": "Arcaea", "跨游戏曲绘": "Covers across games",
};

export function format(value: string): string | undefined {
  const progress = /^已收集 (\d+) \/ (\d+) 枚邮票\n零号唱片(?:已归档| · 移交单 (\d+) \/ (\d+))$/u.exec(value);
  if (progress) {
    const [, current, total, found, slips] = progress;
    return `${current} / ${total} stamps\n` + (found ? `Case 00 · ${found} / ${slips} slips` : "Record 00 filed");
  }
  const clue = /^查看线索，未获得 (\d+)$/u.exec(value);
  if (clue) return `View clue for locked stamp ${clue[1]}`;
  const locked = /^RA · (\d+)　\/　未获得$/u.exec(value);
  if (locked) return `RA · ${locked[1]} / Locked`;
  const section = /^(.+)　\/　已获得$/u.exec(value)?.[1];
  if (section && Object.hasOwn(sections, section)) return `${sections[section as keyof typeof sections]} / Unlocked`;
  const count = /^已有 (\d{1,3}(?:,\d{3})*) 人解锁$/u.exec(value);
  if (count) return `${count[1]} unlock${count[1] === "1" ? "" : "s"}`;
  const slip = /^移交单 ([A-D])　·　第 ([12]) 联$/u.exec(value);
  if (slip) return `Slip ${slip[1]} · Copy ${slip[2]}`;
  const prompt = /^空唱片套　·　还缺 (\d+) 张移交单$/u.exec(value);
  if (prompt) return `Empty sleeve · ${prompt[1]} slip${prompt[1] === "1" ? "" : "s"} missing`;
  const track = /^移除 (.+)$/u.exec(value);
  if (track) return `Remove ${track[1]}`;
  return undefined;
}
