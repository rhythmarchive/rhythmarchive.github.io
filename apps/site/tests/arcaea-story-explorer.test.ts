import assert from "node:assert/strict";
import test from "node:test";
import { buildArcaeaStoryAtlasLayout, buildArcaeaStorySubworldLayout } from "../src/lib/arcaea-story-layout.js";
import { buildArcaeaStoryExplorerModel, isArcaeaStoryCgResource, isArcaeaVnCgResource } from "../src/lib/arcaea-story-explorer.js";
import { getSiteData, loadCategoryBrowseProjections, loadFormalBrowseProjections } from "../src/lib/site-data.js";
import type { PublicResource } from "../src/lib/types.js";

import { clampAxis, zoomAt } from "../src/lib/story-camera";
import { storyDetail } from "../src/lib/story-detail";
import { buildStorySegments } from "../src/lib/story-segments";
import { createStorySearch, projectStorySearch } from "../src/lib/story-search";
import type { CompactEntry } from "../src/lib/story-payload";

test("story unlock text resolves song names through Browse", () => {
  const { storyStructure, storyAtlas } = loadCategoryBrowseProjections().arcaea;
  const songTitles = new Map(loadFormalBrowseProjections().arcaea.songs.map(song => [song.songId, song.displayTitle]));
  const model = buildArcaeaStoryExplorerModel([], storyStructure!, storyAtlas, songTitles);
  const annotations = storyStructure!.nodeAnnotations.filter(annotation => annotation.unlockKind !== "pack" && songTitles.has(annotation.relatedSongId ?? ""));
  assert.ok(annotations.length > 0);
  for (const annotation of annotations) {
    const entry = model.paths.flatMap(path => path.entries).find(item => item.key === annotation.nodeKey)!;
    assert.equal(entry.unlockLabel, `解锁：${songTitles.get(annotation.relatedSongId!)}`);
  }
});

test("Arknights keeps native path 104, four entries and all eleven CG relations", () => {
  const browse = loadCategoryBrowseProjections().arcaea;
  const atlas = browse.storyAtlas!;
  const structure = browse.storyStructure!;
  const path = structure.paths.find((item) => item.pathId === 104);
  assert.deepEqual(path?.nodes, ["24-0", "24-1", "24-2", "24-3"]);
  assert.deepEqual(path?.characters, [102]);
  const relations = atlas.relationEvidence.filter((item) => item.finalPathId === 104);
  assert.equal(relations.length, 11);
  assert.deepEqual(["24-0", "24-1", "24-2", "24-3"].map((key) => relations.filter((item) => item.finalNodeKey === key).length), [3, 0, 1, 7]);
  const text = atlas.text.entries.filter((entry) => path?.nodes.includes(entry.nodeKey));
  assert.equal(text.length, 4);
  assert.ok(text.every((entry) => entry.sourcePath === "assets/app-data/story/side/entries_104" && entry.texts["zh-Hans"]));
  const world = atlas.layout!.sections.at(-1)!.world;
  assert.equal(world.csbPath, "assets/app-data/story2/act2part2.csb");
  assert.deepEqual(world.paths.find((item) => item.pathId === 104)?.nodes.map((node) => node.nodeKey), path?.nodes);
  assert.ok(atlas.derivatives!.ui["entry_arknights.png"]);
  assert.ok(atlas.derivatives!.ui["entry_arknights2.png"]);
});

