# 01: Core TimelineTransport Interface & FakeClockTransport with Unit Tests

**What to build:** The `TimelineTransport` contract (`currentTime`, `duration`, `isPlaying`, `seek(time, origin)`, `play()`, `pause()`, `onTimeUpdate`, `onFinish`, `onSeek`) and a deterministic `FakeClockTransport` implementation with seek-origin tracking to prevent ping-pong loops. Verified with headless unit tests.

**Blocked by:** None (can start immediately)

**Status:** closed

- [x] Define `TimelineTransport` TypeScript interface with seek origin typing (`"user" | "clock"`)
- [x] Implement `FakeClockTransport` for headless simulation of audio time advancement
- [x] Implement listener subscription methods: `onTimeUpdate`, `onFinish`, `onSeek`
- [x] Unit test suite verifying time stepping, play/pause, seek-origin attribution, and cleanup
