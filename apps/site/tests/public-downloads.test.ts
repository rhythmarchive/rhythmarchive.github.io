import assert from "node:assert/strict";
import test from "node:test";
import { archiveDate, archiveMonthDay, archiveTime } from "../src/lib/format-date.js";
import { getSiteData } from "../src/lib/site-data.js";

test("display dates use the same Shanghai midnight across the site", () => {
  const date = new Date("2026-12-31T16:01:00Z");
  assert.equal(archiveDate.format(date), "2027/01/01");
  assert.equal(archiveMonthDay.format(date), "01/01");
  assert.equal(archiveTime.format(date), "00:01");
});

test("site downloads use resolved public names without changing Story Atlas keys", () => {
  const { resources } = getSiteData();
  const named = (game: string, title: string) => resources.find(r => r.game === game && r.displayTitle === title)?.original?.downloadFilename ?? "";
  assert.match(named("arcaea", "Sayonara Hatsukoi"), /^Arcaea - Sayonara Hatsukoi - REDSHiFT.*\.jpg$/u);
  assert.match(named("paradigm-reboot", "9876734123"), /^范式：起源 - 9876734123.*\.png$/u);
  assert.match(named("dynamix", "Cosmic Pulse"), /^Dynamix - Cosmic Pulse - Yunosuke\.png$/u);
  for (const resource of resources) {
    if (!["arcaea", "dynamix", "paradigm-reboot", "rizline", "infalsus"].includes(resource.game)) continue;
    if (resource.game === "arcaea" && resource.resourceType !== "jacket") continue;
    for (const file of resource.variants.flatMap(v => [...(v.originals ?? []), ...(v.upscaled ? [v.upscaled] : [])])) {
      assert.doesNotMatch(file.downloadFilename, /_IDX |_SIDE |[<>:"/\\|?*\u0000-\u001f]/u);
      assert.ok(Buffer.byteLength(file.downloadFilename) <= 230);
    }
  }
});
