import assert from "node:assert/strict";
import test, { afterEach, before, mock } from "node:test";

let db: typeof import("@/db")["db"];
let auth: typeof import("@/lib/auth/server")["auth"];
let storage: typeof import("@/lib/storage")["storage"];
let PATCH: typeof import("./route")["PATCH"];
let DELETE: typeof import("./route")["DELETE"];

const VALID_ID = "550e8400-e29b-41d4-a716-446655440000";

function makeContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

before(async () => {
  process.env.DATABASE_URL ??=
    "postgresql://user:pass@localhost:5432/dancefloor";
  process.env.NEON_AUTH_BASE_URL ??= "https://auth.example.com";
  process.env.NEON_AUTH_COOKIE_SECRET ??= "test-cookie-secret-placeholder-1234";

  ({ db } = await import("@/db"));
  ({ auth } = await import("@/lib/auth/server"));
  ({ storage } = await import("@/lib/storage"));
  ({ PATCH, DELETE } = await import("./route"));
});

afterEach(() => {
  mock.restoreAll();
});

test("PATCH /api/tracks/[id] returns 401 when unauthenticated", async () => {
  mock.method(auth, "getSession", async () => ({ data: null }));

  const request = new Request(`http://localhost/api/tracks/${VALID_ID}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "published" }),
  });

  const response = await PATCH(request, makeContext(VALID_ID));
  assert.equal(response.status, 401);
});

test("PATCH /api/tracks/[id] returns 400 for invalid track ID", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1" } },
  }));

  const request = new Request("http://localhost/api/tracks/not-a-uuid", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "published" }),
  });

  const response = await PATCH(request, makeContext("not-a-uuid"));
  assert.equal(response.status, 400);
});

test("PATCH /api/tracks/[id] returns 400 for invalid status payload", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1" } },
  }));

  const request = new Request(`http://localhost/api/tracks/${VALID_ID}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "archived" }),
  });

  const response = await PATCH(request, makeContext(VALID_ID));
  assert.equal(response.status, 400);
});

test("PATCH /api/tracks/[id] returns 404 when track does not exist", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1" } },
  }));
  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        limit: async () => [],
      }),
    }),
  }));

  const request = new Request(`http://localhost/api/tracks/${VALID_ID}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "published" }),
  });

  const response = await PATCH(request, makeContext(VALID_ID));
  assert.equal(response.status, 404);
});

test("PATCH /api/tracks/[id] returns 403 when requester is neither owner nor Admin", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "other-user", role: "user" } },
  }));
  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        limit: async () => [{ id: VALID_ID, createdBy: "creator-1" }],
      }),
    }),
  }));

  const request = new Request(`http://localhost/api/tracks/${VALID_ID}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "published" }),
  });

  const response = await PATCH(request, makeContext(VALID_ID));
  assert.equal(response.status, 403);
});

test("PATCH /api/tracks/[id] updates status for Track owner", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1", role: "user" } },
  }));
  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        limit: async () => [{ id: VALID_ID, createdBy: "creator-1" }],
      }),
    }),
  }));

  const updatedTrack = {
    id: VALID_ID,
    title: "Neon Pulse",
    artist: "Synth Runner",
    description: "Fast cyber beat",
    status: "published" as const,
    duration: 185,
    keyPosesCount: 24,
    audioUrl: "https://cdn.example.com/audio.mp3",
    choreographyUrl: "https://cdn.example.com/choreo.json",
  };

  let capturedSet: Record<string, unknown> | undefined;
  mock.method(db, "update", () => ({
    set: (vals: Record<string, unknown>) => {
      capturedSet = vals;
      return {
        where: () => ({
          returning: async () => [updatedTrack],
        }),
      };
    },
  }));

  const request = new Request(`http://localhost/api/tracks/${VALID_ID}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "published" }),
  });

  const response = await PATCH(request, makeContext(VALID_ID));
  assert.equal(response.status, 200);
  assert.deepEqual(capturedSet, { status: "published" });

  const body = (await response.json()) as { track: typeof updatedTrack };
  assert.deepEqual(body.track, updatedTrack);
});

test("PATCH /api/tracks/[id] allows Admin to update another Creator's Track status", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));
  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        limit: async () => [{ id: VALID_ID, createdBy: "creator-1" }],
      }),
    }),
  }));

  const updatedTrack = {
    id: VALID_ID,
    title: "Neon Pulse",
    artist: "Synth Runner",
    description: "Fast cyber beat",
    status: "draft" as const,
    duration: 185,
    keyPosesCount: 24,
    audioUrl: "https://cdn.example.com/audio.mp3",
    choreographyUrl: "https://cdn.example.com/choreo.json",
  };

  mock.method(db, "update", () => ({
    set: () => ({
      where: () => ({
        returning: async () => [updatedTrack],
      }),
    }),
  }));

  const request = new Request(`http://localhost/api/tracks/${VALID_ID}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "draft" }),
  });

  const response = await PATCH(request, makeContext(VALID_ID));
  assert.equal(response.status, 200);

  const body = (await response.json()) as { track: typeof updatedTrack };
  assert.equal(body.track.status, "draft");
});

