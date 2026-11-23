# 03: Production WaveSurferTransport Adapter in useAudioStore

**What to build:** Encapsulate WaveSurfer inside `useAudioStore` behind the `TimelineTransport` interface. The store implements the transport methods, listens to WaveSurfer events (`timeupdate`, `interaction`, `dragstart`, `finish`), and provides seek-origin attribution, while keeping raw `ws` access internal.

**Blocked by:** 01: Core TimelineTransport Interface & FakeClockTransport with Unit Tests

**Status:** closed

- [x] Implement `TimelineTransport` in `useAudioStore`
- [x] Map `ws.setTime`, `ws.play`, `ws.pause`, and WaveSurfer events to transport contract
- [x] Forward `interaction` and `dragstart` as user-origin seeks
- [x] Export `useTimelineTransport` selector hook
- [x] Verify store typecheck and existing audio upload/playback flows
