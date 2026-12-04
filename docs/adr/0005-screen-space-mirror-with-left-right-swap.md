# Screen-Space Mirror Alignment With Left/Right Keypoint Swap

Status: accepted (applied to `src/app/(client)/pose-test`; `/studio` and `/play/[id]` remain unchanged pending sandbox verification)

MoveNet detects poses on the unflipped raw `<video>` element and outputs coordinates with anatomical labels (`Left Wrist`, `Right Wrist`, etc.) in unmirrored camera space. Previously, horizontal mirroring (`mirrorCamera: true`) only transformed `x → 1 - x` without swapping paired Left/Right MoveNet keypoint indices (`1↔2`, `3↔4`, `5↔6`, `7↔8`, `9↔10`, `11↔12`, `13↔14`, `15↔16`), which broke visual pose matching whenever capture and live comparison used opposite `mirrorCamera` settings. We decided to define horizontal mirroring in screen space as **both** `x → 1 - x` and swapping paired Left/Right keypoint indices so stored canonical keypoints always match the horizontally flipped image and screen silhouette.

## Considered Options

- **Anatomical body-side matching (mirror is display-only)**: Keep keypoints unmirrored in raw camera space and never bake `mirrorCamera` into stored poses. Rejected because a mirrored reference photo shows the raised arm on the opposite side of the frame when Mirror is later disabled, causing visually matching poses to be judged wrong and visually opposite poses to score high.
- **Mirror-invariant scoring (max of normal and mirrored comparison)**: Evaluate both orientations and take the higher score. Rejected because choreography is directional (raising the screen-left vs. screen-right arm is a distinct move).
- **Visual screen-space matching with Left/Right keypoint index swap (chosen)**: Flipping an image horizontally swaps anatomical left and right in image space; swapping paired MoveNet indices alongside `1 - x` makes mirrored keypoints identical to running MoveNet on the flipped frame itself.

## Consequences

- Capturing with `mirrorCamera` ON or OFF produces a self-consistent screen-space pose aligned with its captured photo, and live comparison matches whenever the player's live camera view visually matches that reference regardless of whether live `mirrorCamera` matches the capture setting.
- `src/lib/choreography.ts` (`prepareChoreographyExport`) and `src/app/(client)/play/[id]/_lib/pose-comparison.ts` still use the `1 - x`-only convention until this fix is validated in `/pose-test` and promoted to `/studio` and `/play/[id]`.
