# Body Framing Before Track Playback

Status: accepted

Previously, clicking **Play** on the **Play Stage** always triggered a blind 3-second countdown before **Track** playback began—giving Players no guided way to verify distance, centering, and full- or half-body framing inside the compact corner **Camera Monitor**, while adding unnecessary delay in **Practice Mode**. We decided to replace the initial start countdown with **Body Framing** when both webcam and MoveNet are ready: a full-screen, uncropped `object-contain` webcam check with a constant neutral standing **Framing Silhouette** adapted to the Track's **Key Pose** body coverage, immediate playback in **Practice Mode**, and the existing 3-second countdown preserved when resuming from the Pause Menu.

## Considered Options

- **Keep the 3-second start countdown with a passive larger Camera Monitor**: Simple to keep, but does not verify MoveNet joint visibility, edge clipping, distance scale, or horizontal centering before the first **Key Pose Cue** arrives.
- **Pose-matching calibration against the Track's first Key Pose**: Avoids building a separate standing outline, but forces Players to hold an arbitrary dance move before music starts and does not guarantee overall framing across upper- vs. full-body Tracks.
- **Constant adaptive standing Body Framing with `object-contain` 1:1 alignment (chosen)**: Classifies each Track's `keyPoses` into `full-body`, `half-body-waist`, or `half-body-chest` (selecting half-body when strictly more than half of the Track's Key Poses omit knees/ankles), overlays a constant neutral standing **Framing Silhouette** 1:1 over an uncropped `object-contain` webcam container (`#09090d` backdrop, honoring `mirrorCamera` per [ADR-0005](./0005-screen-space-mirror-with-left-right-swap.md)), guides the Player with a single prioritized coaching hint, and auto-starts playback after a `~0.7s` green stability lock-in—while skipping both framing and countdown in **Practice Mode** and keeping the 3-second countdown for Pause Menu **Resume**.

## Consequences

- **Uncropped 1:1 coordinate fidelity**: Sizing the full-screen webcam container to the video's natural aspect ratio with `object-contain` ensures MoveNet's normalized `[0, 1]` coordinates align 1:1 with the **Framing Silhouette** SVG viewBox without `object-cover` edge cropping hiding clipped limbs.
- **Stream continuity**: Keeping a single mounted `<video>` element across `pre-play`, **Body Framing**, and the corner **Camera Monitor** avoids re-requesting camera permissions or dropping frames on transition.
- **Safety and escape hatches**: Players can **Cancel** (`Escape`) back to `pre-play` or **Skip** directly to playback; losing the webcam mid-**Body Framing** cancels safely back to `pre-play` instead of silently entering **Practice Mode**; Pause Menu **Resume** retains the 3-second countdown so brief pauses do not force recalibration.
