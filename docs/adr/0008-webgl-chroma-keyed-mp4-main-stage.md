# WebGL Chroma-Keyed MP4 Main Stage

Status: accepted

Previously, each Track stored a separate audio file (`audioKey`/`audioUrl`) and a skeleton choreography JSON rendered inside a `4:3` 2D `<canvas>` on **Main Stage** ([ADR-0002](./0002-css-play-stage-and-skeleton-canvas.md)). We decided to replace the separate audio asset and Main Stage skeleton with a single green-screen `.mp4` video (`videoKey`/`videoUrl`, carrying embedded audio) rendered through a client-side WebGL chroma-key `<canvas>` shader with fixed global defaults, preserving each video's natural aspect ratio over pure-CSS **Stage Lighting** and **Stage Floor** while keeping **Cue Lane** ([ADR-0003](./0003-waapi-svg-cue-lane.md)), **Camera Monitor**, and **Evaluation Window** scoring intact.

## Considered Options

- **Pre-encoded transparent video (WebM VP9 alpha / HEVC alpha)**: Avoids runtime chroma-keying in the browser, but requires dual-format transcoding pipelines and is incompatible with a single `.mp4` (H.264) upload workflow.
- **Opaque `.mp4` `<video>` without chroma-keying**: Simplest playback path, but leaves a solid green box that obscures **Stage Lighting** and **Stage Floor**.
- **Single `.mp4` with client-side WebGL chroma-key shader (chosen)**: Keeps S3 media to one universal `.mp4` file per Track (driving both visuals and audio directly via `<video>`, retiring client-side `audio-trim.ts` WAV decoding), preserves natural video dimensions, and blends the dancer cleanly into the CSS stage.

## Consequences

- Supersedes [ADR-0002](./0002-css-play-stage-and-skeleton-canvas.md) for Main Stage rendering and fixed `4:3` sizing; CSS **Stage Lighting**, **Stage Floor**, **Pose Judgment** pop-ups, and un-annotated **Camera Monitor** remain unchanged.
- Requires S3/object storage CORS headers allowing `GET` requests from the app origin so `<video crossOrigin="anonymous">` can upload frames to WebGL without tainting the texture.
- Uses a clean breaking schema migration on `tracks` replacing `audio_key`/`audio_url` with `video_key`/`video_url` (wiping legacy skeleton-only tracks that lack `.mp4` media).
- Fixed global chroma-key parameters mean unusually lit green-screen footage cannot be tuned per Track unless per-Track chroma settings are added later.
