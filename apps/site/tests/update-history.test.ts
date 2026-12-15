import assert from "node:assert/strict";
import test from "node:test";
import { findWorkspaceRoot, getSiteData } from "../src/lib/site-data";
import { loadRawUpdateHistory } from "../src/lib/update-history";
import { formatUpdateDate, renderTimelineCards, renderUpdateCard, timelineUpdate } from "../src/lib/render-update-card";

test("update history keeps explicit per-game baselines out of public records", () => {
  const raw = loadRawUpdateHistory(findWorkspaceRoot());
  assert.equal(new Set(raw.baselines.map(b => b.game)).size, raw.baselines.length);
  assert.ok(raw.baselines.every((baseline) => baseline.game && baseline.releaseIds.length > 0));
  assert.ok(raw.records.every((record) => record.kind === "update"));
  assert.equal(new Set(raw.records.map((record) => record.id)).size, raw.records.length);
  const baselineIds = new Set(raw.baselines.map((baseline) => baseline.id));
  assert.ok(raw.records.every((record) => !baselineIds.has(record.id)));
  for (const record of [...raw.baselines, ...raw.records]) {
    assert.ok(Number.isFinite(Date.parse(record.publishedAt)));
    assert.match(record.publishedAt, /(?:Z|[+-]\d{2}:\d{2})$/u);
    assert.equal(new Set(record.releaseIds).size, record.releaseIds.length);
  }

});

test("public updates are sorted, deduplicated and limited to current public resources", () => {
  const data = getSiteData();
  assert.ok(data.updates.length > 0);
  for (let index = 1; index < data.updates.length; index += 1) {
    assert.ok(Date.parse(data.updates[index - 1]!.publishedAt) >= Date.parse(data.updates[index]!.publishedAt));
  }
  const publicIds = new Set(data.resources.map((resource) => resource.resourceId));
  for (const update of data.updates) {
    assert.equal(new Set(update.items.map((item) => item.resourceId)).size, update.items.length);
    assert.equal(update.availableItemCount, update.items.length);
    assert.equal(update.summary.count, update.items.length);
    assert.ok(update.items.every((item) => item.game === update.game && publicIds.has(item.resourceId)));
    assert.ok(!("releaseIds" in update));
    assert.ok(!("sourcePath" in update.items[0]!));
  }
});

test("update images put jackets first, then character portraits, including homepage previews", () => {
  const data = getSiteData();
  let mixedUpdates = 0;
  for (const update of data.updates) {
    const jackets = update.items.filter(item => item.resourceType === "jacket");
    const portraits = update.items.filter(item => item.resourceType === "character-portrait");
    assert.deepEqual(update.items.slice(0, jackets.length), jackets);
    assert.deepEqual(update.items.slice(jackets.length, jackets.length + portraits.length), portraits);
    if (jackets.length && portraits.length) mixedUpdates += 1;
    if (jackets.length >= 4) assert.ok(update.items.slice(0, 4).every(item => item.resourceType === "jacket"));
  }
  assert.ok(mixedUpdates > 0, "exercise an update containing both jackets and portraits");
});

test("public update projection omits Rizline internal resource versions", () => {
  const root = findWorkspaceRoot();
  const raw = loadRawUpdateHistory(root);
  const internalRecord = raw.records.find((record) => record.game === "rizline" && record.contentVersion === "v141_2_7_1_3c13bbff2bP");
  assert.ok(internalRecord);
  const publicUpdate = getSiteData().updates.find((update) => update.id === internalRecord.id);
  assert.ok(publicUpdate);
  assert.equal(publicUpdate.contentVersion, undefined);
});

test("a timeline slice keeps its day and clock across the loading boundary", () => {
  const sameDay = getSiteData().updates.filter((update) => update.game === "rizline" && formatUpdateDate(update.publishedAt) === "2026/11/28");
  const first = renderTimelineCards(sameDay, 0, 1, (route) => route);
  const next = renderTimelineCards(sameDay, 1, 2, (route) => route);
  assert.match(first, /data-day-start="true"/u);
  assert.match(first, /update-card-clock">16:34</u);
  assert.match(next, /data-day-start="false"/u);
  assert.match(next, /update-card-clock">16:12</u);
});

test("projected timeline keeps filtered previews, counts and compact cards identical", () => {
  const path = (route: string) => route;
  for (const update of getSiteData().updates) {
    const projected = timelineUpdate(update);
    for (const type of ["", ...update.categories.map(({ slug }) => slug)]) {
      for (const compact of [true, false]) {
        const options = { type, compact };
        assert.equal(renderUpdateCard(projected, path, options), renderUpdateCard(update, path, options));
      }
    }
  }
});
