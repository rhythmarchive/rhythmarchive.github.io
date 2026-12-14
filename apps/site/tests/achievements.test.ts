import test from "node:test";
import assert from "node:assert/strict";
import { achievements, highestAward, tiers } from "../src/data/achievements";
import { achievementIds } from "../../../packages/domain/src/achievement-ids";
import { jacketAwards } from "../src/lib/jacket-awards";

test("difficulty is assigned to every stamp and the toughest simultaneous unlock leads", () => {
  assert.deepEqual(new Set(achievements.map(entry => entry.tier)), new Set(tiers));
  assert.equal(highestAward([28, 33, 27]).id, 33);
  assert.equal(highestAward([18]).tier, "大师");
});

test("40 distinct active stamps agree with Stats, with no retired IDs", () => {
  assert.equal(achievements.length, 40);
  assert.deepEqual(
    achievements.map((a) => a.id).sort((a, b) => a - b),
    achievementIds,
  );
  for (const id of [19, 20, 26, 30, 31, 32]) assert.ok(!achievementIds.includes(id));
  assert.equal(new Set(achievements.map((a) => a.hint)).size, 40);
});

test("song routes preserve order and game identity; GOOD needs three distinct tracks", () => {
  const tab = new Map<string, string>();
  const storage = {
    getItem: (key: string) => tab.get(key) ?? null,
    setItem: (key: string, value: string) => {
      tab.set(key, value);
    },
  };
  const play = (game: string, ...titles: string[]) => titles.flatMap((title) => jacketAwards(game, title, storage));
  assert.deepEqual(play("phigros", "GOODTEK", "GOODTEK", "GOODRAGE"), []);
  assert.deepEqual(play("phigros", "GOODWORLD", "もぺもぺ"), [37, 36]);
  assert.deepEqual(play("phigros", "重生", "望影の方舟Six", "Igallta", "Retribution", "DESTRUCTION 3,2,1"), [38, 40]);
  assert.deepEqual(play("rizline", "Clock Paradox"), []);
  assert.deepEqual(play("phigros", "Chronostasis", "Glaciaxion", "Rrhar'il"), []);
  assert.deepEqual(play("phigros", "Clock Paradox", "Chronostasis", "Glaciaxion", "Rrhar'il"), [39]);
  assert.deepEqual(play("arcaea", "Grievous Lady", "Axium Crisis", "other", "Grievous Lady"), []);
  assert.deepEqual(
    play(
      "arcaea",
      "Axium Crisis",
      "Grievous Lady",
      "Ether Strike",
      "Fracture Ray",
      "Red and Blue",
      "Red and Blue and Green",
    ),
    [41, 42, 43],
  );
  assert.deepEqual(play("arcaea", "conflict", "conflict", "MEGALOVANIA", "MEGALOVANIA (Camellia Remix)"), [45]);
  assert.deepEqual(play("rizline", "conflict"), [44]);
});
