import { throwIfAborted } from "./abort";
import { Zip, ZipPassThrough } from "fflate";

const CRC_CHUNK_BYTES = 1024 * 1024;

export async function packBatchZip(entries: Iterable<[string, Blob]>, signal: AbortSignal): Promise<Blob> {
  const parts: BlobPart[] = [];
  const empty = new Uint8Array(0);
  let payload: Uint8Array = empty;
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    // ZipPassThrough emits the same input chunk synchronously. Keep the ZIP records,
    // and use the original immutable Blob in place of copies of its payload chunks.
    if (chunk !== payload) parts.push(chunk as Uint8Array<ArrayBuffer>);
  });
  let sliceStarted = performance.now();
  for (const [name, blob] of entries) {
    throwIfAborted(signal);
    const entry = new ZipPassThrough(name);
    zip.add(entry);
    entry.push(empty); // Flush this entry's local header before inserting its payload.
    parts.push(blob);
    for (let offset = 0; offset < blob.size; offset += CRC_CHUNK_BYTES) {
      payload = new Uint8Array(await blob.slice(offset, offset + CRC_CHUNK_BYTES).arrayBuffer());
      throwIfAborted(signal);
      entry.push(payload);
      payload = empty;
      if (performance.now() - sliceStarted >= 12) {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        throwIfAborted(signal);
        sliceStarted = performance.now();
      }
    }
    entry.push(empty, true);
  }
  zip.end();
  return new Blob(parts, { type: "application/zip" });
}
