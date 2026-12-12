# Aspect-Corrected Isotropic Pose Comparison

Status: accepted

MoveNet detection (`useMoveNetStore`) and **Choreography** `Key Pose` JSON (`ChoreographyExportV2`) store `[y, x, score]` coordinates normalized independently to `[0, 1]` of their source video frame (`y / height`, `x / width`). Comparing a portrait `9:16` **Track** directly against a landscape `4:3` or `16:9` **Player** webcam in raw `[0, 1]` space introduces up to `2.37×`–`3.16×` horizontal-vs-vertical distortion, skewing limb angles and normalized joint distances even for identical poses. We decided to keep `[0, 1]` frame-normalized coordinates in storage and detection, and project both **Player** and target **Key Pose** coordinates into isotropic square-pixel space (`x * aspectRatio`, `y`) inside `comparePoses` using runtime `<video>` dimensions while preserving the torso/shoulder reference frame.

## Considered Options

- **Store isotropic coordinates or video dimensions in `ChoreographyExportV2` / DB**: Makes `Key Pose` JSON self-describing without loading the MP4, but requires migrating or re-publishing existing **Tracks** and updating canvas/thumbnail consumers that expect `[0, 1]` frame coordinates.
- **Per-axis keypoint bounding-box normalization (`x / boxW`, `y / boxH`)**: Removes aspect differences without knowing source dimensions, but stretches narrow stances to match wide poses (T-pose vs. arms down) and amplifies horizontal jitter when joints cluster near the midline.
- **Comparison-time isotropic projection via runtime `<video>` aspect ratios (chosen)**: Keeps `useMoveNetStore`, `ChoreographyExportV2`, `drawPose`, and `Cue Lane` projection unchanged; converts aligned `x` to `x * aspectRatio` (after `1 - x` mirroring) in `src/app/(client)/_lib/pose-comparison.ts` using runtime `<video>` dimensions from the **Play Stage** (`videoNaturalSize` and `4:3` webcam `cameraVideoSize`) and `/pose-test`, defaulting omitted or invalid aspect ratios to `1`.

## Consequences

- Existing published **Tracks** work immediately across any **Track**-to-webcam aspect combination without DB or choreography JSON changes.
- Any future headless or server-side caller of `comparePoses` that lacks a loaded `<video>` element will default `targetAspectRatio` / `playerAspectRatio` to `1` unless dimensions are passed explicitly (at which point `aspectRatio` would need to be persisted on `ChoreographyExportV2` or `tracks`).
- The **Play Stage** and `/pose-test` share one canonical `src/app/(client)/_lib/pose-comparison.ts` module instead of diverging copies.
