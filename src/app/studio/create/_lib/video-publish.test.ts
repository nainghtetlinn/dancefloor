import assert from "node:assert/strict";
import test from "node:test";
import type { Keypoints } from "@/stores/useMoveNetStore";
import { extractPublishableKeyPoses, publishVideoTrack } from "./video-publish";

function makeKeypoints(seed = 0.2): Keypoints {
  return Array.from({ length: 17 }, (_, i) => [
    seed + i * 0.01,
    0.4,
    0.85,
  ]) as Keypoints;
}

test("extractPublishableKeyPoses filters out undetected poses and sorts chronologically", () => {
  const result = extractPublishableKeyPoses([
    { id: "p2", timestamp: 4.5, keypoints: makeKeypoints(0.3) },
    { id: "p-pending", timestamp: 2.0, keypoints: null },
    { id: "p1", timestamp: 1.25, keypoints: makeKeypoints(0.1) },
  ]);

  assert.equal(result.length, 2);
  assert.deepEqual(
    result.map((p) => p.timestamp),
    [1.25, 4.5],
  );
});

test("publishVideoTrack exports ChoreographyExport v2, presigns, uploads MP4 + JSON to S3, and saves Track", async () => {
  const stages: string[] = [];
  const calls: Array<{
    url: string;
    method: string;
    contentType: string | null;
    body: unknown;
  }> = [];

  const mockFetch: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    const contentType = headers.get("content-type");

    let parsedBody: unknown = init?.body;
    if (typeof init?.body === "string") {
      parsedBody = JSON.parse(init.body);
    } else if (init?.body instanceof Blob) {
      parsedBody = await init.body.text();
    }

    calls.push({ url, method, contentType, body: parsedBody });

    if (url === "/api/tracks/presign") {
      return new Response(
        JSON.stringify({
          trackId: "11111111-1111-4111-8111-111111111111",
          video: {
            key: "tracks/11111111-1111-4111-8111-111111111111/video.mp4",
            uploadUrl: "https://s3.example.com/upload-video",
            publicUrl:
              "https://cdn.example.com/tracks/11111111-1111-4111-8111-111111111111/video.mp4",
          },
          choreography: {
            key: "tracks/11111111-1111-4111-8111-111111111111/choreography.json",
            uploadUrl: "https://s3.example.com/upload-choreo",
            publicUrl:
              "https://cdn.example.com/tracks/11111111-1111-4111-8111-111111111111/choreography.json",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }

    if (
      url === "https://s3.example.com/upload-video" ||
      url === "https://s3.example.com/upload-choreo"
    ) {
      return new Response(null, { status: 200 });
    }

    if (url === "/api/tracks") {
      return new Response(
        JSON.stringify({
          track: {
            id: "11111111-1111-4111-8111-111111111111",
            title: "Neon Groove",
            artist: "DJ Prism",
            description: "Green screen test",
            status: "published",
            duration: 32.5,
            videoUrl:
              "https://cdn.example.com/tracks/11111111-1111-4111-8111-111111111111/video.mp4",
            choreographyUrl:
              "https://cdn.example.com/tracks/11111111-1111-4111-8111-111111111111/choreography.json",
            keyPosesCount: 2,
          },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      );
    }

    return new Response(JSON.stringify({ error: "Unexpected URL" }), {
      status: 500,
    });
  };

  const videoFile = new File(["mp4-bytes"], "neon-groove.mp4", {
    type: "video/mp4",
  });

  const track = await publishVideoTrack({
    videoFile,
    keyPoses: [
      { id: "p2", timestamp: 8.2, keypoints: makeKeypoints(0.25) },
      { id: "p1", timestamp: 2.5, keypoints: makeKeypoints(0.15) },
    ],
    duration: 32.5,
    metadata: {
      title: " Neon Groove ",
      artist: " DJ Prism ",
      description: " Green screen test ",
      status: "published",
    },
    threshold: 0.3,
    fetchImpl: mockFetch,
    onStageChange: (stage) => stages.push(stage),
  });

  assert.equal(track.id, "11111111-1111-4111-8111-111111111111");
  assert.deepEqual(stages, [
    "preparing",
    "uploading-video",
    "uploading-choreography",
    "saving",
    "done",
  ]);

  assert.equal(calls.length, 4);
  assert.equal(calls[0]?.url, "/api/tracks/presign");
  assert.deepEqual(calls[0]?.body, {
    videoFileName: "neon-groove.mp4",
    videoContentType: "video/mp4",
  });

  assert.equal(calls[1]?.url, "https://s3.example.com/upload-video");
  assert.equal(calls[1]?.method, "PUT");
  assert.equal(calls[1]?.contentType, "video/mp4");

  assert.equal(calls[2]?.url, "https://s3.example.com/upload-choreo");
  assert.equal(calls[2]?.method, "PUT");
  assert.equal(calls[2]?.contentType, "application/json");
  const uploadedChoreo = JSON.parse(String(calls[2]?.body));
  assert.equal(uploadedChoreo.version, 2);
  assert.equal("frames" in uploadedChoreo, false);
  assert.deepEqual(
    uploadedChoreo.keyPoses.map((p: { timestamp: number }) => p.timestamp),
    [2.5, 8.2],
  );

  assert.equal(calls[3]?.url, "/api/tracks");
  assert.equal(calls[3]?.method, "POST");
  const saveBody = calls[3]?.body as Record<string, unknown>;
  assert.equal(saveBody.duration, 32.5);
  assert.equal(saveBody.keyPosesCount, 2);
  assert.equal("audioKey" in saveBody, false);
  assert.equal("audioUrl" in saveBody, false);
  assert.equal("framesCount" in saveBody, false);
});

test("publishVideoTrack rejects missing media/poses and surfaces HTTP errors without emitting done", async () => {
  await assert.rejects(
    publishVideoTrack({
      videoFile: null,
      keyPoses: [{ id: "p1", timestamp: 1, keypoints: makeKeypoints() }],
      duration: 10,
      metadata: {
        title: "Test",
        artist: "Artist",
        description: "Desc",
        status: "draft",
      },
      threshold: 0.3,
    }),
    /MP4 video file is required/i,
  );

  const file = new File(["mp4"], "test.mp4", { type: "video/mp4" });
  await assert.rejects(
    publishVideoTrack({
      videoFile: file,
      keyPoses: [{ id: "p1", timestamp: 1, keypoints: null }],
      duration: 10,
      metadata: {
        title: "Test",
        artist: "Artist",
        description: "Desc",
        status: "draft",
      },
      threshold: 0.3,
    }),
    /At least one detected Key Pose is required/i,
  );

  const stages: string[] = [];
  const failingFetch: typeof fetch = async (input) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url === "/api/tracks/presign") {
      return new Response(
        JSON.stringify({
          trackId: "11111111-1111-4111-8111-111111111111",
          video: {
            key: "tracks/1/video.mp4",
            uploadUrl: "https://s3.example.com/fail-video",
            publicUrl: "https://cdn.example.com/tracks/1/video.mp4",
          },
          choreography: {
            key: "tracks/1/choreography.json",
            uploadUrl: "https://s3.example.com/choreo",
            publicUrl: "https://cdn.example.com/tracks/1/choreography.json",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(null, { status: 403 });
  };

  await assert.rejects(
    publishVideoTrack({
      videoFile: file,
      keyPoses: [{ id: "p1", timestamp: 1, keypoints: makeKeypoints() }],
      duration: 10,
      metadata: {
        title: "Test",
        artist: "Artist",
        description: "Desc",
        status: "draft",
      },
      threshold: 0.3,
      fetchImpl: failingFetch,
      onStageChange: (stage) => stages.push(stage),
    }),
    /Video upload failed with status 403/,
  );
  assert.deepEqual(stages, ["preparing", "uploading-video"]);
});
