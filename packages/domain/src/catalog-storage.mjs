import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const families = ["resources", "variants", "renditions", "objects"];
const prefixes = [..."0123456789abcdef"];
const gameId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const digest = /^[a-f0-9]{64}$/u;

export const catalogJson = value => `${JSON.stringify(value, null, 2)}\n`;
const sha256 = text => createHash("sha256").update(text).digest("hex");

function entriesByPath(games) {
  return [...games.map(game => `games/${game}.json`), ...prefixes.map(prefix => `objects/${prefix}.json`)];
}

function shardOwners(shard, game) {
  const resources = new Set();
  const variants = new Set();
  for (const resource of shard.resources) {
    if (resource.game !== game) throw new Error(`Wrong Resource game in ${game} shard`);
    resources.add(resource.id);
  }
  for (const variant of shard.variants) {
    if (!resources.has(variant.resourceId)) throw new Error(`Missing Resource in ${game} shard`);
    variants.add(variant.id);
  }
  for (const rendition of shard.renditions) {
    if (!variants.has(rendition.variantId)) throw new Error(`Missing Variant in ${game} shard`);
  }
}

// Each run consumes the next N records from a shard. This preserves even
// interleaved historical order, without copying record IDs into the index.
function restoreOrder(sequence, buckets) {
  if (typeof sequence !== "string") throw new Error("Missing Catalog order sequence");
  const positions = new Map();
  const result = [];
  for (const run of sequence ? sequence.split(",") : []) {
    const [key, length, extra] = run.split(":");
    const bucket = buckets.get(key);
    const start = positions.get(key) ?? 0;
    const count = Number(length);
    if (!bucket || extra !== undefined || !/^[1-9]\d*$/u.test(length ?? "") || start + count > bucket.length) {
      throw new Error(`Invalid Catalog order run: ${run}`);
    }
    for (let i = start; i < start + count; i++) result.push(bucket[i]);
    positions.set(key, start + count);
  }
  for (const [key, bucket] of buckets) {
    if ((positions.get(key) ?? 0) !== bucket.length) throw new Error(`Catalog order omits records in ${key}`);
  }
  return result;
}

export function readCatalogStorage(readFile, indexFile = "index.json") {
  const indexText = readFile(indexFile);
  const document = JSON.parse(indexText);
  const sha256OfIndex = sha256(indexText);
  if (!Object.hasOwn(document ?? {}, "storageVersion")) {
    return { document, files: [indexFile], sha256: sha256OfIndex };
  }
  const { storageVersion, games, order, ...globals } = document;
  if (storageVersion !== 1 || !Array.isArray(games) || games.some(game => typeof game !== "string" || !gameId.test(game)) || new Set(games).size !== games.length || families.some(family => Object.hasOwn(globals, family))) {
    throw new Error("Unsupported or invalid Catalog storage index");
  }
  const files = [indexFile];
  const snapshotHash = createHash("sha256").update(sha256OfIndex);
  const buckets = Object.fromEntries(families.map(family => [family, new Map()]));
  const base = path.posix.dirname(indexFile);
  for (const relative of entriesByPath(games)) {
    const file = path.posix.join(base, relative);
    const raw = readFile(file);
    snapshotHash.update(`\0${relative}\0${sha256(raw)}`);
    const shard = JSON.parse(raw);
    const key = path.posix.basename(relative, ".json");
    const selected = relative.startsWith("games/") ? families.slice(0, 3) : ["objects"];
    for (const family of selected) {
      if (!Array.isArray(shard?.[family])) throw new Error(`Missing ${family} in Catalog shard: ${file}`);
      buckets[family].set(key, shard[family]);
    }
    if (selected[0] === "resources") shardOwners(shard, key);
    else if (shard.objects.some(object => !digest.test(object.sha256) || object.sha256[0] !== key)) {
      throw new Error(`Wrong Object SHA-256 prefix in ${file}`);
    }
    files.push(file);
  }
  for (const family of families) globals[family] = restoreOrder(order?.[family], buckets[family]);
  return { document: globals, files, sha256: snapshotHash.digest("hex") };
}

export function readCatalogPath(indexPath) {
  return readCatalogPathSnapshot(indexPath, true);
}

function readCatalogPathSnapshot(indexPath, checkLock) {
  const dir = path.dirname(indexPath);
  const lock = `${indexPath}.lock`;
  const assertUnlocked = () => {
    if (checkLock && fs.existsSync(lock)) throw new Error("Catalog write is in progress or was interrupted");
  };
  assertUnlocked();
  const signatures = [];
  const snapshot = readCatalogStorage(file => {
    const target = path.join(dir, file);
    signatures.push(fileSignature(target));
    try {
      return fs.readFileSync(target, "utf8");
    } catch (cause) {
      if (file === path.basename(indexPath)) throw cause;
      throw new Error(`Cannot read Catalog shard: ${file}`, { cause });
    }
  }, path.basename(indexPath));
  assertUnlocked();
  const signature = signatures.join("|");
  if (signature !== catalogFileSignature(indexPath, snapshot.files, false)) throw new Error("Catalog changed during read");
  return { ...snapshot, signature: `unlocked|${signature}` };
}

function fileSignature(file) {
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  return stat ? `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}` : "missing";
}

export function catalogFileSignature(indexPath, files = [path.basename(indexPath)], includeLock = true) {
  const dir = path.dirname(indexPath);
  const filesSignature = files.map(file => fileSignature(path.join(dir, file))).join("|");
  return includeLock ? `${fs.existsSync(`${indexPath}.lock`) ? "locked" : "unlocked"}|${filesSignature}` : filesSignature;
}