test("Arcaea Story Mode explorer keeps APK Act/Part, Path and Entry order", () => {
  const siteData = getSiteData();
  const structure = loadCategoryBrowseProjections().arcaea.storyStructure;
  const storyAtlas = loadCategoryBrowseProjections().arcaea.storyAtlas;
  assert.ok(structure);
  assert.ok(storyAtlas);
  assert.equal(storyAtlas.schemaVersion, 3);
  const story = siteData.galleries["arcaea/story-cg"] ?? [];
  const model = buildArcaeaStoryExplorerModel(story, structure, storyAtlas);
  const separator = String.fromCharCode(0x00b7);

  assert.equal(structure.source.packageVersion, "7.3.0c");
  assert.deepEqual(model.sections.map((section) => section.label), [
    "Act I " + separator + " Part I",
    "Act I " + separator + " Part II",
    "Act I " + separator + " Part III",
    "Act II " + separator + " Part I",
    "Act II " + separator + " Part II",
  ]);
  assert.deepEqual(model.sections.at(-1)?.paths.map((path) => path.pathId), [29, 30, 31, 32, 33, 104]);
  const divine = model.paths.find((path) => path.pathId === 33);
  assert.ok(divine);
  assert.deepEqual(divine.entries.map((entry) => entry.key), ["C-1", "C-2", "C-3", "C-4", "C-5", "C-6", "C-7", "C-8", "C-9", "C-10"]);
  assert.deepEqual(divine.entries.map((entry) => entry.resources.length), [10, 2, 20, 11, 1, 14, 3, 32, 3, 4]);
  assert.equal(divine.vnResources.length, 5);
  assert.equal(divine.entries.find((entry) => entry.key === "C-8")?.resources.some((resource) => resource.downloadFilename === "cat_8_1.jpg"), true);
  assert.equal(divine.unassignedCg?.displayTitle, "路径补充资料");
  assert.equal(divine.unassignedCg?.resources.length, 5);
  assert.equal(divine.entries.find((entry) => entry.key === "C-8")?.staffRoll, true);
  assert.equal(model.counts.total, story.length);
  assert.equal(model.counts.vnCg, story.filter(isArcaeaVnCgResource).length);
  assert.equal(model.counts.storyCg, story.length - model.counts.vnCg);
  assert.ok(model.counts.vnCg > 0 && model.counts.storyCg > 0);
  assert.equal(model.counts.unassigned, 5);
  assert.equal(model.counts.assigned + model.counts.unassigned, model.counts.total);
  const nestedVnCgIds = story.filter(isArcaeaVnCgResource).map((resource) => resource.resourceId).sort();
  const explorerVnCgIds = model.paths
    .flatMap((path) => [
      ...path.entries.flatMap((entry) => entry.resources),
      ...path.pathScenes.flatMap((scene) => scene.resources),
      ...(path.unassignedCg?.resources ?? []),
    ])
    .filter(isArcaeaVnCgResource)
    .map((resource) => resource.resourceId)
    .filter((resourceId, index, resourceIds) => resourceIds.indexOf(resourceId) === index)
    .sort();
  assert.deepEqual(explorerVnCgIds, nestedVnCgIds);
  assert.equal(story.some((resource) => resource.searchTerms?.some((term) => term.includes("story/vn/res/") && !term.match(/story\/vn\/res\/[^/]+\//u))), false);
  assert.deepEqual(storyAtlas.text.entries.find((entry) => entry.nodeKey === "C-10")?.storyCgPaths, ["assets/app-data/story/cg/C-10-1.jpg", "assets/app-data/story/cg/C-10-2.jpg", "assets/app-data/story/cg/C-10-3.jpg", "assets/app-data/story/cg/C-10-4.jpg"]);
  assert.deepEqual(storyAtlas.text.entries.find((entry) => entry.nodeKey === "C-10")?.characterIds, [98]);
  assert.equal(model.paths.flatMap((path) => path.entries).every((entry) => entry.key === "C-10" || Boolean(entry.text?.texts["zh-Hans"])), true);
  assert.equal(model.paths.flatMap((path) => path.entries).find((entry) => entry.key === "C-7")?.resources.length, 3);
  const finalVerdict = model.paths.find((path) => path.pathId === 19);
  assert.deepEqual(finalVerdict?.entries.find((entry) => entry.key === "E-1")?.sceneIds, ["vn:epilogue_last"]);
});

test("Arcaea Story Mode explorer excludes unreviewed story-texture images", () => {
  const siteData = getSiteData();
  const structure = loadCategoryBrowseProjections().arcaea.storyStructure;
  assert.ok(structure);
  const story = siteData.galleries["arcaea/story-cg"] ?? [];
  const vnCg = story.find(isArcaeaVnCgResource);
  assert.ok(vnCg);
  const texture = {
    ...vnCg,
    resourceId: "01a00093-dc47-7763-9d18-4874af644b8a",
    resourceType: "story-texture",
    metadata: { ...vnCg.metadata, storyVisualKind: "background" },
  } satisfies PublicResource;
  assert.equal(isArcaeaStoryCgResource(texture), false);
  const model = buildArcaeaStoryExplorerModel([...story, texture], structure);
  assert.equal(model.counts.total, story.length);
  assert.equal(model.unassignedResources.some((resource) => resource.resourceId === texture.resourceId), false);
});

test("Arcaea Story Mode maps APK Entry icons into an isolated UI projection", () => {
  const siteData = getSiteData();
  const structure = loadCategoryBrowseProjections().arcaea.storyStructure;
  assert.ok(structure);
  const storyUi = siteData.storyUi.arcaea;
  assert.ok(storyUi["act-bg.jpg"]);
  assert.ok(storyUi["act-title-backing.png"]);
  assert.ok(storyUi["story_pack_divider_horizontal.png"]);
  assert.ok(storyUi["button_back.png"]);
  assert.ok(storyUi["character_bg_panel_single_vert.png"]);
  assert.ok(storyUi["character_bg_panel_double_vert.png"]);
  assert.ok(storyUi["entry_konzetsu_2.png"]);
  assert.ok(storyUi["cell-vs7.png"]);
  assert.equal(structure.nodeIcons["C-2"], "entry_konzetsu_2");
  assert.equal(structure.nodeIcons["C-10"], "entry_konzetsu_10");
  assert.equal(structure.nodeIcons["VS-7"], "cell-vs7");
  assert.equal(structure.nodeIcons["18-7"], "entry_nihil");
  assert.equal(structure.nodeIcons["19-8"], "entry_rotaeno_boss");
  const allStoryNodes = structure.paths.flatMap((path) => path.nodes);
  assert.equal(allStoryNodes.every((nodeKey) => Boolean(structure.nodeIcons[nodeKey])), true);
  const model = buildArcaeaStoryExplorerModel(siteData.galleries["arcaea/story-cg"] ?? [], structure);
  assert.equal(model.paths.find((path) => path.pathId === 33)?.entries.find((entry) => entry.key === "C-2")?.iconKey, "entry_konzetsu_2");
  assert.equal(model.paths.find((path) => path.pathId === 33)?.entries.find((entry) => entry.key === "C-10")?.iconKey, "entry_konzetsu_10");
});

test("Arcaea Story Mode keeps APK source filenames separate from displayed Entry keys", () => {
  const siteData = getSiteData();
  const { resources: annotations, storyStructure: structure } = loadCategoryBrowseProjections().arcaea;
  assert.ok(structure);
  const story = siteData.galleries["arcaea/story-cg"] ?? [];
  const rotaenoOne = story.find((resource) => resource.metadata.storyNode === "19-1");
  const rotaenoTwo = story.find((resource) => resource.metadata.storyNode === "19-2");
  assert.equal(rotaenoOne?.metadata.storyPathTitle, "Rotaeno");
  assert.equal(rotaenoTwo?.metadata.storyPathTitle, "Rotaeno");
  for (const [resource, sourceFilename] of [[rotaenoOne, "18-1.jpg"], [rotaenoTwo, "18-2.jpg"]] as const) {
    assert.ok(resource);
    const annotation = annotations.find((item) => item.resourceId === resource.resourceId);
    assert.ok(annotation?.searchTerms.some((term) => term.endsWith(`story/cg/${sourceFilename}`)));
    assert.ok(!resource.searchTerms?.some((term) => term.endsWith(sourceFilename)));
  }
  assert.equal(story.some((resource) => resource.metadata.storyNode === "18-1" && resource.metadata.storyPathTitle === "Absolute Nihil"), false);
  assert.deepEqual(structure.paths.find((path) => path.pathId === 28)?.characters, [11, 12]);
  assert.deepEqual(structure.paths.find((path) => path.pathId === 1)?.characters, [0, 1]);
  assert.equal(structure.nodeLinks.some((link) => link.from === "1-9" && link.to === "V-0" && link.kind === "merge"), true);
  assert.equal(structure.nodeLinks.some((link) => link.from === "2-9" && link.to === "V-0" && link.kind === "merge"), true);
  const model = buildArcaeaStoryExplorerModel(story, structure);
  const eternalCore = model.paths.find((path) => path.pathId === 1);
  const viciousLabyrinth = model.paths.find((path) => path.pathId === 2);
  assert.deepEqual(eternalCore?.rootEntries, ["1-1", "2-1"]);
  assert.equal(viciousLabyrinth?.connections.some((link) => link.from === "2-5" && link.to === "2-D" && link.kind === "branch"), true);
  assert.equal(viciousLabyrinth?.connections.some((link) => link.from === "2-5" && link.to === "2-7" && link.kind === "branch"), true);
  assert.equal(viciousLabyrinth?.externalConnections.some((link) => link.from === "1-9" && link.to === "V-0" && link.kind === "merge"), true);
  assert.equal(viciousLabyrinth?.connections.filter((link) => link.kind === "branch").every((link) => link.provenance === "audited"), true);
  assert.equal(model.paths.some((path) => path.connections.some((link) => link.provenance === "sequential-fallback")), true);
  const finalVerdict = model.paths.find((path) => path.pathId === 19);
  assert.equal(finalVerdict?.connections.some((link) => link.from === "F-7" && link.to === "E-1" && link.kind === "branch"), true);
  assert.equal(finalVerdict?.connections.some((link) => link.from === "F-7" && link.to === "E-2" && link.kind === "branch"), true);
  assert.equal(finalVerdict?.connections.some((link) => link.from === "E-1" && link.to === "E-2"), false);
});

test("Arcaea authored CSB layout covers overviews, worlds, portal and opaque node keys", () => {
  const siteData = getSiteData();
  const browse = loadCategoryBrowseProjections().arcaea;
  assert.ok(browse.storyStructure);
  assert.ok(browse.storyAtlas);
  assert.equal(browse.storyAtlas.schemaVersion, 3);
  assert.equal(browse.storyAtlas.layout?.schemaVersion, 3);
  const authored = browse.storyAtlas.layout;
  assert.ok(authored);
  assert.equal(authored.sections.length, 5);
  assert.equal(authored.extractionVersion, "arcaea-story-csb-v3");
  assert.equal(authored.sections.every((section) => section.overview.csbPath.includes("overview_")), true);
  assert.equal(authored.sections.every((section) => section.world.csbPath.includes("act")), true);
  assert.equal(authored.subworlds.some((subworld) => subworld.subworldId === "final-verdict" && subworld.csbPath.endsWith("/f.csb")), true);
  assert.equal(authored.subworlds.find((subworld) => subworld.subworldId === "final-verdict")?.continuation?.csbPath.endsWith("/epilogue.csb"), true);
  const divineWorld = authored.sections.at(-1)!.world;
  const c10LayoutNode = divineWorld.paths.find((path) => path.pathId === 33)?.nodes.find((node) => node.nodeKey === "C-10");
  assert.equal(divineWorld.csbPath, "assets/app-data/story2/act2part2.csb");
  assert.ok(c10LayoutNode);
  assert.deepEqual({ x: c10LayoutNode.x, y: c10LayoutNode.y }, { x: 8760, y: 442.80369567871094 });
  assert.equal(divineWorld.lines.filter((line) => line.pathId === 33).length, 12);

  const model = buildArcaeaStoryExplorerModel(siteData.galleries["arcaea/story-cg"] ?? [], browse.storyStructure, browse.storyAtlas);
  const firstLayout = buildArcaeaStoryAtlasLayout(model.sections[0]!, browse.storyAtlas);
  const vicious = firstLayout.paths.find((path) => path.path.pathId === 2);
  const luminous = firstLayout.paths.find((path) => path.path.pathId === 3);
  assert.ok(vicious);
  assert.ok(luminous);
  assert.equal(vicious.nodes["2-D"] !== undefined, true);
  assert.equal(vicious.nodes["V-0"] !== undefined, true);
  assert.equal(luminous.nodes["1-ZR"] !== undefined, true);
  const prologue = firstLayout.paths.find((path) => path.path.pathId === 0);
  const entryOneFour = luminous.nodeTransforms["1-4"];
  const firstAvatar = prologue?.avatars[0];
  assert.ok(prologue);
  assert.ok(entryOneFour);
  assert.ok(firstAvatar);
  assert.equal(entryOneFour.labelMode, "overlay");
  assert.equal(entryOneFour.label?.text, "1-4");
  assert.equal(entryOneFour.label?.fontSize, 50);
  assert.equal(entryOneFour.label?.fontResourcePath, "assets/Fonts/GeosansLight.ttf");
  assert.equal(entryOneFour.label?.horizontalAlignment, "center");
  assert.equal(entryOneFour.label?.verticalAlignment, "center");
  assert.notEqual(entryOneFour.label?.x, luminous.nodes["1-4"]?.x);
  assert.equal(firstAvatar.width, 1);
  assert.equal(firstAvatar.height, 1);
  assert.equal(firstAvatar.anchorX, 0.5);
  assert.equal(firstAvatar.anchorY, 0.5);
  assert.equal(firstAvatar.scaleX, 160);
  assert.equal(firstAvatar.scaleY, 160);
  assert.ok((prologue.avatarBounds[0]?.width ?? 0) >= 160);
  assert.equal(luminous.titleLabel?.fontResourcePath, "assets/Fonts/GeosansLight.ttf");
  assert.equal(firstLayout.lines.some((line) => line.provenance === "authored-csb" && line.pathIds.includes(2)), true);
  assert.equal(firstLayout.lines.some((line) => line.provenance === "authored-csb" && line.pathIds.includes(3)), true);
  assert.equal(firstLayout.lines.every((line) => Number.isFinite(line.x1) && Number.isFinite(line.y1) && Number.isFinite(line.x2) && Number.isFinite(line.y2)), true);
  assert.equal(firstLayout.lines.every((line) => line.x1 >= 0 && line.x2 >= 0 && line.y1 >= 0 && line.y2 >= 0), true);
  assert.equal(firstLayout.lines.every((line) => line.x1 <= firstLayout.width && line.x2 <= firstLayout.width && line.y1 <= firstLayout.height && line.y2 <= firstLayout.height), true);
  assert.equal(new Set(firstLayout.lines.map((line) => line.provenance)).has("authored-csb"), true);
  const eternalCore = firstLayout.paths.find((path) => path.path.pathId === 1);
  const luminousBranch = firstLayout.lines.find((line) => line.lineId === "path-3-0-line");
  const viciousBranch = firstLayout.lines.find((line) => line.lineId === "path-2-3-line");
  assert.ok(eternalCore);
  assert.ok(luminousBranch);
  assert.ok(viciousBranch);
  const coreFirst = eternalCore.nodes["1-1"];
  const coreSecond = eternalCore.nodes["1-2"];
  const coreThird = eternalCore.nodes["1-3"];
  const coreLineOne = firstLayout.lines.find((line) => line.lineId === "path-1-3-line");
  const coreLineTwo = firstLayout.lines.find((line) => line.lineId === "path-1-4-line");
  assert.ok(coreFirst && coreSecond && coreThird && coreLineOne && coreLineTwo);
  assert.ok(Math.hypot(coreLineOne.x1 - coreFirst.x, coreLineOne.y1 - coreFirst.y) < 100);
  assert.ok(Math.hypot(coreLineOne.x2 - coreSecond.x, coreLineOne.y2 - coreSecond.y) < 100);
  assert.ok(Math.hypot(coreLineTwo.x1 - coreSecond.x, coreLineTwo.y1 - coreSecond.y) < 100);
  assert.ok(Math.hypot(coreLineTwo.x2 - coreThird.x, coreLineTwo.y2 - coreThird.y) < 100);
  const luminousFive = luminous.nodes["1-5"];
  const luminousZr = luminous.nodes["1-ZR"];
  const viciousFive = vicious.nodes["2-5"];
  const viciousD = vicious.nodes["2-D"];
  assert.ok(luminousFive && luminousZr && viciousFive && viciousD);
  assert.ok(Math.hypot(luminousBranch.x1 - luminousFive.x, luminousBranch.y1 - luminousFive.y) < 100);
  assert.ok(Math.hypot(luminousBranch.x2 - luminousZr.x, luminousBranch.y2 - luminousZr.y) < 100);
  assert.ok(Math.hypot(viciousBranch.x1 - viciousFive.x, viciousBranch.y1 - viciousFive.y) < 100);
  assert.ok(Math.hypot(viciousBranch.x2 - viciousD.x, viciousBranch.y2 - viciousD.y) < 100);
  assert.equal(firstLayout.paths.some((path) => path.path.pathId === 19), false);

  const finale = authored.subworlds.find((subworld) => subworld.subworldId === "final-verdict");
  assert.ok(finale);
  assert.deepEqual(finale.nodes.map((node) => node.nodeKey), ["F-1", "F-2", "F-3", "F-4", "F-5", "F-6", "F-7"]);
  assert.equal(finale.nodes.every((node) => node.width !== node.height), true);
  assert.equal(finale.nodes.every((node) => node.sourceName.startsWith("button_102-")), true);
  assert.ok(finale.continuation?.nodes.some((node) => node.nodeId === "epilogue_a"));
  assert.ok(finale.continuation?.nodes.some((node) => node.nodeId === "epilogue_b"));
  assert.ok(finale.composite);
  assert.equal(finale.nodes.every((node) => node.labelMode === "baked" && node.label === undefined), true);
  assert.equal(finale.composite?.epilogueTransform.scale, 0.72);
  assert.deepEqual(finale.composite?.forkLines.map((line) => [line.from, line.to, line.kind]), [
    ["F-7", "E-2", "branch"],
    ["F-7", "E-1", "branch"],
  ]);
  assert.equal(finale.composite?.forkLines.some((line) => line.from === "E-1" && line.to === "E-2"), false);
  assert.ok(finale.bounds.height > (finale.continuation?.bounds.height ?? 0));
  const finalVerdictPath = model.paths.find((path) => path.pathId === 19);
  assert.equal(finalVerdictPath?.unassignedCg, undefined);
  const composite = buildArcaeaStorySubworldLayout(finale, finalVerdictPath?.unassignedCg);
  assert.equal(composite.unassignedCg, undefined);
  assert.equal(composite.lines.filter((line) => line.provenance === "composite-generated").length, 2);
  assert.equal(composite.continuation?.nodes.epilogue_a !== undefined, true);
  assert.equal(composite.continuation?.nodes.epilogue_b !== undefined, true);
  assert.equal(composite.lines.some((line) => line.from === "F-7" && line.to === "E-1"), true);
  assert.equal(composite.lines.some((line) => line.from === "F-7" && line.to === "E-2"), true);
  assert.equal(composite.lines.some((line) => line.from === "E-1" && line.to === "E-2"), false);
  assert.ok((composite.continuation?.nodes.epilogue_b?.y ?? 0) < (composite.continuation?.nodes.epilogue_a?.y ?? 0));
  assert.ok((composite.continuation?.nodes.epilogue_a?.y ?? 0) < (composite.nodes["F-7"]?.y ?? Number.MAX_SAFE_INTEGER));
  assert.equal(composite.continuation?.nodeTransforms.epilogue_a?.labelMode, "overlay");
  assert.equal(composite.continuation?.nodeTransforms.epilogue_a?.label?.text, "One Last Dream");
  assert.equal(composite.continuation?.nodeTransforms.epilogue_a?.label?.fontResourcePath, "assets/Fonts/L2-Semibold.ttf");
});

test("Arcaea Story projection preserves raw text provenance and deterministic fallback", () => {
  const siteData = getSiteData();
  const browse = loadCategoryBrowseProjections().arcaea;
  assert.ok(browse.storyStructure);
  assert.ok(browse.storyAtlas);
  const first = browse.storyAtlas.text.entries.find((entry) => entry.nodeKey === "1-ZR");
  assert.equal(first?.sourcePath, "assets/app-data/story/main/entries_1");
  assert.equal(first?.texts["zh-Hans"]?.sourcePath, "assets/app-data/story/main/vn");
  assert.equal(first?.texts["zh-Hans"]?.parserVersion, "arcaea-story-parser/1");
  assert.deepEqual(first?.texts["zh-Hans"]?.blocks.map((block) => block.kind), ["paragraph", "paragraph"]);
  const c7 = browse.storyAtlas.text.entries.find((entry) => entry.nodeKey === "C-7");
  assert.equal(c7?.storyCgPaths.length, 3);
  assert.equal(c7?.texts["zh-Hans"]?.blocks.filter((block) => block.event === "cg").length, 2);
  assert.deepEqual(new Set(browse.storyAtlas.relationEvidence.map((item) => item.finalRelation)), new Set(["node", "path-scene"]));
  assert.equal(browse.storyAtlas.relationEvidence.filter((item) => item.finalNodeKey === "C-10" && item.finalPathId === 33).length, 4);
  const finaleText = browse.storyAtlas.text.entries.find((entry) => entry.nodeKey === "E-2");
  assert.deepEqual(finaleText?.texts["zh-Hans"]?.blocks.filter((block) => block.kind === "display-event").map((block) => block.assetPath), [
    "assets/app-data/story/cg/E-1_epilogue.jpg",
    "assets/app-data/story/cg/E-2_epilogue.jpg",
    "assets/app-data/story/cg/F-7-1.jpg",
    "assets/app-data/story/cg/E-4_epilogue.jpg",
  ]);
  assert.equal(browse.storyAtlas.scenes.find((scene) => scene.sceneId === "vn:epilogue_last")?.resourceIds.length, 35);
  assert.equal(browse.storyAtlas.relationEvidence.every((item) => item.evidence.length > 0), true);
  const derivatives = browse.storyAtlas.derivatives;
  assert.ok(derivatives);
  assert.ok(Object.keys(derivatives.ui).length >= 114);
  assert.ok(Object.keys(derivatives.avatars).length >= 22);
  const storyIds = (getSiteData().galleries["arcaea/story-cg"] ?? []).map((resource) => resource.resourceId);
  assert.deepEqual(new Set(Object.keys(derivatives.resources)), new Set(storyIds));
  assert.ok(derivatives.ui["finale-7.png"]);
  const derivativeAssets = Object.values(derivatives.resources).flatMap((group) => [group.thumb, group.preview]);
  assert.equal(derivativeAssets.every((asset) => asset.url.startsWith("/generated/arcaea/story/")), true);
  assert.equal(derivativeAssets.every((asset) => asset.mime === "image/webp" && asset.sizeBytes > 0), true);
  assert.equal(derivativeAssets.filter((asset) => asset.url.includes("/cg/thumb/")).every((asset) => asset.sizeBytes <= 150000), true);
  assert.equal(derivativeAssets.filter((asset) => asset.url.includes("/cg/preview/")).every((asset) => asset.sizeBytes <= 300000), true);
  const searchable = browse.storyAtlas.searchIndex.find((entry) => entry.nodeKey === "1-ZR");
  assert.ok(searchable);
  assert.equal(searchable.terms.includes("1-ZR"), true);
  assert.equal(searchable.terms.includes("hikari"), true);
  assert.equal(browse.storyAtlas.searchIndex.some((entry) => entry.terms.includes("Luminous Sky")), true);
  const model = buildArcaeaStoryExplorerModel(siteData.galleries["arcaea/story-cg"] ?? [], browse.storyStructure, browse.storyAtlas);
  const fallback = buildArcaeaStoryAtlasLayout(model.sections[0]!);
  assert.equal(fallback.layoutSource, "fallback-generated");
  assert.equal(fallback.lines.some((line) => line.provenance === "sequential-fallback"), true);
});

test("camera zoom preserves a point even at bounds; padding limits panning", () => {
  const camera = { x: 10, y: 20, scale: 1 };
  assert.deepEqual(zoomAt(camera, 3, 110, 70), { x: -70, y: -20, scale: 1.8 });
  assert.deepEqual(zoomAt(camera, 0, 110, 70, 0.1), { x: 100, y: 65, scale: 0.1 });
  assert.equal(clampAxis(-40, 400, 200, 32), 100);
  assert.equal(clampAxis(-700, 400, 800, 32), -432);
  assert.equal(clampAxis(700, 400, 800, 32), 32);
});

test("reading order follows page numbers and inline art splits text without swallowing it", () => {
  const resource = { resourceId: "cover", title: "cover", route: "/", assetPaths: ["cover"] };
  const segments = buildStorySegments({ blocks: [
    { page: 2, kind: "paragraph", text: "after" },
    { page: 1, kind: "paragraph", text: "before" },
    { page: 1, kind: "display-event", assetPath: "cover" },
  ] }, (path) => path === "cover" ? resource : undefined);
  assert.deepEqual(segments.map((part) => part.kind === "visual" ? part.resource?.resourceId : part.text), ["before", "cover", "after"]);
});

test("story publication preserves covers and multilingual search, not authoring records", () => {
  const atlas = loadCategoryBrowseProjections().arcaea.storyAtlas;
  assert.ok(atlas);
  const search = projectStorySearch(atlas);
  assert.equal(search.text.entries.length, 0);
  assert.deepEqual(search.scenes, []);
  assert.doesNotMatch(JSON.stringify(search), /"(relationEvidence|sourcePath|rawEntryKey|parserVersion)":/u);
  const entries: CompactEntry[] = [];
  let covers = 0;
  for (const entry of atlas.text.entries) {
    const detail = storyDetail(atlas, entry);
    assert.doesNotMatch(JSON.stringify(detail), /"(relationEvidence|sourcePath|rawEntryKey|parserVersion)":/u);
    const display = search.searchIndex.find((item) => item.nodeKey === entry.nodeKey);
    assert.ok(display);
    for (const [locale, text] of Object.entries(entry.texts)) {
      assert.deepEqual(detail.entry.texts[locale]?.blocks, text.blocks);
      const first = text.blocks.find((block) => block.text)?.text;
      if (first) assert.ok(display.terms.some((term) => term.includes(first)));
    }
    if (detail.openingPath) {
      covers++;
      assert.equal(detail.openingPath, entry.storyCgPaths[0]);
    }
    entries.push({ id: entry.nodeKey, key: entry.nodeKey, pathId: entry.pathId, pathTitle: "", sectionLabel: "",
      sectionAct: 1, visualLabel: "", characterIds: [], characterLabels: [], relatedSongs: [], staffRoll: false, sceneIds: [], resourceIds: [] });
  }
  assert.ok(covers > 0);
  const payload = { entries, scenes: [], resources: {}, subworlds: [] };
  const fromCache = createStorySearch(atlas, payload);
  const fromSearch = createStorySearch(search, payload);
  for (const query of ["Ｃ-８", "光", "Tairitsu", "対立", "히카리"]) {
    assert.ok(fromSearch(query).matches.length > 0, query);
    assert.deepEqual(fromCache(query), fromSearch(query));
  }
});
