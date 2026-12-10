# Ephemeral Per-Frame Snapshots in Studio Editor

Status: superseded by [ADR-0009](./0009-video-keypose-selection-without-continuous-frames.md)

During choreography recording on `/studio/create`, MoveNet detects keypoints asynchronously from the live `<video>` stream (`use-recorder.ts`) while the Editor reviews and adjusts discrete `RecordedFrame` items by `frameIndex` and `audioTimestamp`. We decided to capture a downscaled (`320×240`) compressed `Blob` Frame Snapshot from the unmirrored `<video>` element right before each `detectFrame(video)` call during recording, store those snapshots only in client memory alongside the take (including while trashed for recovery), render them lightly dimmed and optionally mirrored (`mirrorCamera`) behind the skeleton in `PoseCanvas` during both frame stepping and Editor playback, and exclude them from `prepareChoreographyExport` and track uploads.

## Considered Options

- **Record a continuous `MediaRecorder` video stream**: Uses less RAM on long songs (~5–15 MB vs. ~50–80 MB for 3 minutes of `320×240` compressed stills), but suffers from async `<video>` seeking latency, keyframe snapping, and clock drift between `MediaRecorder` elapsed time and WaveSurfer's `audioTimestamp`, which can misalign the displayed frame from the exact frame MoveNet analyzed.
- **Keep skeleton-only Editor canvas**: Zero extra memory or capture overhead, but forces Creators to guess occluded or low-confidence keypoint positions without visual reference.
- **Per-frame compressed still `Blob`s in client memory (chosen)**: Guarantees 1:1 alignment with the exact `<video>` frame sent to MoveNet and instant frame-by-frame stepping via `←` / `→`, while keeping RAM bounded by downscaling to `320×240` and releasing snapshots when replaced or when exiting `/studio/create`.

## Consequences

- Frame Snapshots remain strictly client-side in `useRecordingStore` (never serialized into `ChoreographyExport`, never uploaded to object storage, and not shown in `PreviewCanvas` or `KeyposesFooter` thumbnails).
- Capturing from the unmirrored `<video>` before `await detectFrame(video)` ensures snapshot pixels and `RecordedFrame.keypoints` share the same camera coordinate space, with `mirrorCamera` applied consistently at render time in `PoseCanvas`.
- If a frame's `toBlob` capture fails or is unavailable, `PoseCanvas` gracefully falls back to the solid dark background for that frame without blocking editing.
