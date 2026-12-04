import assert from 'node:assert/strict';
import test from 'node:test';
import { checkDownloadLines } from '../src/lib/download-line-check';
import { getDownloadLine, getDownloadLineMode, setAutomaticDownloadLine, setDownloadLine } from '../src/lib/download-preference';
import { DownloadTimeoutError, monitorDownloadBody, orderDownloadSources, readDownload, readDownloadResponse } from '../src/lib/download-source';

const r2 = 'https://dl.rhythmarchive.top/objects/';
const read = (url: string, signal: AbortSignal) => readDownloadResponse(url, signal, (response, onActivity) => monitorDownloadBody(response, onActivity).text());
const ros = 'https://ros.example/objects/';

test('line detection updates automatic mode without overriding explicit or cross-tab choices', t => {
  t.after(() => {
    setDownloadLine('auto', false);
    setAutomaticDownloadLine('r2');
  });
  setDownloadLine('auto', false);
  assert.equal(getDownloadLine(), 'r2');
  setAutomaticDownloadLine('ros');
  assert.equal(getDownloadLine(), 'ros');
  setDownloadLine('r2', false);
  setAutomaticDownloadLine('r2');
  setAutomaticDownloadLine('ros');
  assert.equal(getDownloadLineMode(), 'r2');
  assert.equal(getDownloadLine(), 'r2');
  setDownloadLine('ros', false);
  setAutomaticDownloadLine('r2');
  assert.equal(getDownloadLine(), 'ros');
  setDownloadLine(null, false);
  assert.equal(getDownloadLineMode(), 'auto');
  assert.equal(getDownloadLine(), 'r2');
});

test('failed downloads do not bypass R2 for other objects or for the same object after recovery', async t => {
  const calls: string[] = [];
  let failure = true;
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    assert.equal(options.method ?? 'GET', 'GET');
    calls.push(url);
    return new Response(null, { status: url === r2 + 'a' && failure ? 503 : 200 });
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal((await readDownload(r2 + 'a', ros + 'a', new AbortController().signal, read)).automatic, true);
  }
  assert.equal((await readDownload(r2 + 'b', ros + 'b', new AbortController().signal, read)).automatic, false);
  failure = false;
  assert.equal((await readDownload(r2 + 'a', ros + 'a', new AbortController().signal, read)).automatic, false);
  assert.deepEqual(calls, [r2 + 'a', ros + 'a', r2 + 'a', ros + 'a', r2 + 'b', r2 + 'a']);
});

test('aborting the primary does not start a backup; an explicit ROS choice requests only ROS', async t => {
  const calls: string[] = [];
  const controller = new AbortController();
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(url);
    if (url === r2 + 'a') { controller.abort(); throw controller.signal.reason; }
    return new Response(null);
  });
  await assert.rejects(readDownload(r2 + 'a', ros + 'a', controller.signal, read), { name: 'AbortError' });
  assert.equal((await readDownload(ros + 'b', undefined, new AbortController().signal, read)).automatic, false);
  assert.deepEqual(calls, [r2 + 'a', ros + 'b']);
});

test('ROS preference retries through R2 after an interrupted body and leaves the preference intact', async t => {
  setDownloadLine('ros', false);
  t.after(() => setDownloadLine('r2', false));
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(url);
    return url === ros + 'a'
      ? new Response(new ReadableStream({ start(controller) { controller.error(new TypeError('stream lost')); } }))
      : new Response('complete');
  });
  const [primary, backup] = orderDownloadSources(r2 + 'a', ros + 'a');
  const signal = new AbortController().signal;
  assert.deepEqual(await readDownload(primary, backup, signal, read), {
    data: 'complete', source: 'r2', automatic: true,
  });
  assert.deepEqual(calls, [ros + 'a', r2 + 'a']);
  assert.equal(getDownloadLine(), 'ros');
  assert.deepEqual(orderDownloadSources(r2 + 'apk', undefined), [r2 + 'apk']);
  assert.deepEqual(orderDownloadSources(r2 + 'a', ros + 'a', 'r2'), [r2 + 'a', ros + 'a']);
});

test('each attempt times out after 15 seconds of inactivity, with no total time limit', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls: string[] = [];
  let primaryBody!: ReadableStreamDefaultController<Uint8Array>;
  let onChunk!: () => void;
  let chunkRead = new Promise<void>(resolve => { onChunk = resolve; });
  t.mock.method(globalThis, 'fetch', async (url: string, { signal }: RequestInit) => {
    calls.push(url);
    assert.ok(signal);
    if (url.startsWith(ros)) {
      return new Promise<Response>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    }
    return new Response(new ReadableStream({ start(controller) {
      primaryBody = controller;
      signal.addEventListener('abort', () => controller.error(signal.reason), { once: true });
    } }));
  });
  const result = readDownload(r2 + 'a', ros + 'a', new AbortController().signal, (url, signal) =>
    readDownloadResponse(url, signal, (response, activity) => monitorDownloadBody(response, () => { activity(); onChunk(); }).text()));
  const rejection = assert.rejects(result, DownloadTimeoutError);
  for (let i = 0; i < 2; i++) {
    t.mock.timers.tick(14_000);
    primaryBody.enqueue(new Uint8Array([65]));
    await chunkRead;
    chunkRead = new Promise<void>(resolve => { onChunk = resolve; });
  }
  assert.deepEqual(calls, [r2 + 'a']);
  t.mock.timers.tick(15_000);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.deepEqual(calls, [r2 + 'a', ros + 'a']);
  t.mock.timers.tick(15_000);
  await rejection;
});

test('line detection uses only readable HEAD responses for the mirrored object', async t => {
  let r2Response: Response | undefined = new Response(null, { headers: { 'Content-Length': '4662' } });
  let rosResponse = r2Response;
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    calls.push(url);
    assert.equal(options.method, 'HEAD');
    assert.equal(options.mode, 'cors');
    const response = url.startsWith(r2) ? r2Response : rosResponse;
    if (!response) throw new TypeError('CORS failure');
    return response;
  });

  assert.deepEqual(await checkDownloadLines('https://ros.example'), { r2: 'reachable', ros: 'reachable', preferred: 'r2' });
  r2Response = undefined;
  assert.deepEqual(await checkDownloadLines('https://ros.example'), { r2: 'unknown', ros: 'reachable', preferred: 'ros' });
  r2Response = new Response(null, { status: 503 });
  rosResponse = new Response(null, { headers: { 'Content-Length': '100' } });
  assert.deepEqual(await checkDownloadLines('https://ros.example'), { r2: 'unavailable', ros: 'unknown', preferred: undefined });
  assert.equal(calls.length, 6);
  assert.equal(new URL(calls[0]!).pathname, new URL(calls[1]!).pathname);
});
