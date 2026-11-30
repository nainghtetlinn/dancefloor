import assert from "node:assert/strict";
import test, { afterEach, before, mock } from "node:test";

let db: typeof import("@/db")["db"];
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

  ({ db } = await import("@/db"));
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
      audioFileName: "song.mp3",
      audioContentType: "audio/mpeg",
    }),
  });

  const response = await POST(request);
  assert.equal(response.status, 401);
});

test("POST /api/tracks/presign returns 400 for invalid payload", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1" } },
  }));

  const request = new Request("http://localhost/api/tracks/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ audioFileName: "" }),
  });

  const response = await POST(request);
  assert.equal(response.status, 400);

  const body = (await response.json()) as { error: string };
  assert.equal(body.error, "Invalid presign payload");
});

test("POST /api/tracks/presign rejects non-audio MIME types", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1" } },
  }));

  const request = new Request("http://localhost/api/tracks/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      audioFileName: "script.js",
      audioContentType: "application/javascript",
    }),
  });

  const response = await POST(request);
  assert.equal(response.status, 400);

  const body = (await response.json()) as { error: string };
  assert.equal(body.error, "Audio content type must be an audio/* MIME type");
});

test("POST /api/tracks/presign returns presigned URLs for non-admin Creator with 2 owned Tracks", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1", role: "user" } },
  }));
  mock.method(db, "select", () => ({
    from: () => ({
      where: async () => [{ count: 2 }],
    }),
  }));

  const request = new Request("http://localhost/api/tracks/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      audioFileName: "Neon.Pulse.WAV",
      audioContentType: "audio/wav",
    }),
  });

  const response = await POST(request);
  assert.equal(response.status, 200);

  const body = (await response.json()) as {
    trackId: string;
    audio: { key: string; uploadUrl: string; publicUrl: string };
    choreography: { key: string; uploadUrl: string; publicUrl: string };
  };

  assert.match(
    body.trackId,
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  );
  assert.equal(body.audio.key, `tracks/${body.trackId}/audio.wav`);
  assert.equal(
    body.choreography.key,
    `tracks/${body.trackId}/choreography.json`,
  );
  assert.ok(body.audio.uploadUrl.startsWith("https://"));
  assert.ok(body.choreography.uploadUrl.startsWith("https://"));
});

test("POST /api/tracks/presign returns 403 before presigning when non-admin Creator owns 3 Tracks", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1", role: "user" } },
  }));
  mock.method(db, "select", () => ({
    from: () => ({
      where: async () => [{ count: 3 }],
    }),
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
      audioFileName: "song.mp3",
      audioContentType: "audio/mpeg",
    }),
  });

  const response = await POST(request);
  assert.equal(response.status, 403);
  assert.equal(presignCalled, false);
});

test("POST /api/tracks/presign exempts Admins from the 3-Track limit", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));
  mock.method(db, "select", () => ({
    from: () => ({
      where: async () => [{ count: 5 }],
    }),
  }));

  const request = new Request("http://localhost/api/tracks/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      audioFileName: "admin-track.mp3",
      audioContentType: "audio/mpeg",
    }),
  });

  const response = await POST(request);
  assert.equal(response.status, 200);
});
