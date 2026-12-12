# On-Demand Video Keypose Detection Without Continuous Frames

Status: accepted

Previously, `/studio/create` recorded live webcam frames at ~30fps, captured ephemeral `320×240` **Frame Snapshots** ([ADR-0004](./0004-per-frame-snapshots-in-studio-editor.md)), and exported `choreography.json` with both continuous `frames[]` and `keyPoses[]` (also storing `frames_count` on `tracks`). Now that the green-screen `.mp4` renders the dancer directly on **Main Stage** ([ADR-0008](./0008-webgl-chroma-keyed-mp4-main-stage.md)), we decided to drop continuous `frames[]` and `frames_count` completely, load the `.mp4` locally in Step 1 (`URL.createObjectURL`), let the Admin select **Key Pose** timestamps and run MoveNet on-demand on those video frames in Step 2 (editing keypoints directly over the paused unmirrored `<video>` frame in the Keypose Editor), and upload `video.mp4` plus a `keyPoses`-only `choreography.json` to S3 in Step 3 (**Preview & Publish**).

## Considered Options

- **Store `keyPoses` inside a Postgres `jsonb` column instead of S3**: Leaves S3 with literally one `.mp4` object per Track, but mixes large keypoint arrays into `tracks` rows instead of keeping Track metadata in Postgres and choreography payloads cacheable on object storage.
- **Auto-scan the entire `.mp4` at 30fps on upload and retain `frames[]`**: Reuses the legacy Studio Editor scrubber, but wastes compute detecting thousands of frames that **Main Stage** no longer renders.
- **On-demand MoveNet on selected video frames + `keyPoses`-only `choreography.json` in S3 (chosen)**: Eliminates webcam recording, `Frame Snapshot` memory overhead, and unused `frames[]`, keeps Keypose Editor visual alignment 1:1 with the paused `.mp4` frame, and sets **Track Duration** to the full `.mp4` duration.

## Consequences

- Supersedes [ADR-0004](./0004-per-frame-snapshots-in-studio-editor.md) (`Frame Snapshot` capture and `useRecordingStore` take/trash state are retired).
- Studio Keypose Editor and **Main Stage** always keep the `.mp4` and `keyPoses` unmirrored in video pixel space; `Mirror Camera` ([ADR-0005](./0005-screen-space-mirror-with-left-right-swap.md)) applies strictly to the Player's live webcam on **Play Stage** and `/pose-test`.
- `/studio` remains Create, Publish/Draft toggle, and Delete-only for now (editing Key Poses of an already-saved Track is deferred).
