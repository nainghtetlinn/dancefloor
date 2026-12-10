import assert from "node:assert/strict";
import test, { afterEach, before, mock } from "node:test";

let auth: typeof import("@/lib/auth/server")["auth"];
let storage: typeof import("@/lib/storage")["storage"];
let POST: typeof import("./route")["POST"];

before(async () => {
  process.env.DATABASE_URL ??=
    "postgresql://user:pass@localhost:5432/dancefloor";
  process.env.NEON_AUTH_BASE_URL ??= "https://auth.example.com";
  process.env.NEON_AUTH_COOKIE_SECRET ??= "test-cookie-secret-placeholder-1234";
  process.env.AWS_ENDPOINT_URL_S3 ??= "https://storage.example.com";
  process.env.AWS_ACCESS_KEY_ID ??= "test-access-key";
  process.env.AWS_SECRET_ACCESS_KEY ??= "test-secret-key";
  process.env.AWS_REGION ??= "us-east-2";
  process.env.NEON_STORAGE_BUCKET ??= "dancefloor-test";

  ({ auth } = await import("@/lib/auth/server"));
  ({ storage } = await import("@/lib/storage"));
  ({ POST } = await import("./route"));
});

afterEach(() => {
  mock.restoreAll();
});

test("POST /api/tracks/presign returns 401 when unauthenticated", async () => {
  mock.method(auth, "getSession", async () => ({ data: null }));

  const request = new Request("http://localhost/api/tracks/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      videoFileName: "track.mp4",
      videoContentType: "video/mp4",
    }),
  });

  const response = await POST(request);
  assert.equal(response.status, 401);
});

test("POST /api/tracks/presign returns 403 when requester is not an Admin", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "user-1", role: "user" } },
  }));

  let presignCalled = false;
  mock.method(storage, "createPresignedPutUrl", async () => {
    presignCalled = true;
    return {
      uploadUrl: "https://storage.example.com/upload",
      publicUrl: "https://storage.example.com/public",
    };
  });

  const request = new Request("http://localhost/api/tracks/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      videoFileName: "track.mp4",
      videoContentType: "video/mp4",
    }),
  });

  const response = await POST(request);
  assert.equal(response.status, 403);
  assert.equal(presignCalled, false);
});

test("POST /api/tracks/presign returns 400 for invalid or legacy audio payloads", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));

  for (const invalidBody of [
    { videoFileName: "" },
    { audioFileName: "track.mp3", audioContentType: "audio/mpeg" },
    { videoFileName: "routine.webm", videoContentType: "video/webm" },
    { videoFileName: "routine.mov", videoContentType: "video/mp4" },
  ]) {
    const request = new Request("http://localhost/api/tracks/presign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(invalidBody),
    });

    const response = await POST(request);
    assert.equal(response.status, 400);

    const body = (await response.json()) as { error: string };
    assert.equal(body.error, "Invalid presign payload");
  }
});

test("POST /api/tracks/presign returns video.mp4 and choreography.json presigned URLs for Admin", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));

  const request = new Request("http://localhost/api/tracks/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      videoFileName: "Neon.Routine.MP4",
      videoContentType: "video/mp4",
    }),
  });

  const response = await POST(request);
  assert.equal(response.status, 200);

  const body = (await response.json()) as {
    trackId: string;
    video: { key: string; uploadUrl: string; publicUrl: string };
    choreography: { key: string; uploadUrl: string; publicUrl: string };
    audio?: unknown;
  };

  assert.equal("audio" in body, false);
  assert.match(
    body.trackId,
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  );
  assert.equal(body.video.key, `tracks/${body.trackId}/video.mp4`);
  assert.equal(
    body.choreography.key,
    `tracks/${body.trackId}/choreography.json`,
  );
  assert.ok(body.video.uploadUrl.startsWith("https://"));
  assert.ok(body.choreography.uploadUrl.startsWith("https://"));
});
