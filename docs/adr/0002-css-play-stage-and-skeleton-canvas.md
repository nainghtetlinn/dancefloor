# CSS-Layered Play Stage and 4:3 Skeleton-Only Canvas

Status: superseded by [ADR-0008](./0008-webgl-chroma-keyed-mp4-main-stage.md)

The Play Stage (`/play/[id]`) previously used a full-viewport 2D canvas to render choreography, spotlight beams with `shadowBlur`, a perspective floor pad, the Cue Lane, and Pose Judgment pop-ups every frame while keeping the Player's `<video>` hidden. We decided to shrink the `<canvas>` to a centered `4:3` Main Stage that draws only the interpolated skeleton, move Stage Lighting, the Stage Floor (anchored directly beneath the Main Stage), and text-only Pose Judgment pop-ups (top-center of the Main Stage, without numeric scores) into pure CSS layers, move the timestamp and running score into `position: absolute` elements inside the stage container below a single-row header, display an un-annotated mirrored `4:3` Camera Monitor in the bottom-left corner when a camera stream is active, and hide the Cue Lane from the Play Stage render path for now while keeping Evaluation Window MoveNet scoring active in the background.

## Considered Options

- **Keep a unified full-viewport 2D canvas**: Avoids coordinating DOM/CSS layers around the canvas, but forces 60fps full-screen clears, `shadowBlur` lighting passes, and JS layout math (`computePlayStageLayout`) on every resize and frame.
- **Disable MoveNet detection alongside hiding the Cue Lane**: Simplifies playback further, but removes live Pose Score tracking, Pose Judgment feedback, and end-of-Track score summaries even though MoveNet already runs only inside `200ms` Evaluation Windows.
- **4:3 skeleton-only canvas with CSS stage layers and un-annotated Camera Monitor (chosen)**: Limits canvas work strictly to skeleton line/point drawing inside the `4:3` Main Stage, offloads Stage Floor, Stage Lighting, and Pose Judgment animations to CSS, and gives Players visual confirmation of camera framing without continuous MoveNet skeleton rendering.

## Consequences

- `KeyPose` Evaluation Window scoring remains active in `usePlayStage` even though the Cue Lane and Key Pose Cues are hidden from the Play Stage UI.
- Cue Lane layout and transform helpers in `src/lib/choreography.ts` remain unused by the Play Stage renderer until a CSS-animated Cue Lane is introduced later.
- Stage Floor, Stage Lighting, and Pose Judgment animations must honor `prefers-reduced-motion: reduce`, and `Pose Judgment` pop-ups require DOM state updates only when an Evaluation Window finalizes rather than per-frame canvas redraws.
