# WAAPI-Animated SVG Cue Lane on the Play Stage

Following [ADR 0002](./0002-css-play-stage-and-skeleton-canvas.md), which restricted the Play Stage `<canvas>` to the centered `4:3` Main Stage skeleton and deferred the Cue Lane, we decided to implement the Cue Lane as GPU-composited DOM layers whose Key Pose Cues render once as static inline `<svg>` wireframes and travel right-to-left via the Web Animations API (`element.animate()`), synced to `HTMLAudioElement.currentTime` with pause/resume control and `> 32ms` drift correction.

## Considered Options

- **Dedicated Cue Lane `<canvas>` strip**: Avoids DOM nodes and CSS sync logic, but requires clearing and rasterizing a HiDPI strip on the main thread every frame rather than delegating cue motion to the GPU compositor.
- **DOM `<div>` cues driven by per-frame `requestAnimationFrame` style writes**: Guarantees exact 1:1 audio-frame locking with simpler math, but runs on the main thread alongside `200ms` Evaluation Window MoveNet `detectFrame` bursts that can cause visible frame stutter.
- **WAAPI compositor-thread `<div>` + static inline `<svg>` cues (chosen)**: Renders each Key Pose Cue's `4:3` skeleton once on window entry (staying vector-sharp through `0.8x–1.32x` scaling) and offloads horizontal travel, enter/exit opacity, and scale transforms to the browser compositor thread while keeping audio sync accurate via explicit pause/resume and drift correction.

## Consequences

- React state updates for Key Pose Cues occur only when cues enter or exit the `[t - 0.35s, t + 2.5s]` window, never on per-frame ticks.
- The legacy pixel-layout and transform helpers (`computePlayStageLayout`, `computeKeyPoseCueTransform`, `DEFAULT_CUE_LANE_RATIO`, `PLAY_STAGE_DESKTOP_MIN_WIDTH`) in `src/lib/choreography.ts` are retired in favor of responsive CSS positioning and WAAPI keyframes, while `getActiveKeyPoseCues` remains the shared cue windowing primitive.
- Cue animations must honor `prefers-reduced-motion: reduce` by preserving functional right-to-left travel while suppressing decorative drop-in bounce, `1.32x` exit burst scaling, and Hit-Zone expansion pulses.
