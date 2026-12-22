import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readCatalogGit } from '../../../packages/domain/src/catalog-storage.mjs';
import { loadFormalCatalog, getSiteData, findWorkspaceRoot } from '../src/lib/site-data.js';
import { loadRawUpdateHistory } from '../src/lib/update-history.js';
import { validateBrowseFiles } from '../../../tools/validate-browse-projection.js';
import { generateStatsResourceRegistry } from './generate-stats-resource-registry.js';
import { checkGameOnboarding } from './game-onboarding.js';
import { chartDataVersionIssues } from '../src/lib/catalog-projection.js';
import { AssetObject, Resource } from '../../../packages/domain/src/schema.js';
import { isUuidV7 } from '../../../packages/domain/src/identifiers.js';

const root = findWorkspaceRoot();
const catalogDir = path.join(root, 'catalog');
const shardDirectories = ['games', 'objects'].map(name => path.join(catalogDir, name));
const storageFiles = [path.join(catalogDir, 'index.json'), ...shardDirectories.flatMap(dir =>
  (fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter(name => name.endsWith('.json')).map(name => path.join(dir, name))
)];
for (const file of storageFiles) {
  const mib = fs.statSync(file).size / (1024 * 1024);
  if (mib > 45) throw new Error(`Catalog file ${path.relative(root, file)} is ${mib.toFixed(2)} MiB, above the 45 MiB limit.`);
  if (mib >= 30) console.warn(`Catalog file ${path.relative(root, file)} is ${mib.toFixed(2)} MiB. Review shard capacity before it reaches 45 MiB.`);
}
const catalog = loadFormalCatalog(); // Schema, unique identities and Object/Variant/Rendition references.
const data = getSiteData();
await validateBrowseFiles();
const history = loadRawUpdateHistory(findWorkspaceRoot());
const chartVersions: Record<string, string> = {};
for (const batch of [...history.baselines, ...history.records].sort((a, b) => Date.parse(a.publishedAt) - Date.parse(b.publishedAt))) {
  if (batch.contentVersion) chartVersions[batch.game] = batch.contentVersion;
}
const browseManifest = JSON.parse(fs.readFileSync(path.join(findWorkspaceRoot(), 'catalog/browse/manifest.json'), 'utf8'));
for (const [game, source] of Object.entries(browseManifest.games) as Array<[string, { sourceVersion: string }]>) chartVersions[game] = source.sourceVersion;
assert.deepEqual(chartDataVersionIssues(catalog.resources, chartVersions), [], 'Review existing constants on every game version change; see docs/chart-metadata.md');
const publicIds = new Set(data.resources.map(r => r.resourceId));
assert.equal(publicIds.size, data.resources.length);
assert.equal(new Set(data.resources.map(r => r.route)).size, data.resources.length);
const batches = [...history.baselines, ...history.records];
assert.equal(new Set(batches.map(b => b.id)).size, batches.length);
const resources = new Map(catalog.resources.map(r => [r.id, r]));
for (const record of history.records) {
  assert.equal(record.kind, 'update');
  assert.equal(new Set(record.items.map(i => i.resourceId)).size, record.items.length);
  assert.ok(record.items.every(i => resources.get(i.resourceId)?.game === record.game), `Dangling or mismatched timeline reference: ${record.id}`);
}
for (let i = 1; i < data.updates.length; i++) assert.ok(Date.parse(data.updates[i - 1]!.publishedAt) >= Date.parse(data.updates[i]!.publishedAt));
for (const update of data.updates) assert.ok(update.items.every(i => publicIds.has(i.resourceId) && i.game === update.game));
const compareBase = process.env.RHYTHM_COMPARE_BASE ?? 'HEAD';
const oldResources = new Map<string, string>();
const oldObjects = new Set<string>();
try {
  const previous = readCatalogGit(root, compareBase).document as typeof catalog;
  if (!Array.isArray(previous?.resources) || !Array.isArray(previous?.objects)) {
    throw new Error('Expected resources and objects arrays in the historical Catalog.');
  }
  for (const [index, resource] of previous.resources.entries()) {
    if (!isUuidV7(resource?.id) || oldResources.has(resource.id)) {
      throw new Error(`resources[${index}] has a missing, invalid or duplicate Resource ID.`);
    }
    // Compare current defaults when the historical record fits the current schema.
    const parsed = Resource.safeParse(resource);
    oldResources.set(resource.id, JSON.stringify(parsed.success ? parsed.data : resource));
  }
  for (const [index, object] of previous.objects.entries()) {
    if (!AssetObject.shape.id.safeParse(object?.id).success || oldObjects.has(object.id)) {
      throw new Error(`objects[${index}] has a missing, invalid or duplicate Object ID.`);
    }
    oldObjects.add(object.id);
  }
} catch (cause) {
  throw new Error(`Cannot read historical Catalog at ${compareBase}:catalog/index.json`, { cause });
}
const changed = catalog.resources.filter(r => oldResources.get(r.id) !== JSON.stringify(r)).length;
const removed = [...oldResources.keys()].filter(id => !resources.has(id)).length;
const objects = catalog.objects.filter(o => !oldObjects.has(o.id)).length;
const update = process.argv.includes('--update-registry');
await generateStatsResourceRegistry(!update, publicIds);
await checkGameOnboarding(update);
console.log(`FAST CONTENT PASS: ${changed} changed resources / ${removed ? `${removed} REMOVED resources / ` : ''}${objects} new objects / Catalog, Browse projection, Updates and target routes valid`);
