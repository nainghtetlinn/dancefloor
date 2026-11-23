# 04: KeyPoseEditor & Recorder Migration and WaveSurfer Cleanup

**What to build:** Wire `KeyPoseEditor` and `Recorder` to `TimelineTransport`. Delete `isSeekingFromWaveSurferRef`, manual WaveSurfer event subscriptions, and raw `ws` imports from all admin components, completing the decoupling with end-to-end verification.

**Blocked by:** 02: Headless Take Playback Engine over TimelineTransport, 03: Production WaveSurferTransport Adapter in useAudioStore

**Status:** closed

- [x] Migrate `KeyPoseEditor` scrubber and region-seek to `TimelineTransport`
- [x] Remove `isSeekingFromWaveSurferRef` manual guard flag
- [x] Migrate `Recorder` finish listener to `transport.onFinish`
- [x] Remove raw `ws` and `regions` imports from `KeyPoseEditor.tsx` and `Recorder.tsx`
- [x] Run full test suite, tsc, and biome linter cleanly