export function readCatalogGit(cwd, ref, indexFile = "catalog/index.json") {
  const git = args => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 128 * 1024 * 1024, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  const commit = git(["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`]).trim();
  return readCatalogStorage(file => git(["show", `${commit}:${file}`]), indexFile);
}

export function catalogShardFiles(catalog) {
  const { resources, variants, renditions, objects, ...globals } = catalog;
  const games = [...new Set(resources.map(resource => resource.game))].sort();
  if (games.some(game => typeof game !== "string" || !gameId.test(game))) throw new Error("Invalid Catalog game ID");
  const gameShards = new Map(games.map(game => [game, { resources: [], variants: [], renditions: [] }]));
  const objectShards = new Map(prefixes.map(prefix => [prefix, { objects: [] }]));
  const resourceGames = new Map();
  const variantGames = new Map();
  const order = {};
  const owners = {
    resources(resource) {
      resourceGames.set(resource.id, resource.game);
      return resource.game;
    },
    variants(variant) {
      const game = resourceGames.get(variant.resourceId);
      variantGames.set(variant.id, game);
      return game;
    },
    renditions: rendition => variantGames.get(rendition.variantId),
    objects: object => digest.test(object.sha256) ? object.sha256[0] : undefined,
  };
  const records = { resources, variants, renditions, objects };
  for (const family of families) {
    const shards = family === "objects" ? objectShards : gameShards;
    const runs = [];
    for (const record of records[family]) {
      const key = owners[family](record);
      const shard = shards.get(key);
      if (!shard) throw new Error(`No Catalog shard for ${family} record ${record.id}`);
      shard[family].push(record);
      const last = runs.at(-1);
      if (last?.key === key) last.count++;
      else runs.push({ key, count: 1 });
    }
    order[family] = runs.map(({ key, count }) => `${key}:${count}`).join(",");
  }
  const files = new Map();
  for (const relative of entriesByPath(games)) {
    const key = path.posix.basename(relative, ".json");
    const text = catalogJson((relative.startsWith("games/") ? gameShards : objectShards).get(key));
    files.set(relative, text);
  }
  files.set("index.json", catalogJson({ ...globals, storageVersion: 1, games, order }));
  return files;
}

// Stage only changed bytes, then publish the index last. The lock makes
// concurrent and interrupted writes visible to readers across repositories.
export async function writeCatalogStorage(indexPath, catalog, options = {}) {
  const index = path.resolve(indexPath);
  const dir = path.dirname(index);
  const lock = `${index}.lock`;
  const io = fs.promises;
  await io.mkdir(dir, { recursive: true });
  const handle = await io.open(lock, "wx");
  let rollbackIncomplete = false;
  try {
    let previous;
    try {
      previous = readCatalogPathSnapshot(index, false);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (options.expectedSha256 !== undefined && previous?.sha256 !== options.expectedSha256) {
      throw Object.assign(new Error("Catalog changed before the write"), { code: "CATALOG_CHANGED" });
    }
    const sharded = options.shard || (previous?.files.length ?? 0) > 1;
    const storage = sharded ? catalogShardFiles(catalog) : new Map([["index.json", catalogJson(catalog)]]);
    const desired = new Map();
    const add = (target, text) => {
      const file = path.resolve(target);
      if (desired.has(file) || file === lock) throw new Error(`Duplicate Catalog transaction target: ${file}`);
      desired.set(file, text);
    };
    for (const { targetPath, value } of options.additionalFiles ?? []) add(targetPath, catalogJson(value));
    for (const file of previous?.files.slice(1) ?? []) {
      if (!storage.has(file)) add(path.join(dir, file), undefined);
    }
    for (const [file, text] of storage) add(file === "index.json" ? index : path.join(dir, file), text);

    const token = `${process.pid}-${randomUUID()}`;
    const staged = [];
    try {
      for (const [target, text] of desired) {
        let old;
        try {
          old = await io.readFile(target, "utf8");
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
        }
        if (old === text) continue;
        const temporary = `${target}.partial-${token}`;
        const backup = `${target}.backup-${token}`;
        const entry = { target, temporary, backup, remove: text === undefined, existed: old !== undefined, committed: false };
        staged.push(entry);
        await io.mkdir(path.dirname(target), { recursive: true });
        if (entry.existed) await io.copyFile(target, backup);
        if (!entry.remove) await io.writeFile(temporary, text, "utf8");
      }
      for (const entry of staged) {
        if (entry.remove) await io.unlink(entry.target);
        else await io.rename(entry.temporary, entry.target);
        entry.committed = true;
      }
    } catch (error) {
      const rollbackErrors = [];
      for (const entry of staged.slice().reverse()) {
        if (!entry.committed) continue;
        try {
          if (entry.existed) await io.rename(entry.backup, entry.target);
          else await io.unlink(entry.target);
        } catch (cause) {
          rollbackErrors.push(cause);
          entry.keepBackup = true;
        }
      }
      if (rollbackErrors.length) {
        rollbackIncomplete = true;
        throw new AggregateError([error, ...rollbackErrors], "Catalog write failed and rollback was incomplete");
      }
      throw error;
    } finally {
      for (const entry of staged) {
        await io.rm(entry.temporary, { force: true }).catch(() => undefined);
        if (!entry.keepBackup) await io.rm(entry.backup, { force: true }).catch(() => undefined);
      }
    }
  } finally {
    await handle.close();
    if (!rollbackIncomplete) await io.unlink(lock);
  }
}
