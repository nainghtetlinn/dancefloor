import assert from "node:assert/strict";
import test from "node:test";
import { listCachedVideos } from "../../../_lib/video-cache";
import { downloadVideoBlob } from "./video-preload";

function createStreamResponse(
  chunks: Uint8Array[],
  headers: Record<string, string>,
  status = 200,
  statusText = "OK",
): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
  return new Response(stream, { status, statusText, headers });
}

test("downloadVideoBlob streams chunks, reports clamped deduplicated progress, and builds a typed Blob", async () => {
  const progressEvents: number[] = [];
  const chunkA = new Uint8Array([1, 2, 3, 4]);
  const chunkB = new Uint8Array([5, 6]);
  const chunkC = new Uint8Array([7, 8, 9, 10]);

  const blob = await downloadVideoBlob("https://cdn.example.com/track.mp4", {
    onProgress: (percent) => progressEvents.push(percent),
    fetchFn: async (input, init) => {
      assert.equal(input, "https://cdn.example.com/track.mp4");
      assert.equal(init?.mode, "cors");
      return createStreamResponse([chunkA, chunkB, chunkC], {
        "content-type": "video/mp4; codecs=avc1",
        "content-length": "10",
      });
    },
  });

  assert.equal(blob.type, "video/mp4");
  assert.equal(blob.size, 10);
  assert.deepEqual(progressEvents, [0, 40, 60, 100]);
  assert.deepEqual(
    new Uint8Array(await blob.arrayBuffer()),
    new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
  );
});

test("downloadVideoBlob falls back to video/mp4 when content-type is octet-stream and omits progress without Content-Length", async () => {
  const progressEvents: number[] = [];

  const blob = await downloadVideoBlob("https://cdn.example.com/track.mp4", {
    onProgress: (percent) => progressEvents.push(percent),
    fetchFn: async () =>
      createStreamResponse([new Uint8Array([10, 20, 30])], {
        "content-type": "application/octet-stream",
      }),
  });

  assert.equal(blob.type, "video/mp4");
  assert.equal(blob.size, 3);
  assert.deepEqual(progressEvents, []);
});

test("downloadVideoBlob throws an informative error when the HTTP response is not ok", async () => {
  await assert.rejects(
    () =>
      downloadVideoBlob("https://cdn.example.com/missing.mp4", {
        fetchFn: async () =>
          new Response(null, { status: 404, statusText: "Not Found" }),
      }),
    /Failed to download Track video \(404 Not Found\)/,
  );
});

test("downloadVideoBlob propagates abort signals to fetch", async () => {
  const controller = new AbortController();
  controller.abort();

  await assert.rejects(
    () =>
      downloadVideoBlob("https://cdn.example.com/track.mp4", {
        signal: controller.signal,
        fetchFn: async (_input, init) => {
          if (init?.signal?.aborted) {
            throw new DOMException("Aborted", "AbortError");
          }
          return createStreamResponse([], {});
        },
      }),
    (err: unknown) => err instanceof DOMException && err.name === "AbortError",
  );
});

test("downloadVideoBlob caches downloaded videos and returns cache hits without fetching", async () => {
  const buckets = new Map<string, Map<string, Response>>();
  const mockStorage: CacheStorage = {
    async open(name: string) {
      let bucket = buckets.get(name);
      if (!bucket) {
        bucket = new Map();
        buckets.set(name, bucket);
      }
      const cache: Cache = {
        async match(req: RequestInfo | URL) {
          const url =
            typeof req === "string"
              ? req
              : req instanceof URL
                ? req.toString()
                : req.url;
          const res = bucket?.get(url);
          return res ? res.clone() : undefined;
        },
        async put(req: RequestInfo | URL, res: Response) {
          const url =
            typeof req === "string"
              ? req
              : req instanceof URL
                ? req.toString()
                : req.url;
          bucket?.set(url, res.clone());
        },
        async delete(req: RequestInfo | URL) {
          const url =
            typeof req === "string"
              ? req
              : req instanceof URL
                ? req.toString()
                : req.url;
          return bucket?.delete(url) ?? false;
        },
        async keys() {
          return Array.from(bucket?.keys() ?? [], (u) => new Request(u));
        },
        async add() {},
        async addAll() {},
        async matchAll() {
          return [];
        },
      };
      return cache;
    },
    async delete(name: string) {
      return buckets.delete(name);
    },
    async has(name: string) {
      return buckets.has(name);
    },
    async keys() {
      return Array.from(buckets.keys());
    },
    async match() {
      return undefined;
    },
  };

  let fetchCount = 0;
  const videoUrl = "https://cdn.example.com/cached.mp4";
  const cacheMetadata = {
    trackId: "track-42",
    title: "Starlight",
    artist: "Synthwave",
  };

  const firstBlob = await downloadVideoBlob(videoUrl, {
    cacheMetadata,
    cacheStorage: mockStorage,
    fetchFn: async () => {
      fetchCount += 1;
      return createStreamResponse([new Uint8Array([1, 2, 3, 4, 5])], {
        "content-type": "video/mp4",
        "content-length": "5",
      });
    },
  });

  assert.equal(fetchCount, 1);
  assert.equal(firstBlob.size, 5);
  const cachedEntries = await listCachedVideos(mockStorage);
  assert.equal(cachedEntries.length, 1);
  assert.equal(cachedEntries[0].title, "Starlight");

  const progressOnHit: number[] = [];
  const secondBlob = await downloadVideoBlob(videoUrl, {
    cacheMetadata,
    cacheStorage: mockStorage,
    onProgress: (p) => progressOnHit.push(p),
    fetchFn: async () => {
      fetchCount += 1;
      throw new Error("Should not fetch on cache hit");
    },
  });

  assert.equal(fetchCount, 1);
  assert.deepEqual(progressOnHit, [100]);
  assert.equal(secondBlob.size, 5);
});
