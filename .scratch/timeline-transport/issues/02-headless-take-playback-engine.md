# 02: Headless Take Playback Engine over TimelineTransport

**What to build:** Refactor `useTakePlayback` (and extract a pure `TakePlaybackController`) to consume `TimelineTransport` instead of directly reaching into `useAudioStore.ws`. Decouple keyframe boundary calculation and keypoint interpolation from browser audio hardware, verified test-first with simulated clock ticks.

**Blocked by:** 01: Core TimelineTransport Interface & FakeClockTransport with Unit Tests

**Status:** closed

- [x] Create `TakePlaybackController` pure class consuming `TimelineTransport` and `frames`
- [x] Move `interpolateKeypoints` and interval search into controller
- [x] Subscribe to transport events (`onTimeUpdate`, `onFinish`) instead of polling `ws.getCurrentTime()`
- [x] Unit tests verifying keyframe boundary transitions and interpolation against `FakeClockTransport`
- [x] Adapt `useTakePlayback` hook to wrap controller