test("DELETE /api/tracks/[id] returns 401 when unauthenticated", async () => {
  mock.method(auth, "getSession", async () => ({ data: null }));

  const request = new Request(`http://localhost/api/tracks/${VALID_ID}`, {
    method: "DELETE",
  });

  const response = await DELETE(request, makeContext(VALID_ID));
  assert.equal(response.status, 401);
});

test("DELETE /api/tracks/[id] returns 400 for invalid track ID", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1" } },
  }));

  const request = new Request("http://localhost/api/tracks/bad-id", {
    method: "DELETE",
  });

  const response = await DELETE(request, makeContext("bad-id"));
  assert.equal(response.status, 400);
});

test("DELETE /api/tracks/[id] returns 404 when track does not exist", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1" } },
  }));
  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        limit: async () => [],
      }),
    }),
  }));

  const request = new Request(`http://localhost/api/tracks/${VALID_ID}`, {
    method: "DELETE",
  });

  const response = await DELETE(request, makeContext(VALID_ID));
  assert.equal(response.status, 404);
});

test("DELETE /api/tracks/[id] returns 403 when requester is neither owner nor Admin", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "other-user", role: "user" } },
  }));
  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        limit: async () => [
          {
            id: VALID_ID,
            createdBy: "creator-1",
            audioKey: `tracks/${VALID_ID}/audio.mp3`,
            choreographyKey: `tracks/${VALID_ID}/choreography.json`,
          },
        ],
      }),
    }),
  }));

  const request = new Request(`http://localhost/api/tracks/${VALID_ID}`, {
    method: "DELETE",
  });

  const response = await DELETE(request, makeContext(VALID_ID));
  assert.equal(response.status, 403);
});

test("DELETE /api/tracks/[id] deletes S3 objects before deleting DB row for owner", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1" } },
  }));
  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        limit: async () => [
          {
            id: VALID_ID,
            createdBy: "creator-1",
            audioKey: `tracks/${VALID_ID}/audio.mp3`,
            choreographyKey: `tracks/${VALID_ID}/choreography.json`,
          },
        ],
      }),
    }),
  }));

  const events: string[] = [];
  let deletedKeys: { audioKey: string; choreographyKey: string } | undefined;

  mock.method(
    storage,
    "deleteTrackObjects",
    async (keys: { audioKey: string; choreographyKey: string }) => {
      events.push("storage");
      deletedKeys = keys;
    },
  );

  mock.method(db, "delete", () => ({
    where: () => ({
      returning: async () => {
        events.push("db");
        return [{ id: VALID_ID }];
      },
    }),
  }));

  const request = new Request(`http://localhost/api/tracks/${VALID_ID}`, {
    method: "DELETE",
  });

  const response = await DELETE(request, makeContext(VALID_ID));
  assert.equal(response.status, 200);
  assert.deepEqual(deletedKeys, {
    audioKey: `tracks/${VALID_ID}/audio.mp3`,
    choreographyKey: `tracks/${VALID_ID}/choreography.json`,
  });
  assert.deepEqual(events, ["storage", "db"]);

  const body = (await response.json()) as { deletedId: string };
  assert.equal(body.deletedId, VALID_ID);
});

test("DELETE /api/tracks/[id] allows Admin to delete another Creator's Track", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "admin-1", role: "admin" } },
  }));
  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        limit: async () => [
          {
            id: VALID_ID,
            createdBy: "creator-1",
            audioKey: `tracks/${VALID_ID}/audio.wav`,
            choreographyKey: `tracks/${VALID_ID}/choreography.json`,
          },
        ],
      }),
    }),
  }));

  mock.method(storage, "deleteTrackObjects", async () => {});
  mock.method(db, "delete", () => ({
    where: () => ({
      returning: async () => [{ id: VALID_ID }],
    }),
  }));

  const request = new Request(`http://localhost/api/tracks/${VALID_ID}`, {
    method: "DELETE",
  });

  const response = await DELETE(request, makeContext(VALID_ID));
  assert.equal(response.status, 200);
});

test("DELETE /api/tracks/[id] preserves DB row and returns 500 when storage cleanup fails", async () => {
  mock.method(auth, "getSession", async () => ({
    data: { user: { id: "creator-1" } },
  }));
  mock.method(db, "select", () => ({
    from: () => ({
      where: () => ({
        limit: async () => [
          {
            id: VALID_ID,
            createdBy: "creator-1",
            audioKey: `tracks/${VALID_ID}/audio.mp3`,
            choreographyKey: `tracks/${VALID_ID}/choreography.json`,
          },
        ],
      }),
    }),
  }));

  mock.method(storage, "deleteTrackObjects", async () => {
    throw new Error("S3 unavailable");
  });

  let dbDeleteCalled = false;
  mock.method(db, "delete", () => {
    dbDeleteCalled = true;
    return {
      where: () => ({
        returning: async () => [{ id: VALID_ID }],
      }),
    };
  });

  const request = new Request(`http://localhost/api/tracks/${VALID_ID}`, {
    method: "DELETE",
  });

  const response = await DELETE(request, makeContext(VALID_ID));
  assert.equal(response.status, 500);
  assert.equal(dbDeleteCalled, false);
});
