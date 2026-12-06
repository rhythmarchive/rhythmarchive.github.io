import assert from "node:assert/strict";
import { test } from "node:test";
import { bookmarkMethod } from "../src/lib/bookmark-guide.js";
import {
  dismissGuide, eligibleGuide, emptyGuideState, guideCooldown, recordGuideExposure, recordGuidePage, visitGap,
  type GuideState,
} from "../src/lib/site-guide-policy.js";

const now = Date.UTC(2026, 11, 6);

function engage(state: GuideState, start: number) {
  recordGuidePage(state, start, "one");
  recordGuidePage(state, start + 1, "one");
  recordGuidePage(state, start + 2, "two");
}

test("guidance starts at a return after two different detail pages", () => {
  const state = emptyGuideState();
  engage(state, now);
  assert.equal(state.engagedVisits, 1);
  assert.equal(eligibleGuide(state, now + 3), undefined);
  recordGuidePage(state, now + visitGap + 1);
  assert.equal(eligibleGuide(state, now + visitGap + 1), undefined);
  recordGuidePage(state, now + 2 * visitGap + 2);
  assert.equal(eligibleGuide(state, now + 2 * visitGap + 2), "bookmark");
});

test("a delayed confirmation cannot double count or write to a new visit", () => {
  const state = emptyGuideState();
  engage(state, now);
  const next = now + visitGap + 3;
  const following = next + visitGap + 1;
  recordGuidePage(state, next);
  recordGuidePage(state, following);
  assert.equal(recordGuideExposure(state, next, "bookmark", following), false);
  assert.equal(state.shown.bookmark, 0);
  assert.equal(recordGuideExposure(state, following, "bookmark", following), true);
  assert.equal(recordGuideExposure(state, following, "bookmark", following + 1), false);
  assert.equal(state.shown.bookmark, 1);
  assert.equal(state.nextPrompt, following + guideCooldown);
});

test("Star waits for two completed visits and gets its turn after a quick dismissal", () => {
  const state = emptyGuideState();
  engage(state, now);
  const second = now + visitGap + 3;
  engage(state, second);
  assert.equal(eligibleGuide(state, second + 3), "bookmark");
  const third = second + visitGap + 3;
  recordGuidePage(state, third);
  assert.equal(eligibleGuide(state, third), "bookmark");
  dismissGuide(state, "bookmark", false, third);
  assert.equal(state.shown.bookmark, 0);
  const fourth = state.nextPrompt;
  assert.equal(eligibleGuide(state, fourth - 1), undefined);
  recordGuidePage(state, fourth);
  assert.equal(eligibleGuide(state, fourth), "star");
  assert.equal(recordGuideExposure(state, fourth, "star", fourth), true);
  const fifth = state.nextPrompt;
  recordGuidePage(state, fifth);
  assert.equal(eligibleGuide(state, fifth), "bookmark");
});

test("manual actions suppress only their own kind and permanent dismissal suppresses both", () => {
  const state = emptyGuideState();
  engage(state, now);
  const second = now + visitGap + 3;
  engage(state, second);
  const third = second + visitGap + 3;
  recordGuidePage(state, third);
  state.openedHelp = true;
  assert.equal(eligibleGuide(state, third), "star");
  state.openedGitHub = true;
  assert.equal(eligibleGuide(state, third), undefined);
  assert.deepEqual(state.shown, { bookmark: 0, star: 0 });
  state.openedHelp = false;
  dismissGuide(state, "bookmark", true, third);
  const later = state.nextPrompt;
  recordGuidePage(state, later);
  assert.equal(eligibleGuide(state, later), undefined);
});

test("bookmark instructions keep iPad desktop mode and embedded browsers out of desktop shortcuts", () => {
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.2 Safari/605.1.15";
  const android = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36";
  assert.equal(bookmarkMethod(mac, 0).id, "safari-mac");
  assert.equal(bookmarkMethod(mac, 5).id, "safari-ios");
  assert.equal(bookmarkMethod(mac + " CriOS/131", 5).id, "chrome-ios");
  assert.equal(bookmarkMethod(android, 5).id, "chrome-android");
  for (const suffix of ["MicroMessenger/8.0.60", "bili_app bili/8.74.0", "BiliDroid/7.80", "QQ/9.1.5"]) {
    assert.equal(bookmarkMethod(android + " " + suffix, 5).id, "embedded", suffix);
  }
  assert.equal(bookmarkMethod("Mozilla/5.0 (X11; Linux x86_64) Chrome/131", 5).id, "general");
  assert.equal(bookmarkMethod("Mozilla/5.0 (X11; Linux x86_64) Chrome/131", 5, "Android").id, "chrome-android");
  assert.deepEqual(bookmarkMethod("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/135", 5).keys, ["Ctrl", "D"]);
  assert.equal(bookmarkMethod("Unknown/1", 0).id, "general");
});
