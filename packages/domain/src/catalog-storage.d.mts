export type CatalogStorageSnapshot = { document: unknown; files: string[]; sha256: string };
export function catalogJson(value: unknown): string;
export function readCatalogStorage(readFile: (file: string) => string, indexFile?: string): CatalogStorageSnapshot;
export function readCatalogPath(indexPath: string): CatalogStorageSnapshot & { signature: string };
export function catalogFileSignature(indexPath: string, files?: string[]): string;
export function readCatalogGit(cwd: string, ref: string, indexFile?: string): CatalogStorageSnapshot;
export function catalogShardFiles(catalog: unknown): Map<string, string>;
export function writeCatalogStorage(indexPath: string, catalog: unknown, options?: {
  shard?: boolean;
  expectedSha256?: string;
  additionalFiles?: Array<{ targetPath: string; value: unknown }>;
}): Promise<void>;
