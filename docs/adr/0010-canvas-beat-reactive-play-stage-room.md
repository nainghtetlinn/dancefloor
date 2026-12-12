# 2D Canvas Beat-Reactive Two-Plane Room for Play Stage

Status: accepted

Previously, both the **Play Stage** and Studio's Track preview shared a pure-CSS backdrop (`StageAtmosphere`, per [ADR-0002](./0002-css-play-stage-and-skeleton-canvas.md) and [ADR-0008](./0008-webgl-chroma-keyed-mp4-main-stage.md)) with fixed-tempo animations and no audio reactivity. We decided to replace the **Play Stage** backdrop with a route-scoped, full-viewport 2D `<canvas>` rendering an open two-plane room—a beat-reactive perspective **Stage Floor** meeting a cosmic night-sky **Stage Wall** with no side walls or ceiling—driven by a custom Web Audio `AnalyserNode` with downstream `GainNode` volume/mute routing, while leaving Studio's Track preview on the existing CSS backdrop.

## Considered Options

- **Dedicated WebGL fragment shader `<canvas>`**: Provides smooth shader-based volumetric aurora and floor glow, but adds a third active WebGL context alongside the **Main Stage** WebGL chroma-key renderer and TensorFlow.js MoveNet's WebGL backend, risking context limits and GPU contention during gameplay.
- **Pure CSS + CSS custom properties or `Wave.js`**: Avoids writing custom canvas rendering, but CSS cannot cleanly render expanding perspective shockwave rings, illuminated grid tiles, twinkling starfields, constellations, and shooting stars at 60fps, and `Wave.js` targets preset 2D waveform/bar overlays rather than a cohesive two-plane stage room.
- **Route-scoped 2D `<canvas>` with custom `AnalyserNode` + downstream `GainNode` (chosen)**: Renders the **Stage Wall**, floor-wall corner seam reflections, **Stage Lighting** washes, and beat-reactive **Stage Floor** in a single 60fps 2D canvas pass without WebGL context contention, while routing **Track** `<video>` audio through an `AnalyserNode` before applying Player mute/volume via a downstream `GainNode` so floor visuals remain beat-reactive even when audio is lowered or muted.

## Consequences

- `MediaElementAudioSourceNode` permanently binds the **Play Stage** `<video>` element's audio graph for its lifecycle and requires `crossOrigin="anonymous"` plus `AudioContext.resume()` on user interaction; initialization must fall back gracefully to ambient idle visuals if Web Audio or CORS is unavailable.
- **Play Stage** volume and mute controls apply gain to the Web Audio `GainNode` (with `<video>` remaining unmuted into the graph when routed) rather than directly muting the `<video>` element upstream of the analyzer.
- Studio's Track preview retains the existing pure-CSS `StageAtmosphere` and compact **Stage Floor** pad until/unless Studio parity is explicitly desired.
- Animations must pause cleanly in `paused` mode and render a static frame without rapid flashes when `prefers-reduced-motion: reduce` is enabled.
