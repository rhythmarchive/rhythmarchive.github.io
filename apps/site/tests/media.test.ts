import assert from "node:assert/strict";
import test from "node:test";
import { Catalog } from "../../../packages/domain/src/schema.js";
import { validateCatalog } from "../../../packages/domain/src/validation.js";
import { projectCatalog } from "../src/lib/catalog-projection.js";
import { galleryCard } from "../src/lib/gallery-projection.js";
import { buildMediaItems } from "../src/lib/media.js";

function fixture() {
  const resourceId = "00000000-0000-7000-8000-000000000001";
  const variantId = "00000000-0000-7000-8000-000000000002";
  const now = "2026-10-03T00:00:00Z";
  const provenance = (hash: string, extension: string) => [{ sourceType: "phigros_apk", sourceRelativePath: `input/phigros/test.${extension}`, sourceFilename: `test.${extension}`, sourceSha256: hash, evidence: [{ kind: "sha256", detail: "Fixture", confidence: "high" }] }];
  const movieHash = "a".repeat(64), posterHash = "b".repeat(64);
  return Catalog.parse({
    catalogSchemaVersion: "1.0", catalogId: resourceId, generatedAt: now, releaseManifestIds: [],
    resources: [{ id: resourceId, game: "phigros", resourceType: "video", title: "演出", metadata: { mediaKind: "unlock" }, provenance: provenance(movieHash, "mp4"), lifecycle: { status: "published", createdAt: now, updatedAt: now, publishedAt: now } }],
    variants: [{ id: variantId, resourceId, variantKey: "intro", label: "前奏", sortOrder: 0, preferred: true, kind: "event", semanticStatus: "confirmed" }],
    objects: [
      { id: `sha256:${movieHash}`, sha256: movieHash, objectKey: `objects/${movieHash}/mp4`, mime: "video/mp4", extension: "mp4", sizeBytes: 1000, width: 1920, height: 1080, media: { durationSeconds: 40, fps: 30, hasAudio: true, videoCodec: "h264", audioCodec: "aac" }, alpha: "none", createdAt: now, provenance: provenance(movieHash, "mp4") },
      { id: `sha256:${posterHash}`, sha256: posterHash, objectKey: `objects/${posterHash}/webp`, mime: "image/webp", extension: "webp", sizeBytes: 100, width: 640, height: 360, alpha: "none", createdAt: now, provenance: provenance(posterHash, "webp") },
    ],
    renditions: [
      { id: "00000000-0000-7000-8000-000000000003", variantId, renditionType: "original", origin: "source", publishable: true, objectId: `sha256:${movieHash}`, downloadFilename: "演出.mp4", generatedBy: "extractor", createdAt: now },
      { id: "00000000-0000-7000-8000-000000000004", variantId, renditionType: "thumbnail-640", origin: "derived", publishable: false, objectId: `sha256:${posterHash}`, downloadFilename: "演出.webp", generatedBy: "thumbnailer", createdAt: now },
    ],
  });
}

test("video projection preserves original media facts and uses a static image on cards", () => {
  const catalog = fixture();
  assert.equal(validateCatalog(catalog).success, true);
  const resource = projectCatalog(catalog, "https://assets.example").resources[0]!;
  assert.equal(resource.category, "video");
  assert.equal(resource.variants[0]!.label, "前奏");
  assert.equal(resource.original!.media!.durationSeconds, 40);
  const card = galleryCard(resource);
  assert.equal(card.preview.medium!.mime, "image/webp");
  assert.ok(!JSON.stringify(card).includes("/mp4"));
  const item = buildMediaItems([resource])[0]!;
  assert.equal(item.clips[0]!.duration, 40);
  assert.equal(item.clips[0]!.original.url, resource.original!.url);
});

test("publishing an MP4 without playback metadata is rejected", () => {
  const catalog = fixture();
  delete catalog.objects[0]!.media;
  assert.equal(validateCatalog(catalog).success, false);
});

test("Catalog reference diagnostics preserve order and the first source for a duplicate ID", () => {
  const catalog = fixture();
  const [resource] = catalog.resources;
  const [variant] = catalog.variants;
  const [original, thumbnail] = catalog.renditions;
  const [movie] = catalog.objects;
  const otherVariant = "00000000-0000-7000-8000-000000000005";
  const unknownId = "00000000-0000-7000-8000-000000000006";
  const unknownObject = `sha256:${"c".repeat(64)}`;

  resource!.relations = [{ type: "related-resource", targetResourceId: resource!.id }];
  thumbnail!.sourceRenditionId = original!.id;
  assert.equal(validateCatalog(catalog).success, true);

  resource!.relations.push({ type: "related-resource", targetResourceId: unknownId });
  resource!.metadata.sourcePath = "folder/.runtime/private";
  catalog.resources.push({ ...resource!, relations: [], metadata: {} });
  catalog.variants.push({ ...variant! }, { ...variant!, id: otherVariant });
  catalog.objects.push({ ...movie! });
  catalog.renditions.push({ ...original!, variantId: otherVariant });
  catalog.renditions.push({ ...thumbnail!, id: unknownId, variantId: unknownId, objectId: unknownObject, sourceRenditionId: unknownId.replace(/6$/u, "7") });

  const result = validateCatalog(catalog);
  assert.equal(result.success, false);
  assert.deepEqual(result.issues, [
    { path: `resources.${resource!.id}.relations`, message: `unknown relation target ${unknownId}` },
    { path: "resources", message: `duplicate Resource id ${resource!.id}` },
    { path: "variants", message: `duplicate Variant id ${variant!.id}` },
    { path: "renditions", message: `duplicate Rendition id ${original!.id}` },
    { path: `renditions.${unknownId}.variantId`, message: "must reference an existing Variant" },
    { path: `renditions.${unknownId}.objectId`, message: "must reference an existing Object" },
    { path: "objects", message: `duplicate Object id ${movie!.id}` },
    { path: `renditions.${unknownId}.objectId`, message: "must reference an Object declared in the catalog" },
    { path: `renditions.${unknownId}.sourceRenditionId`, message: "must reference an existing Rendition" },
    { path: "$.resources.0.metadata.sourcePath", message: "published data must not contain a local absolute/drive-relative path or .runtime path" },
  ]);
});

test("exact client chart credits do not exempt filesystem paths or other metadata", () => {
  const catalog = fixture();
  for (const noter of ["/ERROR/ 絶滅", "//TAP to StaRt//", "R:kko (IMD)"]) {
    catalog.resources[0]!.metadata.charts = [{ noter }];
    assert.equal(validateCatalog(catalog).success, true);
  }
  for (const noter of ["C:\\Users\\operator\\private.txt", "C:private.txt", "/tmp/private.txt", "folder/.runtime/secret"]) {
    catalog.resources[0]!.metadata.charts = [{ noter }];
    assert.equal(validateCatalog(catalog).success, false);
  }
  catalog.resources[0]!.metadata.charts = [];
  catalog.resources[0]!.metadata.sourcePath = "/ERROR/ 絶滅";
  assert.equal(validateCatalog(catalog).success, false);
});

test("a video cannot use its movie bytes as a poster", () => {
  const catalog = fixture();
  catalog.renditions[1]!.objectId = catalog.objects[0]!.id;
  const resource = projectCatalog(catalog, "https://assets.example").resources[0]!;
  assert.equal(resource.preview.medium, null);
  assert.throws(() => buildMediaItems([resource]), /static poster/);
});
