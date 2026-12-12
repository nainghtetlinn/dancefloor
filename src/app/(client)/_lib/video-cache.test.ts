import assert from "node:assert/strict";
import test from "node:test";
import {
  clearCachedVideos,
  deleteCachedVideo,
  formatCacheBytes,
  getCachedVideoBlob,
  isVideoCacheSupported,
  listCachedVideos,
  putCachedVideoBlob,
  TRACK_VIDEO_CACHE_NAME,
} from "./video-cache";

function createMockCacheStorage() {
  const buckets = new Map<string, Map<string, Response>>();

  const getBucket = (name: string) => {
    let bucket = buckets.get(name);
    if (!bucket) {
      bucket = new Map();
      buckets.set(name, bucket);
    }
    return bucket;
  };

  const storage: CacheStorage = {
    async open(cacheName: string) {
      const bucket = getBucket(cacheName);
      const cache: Cache = {
        async match(request: RequestInfo | URL) {
          const url =
            typeof request === "string"
              ? request
              : request instanceof URL
                ? request.toString()
                : request.url;
          const stored = bucket.get(url);
          return stored ? stored.clone() : undefined;
        },
        async put(request: RequestInfo | URL, response: Response) {
          const url =
            typeof request === "string"
              ? request
              : request instanceof URL
                ? request.toString()
                : request.url;
          bucket.set(url, response.clone());
        },
        async delete(request: RequestInfo | URL) {
          const url =
            typeof request === "string"
              ? request
              : request instanceof URL
                ? request.toString()
                : request.url;
          return bucket.delete(url);
        },
        async keys() {
          return Array.from(bucket.keys(), (url) => new Request(url));
        },
        async add() {},
        async addAll() {},
        async matchAll() {
          return [];
        },
      };
      return cache;
    },
    async delete(cacheName: string) {
      return buckets.delete(cacheName);
    },
    async has(cacheName: string) {
      return buckets.has(cacheName);
    },
    async keys() {
      return Array.from(buckets.keys());
    },
    async match() {
      return undefined;
    },
  };

  return storage;
}

test("video-cache stores Unicode metadata, lists entries, retrieves Blobs, and deletes/clears", async () => {
  const storage = createMockCacheStorage();
  assert.equal(isVideoCacheSupported(storage), true);
  assert.equal(isVideoCacheSupported(null), false);

  const url1 = "https://cdn.example.com/tracks/1.mp4";
  const url2 = "https://cdn.example.com/tracks/2.mp4";

  const stored1 = await putCachedVideoBlob(
    url1,
    new Blob([new Uint8Array([1, 2, 3, 4])], { type: "video/mp4" }),
    {
      trackId: "track-1",
      title: "Dynamite 🎵",
      artist: "BTS — 방탄소년단",
    },
    storage,
  );
  assert.equal(stored1, true);

  await new Promise((resolve) => setTimeout(resolve, 5));

  const stored2 = await putCachedVideoBlob(
    url2,
    new Blob([new Uint8Array([5, 6])], { type: "application/octet-stream" }),
    {
      trackId: "track-2",
      title: "Neon Groove",
      artist: "DJ Synth",
    },
    storage,
  );
  assert.equal(stored2, true);

  const list = await listCachedVideos(storage);
  assert.equal(list.length, 2);
  // Sorted newest first
  assert.equal(list[0].title, "Neon Groove");
  assert.equal(list[0].sizeBytes, 2);
  assert.equal(list[1].title, "Dynamite 🎵");
  assert.equal(list[1].artist, "BTS — 방탄소년단");
  assert.equal(list[1].sizeBytes, 4);

  const hit = await getCachedVideoBlob(url2, storage);
  assert.ok(hit);
  assert.equal(hit.type, "video/mp4");
  assert.deepEqual(
    new Uint8Array(await hit.arrayBuffer()),
    new Uint8Array([5, 6]),
  );

  assert.equal(await deleteCachedVideo(url1, storage), true);
  assert.equal(await getCachedVideoBlob(url1, storage), null);
  assert.equal((await listCachedVideos(storage)).length, 1);

  assert.equal(await storage.has(TRACK_VIDEO_CACHE_NAME), true);
  assert.equal(await clearCachedVideos(storage), true);
  assert.equal(await storage.has(TRACK_VIDEO_CACHE_NAME), false);
  assert.deepEqual(await listCachedVideos(storage), []);
});

test("video-cache handles unavailable CacheStorage gracefully", async () => {
  assert.equal(
    await getCachedVideoBlob("https://cdn.example.com/1.mp4", null),
    null,
  );
  assert.equal(
    await putCachedVideoBlob(
      "https://cdn.example.com/1.mp4",
      new Blob(["abc"]),
      { trackId: "t1", title: "Test", artist: "Artist" },
      null,
    ),
    false,
  );
  assert.deepEqual(await listCachedVideos(null), []);
  assert.equal(
    await deleteCachedVideo("https://cdn.example.com/1.mp4", null),
    false,
  );
  assert.equal(await clearCachedVideos(null), false);
});

test("formatCacheBytes formats bytes across units", () => {
  assert.equal(formatCacheBytes(0), "0 B");
  assert.equal(formatCacheBytes(512), "512 B");
  assert.equal(formatCacheBytes(1536), "1.5 KB");
  assert.equal(formatCacheBytes(24 * 1024 * 1024), "24.0 MB");
  assert.equal(formatCacheBytes(1.5 * 1024 * 1024 * 1024), "1.5 GB");
});
